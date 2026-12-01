import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { useSettings } from '@/stores/settings'
import {
  RAIN_AMB_DUCK,
  RAIN_AMB_GUST,
  RAIN_AMB_VOL,
  RAIN_FADE_IN_SEC,
  RAIN_FADE_OUT_SEC,
  RAIN_LOOP_SEC,
  rainAmbienceOn,
  resetRainAmbienceForTest,
  setRainDucked,
  setRainGust,
  startRainAmbience,
  stopRainAmbience
} from './rainAmbience'

/**
 * 雨夜底噪的红线,用最简 AudioContext mock 钉住:
 * 1) 开关关着时**彻底不建上下文**(与 sfx/bgm 同一条红线);
 * 2) 开起来后是循环源 + 两条滤波 + 增益,进出都走包络(不硬起硬停);
 * 3) 灯亮压低、第二阵抬高,都只改增益,不重建节点;
 * 4) 基准音量压得很低,底噪不许盖过音效。
 */

let constructed = 0
let starts = 0
let stops = 0
const ramps: Array<{ at: number; v: number }> = []
let fakeTime = 50

class FakeParam {
  value = 0
  setValueAtTime(v: number) { this.value = v }
  linearRampToValueAtTime(v: number, at: number) { this.value = v; ramps.push({ at, v }) }
  cancelScheduledValues() {}
}

class FakeNode {
  gain = new FakeParam()
  frequency = new FakeParam()
  Q = new FakeParam()
  type = 'sine'
  buffer: unknown = null
  loop = false
  onended: (() => void) | null = null
  connect() {}
  disconnect() {}
  start() { starts++ }
  stop() { stops++ }
}

class FakeAudioContext {
  state: 'running' | 'suspended' = 'running'
  get currentTime() { return fakeTime }
  destination = new FakeNode()
  constructor() { constructed++ }
  resume() { this.state = 'running'; return Promise.resolve() }
  createGain() { return new FakeNode() }
  createBiquadFilter() { return new FakeNode() }
  createBufferSource() { return new FakeNode() }
  createBuffer(_ch: number, len: number) {
    return { getChannelData: () => new Float32Array(len) }
  }
}

const g = globalThis as Record<string, unknown>
const hadAC = 'AudioContext' in g
const prevAC = g.AudioContext

beforeEach(() => {
  resetRainAmbienceForTest()
  constructed = 0
  starts = 0
  stops = 0
  ramps.length = 0
  fakeTime = 50
  freshStores()
  g.AudioContext = FakeAudioContext
})

afterEach(() => {
  resetRainAmbienceForTest()
  if (hadAC) g.AudioContext = prevAC
  else delete g.AudioContext
})

describe('雨夜底噪', () => {
  it('参数克制：基准音量远低于音效，淡入淡出都留时间', () => {
    expect(RAIN_AMB_VOL).toBeGreaterThan(0)
    expect(RAIN_AMB_VOL).toBeLessThanOrEqual(0.08)
    expect(RAIN_AMB_DUCK).toBeGreaterThan(0.3)
    expect(RAIN_AMB_DUCK).toBeLessThanOrEqual(0.7)
    expect(RAIN_AMB_GUST).toBeGreaterThan(1)
    expect(RAIN_FADE_IN_SEC).toBeGreaterThanOrEqual(0.5)
    expect(RAIN_FADE_OUT_SEC).toBeGreaterThanOrEqual(0.5)
    expect(RAIN_LOOP_SEC).toBeGreaterThanOrEqual(2)
  })

  it('音开关关着时一个上下文都不建', () => {
    const s = useSettings()
    s.sfxOn = false
    expect(startRainAmbience()).toBe(false)
    expect(constructed).toBe(0)
    expect(rainAmbienceOn()).toBe(false)
  })

  it('开着就起一层循环雨，淡入到基准音量', () => {
    const s = useSettings()
    s.sfxOn = true
    expect(startRainAmbience()).toBe(true)
    expect(constructed).toBe(1)
    expect(starts).toBe(1)
    expect(rainAmbienceOn()).toBe(true)
    expect(ramps.at(-1)?.v).toBeCloseTo(RAIN_AMB_VOL * 0.6, 5)
    expect(ramps.at(-1)?.at).toBeCloseTo(50 + RAIN_FADE_IN_SEC, 5)

    // 重复调用不叠第二层
    expect(startRainAmbience()).toBe(true)
    expect(starts).toBe(1)
  })

  it('灯亮压一档、第二阵抬一档，来回都只改增益', () => {
    useSettings().sfxOn = true
    startRainAmbience()
    const base = ramps.at(-1)?.v ?? 0

    setRainDucked(true)
    expect(ramps.at(-1)?.v).toBeCloseTo(base * RAIN_AMB_DUCK, 5)
    setRainGust(true)
    expect(ramps.at(-1)?.v).toBeCloseTo(base * RAIN_AMB_DUCK * RAIN_AMB_GUST, 5)
    setRainGust(false)
    expect(ramps.at(-1)?.v).toBeCloseTo(base * RAIN_AMB_DUCK, 5)
    setRainDucked(false)
    expect(ramps.at(-1)?.v).toBeCloseTo(base, 5)
    expect(starts).toBe(1)
  })

  it('关掉先淡出再停源，状态归零', () => {
    useSettings().sfxOn = true
    startRainAmbience()
    ramps.length = 0
    fakeTime = 70
    stopRainAmbience()
    expect(rainAmbienceOn()).toBe(false)
    expect(ramps.at(-1)?.v).toBeCloseTo(0.0001, 5)
    expect(ramps.at(-1)?.at).toBeCloseTo(70 + RAIN_FADE_OUT_SEC, 5)
    expect(stops).toBeGreaterThanOrEqual(1)
  })

  it('显式传开关与音量档优先于 settings（组件自己读设置，避免无 pinia 时抛错）', () => {
    useSettings().sfxOn = false
    expect(startRainAmbience({ enabled: true, volFactor: 1 })).toBe(true)
    expect(constructed).toBe(1)
    expect(ramps.at(-1)?.v).toBeCloseTo(RAIN_AMB_VOL, 5)

    stopRainAmbience()
    constructed = 0
    expect(startRainAmbience({ enabled: false, volFactor: 1 })).toBe(false)
    expect(constructed).toBe(0)
  })

  it('没有 WebAudio 时不报错，返回 false', () => {
    useSettings().sfxOn = true
    delete g.AudioContext
    expect(startRainAmbience()).toBe(false)
    expect(rainAmbienceOn()).toBe(false)
  })
})
