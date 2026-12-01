/**
 * 动画治理层(全站唯一入口)。
 *
 * 为什么要有这一层:
 *   1. 高频节点会互相踩踏 —— 战斗每 90ms 一步、连点按钮、快速切页签。
 *      同一条通道同时只允许一个动画在跑,高优先级可抢占,同级按冷却合并。
 *   2. 低端设备要自动降档 —— 只动 opacity/transform 的短动画保留,
 *      位移大的、屏震这类整屏重绘的动效直接关掉。
 *   3. 时长必须有上下界 —— 0.2~1.5s,既看得见又不拖住操作。
 *
 * 这里不碰 Vue,也不碰具体 DOM:组件只问「这一下能不能播」,
 * 播法交给 CSS 类(见 style.css 的 anim-* 段)。
 */

export type AnimTier = 'full' | 'lite' | 'off'
export type AnimPriority = 'ambient' | 'transition' | 'feedback' | 'critical'

/** 优先级只比大小,不做队列:低优先级的请求在高压时直接让位,不排队补播 */
export const ANIM_PRIORITY: Record<AnimPriority, number> = {
  ambient: 0,
  transition: 1,
  feedback: 2,
  critical: 3
}

/** 时长常量(ms)。所有值都落在 200~1500 的窗口内。 */
export const ANIM_MS = {
  fast: 220,
  base: 360,
  scene: 340,
  hit: 220,
  impact: 320,
  gain: 320,
  slow: 700
} as const

export const ANIM_MIN_MS = 200
export const ANIM_MAX_MS = 1500

export function clampAnimMs(ms: number): number {
  if (!Number.isFinite(ms)) return ANIM_MS.base
  return Math.min(ANIM_MAX_MS, Math.max(ANIM_MIN_MS, ms))
}

export interface AnimRequest {
  priority?: AnimPriority
  /** 这次动画占位多久;决定同通道下一次何时可以再播 */
  duration?: number
  /** 同通道最短重播间隔,用来压住连点/连击 */
  cooldown?: number
}

export interface AnimTicket {
  channel: string
  priority: AnimPriority
  startedAt: number
  endsAt: number
}

/**
 * 同通道单占位器。
 *
 * - 高优先级抢占低优先级(如破境反馈压过普通切页)。
 * - 同级/低级的重复请求按 cooldown 合并,不叠加。
 * - 过期自动清理,不需要谁去「收尾」。
 */
export class AnimGovernor {
  private active = new Map<string, AnimTicket>()
  private lastStart = new Map<string, number>()
  private readonly clock: () => number

  constructor(clock: () => number = () => Date.now()) {
    this.clock = clock
  }

  private prune(now: number): void {
    for (const [channel, ticket] of this.active) {
      if (ticket.endsAt <= now) this.active.delete(channel)
    }
  }

  request(channel: string, req: AnimRequest = {}): boolean {
    const now = this.clock()
    this.prune(now)

    const duration = clampAnimMs(req.duration ?? ANIM_MS.base)
    const priority = req.priority ?? 'feedback'
    const cooldown = Math.max(0, req.cooldown ?? 0)

    const running = this.active.get(channel)
    if (running) {
      const runningRank = ANIM_PRIORITY[running.priority]
      const rank = ANIM_PRIORITY[priority]
      // 更低优先级直接让位;同级按冷却合并;更高优先级可立即抢占(如重击压过普通受击)
      if (runningRank > rank) return false
      if (runningRank === rank && now - running.startedAt < Math.max(cooldown, 60)) return false
    }

    const sinceLast = now - (this.lastStart.get(channel) ?? -Infinity)
    if (sinceLast < cooldown) return false

    this.active.set(channel, { channel, priority, startedAt: now, endsAt: now + duration })
    this.lastStart.set(channel, now)
    return true
  }

  isActive(channel: string): boolean {
    this.prune(this.clock())
    return this.active.has(channel)
  }

  remaining(channel: string): number {
    const now = this.clock()
    this.prune(now)
    const ticket = this.active.get(channel)
    return ticket ? Math.max(0, ticket.endsAt - now) : 0
  }

  release(channel: string): void {
    this.active.delete(channel)
  }

  /** 切后台/换root时清空;避免回来后拿一份过期占位当「还在播」 */
  reset(): void {
    this.active.clear()
    this.lastStart.clear()
  }

  get size(): number {
    this.prune(this.clock())
    return this.active.size
  }
}

export const animGovernor = new AnimGovernor()

export interface AnimEnv {
  reducedMotion?: boolean
  cores?: number
  memoryGb?: number
  saveData?: boolean
}

/**
 * 档位判定:
 *   off  —— 系统要求减少动效(或游戏内开关),CSS 侧还会再兜一层
 *   lite —— 省流模式 / 内存 ≤4GB / 双核以下;保留淡入与短位移,关掉屏震和大位移
 *   full —— 其余设备
 */
export function resolveAnimTier(env: AnimEnv = {}): AnimTier {
  if (env.reducedMotion) return 'off'
  if (env.saveData) return 'lite'
  if (env.memoryGb !== undefined && env.memoryGb <= 4) return 'lite'
  if (env.cores !== undefined && env.cores <= 2) return 'lite'
  return 'full'
}

interface NavigatorWithMemory extends Navigator {
  deviceMemory?: number
  connection?: { saveData?: boolean }
}

export function detectAnimTier(): AnimTier {
  if (typeof navigator === 'undefined') return 'full'
  const nav = navigator as NavigatorWithMemory
  let reducedMotion = false
  try {
    reducedMotion = typeof matchMedia === 'function' &&
      matchMedia('(prefers-reduced-motion: reduce)').matches
  } catch {
    // 某些外壳 WebView 不提供 matchMedia;当作没有该偏好
  }
  return resolveAnimTier({
    reducedMotion,
    cores: nav.hardwareConcurrency,
    memoryGb: nav.deviceMemory,
    saveData: nav.connection?.saveData
  })
}

/** 把档位落到 <html>,CSS 用 .anim-lite / .anim-off 统一降级 */
export function applyAnimTier(tier: AnimTier, root?: HTMLElement | null): void {
  const el = root ?? (typeof document !== 'undefined' ? document.documentElement : null)
  if (!el) return
  el.classList.toggle('anim-lite', tier === 'lite')
  el.classList.toggle('anim-off', tier === 'off')
  el.dataset.animTier = tier
}
