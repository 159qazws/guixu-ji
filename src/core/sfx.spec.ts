import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { useSettings } from '@/stores/settings'
import {
  playSfx, SFX_DEFS, SFX_MAX_SEC, SFX_MIN_GAP_MS, SFX_VOLS, SFX_VOL_LABELS, resetSfxForTest,
  type SfxId
} from './sfx'

/**
 * 合成音效的红线,全部用最简 AudioContext mock 钉住:
 * 1) 开关关着时**彻底不建上下文、不调度节点**(H5 平台音频是稀缺资源);
 * 2) 上下文懒建且复用,只在 sfxOn 的手势路径里第一次触碰;
 * 3) 参数表完整:每个音都 ≤0.6s、峰值 ≤0.4(乘全局音量档之前),起音/收尾走包络防爆音。
 */

interface ParamEv { tag: string; m: string; v: number; t: number }

let paramEvents: ParamEv[]
let stopTimes: number[]
let nodeCount: number
let constructed: number
let resumeCalls: number
let bufferCreated: number
let fakeState: 'running' | 'suspended'

class FakeParam {
  constructor(public tag: string, public value = 0) {}
  setValueAtTime(v: number, t: number) { paramEvents.push({ tag: this.tag, m: 'set', v, t }) }
  linearRampToValueAtTime(v: number, t: number) { paramEvents.push({ tag: this.tag, m: 'lin', v, t }) }
  exponentialRampToValueAtTime(v: number, t: number) { paramEvents.push({ tag: this.tag, m: 'exp', v, t }) }
}

class FakeNode {
  gain = new FakeParam('gain')
  frequency = new FakeParam('freq')
  Q = new FakeParam('q')
  type = 'sine'
  buffer: unknown = null
  connect() {}
  start() { /* 计数并到 nodeCount */ nodeCount++ }
  stop(t?: number) { stopTimes.push(t ?? 0) }
}

class FakeAudioContext {
  get state() { return fakeState }
  currentTime = 100
  destination = new FakeNode()
  constructor() { constructed++ }
  resume() { resumeCalls++; return Promise.resolve() }
  createGain() { return new FakeNode() }
  createOscillator() { nodeCount++; return new FakeNode() }
  createBufferSource() { nodeCount++; return new FakeNode() }
  createBiquadFilter() { return new FakeNode() }
  createBuffer(_ch: number, len: number, _rate: number) {
    bufferCreated++
    return { getChannelData: () => new Float32Array(len) }
  }
}

const g = globalThis as Record<string, unknown>
const hadAC = 'AudioContext' in g
const prevAC = g.AudioContext

function installFake() {
  g.AudioContext = FakeAudioContext
}

beforeEach(() => {
  resetSfxForTest()
  paramEvents = []
  stopTimes = []
  nodeCount = 0
  constructed = 0
  resumeCalls = 0
  bufferCreated = 0
  fakeState = 'running'
  freshStores()
  installFake()
})

afterEach(() => {
  resetSfxForTest()
  if (hadAC) g.AudioContext = prevAC
  else delete g.AudioContext
})

const ALL_IDS: SfxId[] = [
  'click', 'breakthroughOk', 'breakthroughFail', 'tribulation',
  'marketDeal', 'eventPick', 'exploreEnd', 'gongfaSwitch',
  'lampPick', 'lampDry', 'lampLit'
]

describe('音效参数表', () => {
  it('id 全集与参数表一一对应', () => {
    expect(Object.keys(SFX_DEFS).sort()).toEqual([...ALL_IDS].sort())
  })

  it('每个音都短(≤0.6s)且轻(峰值 ≤0.4)', () => {
    for (const id of ALL_IDS) {
      const def = SFX_DEFS[id]
      expect(def.dur, id).toBeGreaterThan(0)
      expect(def.dur, id).toBeLessThanOrEqual(SFX_MAX_SEC)
      expect(def.vol, id).toBeGreaterThan(0)
      expect(def.vol, id).toBeLessThanOrEqual(0.4)
    }
    expect(SFX_MAX_SEC).toBe(0.6)
  })

  it('音量档表完整且都在 (0,1] 内', () => {
    expect(SFX_VOLS.length).toBe(SFX_VOL_LABELS.length)
    for (const v of SFX_VOLS) {
      expect(v).toBeGreaterThan(0)
      expect(v).toBeLessThanOrEqual(1)
    }
  })
})

describe('开关门槛:关着时一个节点都不碰', () => {
  it('sfxOn=false 时播任何音都不建上下文、不调度', () => {
    const s = useSettings()
    expect(s.sfxOn).toBe(false) // 默认关,尊重 H5 平台
    for (const id of ALL_IDS) playSfx(id)
    expect(constructed).toBe(0)
    expect(nodeCount).toBe(0)
  })

  it('sfxOn=true 才懒建上下文,且复用同一份', () => {
    const s = useSettings()
    s.sfxOn = true
    playSfx('click')
    expect(constructed).toBe(1)
    playSfx('marketDeal')
    playSfx('eventPick')
    expect(constructed).toBe(1)
    expect(nodeCount).toBeGreaterThan(0)
  })

  it('挂起态会在手势路径里尝试 resume', () => {
    const s = useSettings()
    s.sfxOn = true
    fakeState = 'suspended'
    playSfx('click')
    expect(resumeCalls).toBe(1)
    // 运行态不白跑 resume
    fakeState = 'running'
    playSfx('click')
    expect(resumeCalls).toBe(1)
  })

  it('环境没有 AudioContext 时静默不炸', () => {
    const s = useSettings()
    s.sfxOn = true
    delete g.AudioContext
    expect(() => playSfx('click')).not.toThrow()
    expect(constructed).toBe(0)
  })
})

