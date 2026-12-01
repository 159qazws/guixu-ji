// 际遇引擎:抽取、掷结果、离线代拍板。
// 代拍板红线(原作 OFFLINE_SAFE_EFFECTS 的教训):离线只替玩家做「默认选项」,
// 且只兑现不会改变成长格局的收益 —— 功法/寿元/灵兽这类「替人缘做决定」的,跳过。

import type { EventChoice, EventDef, EventEffect, EventOutcome, SpiritRoot } from '@/types'
import { fortuneAffinityOfTags } from './linggenAffinity'
import type { RandomService } from '@/utils/random'
import type { GNum } from '@/utils/gnum'
import { EVENTS } from '@/data/events'
import { CHAIN_EVENTS, CHAINS, CHAIN_STAGE_CHANCE, CHAIN_TAG, chainDef } from '@/data/chains'
import { stoneByTier } from './formulas'

export interface EventContext {
  major: number
  luckPct: number
  stoneOwned: number
  seenOnceIds: string[]
  /** 各奇缘链推进到第几程(缺省 = 未起头) */
  eventChains?: Record<string, number>
  /** 当前随行者摘要(无人随行则缺省) —— 供旧人事件判定,情谊不进任何数值 */
  companion?: { id: string; sharedOutings: number; affinity: number }
  /**
   * 见过的同游者 id(P1-2)。
   *
   * 个人线只对见过的人开放 —— 缺省为空 = 全部关闭,这样即便某个调用点忘了传,
   * 也只会「少发生」,不会出现「没见过的人凭空出现在你面前讲自己的往事」。
   */
  metCompanionIds?: string[]
  /**
   * 灵根牌面:同源际遇的抽取权重按 `ELEMENT_AFFINITY.fortuneWeight` 抬高。
   *
   * 缺省 = 无加成(旧档/未传的调用点行为不变),故这是「少发生」而不是「多发生」。
   * 在线(诸域走格子)与离线代拍板都要传同一副 roots,否则同一份存档在两边会抽到不同际遇。
   */
  roots?: readonly SpiritRoot[]
}

/**
 * 离线代拍板安全的效型白名单。
 *
 * pet 刻意不在其中,理由与 gongfa 相同:收服一只灵兽是成长型收益,
 * 「离线时替你收了一只兽」= 替你拍了一个你本该自己拍的板。
 * 少拿一只兽好过替玩家做主 —— 这条红线比「离线不亏」重要。
 */
const OFFLINE_SAFE: EventEffect['type'][] = ['exp', 'stone', 'material', 'pill', 'buff', 'nothing']

/** 某条链「下一程」的事件(未起头则第 0 程;已走完返回 null) */
export function pendingChainStage(chainId: string, chains: Record<string, number> = {}): EventDef | undefined {
  const c = chainDef(chainId)
  if (!c) return undefined
  const done = chains[chainId] ?? 0
  if (done >= c.stages.length) return undefined
  const id = c.stages[done]
  return CHAIN_EVENTS.find((e) => e.id === id)
}

/**
 * 全链扫描:当前境界下所有「待走之程」。
 *
 * `metCompanions` 用于个人线(P1-2)的开门条件 —— 链上写了 `companion` 的,
 * 那人没遇见过就整条链不出现在待走池里;世界奇缘不受影响。
 */
export function pendingChainStages(
  major: number,
  chains: Record<string, number> = {},
  metCompanions: string[] = []
): EventDef[] {
  const out: EventDef[] = []
  for (const c of CHAINS) {
    if (c.companion && !metCompanions.includes(c.companion)) continue
    const ev = pendingChainStage(c.id, chains)
    if (ev && (ev.minMajor ?? 0) <= major) out.push(ev)
  }
  return out
}

/**
 * 单场际遇的抽中权重(唯一口径)。
 *
 * 基础权重 × 福运加成 × 灵根机缘亲和。在线抽际遇与离线代拍板共用这一处,
 * 不各自复制一条算式 —— 预览与结算、在线与离线才可能一致。
 */
export function eventWeight(ev: EventDef, ctx: Pick<EventContext, 'luckPct' | 'roots'>): number {
  return ev.weight * (1 + ctx.luckPct) * fortuneAffinityOfTags(ev.tags, ctx.roots)
}

