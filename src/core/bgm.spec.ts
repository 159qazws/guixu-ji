import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { useSettings } from '@/stores/settings'
import {
  BGM_DEFS, BGM_TRACKS, BGM_VOLS, BGM_VOL_LABELS,
  currentBgm, resetBgmForTest, sceneForRoute, setBgm, stopBgm,
  type BgmScene
} from './bgm'

/**
 * 合成 BGM 的红线,用最简 AudioContext mock 钉住:
 * 1) 开关关着时**彻底不建上下文、不调度节点**(与 sfx 同一条红线);
 * 2) 上下文懒建且复用,切曲不重建;
 * 3) 同曲重复调用幂等(不叠第二层循环);
 * 4) 参数表短、轻、齐:四首小节 4~12s、基准峰值 ≤0.12(必须压过不了音效)。
 */

let nodeCount = 0
let constructed = 0
let resumeCalls = 0
let fakeState: 'running' | 'suspended'
let fakeTime = 100

class FakeParam {
  value = 0
  setValueAtTime(v: number) { this.value = v }
  linearRampToValueAtTime(v: number) { this.value = v }
  exponentialRampToValueAtTime(v: number) { this.value = v }
}

class FakeNode {
  gain = new FakeParam()
  frequency = new FakeParam()
  Q = new FakeParam()
  type = 'sine'
  buffer: unknown = null
  loop = false
  connect() {}
  start() { nodeCount++ }
  stop() {}
}

class FakeAudioContext {
  get state() { return fakeState }
  get currentTime() { return fakeTime }
  destination = new FakeNode()
  constructor() { constructed++ }
  resume() { resumeCalls++; return Promise.resolve() }
  createGain() { return new FakeNode() }
  createOscillator() { nodeCount++; return new FakeNode() }
  createBufferSource() { nodeCount++; return new FakeNode() }
  createBiquadFilter() { return new FakeNode() }
  createBuffer(_ch: number, len: number) {
    return { getChannelData: () => new Float32Array(len) }
  }
}

const g = globalThis as Record<string, unknown>
const hadAC = 'AudioContext' in g
const prevAC = g.AudioContext

const ALL_SCENES: BgmScene[] = ['renjian', 'xianjie', 'guixu', 'boss']

beforeEach(() => {
  vi.useFakeTimers()
  resetBgmForTest()
  nodeCount = 0
  constructed = 0
  resumeCalls = 0
  fakeState = 'running'
  fakeTime = 100
  freshStores()
  g.AudioContext = FakeAudioContext
})

afterEach(() => {
  resetBgmForTest()
  vi.useRealTimers()
  if (hadAC) g.AudioContext = prevAC
  else delete g.AudioContext
})

describe('BGM 参数表', () => {
  it('四首曲子齐全,id 唯一,label 与 desc 都不空', () => {
    expect(BGM_TRACKS.map((t) => t.id).sort()).toEqual([...ALL_SCENES].sort())
    expect(new Set(BGM_TRACKS.map((t) => t.label)).size).toBe(4)
    for (const t of BGM_TRACKS) {
      expect(t.label.length).toBeGreaterThan(0)
      expect(t.desc.length).toBeGreaterThan(0)
    }
  })

  it('每首小节 4~12 秒,基准峰值 ≤0.12(底噪不许盖过音效)', () => {
    for (const s of ALL_SCENES) {
      const d = BGM_DEFS[s]
      expect(d.barSec, s).toBeGreaterThanOrEqual(4)
      expect(d.barSec, s).toBeLessThanOrEqual(12)
      expect(d.vol, s).toBeGreaterThan(0)
      expect(d.vol, s).toBeLessThanOrEqual(0.12)
    }
  })

  it('音量档三档,单调递增且都在 (0,1] 内', () => {
    expect(BGM_VOLS.length).toBe(BGM_VOL_LABELS.length)
    for (let i = 1; i < BGM_VOLS.length; i++) expect(BGM_VOLS[i]).toBeGreaterThan(BGM_VOLS[i - 1])
    for (const v of BGM_VOLS) {
      expect(v).toBeGreaterThan(0)
      expect(v).toBeLessThanOrEqual(1)
    }
  })
})

describe('场景映射', () => {
  it('战斗页是斗法曲,其余按境界分人间 / 仙界 / 归墟', () => {
    expect(sceneForRoute('combat', 0)).toBe('boss')
    expect(sceneForRoute('home', 0)).toBe('renjian')
    expect(sceneForRoute('home', 8)).toBe('renjian')
    expect(sceneForRoute('home', 9)).toBe('xianjie')
    expect(sceneForRoute('home', 10)).toBe('xianjie')
    expect(sceneForRoute('home', 11)).toBe('guixu')
  })

  it('脏输入不抛,一律回落到人间', () => {
    expect(sceneForRoute(undefined, Number.NaN)).toBe('renjian')
    expect(sceneForRoute(null, -5)).toBe('renjian')
  })
})

describe('开关门槛:关着时一个节点都不碰', () => {
  it('bgmOn=false(默认)时切任何曲都不建上下文、不调度', () => {
    const s = useSettings()
    expect(s.bgmOn).toBe(false)
    for (const sc of ALL_SCENES) setBgm(sc)
    expect(constructed).toBe(0)
    expect(nodeCount).toBe(0)
    expect(currentBgm()).toBeNull()
  })

  it('bgmOn=true 才懒建上下文,切曲复用同一份', () => {
    const s = useSettings()
    s.bgmOn = true
    setBgm('renjian')
    expect(constructed).toBe(1)
    expect(nodeCount).toBeGreaterThan(0)
    setBgm('boss')
    setBgm('guixu')
    expect(constructed).toBe(1)
  })

  it('挂起态会尝试 resume', () => {
    const s = useSettings()
    s.bgmOn = true
    fakeState = 'suspended'
    setBgm('xianjie')
    expect(resumeCalls).toBeGreaterThan(0)
  })
})

describe('循环调度', () => {
  it('同曲重复调用是幂等的:不重建上下文、不叠第二层', () => {
    const s = useSettings()
    s.bgmOn = true
    setBgm('renjian')
    const after = nodeCount
    setBgm('renjian')
    setBgm('renjian')
    expect(constructed).toBe(1)
    expect(nodeCount).toBe(after)
    expect(currentBgm()).toBe('renjian')
  })

  it('时间往前推进,会补排下一小节(曲子在循环)', () => {
    const s = useSettings()
    s.bgmOn = true
    setBgm('boss')
    const first = nodeCount
    fakeTime += 5 // boss 小节 4 秒,已越过下一小节
    vi.advanceTimersByTime(500)
    expect(nodeCount).toBeGreaterThan(first)
  })

  it('stopBgm 之后不再补排任何节点', () => {
    const s = useSettings()
    s.bgmOn = true
    setBgm('renjian')
    stopBgm()
    const stopped = nodeCount
    fakeTime += 60
    vi.advanceTimersByTime(2000)
    expect(nodeCount).toBe(stopped)
    expect(currentBgm()).toBeNull()
  })

  it('播放中关掉开关:再切曲无效(关即是停)', () => {
    const s = useSettings()
    s.bgmOn = true
    setBgm('renjian')
    s.bgmOn = false
    setBgm('boss')
    expect(currentBgm()).toBeNull()
  })
})