describe('防爆音与时长纪律', () => {
  it('gain 只走包络:起音静默、指数收尾,绝无斜跳到 0', () => {
    const s = useSettings()
    s.sfxOn = true
    for (const id of ALL_IDS) {
      playSfx(id)
      const gainEvents = paramEvents.filter((e) => e.tag === 'gain')
      // 每个声部起音前都压在 0.0001(不是 0 —— 指数域进不去 0)
      for (const e of gainEvents.filter((e) => e.m === 'set')) {
        expect(e.v).toBe(0.0001)
      }
      // 所有 ramp 的目标值都必须 > 0(防爆音)
      for (const e of gainEvents.filter((e) => e.m === 'exp')) {
        expect(e.v, `${id} exp ramp`).toBeGreaterThan(0)
      }
      paramEvents = []
    }
  })

  it('所有声部都压在 0.6s 内收尾', () => {
    const s = useSettings()
    s.sfxOn = true
    for (const id of ALL_IDS) {
      playSfx(id)
      for (const t of stopTimes) {
        // currentTime=100;收尾 = t0 + dur + 0.02 释放余量
        expect(t, id).toBeLessThanOrEqual(100 + SFX_MAX_SEC + 0.03)
      }
      stopTimes.length = 0
    }
  })

  it('荒驿灯火三记:拾取/烘干/点灯都比点击长一点点,仍远短于 0.6s', () => {
    expect(SFX_DEFS.lampPick.dur).toBeGreaterThan(SFX_DEFS.click.dur)
    expect(SFX_DEFS.lampDry.dur).toBeGreaterThan(SFX_DEFS.lampPick.dur)
    expect(SFX_DEFS.lampLit.dur).toBeGreaterThan(SFX_DEFS.lampDry.dur)
    for (const id of ['lampPick', 'lampDry', 'lampLit'] as const) {
      expect(SFX_DEFS[id].dur).toBeLessThanOrEqual(SFX_MAX_SEC)
      expect(SFX_DEFS[id].vol).toBeLessThanOrEqual(0.3)
    }
  })

  it('烘干的「呼」用噪声缓冲且复用同一份', () => {
    const s = useSettings()
    s.sfxOn = true
    playSfx('lampDry')
    expect(bufferCreated).toBe(1)
    playSfx('tribulation')
    expect(bufferCreated).toBe(1)
  })

  it('渡劫的雷用噪声缓冲,且整段只造一份复用', () => {
    const s = useSettings()
    s.sfxOn = true
    playSfx('tribulation')
    expect(bufferCreated).toBe(1)
    playSfx('tribulation')
    expect(bufferCreated).toBe(1) // 复用
  })

  it('sfxVol 越界也安全(夹回档位)', () => {
    const s = useSettings()
    s.sfxOn = true
    s.sfxVol = 99
    expect(() => playSfx('click')).not.toThrow()
    s.sfxVol = -1
    expect(() => playSfx('click')).not.toThrow()
  })
})

describe('连点合并:同一下不合成两遍', () => {
  it('窗口内重复点同一记音,节点数不涨', () => {
    const s = useSettings()
    s.sfxOn = true
    playSfx('click')
    const afterFirst = nodeCount
    expect(afterFirst).toBeGreaterThan(0)
    // 同一毫秒连点三下:都落在 45ms 窗口内,一个节点都不该新增
    playSfx('click')
    playSfx('click')
    playSfx('click')
    expect(nodeCount).toBe(afterFirst)
  })

  it('过了窗口再点,正常出声', () => {
    const s = useSettings()
    s.sfxOn = true
    vi.useFakeTimers()
    try {
      vi.setSystemTime(10_000)
      playSfx('click')
      const first = nodeCount
      vi.setSystemTime(10_000 + 60) // 越过 click 的 45ms 窗口
      playSfx('click')
      expect(nodeCount).toBeGreaterThan(first)
    } finally {
      vi.useRealTimers()
    }
  })

  it('不同 id 不互相挤掉(突破琶音与点击可同帧)', () => {
    const s = useSettings()
    s.sfxOn = true
    playSfx('breakthroughOk')
    const n1 = nodeCount
    playSfx('click')
    expect(nodeCount).toBeGreaterThan(n1)
  })

  it('合并窗口足够短(不会吞掉有意再点的一下)', () => {
    for (const id of ALL_IDS) {
      const gap = SFX_MIN_GAP_MS[id]
      expect(gap, id).toBeGreaterThan(0)
      // 最长的窗口 400ms:同一记音 0.4s 内重复一定是误触(手指抖动/双击)
      expect(gap, id).toBeLessThanOrEqual(400)
    }
    // 连点最密的点按:窗口只有 45ms,正常点击节奏(≥150ms)不会被吞
    expect(SFX_MIN_GAP_MS.click).toBeLessThanOrEqual(60)
  })
})