/** 抽际遇:三段式 —— 先掷奇缘(按链推进) → 再走区域普通池(链事件永不入池) */
export function pickEvent(ctx: EventContext, tags: string[], rng: RandomService): EventDef | undefined {
  // ① 奇缘:有「待走之程」才发生,按 CHAIN_STAGE_CHANCE 掷
  const pending = pendingChainStages(ctx.major, ctx.eventChains, ctx.metCompanionIds)
  if (pending.length && rng.chance(CHAIN_STAGE_CHANCE)) {
    return rng.pick(pending)
  }

  // ② 区域普通池:显式排除带 chain 标签的事件(防止奇缘漏进随机池)
  const pool = EVENTS.filter((ev) => {
    if (ev.tags.includes(CHAIN_TAG)) return false
    if ((ev.minMajor ?? 0) > ctx.major) return false
    if (ev.once && ctx.seenOnceIds.includes(ev.id)) return false
    // 回响:该链没走到尾(含 endsChain 断缘推到链尾)就不入池 —— 链走完,世界才变
    if (ev.requireChainDone) {
      const c = chainDef(ev.requireChainDone)
      if (!c || (ctx.eventChains?.[ev.requireChainDone] ?? 0) < c.stages.length) return false
    }
    // 旧人:门槛写在数据里(requireCompanion),这里只认字段,不认数字
    if (ev.requireCompanion) {
      const comp = ctx.companion
      const gate = ev.requireCompanion
      if (!comp) return false
      if (gate.id && comp.id !== gate.id) return false
      if (gate.minOutings !== undefined && comp.sharedOutings < gate.minOutings) return false
      if (gate.minAffinity !== undefined && comp.affinity < gate.minAffinity) return false
    }
    return ev.tags.some((t) => tags.includes(t)) || ev.tags.includes('general')
  })
  if (!pool.length) return undefined
  return rng.weighted(pool, (ev) => eventWeight(ev, ctx))
}

export function canChoose(choice: EventChoice, ctx: EventContext): boolean {
  if (!choice.cost) return true
  return ctx.stoneOwned >= choice.cost.stone
}

/** 掷结果:choices 里选一条(不可付费则回落默认) */
export function rollOutcome(ev: EventDef, choiceIndex: number, ctx: EventContext, rng: RandomService): {
  choice: EventChoice
  outcome: EventOutcome
} {
  let idx = choiceIndex
  if (idx < 0 || idx >= ev.choices.length || !canChoose(ev.choices[idx], ctx)) {
    idx = Math.max(0, ev.choices.findIndex((c) => c.isDefault))
  }
  const choice = ev.choices[idx]
  const outcome = rng.weighted(choice.outcomes, (o) => o.weight)
  return { choice, outcome }
}

/** 离线代拍板:默认选项 + 白名单效型;返回兑现后的效果(其余标注跳过) */
export function autoResolve(ev: EventDef, ctx: EventContext, rng: RandomService): {
  outcome: EventOutcome
  applied: EventEffect[]
  skipped: EventEffect[]
} {
  const defIdx = Math.max(0, ev.choices.findIndex((c) => c.isDefault))
  const choice = ev.choices[defIdx]
  // 默认项带扣费时,离线一律不花玩家的灵石 → 视为无事发生
  if (choice.cost && ctx.stoneOwned < choice.cost.stone) {
    const nothing = { type: 'nothing' } as const
    return { outcome: { weight: 1, text: `${ev.title}:你不在,无人抉择,机缘自散。`, effects: [nothing] }, applied: [nothing], skipped: [] }
  }
  const outcome = rng.weighted(choice.outcomes, (o) => o.weight)
  const applied = outcome.effects.filter((e) => OFFLINE_SAFE.includes(e.type))
  const skipped = outcome.effects.filter((e) => !OFFLINE_SAFE.includes(e.type))
  return { outcome, applied, skipped }
}

/**
 * 际遇「灵石」效果的兑现值(唯一出口)。
 * 在线 applyEffects 与离线纯结算共用 —— 离线需据此更新「持石数」以正确代拍板。
 */
export function stoneFromEffect(ef: EventEffect): GNum | null {
  if (ef.type !== 'stone') return null
  return stoneByTier(Math.max(1, ef.tier), ef.amount)
}
