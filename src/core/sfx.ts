import { useSettings } from '@/stores/settings'

// 合成音效:振荡器 + 噪声,零音频文件。
//
// 三条纪律:
// 1) 开关关着(sfxOn=false)时**彻底不创建 AudioContext、不调度任何节点** ——
//    H5 平台音频是稀缺资源,没人要就一个字节都别花;
// 2) AudioContext 懒初始化,且只在用户手势路径里被首次触碰(点按/突破按钮/事件选项),
//    后台 tick、离线结算绝不发声 —— 所以这里不提供任何「由引擎调用」的入口;
// 3) 每个音 ≤0.6s、音量低(峰值 ≤0.4,再乘全局音量档)、gain 走包络(8ms 起音 + 指数释放),
//    起音和收尾都不许跳变 —— 防爆音。
//
// 与「减少动效」同一套哲学:这是纯表现层,开关只改听感,不碰任何玩法数值。

export type SfxId =
  | 'click'            // 点按:短木鱼/嗒
  | 'breakthroughOk'   // 突破成功:上扬琶音
  | 'breakthroughFail' // 突破失败:低沉闷响
  | 'tribulation'      // 渡劫:噪声雷
  | 'marketDeal'       // 坊市成交:铜钱叮
  | 'eventPick'        // 际遇选择
  | 'exploreEnd'       // 历练收队
  | 'gongfaSwitch'     // 功法切换:一记上扬的清气
  | 'lampPick'         // 荒驿灯火:捧起一盏干灯油(轻亮的一碰)
  | 'lampDry'          // 荒驿灯火:灶边烘一下(短促的一口热气)
  | 'lampLit'          // 荒驿灯火:点灯(暖的两记钟)

/** 单音全长上限(秒) */
export const SFX_MAX_SEC = 0.6
/** 音量档:低/中/高,乘在每个音自己的峰值上(峰值本身已压到 ≤0.4) */
export const SFX_VOLS = [0.35, 0.6, 1] as const
export const SFX_VOL_LABELS = ['低', '中', '高'] as const

/** 参数表:id → 全长(秒)与相对峰值。导出供 spec 钉住「短、低、完整」。 */
export const SFX_DEFS: Record<SfxId, { dur: number; vol: number }> = {
  click:            { dur: 0.10, vol: 0.30 },
  breakthroughOk:   { dur: 0.52, vol: 0.32 },
  breakthroughFail: { dur: 0.50, vol: 0.40 },
  tribulation:      { dur: 0.60, vol: 0.38 },
  marketDeal:       { dur: 0.34, vol: 0.26 },
  eventPick:        { dur: 0.24, vol: 0.24 },
  exploreEnd:       { dur: 0.26, vol: 0.26 },
  gongfaSwitch:     { dur: 0.30, vol: 0.28 },
  lampPick:         { dur: 0.22, vol: 0.26 },
  lampDry:          { dur: 0.34, vol: 0.20 },
  lampLit:          { dur: 0.46, vol: 0.28 }
}

// ---------- 懒初始化的上下文 ----------

let ctx: AudioContext | null = null
let master: GainNode | null = null
let noiseBuf: AudioBuffer | null = null

function volIdx(): number {
  const s = useSettings()
  return s.sfxVol >= 0 && s.sfxVol < SFX_VOLS.length ? Math.floor(s.sfxVol) : 1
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
  master.gain.value = SFX_VOLS[volIdx()]
  master.connect(ctx.destination)
  return ctx
}

/** 白噪声缓冲:渡劫的雷。整段 ctx 只造一份,复用 */
function getNoise(c: AudioContext): AudioBuffer | null {
  if (noiseBuf) return noiseBuf
  try {
    const len = Math.floor(c.sampleRate * SFX_MAX_SEC)
    noiseBuf = c.createBuffer(1, len, c.sampleRate)
    const data = noiseBuf.getChannelData(0)
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1
    return noiseBuf
  } catch {
    return null
  }
}

/** 测试钩子:清掉懒初始化的模块态,让每个用例从白纸开始 */
export function resetSfxForTest(): void {
  ctx = null
  master = null
  noiseBuf = null
  lastAt.clear()
}

