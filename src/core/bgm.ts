import { useSettings } from '@/stores/settings'

// 合成 BGM:WebAudio 现场生成,零音频文件。
//
// 为什么一行采样都不引:单文件 H5 产物已 9.5 MB(183 张 AI 图全内联),
// 一首 3 分钟 mp3 压到 64kbps 也有 1.4 MB,base64 再涨 33% —— 四首就是整个包的 60%。
// 合成只花几十 KB 代码,且天然可无限循环、无版权问题。
//
// 与 core/sfx 同一套纪律(两条红线原样继承):
//   ① 开关关着(bgmOn=false)时**彻底不建 AudioContext、不调度任何节点**;
//   ② 上下文懒建,只在用户手势路径里首次触碰。
// 另加一条属于长音的:
//   ③ 调度走「提前量 + 定时补排」(lookahead),不在 setTimeout 里直接发声 ——
//      定时器精度只有毫秒级,直接发声音符会抖;提前 1.2 秒把下一小节排进音频时钟才稳。
//
// 音量刻意压得很低(基准 0.09,再乘音量档):BGM 是底噪,不是主角,
// 音效(sfx 峰值 ≤0.4)必须能压过它。四首曲子都没有明显旋律,只有「气息」——
// 放置游戏要挂很久,有旋律的循环 20 分钟就烦。

export type BgmScene =
  | 'renjian'   // 人间:五声音阶 + 木鱼脉冲
  | 'xianjie'   // 仙界:泛音长音 + 稀疏铃
  | 'guixu'     // 归墟:低频嗡鸣 + 水声噪声
  | 'boss'      // 斗法:鼓点 + 半音紧张音

export const BGM_TRACKS: Array<{ id: BgmScene; label: string; desc: string }> = [
  { id: 'renjian', label: '人间', desc: '五声音阶与木鱼,像清晨山门外的呼吸' },
  { id: 'xianjie', label: '仙界', desc: '泛音长音与稀疏铃,高而空' },
  { id: 'guixu', label: '归墟', desc: '低频嗡鸣与水声,不见底' },
  { id: 'boss', label: '斗法', desc: '鼓点与半音,紧而不乱' }
]

/** 音量档(乘在基准 0.09 上):低/中/高。与 SFX_VOLS 同形,便于设置页并排显示 */
export const BGM_VOLS = [0.4, 0.7, 1] as const
export const BGM_VOL_LABELS = ['低', '中', '高'] as const

/** 每首曲的参数:小节长度(秒)与基准峰值。导出供 spec 钉住「都短、都轻」 */
export const BGM_DEFS: Record<BgmScene, { barSec: number; vol: number }> = {
  renjian: { barSec: 8, vol: 0.09 },
  xianjie: { barSec: 10, vol: 0.085 },
  guixu: { barSec: 12, vol: 0.08 },
  boss: { barSec: 4, vol: 0.11 }
}

/** 提前排期窗口:每次补排到「现在 + 1.2 秒」为止 */
const LOOKAHEAD_SEC = 1.2
/** 定时器间隔:250ms 一次,比最小小节(4s)细得多 */
const TICK_MS = 250

let ctx: AudioContext | null = null
let master: GainNode | null = null
let noiseBuf: AudioBuffer | null = null
let timer: ReturnType<typeof setInterval> | null = null
/** 当前曲目(null = 未播放) */
let scene: BgmScene | null = null
/** 下一小节应排到的音频时钟时刻 */
let nextBarAt = 0

function volIdx(): number {
  const s = useSettings()
  return s.bgmVol >= 0 && s.bgmVol < BGM_VOLS.length ? Math.floor(s.bgmVol) : 1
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
  master = ctx.createGain()
  master.gain.value = masterGain()
  master.connect(ctx.destination)
  return ctx
}

function masterGain(): number {
  const base = scene ? BGM_DEFS[scene].vol : 0.09
  return base * BGM_VOLS[volIdx()]
}

/** 噪声缓冲:归墟的水声。整段 ctx 只造一份,复用 */
function getNoise(c: AudioContext): AudioBuffer | null {
  if (noiseBuf) return noiseBuf
  try {
    const len = Math.floor(c.sampleRate * 2)
    noiseBuf = c.createBuffer(1, len, c.sampleRate)
    const data = noiseBuf.getChannelData(0)
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1
    return noiseBuf
  } catch {
    return null
  }
}

