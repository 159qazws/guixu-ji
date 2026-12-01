import { useSettings } from '@/stores/settings'
import { SFX_VOLS } from '@/core/sfx'

// 雨夜底噪:WebAudio 现场合成的雨声,零音频文件。
//
// 纪律沿用 core/sfx 与 core/bgm 两条红线:
//   ① 开关关着(sfxOn=false)时**彻底不建 AudioContext、不调度任何节点**;
//   ② 上下文懒建,只在用户手势路径(点开雨夜入口)里首次触碰。
// 另加两条属于「长音」的:
//   ③ 进出都走增益包络(0.9s 淡入 / 0.7s 淡出),绝不硬起硬停,防爆音;
//   ④ 雨灯点亮后自动压一档(檐下干了),第二阵时临时抬一档,1.4s 后落回。
//
// 音量压得比 BGM 还低(基准 0.075):雨是背景,不是主角;音效必须能压过它。

/** 基准峰值:低于 BGM 的 0.08~0.11,更低于音效的 0.4 */
export const RAIN_AMB_VOL = 0.075
/** 灯亮后压低到几成 */
export const RAIN_AMB_DUCK = 0.55
/** 第二阵时临时抬到几倍 */
export const RAIN_AMB_GUST = 1.6
export const RAIN_FADE_IN_SEC = 0.9
export const RAIN_FADE_OUT_SEC = 0.7
/** 噪声缓冲长度(秒):够长又不必太长,循环点落在统计上听不出来 */
export const RAIN_LOOP_SEC = 3

let ctx: AudioContext | null = null
let src: AudioBufferSourceNode | null = null
let gain: GainNode | null = null
let loopBuf: AudioBuffer | null = null
let ducked = false
let gusting = false
let running = false
/** 本次开雨使用的音量档系数;opts 显式传入时以传入为准 */
let curFactor: number = SFX_VOLS[1]

function volFactor(): number {
  try {
    const s = useSettings()
    const i = s.sfxVol >= 0 && s.sfxVol < SFX_VOLS.length ? Math.floor(s.sfxVol) : 1
    return SFX_VOLS[i]
  } catch {
    // 没有活跃 pinia(纯模块调用/测试环境):按中档算,不抛
    return SFX_VOLS[1]
  }
}

/** 音开关:没有活跃 pinia 时按「关」处理,绝不擅自出声 */
function soundEnabled(): boolean {
  try {
    return !!useSettings().sfxOn
  } catch {
    return false
  }
}

/** 音量档:把设置的 sfxVol 折算成增益系数(0.35/0.6/1),供调用方显式传入 */
export function rainVolFactor(rawVol: number): number {
  const i = rawVol >= 0 && rawVol < SFX_VOLS.length ? Math.floor(rawVol) : 1
  return SFX_VOLS[i]
}

function targetGain(): number {
  const base = RAIN_AMB_VOL * curFactor
  return base * (gusting ? RAIN_AMB_GUST : 1) * (ducked ? RAIN_AMB_DUCK : 1)
}

function getCtx(): AudioContext | null {
  if (ctx) return ctx
  const g = globalThis as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }
  const AC = g.AudioContext ?? g.webkitAudioContext
  if (!AC) return null
  try {
    ctx = new AC()
  } catch {
    return null
  }
  return ctx
}

function getLoop(c: AudioContext): AudioBuffer | null {
  if (loopBuf) return loopBuf
  try {
    const len = Math.floor(c.sampleRate * RAIN_LOOP_SEC)
    loopBuf = c.createBuffer(1, len, c.sampleRate)
    const data = loopBuf.getChannelData(0)
    // 粉噪声近似:白噪声 + 一阶低通滑窗,听感比纯白噪声更像雨,不像电流声
    let last = 0
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1
      last = last * 0.72 + white * 0.28
      data[i] = last
    }
    return loopBuf
  } catch {
    return null
  }
}

/** 开雨:返回是否真的开起来了(开关关着 / 无 WebAudio 时为 false)。
 *  opts 显式传开关与音量档;不传则读 settings(无 pinia 时按「关」)。 */
export function startRainAmbience(opts?: { enabled?: boolean; volFactor?: number }): boolean {
  const on = opts?.enabled ?? soundEnabled()
  if (!on) return false
  curFactor = opts?.volFactor ?? volFactor()
  if (running && ctx && gain) {
    try {
      gain.gain.cancelScheduledValues(ctx.currentTime)
      gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), ctx.currentTime)
      gain.gain.linearRampToValueAtTime(targetGain(), ctx.currentTime + RAIN_FADE_IN_SEC)
    } catch {
      // 上下文异常:保持现状
    }
    return true
  }
  const c = getCtx()
  if (!c) return false
  const buf = getLoop(c)
  if (!buf) return false
  try {
    if (c.state === 'suspended') void c.resume().catch(() => {})
    gain = c.createGain()
    gain.gain.setValueAtTime(0.0001, c.currentTime)
    const hp = c.createBiquadFilter()
    hp.type = 'highpass'
    hp.frequency.value = 420
    const lp = c.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 5200
    src = c.createBufferSource()
    src.buffer = buf
    src.loop = true
    src.connect(hp)
    hp.connect(lp)
    lp.connect(gain)
    gain.connect(c.destination)
    src.start()
    gain.gain.linearRampToValueAtTime(targetGain(), c.currentTime + RAIN_FADE_IN_SEC)
    running = true
    return true
  } catch {
    running = false
    return false
  }
}

/** 关雨:淡出后停源,不硬切 */
export function stopRainAmbience(): void {
  if (!ctx || !gain || !src) {
    running = false
    return
  }
  const c = ctx
  const s = src
  const g = gain
  running = false
  try {
    g.gain.cancelScheduledValues(c.currentTime)
    g.gain.setValueAtTime(g.gain.value, c.currentTime)
    g.gain.linearRampToValueAtTime(0.0001, c.currentTime + RAIN_FADE_OUT_SEC)
    s.stop(c.currentTime + RAIN_FADE_OUT_SEC + 0.05)
    s.onended = () => {
      try { g.disconnect() } catch { /* 已断开 */ }
    }
  } catch {
    // 上下文已关闭:忽略
  }
  src = null
  gain = null
}

/** 灯亮后压低 / 熄回常态 */
export function setRainDucked(on: boolean): void {
  ducked = on
  reapply()
}

/** 第二阵临时抬高 */
export function setRainGust(on: boolean): void {
  gusting = on
  reapply()
}

function reapply(): void {
  if (!running || !ctx || !gain) return
  try {
    const now = ctx.currentTime
    gain.gain.cancelScheduledValues(now)
    gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), now)
    gain.gain.linearRampToValueAtTime(targetGain(), now + 0.25)
  } catch {
    // 见上
  }
}

/** 是否在播(设置页 / QA 只读用) */
export function rainAmbienceOn(): boolean {
  return running
}

/** 测试复位:清状态、不碰全局上下文 */
export function resetRainAmbienceForTest(): void {
  try { src?.stop() } catch { /* 未启动 */ }
  ctx = null
  src = null
  gain = null
  loopBuf = null
  ducked = false
  gusting = false
  running = false
}