// ---------- 同一记音的合并窗口 ----------
//
// 手指连点是常态:一串「嗒嗒嗒」如果每次都真的合成,点十下就是 20 个振荡器 +
// 20 个 gain 同时在跑(单声道还会叠加成爆音)。这里给**同一个 id** 一个最小间隔:
// 窗口内的重复触发直接吞掉,听感上仍是「一下一下」,但节点数砍到一个量级。
//
// 只合并同 id:突破成功的琶音与同帧的点击是两种声音,不该互相挤掉。
// 不同 id 之间的重叠由音量表本身压着(峰值 ≤0.4),不需要全局静音锁。
/** 同一个 id 的最小间隔(毫秒)。导出供 spec 钉住「窗口足够短、不会吞掉正常连击」。 */
export const SFX_MIN_GAP_MS: Record<SfxId, number> = {
  click: 45,            // 连点最密的就是它
  breakthroughOk: 300,  // 一声成,不叠
  breakthroughFail: 300,
  tribulation: 400,
  marketDeal: 120,
  eventPick: 120,
  exploreEnd: 150,
  gongfaSwitch: 150,
  lampPick: 160,
  lampDry: 200,
  lampLit: 400
}
const lastAt = new Map<SfxId, number>()

/** 这记音现在该不该合成(窗口内重复视为「同一下」) */
function shouldPlay(id: SfxId, now: number): boolean {
  const prev = lastAt.get(id)
  if (prev !== undefined && now - prev < SFX_MIN_GAP_MS[id]) return false
  lastAt.set(id, now)
  return true
}

// ---------- 合成原语 ----------

interface BlipOpts {
  type?: OscillatorType
  f0: number
  f1?: number   // 有则做指数滑音
  at?: number   // 相对 t0 的起始偏移(秒)
  dur: number
  vol: number
}

/** 一个带包络的短音:8ms 起音防爆音,指数收到 0.0001 收尾不咔哒 */
function blip(c: AudioContext, out: AudioNode, t0: number, o: BlipOpts): void {
  const at = o.at ?? 0
  const osc = c.createOscillator()
  const gain = c.createGain()
  osc.type = o.type ?? 'sine'
  osc.frequency.setValueAtTime(o.f0, t0 + at)
  if (o.f1) osc.frequency.exponentialRampToValueAtTime(o.f1, t0 + at + o.dur)
  gain.gain.setValueAtTime(0.0001, t0 + at)
  gain.gain.exponentialRampToValueAtTime(o.vol, t0 + at + 0.008)
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + at + o.dur)
  osc.connect(gain)
  gain.connect(out)
  osc.start(t0 + at)
  osc.stop(t0 + at + o.dur + 0.02)
}

/** 渡劫的雷:噪声过低通,鼓包再散;垫一层低频闷哼 */
function thunder(c: AudioContext, out: AudioNode, t0: number, noise: AudioBuffer | null): void {
  if (noise) {
    const src = c.createBufferSource()
    src.buffer = noise
    const filter = c.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(900, t0)
    filter.frequency.exponentialRampToValueAtTime(120, t0 + SFX_DEFS.tribulation.dur)
    const gain = c.createGain()
    gain.gain.setValueAtTime(0.0001, t0)
    gain.gain.exponentialRampToValueAtTime(SFX_DEFS.tribulation.vol, t0 + 0.05)
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + SFX_DEFS.tribulation.dur)
    src.connect(filter)
    filter.connect(gain)
    gain.connect(out)
    src.start(t0)
    src.stop(t0 + SFX_DEFS.tribulation.dur + 0.02)
  }
  blip(c, out, t0, { type: 'sine', f0: 70, f1: 42, dur: 0.5, vol: 0.22 })
}

/** 一口热气:噪声过带一点低通的滤波,鼓一下就散(灶边的「呼」) */
function hiss(c: AudioContext, out: AudioNode, t0: number, dur: number, vol: number, noise: AudioBuffer | null): void {
  if (!noise) return
  const src = c.createBufferSource()
  src.buffer = noise
  const filter = c.createBiquadFilter()
  filter.type = 'bandpass'
  filter.frequency.setValueAtTime(1100, t0)
  filter.frequency.exponentialRampToValueAtTime(520, t0 + dur)
  filter.Q.value = 0.7
  const gain = c.createGain()
  gain.gain.setValueAtTime(0.0001, t0)
  gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.06)
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
  src.connect(filter)
  filter.connect(gain)
  gain.connect(out)
  src.start(t0)
  src.stop(t0 + dur + 0.02)
}

// ---------- 播放入口(唯一) ----------

/**
 * 播一个音。只在**用户手势路径**里调用(点按处理器、突破按钮、事件选项、坊市购买);
 * 开关关着时一行都不执行 —— 不建上下文、不造节点。
 */