/** 测试钩子:清掉模块态(定时器也一并清,免得跨用例互相干扰) */
export function resetBgmForTest(): void {
  if (timer) clearInterval(timer)
  timer = null
  ctx = null
  master = null
  noiseBuf = null
  scene = null
  nextBarAt = 0
}

// ---------- 合成原语 ----------

interface ToneOpts {
  type?: OscillatorType
  f0: number
  f1?: number
  at?: number
  dur: number
  vol: number
  /** 起音时长(秒):长音用 0.6~1.5 淡入,别把底噪切出棱角 */
  attack?: number
}

/** 一个带包络的长音/短音:淡入 + 指数收尾,首尾都不许跳变 */
function tone(c: AudioContext, out: AudioNode, t0: number, o: ToneOpts): void {
  const at = o.at ?? 0
  const attack = Math.min(o.attack ?? 0.02, o.dur * 0.5)
  const osc = c.createOscillator()
  const gain = c.createGain()
  osc.type = o.type ?? 'sine'
  osc.frequency.setValueAtTime(o.f0, t0 + at)
  if (o.f1) osc.frequency.exponentialRampToValueAtTime(o.f1, t0 + at + o.dur)
  gain.gain.setValueAtTime(0.0001, t0 + at)
  gain.gain.exponentialRampToValueAtTime(o.vol, t0 + at + attack)
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + at + o.dur)
  osc.connect(gain)
  gain.connect(out)
  osc.start(t0 + at)
  osc.stop(t0 + at + o.dur + 0.05)
}

/** 一记木鱼:短促三角波 + 一点高频皮 */
function woodblock(c: AudioContext, out: AudioNode, t0: number, vol: number): void {
  tone(c, out, t0, { type: 'triangle', f0: 880, dur: 0.07, vol, attack: 0.004 })
  tone(c, out, t0, { type: 'sine', f0: 1760, dur: 0.04, vol: vol * 0.35, attack: 0.003 })
}

/** 低通噪声垫:归墟的水、斗法的底噪 */
function noiseBed(c: AudioContext, out: AudioNode, t0: number, dur: number, vol: number, cutoff: number): void {
  const buf = getNoise(c)
  if (!buf) return
  const src = c.createBufferSource()
  src.buffer = buf
  src.loop = true
  const filter = c.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.setValueAtTime(cutoff, t0)
  const gain = c.createGain()
  gain.gain.setValueAtTime(0.0001, t0)
  gain.gain.exponentialRampToValueAtTime(vol, t0 + 1.2)
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
  src.connect(filter)
  filter.connect(gain)
  gain.connect(out)
  src.start(t0)
  src.stop(t0 + dur + 0.05)
}

// ---------- 四首曲子的小节 ----------
//
// 每首只写「一小节」,循环由调度器负责。写法刻意避开旋律:
// 用长音、脉冲、留白表达「场所」,而不是写一段会听腻的调子。

const PENTATONIC = [293.66, 329.63, 392, 440, 493.88] as const // D 宫五声

function barOf(s: BgmScene, c: AudioContext, out: AudioNode, t0: number): number {
  const v = BGM_DEFS[s].vol
  const sec = BGM_DEFS[s].barSec

  switch (s) {
    case 'renjian': {
      // 木鱼:每 2 秒一记,像有人在不远处做早课
      for (let i = 0; i < 4; i++) woodblock(c, out, t0 + i * 2, v * 0.5)
      // 笛音:两段,各挑一个五声音级,长起长收
      tone(c, out, t0 + 0.5, { f0: PENTATONIC[2], dur: 2.6, vol: v * 0.55, attack: 0.8 })
      tone(c, out, t0 + 4.2, { f0: PENTATONIC[4], dur: 2.2, vol: v * 0.45, attack: 0.7 })
      break
    }
    case 'xianjie': {
      // 泛音长音:根音 + 五度,缓慢起落,盖满整小节
      tone(c, out, t0, { f0: 220, dur: 9.4, vol: v * 0.5, attack: 2.4 })
      tone(c, out, t0 + 0.3, { f0: 330, dur: 9, vol: v * 0.32, attack: 2.8 })
      tone(c, out, t0 + 0.6, { f0: 440, dur: 8, vol: v * 0.16, attack: 3 })
      // 铃:两记,极轻,间隔拉开
      tone(c, out, t0 + 3.2, { f0: 2640, dur: 0.9, vol: v * 0.22, attack: 0.01 })
      tone(c, out, t0 + 7.4, { f0: 3136, dur: 0.8, vol: v * 0.16, attack: 0.01 })
      break
    }
    case 'guixu': {
      // 低频嗡鸣:55 与 82.5 差一个五度,缓慢起伏
      tone(c, out, t0, { f0: 55, dur: 11.4, vol: v * 0.85, attack: 2.5 })
      tone(c, out, t0 + 0.8, { f0: 82.5, dur: 10, vol: v * 0.4, attack: 3 })
      // 水声:低通噪声垫,几乎听不出是噪声
      noiseBed(c, out, t0, 11.4, v * 0.35, 260)
      break
    }
    case 'boss': {
      // 鼓:每半秒一记,弱拍更轻
      for (let i = 0; i < 8; i++) {
        const strong = i % 2 === 0
        tone(c, out, t0 + i * 0.5, {
          type: 'sine', f0: strong ? 110 : 92, f1: 45,
          dur: strong ? 0.22 : 0.14, vol: v * (strong ? 0.9 : 0.45), attack: 0.004
        })
      }
      // 半音紧张音:三全音长音,压在鼓点下面
      tone(c, out, t0, { f0: 466, dur: 3.8, vol: v * 0.18, attack: 0.9 })
      tone(c, out, t0 + 0.1, { f0: 659, dur: 3.6, vol: v * 0.1, attack: 1.1 })
      break
    }
  }
  return sec
}

// ---------- 调度 ----------

function tick(): void {
  const c = ctx
  if (!c || !master || !scene) return
  const now = c.currentTime
  // 排到「现在 + 1.2s」为止;若落后太多(后台标签页被节流),直接跳过并重新对齐,
  // 不在一个 tick 里补排几十小节 —— 一次性堆几百个节点会卡住主线程。
  if (nextBarAt < now - 0.5) nextBarAt = now + 0.05
  let guard = 0
  while (nextBarAt < now + LOOKAHEAD_SEC && guard++ < 4) {
    const barSec = BGM_DEFS[scene].barSec
    try {
      barOf(scene, c, master, nextBarAt)
    } catch {
      // 单个节点出错不该让整首曲停摆
    }
    nextBarAt += barSec
  }
}

/**
 * 切曲。同曲重复调用是幂等的(不会重启、不会叠第二层)。
 * scene=null 等同于 stopBgm。开关关着时直接返回 —— 连上下文都不建。
 */
export function setBgm(next: BgmScene | null): void {
  const settings = useSettings()
  if (!settings.bgmOn || !next) {
    stopBgm()
    return
  }
  if (scene === next && timer) return
  const c = getCtx()
  if (!c || !master) return
  if (c.state === 'suspended') void c.resume().catch(() => {})
  scene = next
  master.gain.value = masterGain()
  nextBarAt = c.currentTime + 0.05
  if (!timer) timer = setInterval(tick, TICK_MS)
  tick()
}

/** 停曲:清定时器、断开增益(已排进音频时钟的尾巴会自然收掉) */
export function stopBgm(): void {
  if (timer) {
    clearInterval(timer)
    timer = null
  }
  scene = null
  nextBarAt = 0
  if (master && ctx) {
    try {
      master.gain.setValueAtTime(0.0001, ctx.currentTime)
    } catch {
      // 上下文已关闭:忽略
    }
  }
}

/** 音量档变化时调用(设置页拖动后);不重建节点,只改增益 */
export function applyBgmVolume(): void {
  if (!master) return
  try {
    master.gain.value = masterGain()
  } catch {
    // 见上
  }
}

/** 只读状态:当前曲目与是否在播(设置页显示用) */
export function currentBgm(): BgmScene | null {
  return scene
}

/**
 * 场景 → 曲目(全站唯一口径,App 与设置页共用,免得两处各判一套)。
 *
 * 判据只有两个:在不在战斗页、境界到没到仙域。
 * 大罗(major 11)之后是「归墟」,与世界观一致:那一段本来就是往混沌里走。
 */
export function sceneForRoute(routeName: string | undefined | null, major: number): BgmScene {
  if (routeName === 'combat') return 'boss'
  const m = Number.isFinite(major) ? major : 0
  if (m >= 11) return 'guixu'
  if (m >= 9) return 'xianjie'
  return 'renjian'
}

/** 手势解锁:浏览器只允许在用户手势的调用栈里 resume,故由外壳在 pointerdown 时调 */
export function resumeBgm(): void {
  if (!ctx) return
  if (ctx.state === 'suspended') void ctx.resume().catch(() => {})
}