export function playSfx(id: SfxId): void {
  const settings = useSettings()
  if (!settings.sfxOn) return
  if (!shouldPlay(id, Date.now())) return
  const c = getCtx()
  if (!c || !master) return
  // 手势路径里 resume 才会被放行;挂起态兜底续一下(失败也无妨,本就尽力而为)
  if (c.state === 'suspended') void c.resume().catch(() => {})
  master.gain.value = SFX_VOLS[volIdx()]
  const def = SFX_DEFS[id]
  const t0 = c.currentTime + 0.01
  try {
    switch (id) {
      case 'click':
        // 木鱼:一记短促的芯 + 一点高频嗒
        blip(c, master, t0, { type: 'triangle', f0: 950, dur: 0.055, vol: def.vol })
        blip(c, master, t0, { type: 'sine', f0: 1900, dur: 0.03, vol: def.vol * 0.4 })
        break
      case 'breakthroughOk':
        // 上扬琶音:C5 → E5 → G5 → C6
        blip(c, master, t0, { type: 'sine', f0: 523.25, dur: 0.16, vol: def.vol })
        blip(c, master, t0, { type: 'sine', f0: 659.25, at: 0.11, dur: 0.16, vol: def.vol })
        blip(c, master, t0, { type: 'sine', f0: 783.99, at: 0.22, dur: 0.16, vol: def.vol })
        blip(c, master, t0, { type: 'sine', f0: 1046.5, at: 0.33, dur: 0.18, vol: def.vol * 1.1 })
        break
      case 'breakthroughFail':
        // 低沉闷响:从 130Hz 滑落,半分认输的份量
        blip(c, master, t0, { type: 'sine', f0: 130, f1: 48, dur: 0.45, vol: def.vol })
        blip(c, master, t0, { type: 'triangle', f0: 65, dur: 0.12, vol: def.vol * 0.5 })
        break
      case 'tribulation':
        thunder(c, master, t0, getNoise(c))
        break
      case 'marketDeal':
        // 铜钱叮:两枚高音错半拍,清脆即收
        blip(c, master, t0, { type: 'triangle', f0: 2093, dur: 0.18, vol: def.vol })
        blip(c, master, t0, { type: 'triangle', f0: 3136, at: 0.07, dur: 0.24, vol: def.vol * 0.6 })
        break
      case 'eventPick':
        blip(c, master, t0, { type: 'triangle', f0: 660, dur: 0.09, vol: def.vol })
        blip(c, master, t0, { type: 'triangle', f0: 880, at: 0.09, dur: 0.13, vol: def.vol })
        break
      case 'exploreEnd':
        // 收队:两记下行的木梆,「到家了」的口气
        blip(c, master, t0, { type: 'triangle', f0: 620, dur: 0.07, vol: def.vol })
        blip(c, master, t0, { type: 'triangle', f0: 440, at: 0.1, dur: 0.12, vol: def.vol })
        break
      case 'gongfaSwitch':
        // 换功法:一记上扬的清气 —— 从低到高滑一下,再补一记亮音
        blip(c, master, t0, { type: 'sine', f0: 520, f1: 880, dur: 0.22, vol: def.vol })
        blip(c, master, t0, { type: 'triangle', f0: 1320, at: 0.10, dur: 0.16, vol: def.vol * 0.6 })
        break
      case 'lampPick':
        // 捧起一盏干灯油:瓷芯轻碰一下,尾音短
        blip(c, master, t0, { type: 'triangle', f0: 1180, dur: 0.06, vol: def.vol })
        blip(c, master, t0, { type: 'sine', f0: 700, at: 0.05, dur: 0.15, vol: def.vol * 0.6 })
        break
      case 'lampDry':
        // 灶边烘一下:一口热气 + 一点低落的暖声
        hiss(c, master, t0, 0.26, def.vol, getNoise(c))
        blip(c, master, t0, { type: 'sine', f0: 220, f1: 150, dur: 0.28, vol: def.vol * 0.5 })
        break
      case 'lampLit':
        // 点灯:A4 → E5,两记温吞的钟,不催人
        blip(c, master, t0, { type: 'sine', f0: 440, dur: 0.22, vol: def.vol })
        blip(c, master, t0, { type: 'sine', f0: 659.25, at: 0.14, dur: 0.28, vol: def.vol * 0.85 })
        break
    }
  } catch {
    // 音频设备出任何幺蛾子都不该影响玩法 —— 静默收场
  }
}
