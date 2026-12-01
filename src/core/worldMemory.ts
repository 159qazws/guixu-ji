import type { GNum } from '@/utils/gnum'

// 世界记忆:你打过的每一片地方都记得你。
// 兴衰分三档(混乱/稳定/繁盛),**两条路都算数**:打赢 30/80 场,或守满 6/24 小时。
// 后者是刻意补的 —— 镇压之后该地不再产出胜场,繁盛只能刷在镇压之前。

export type RegionProsperity = 'chaos' | 'stable' | 'flourish'

export const STABLE_WINS = 30
export const FLOURISH_WINS = 80
export const STABLE_HOURS = 6
export const FLOURISH_HOURS = 24
export const DECAY_HOURS = 48
export const REVIVE_AFTER_HOURS = 72
export const NEMESIS_THRESHOLD = 3

const PROSPERITY_NAMES: Record<RegionProsperity, string> = { chaos: '混乱', stable: '稳定', flourish: '繁盛' }

export function prosperityName(p: RegionProsperity): string {
  return PROSPERITY_NAMES[p]
}

export interface RegionStateInput {
  totalWins: number
  hasSuppressed: boolean
  suppressedAt?: number
  lastActivityAt: number
  now: number
}

export interface RegionRecall {
  prosperity: RegionProsperity
  since: number
  totalWins: number
  hasSuppressed: boolean
  suppressedAt?: number
}

export function deriveProsperity(input: RegionStateInput): RegionRecall {
  const idleHours = (input.now - input.lastActivityAt) / 3600_000
  const heldHours = input.suppressedAt !== undefined ? (input.now - input.suppressedAt) / 3600_000 : 0
  let prosperity: RegionProsperity = 'chaos'
  if (input.hasSuppressed) {
    const alive = idleHours < DECAY_HOURS
    if (alive && (input.totalWins >= FLOURISH_WINS || heldHours >= FLOURISH_HOURS)) prosperity = 'flourish'
    else if (alive && (input.totalWins >= STABLE_WINS || heldHours >= STABLE_HOURS)) prosperity = 'stable'
  }
  // since 必须是「镇压那一刻」,不是最后一场战斗时间 —— 否则镇压后继续刷会把 since 往前推
  return {
    prosperity, since: input.suppressedAt ?? input.lastActivityAt,
    totalWins: input.totalWins, hasSuppressed: input.hasSuppressed, suppressedAt: input.suppressedAt
  }
}

export function prosperityYieldMult(p: RegionProsperity): number {
  return p === 'flourish' ? 1.1 : p === 'stable' ? 1.05 : 1.0
}

/** 镇压 72 小时无活动后自动解除 */
export function isReviving(suppressedAt: number | undefined, now: number): boolean {
  if (suppressedAt === undefined) return false
  return (now - suppressedAt) / 3600_000 > REVIVE_AFTER_HOURS
}

export function hoursUntilRevive(suppressedAt: number | undefined, now: number): number {
  if (suppressedAt === undefined) return 0
  const h = (now - suppressedAt) / 3600_000
  return Math.max(0, REVIVE_AFTER_HOURS - h)
}

// ---------- 宿敌 ----------

export interface NemesisRecord {
  enemyId: string
  enemyName: string
  regionId: string
  lossCount: number
  lastLossAt: number
  avengedAt?: number
}

export function recordLoss(
  nemeses: NemesisRecord[], enemyId: string, enemyName: string, regionId: string,
  now: number, threshold = NEMESIS_THRESHOLD
): { list: NemesisRecord[]; becameNemesis: boolean } {
  const idx = nemeses.findIndex((n) => n.enemyId === enemyId && n.regionId === regionId)
  let list: NemesisRecord[]
  let becameNemesis = false
  if (idx >= 0) {
    const cur = nemeses[idx]
    const next = { ...cur, lossCount: cur.lossCount + 1, lastLossAt: now }
    becameNemesis = cur.lossCount < threshold && next.lossCount >= threshold
    list = [...nemeses.slice(0, idx), next, ...nemeses.slice(idx + 1)]
  } else {
    list = [...nemeses, { enemyId, enemyName, regionId, lossCount: 1, lastLossAt: now }]
  }
  return { list: list.slice(-49), becameNemesis }
}

export function isNemesis(nemeses: NemesisRecord[], enemyId: string): boolean {
  return nemeses.some((n) => n.enemyId === enemyId && n.lossCount >= NEMESIS_THRESHOLD && n.avengedAt === undefined)
}

export function markAvenged(nemeses: NemesisRecord[], enemyId: string, now: number): NemesisRecord[] {
  return nemeses.map((n) => (n.enemyId === enemyId && n.avengedAt === undefined ? { ...n, avengedAt: now } : n))
}

/**
 * 已雪耻的宿敌:凡再遇,不再算「初见」。
 * 生产接线在 core/exploration.ts 的 runBattle —— 命中则以 ghostLeadIn 顶替常规入场白,
 * 称谓改作 ghostTitle,战报首屏多一行残魂白(见 GridExploreView 覆盖层)。
 */
export function ghostOf(nemeses: NemesisRecord[], enemyId: string): NemesisRecord | undefined {
  return nemeses.find((n) => n.enemyId === enemyId && n.avengedAt !== undefined)
}

export function ghostTitle(n: NemesisRecord): string {
  return `残魂·${n.enemyName}`
}

/** 残魂再现的开场白;由 runBattle 写入 LastBattleView.leadIn(无宿敌记录时不出现)。 */
export function ghostLeadIn(n: NemesisRecord): string {
  return `你曾 ${n.lossCount} 败于此,又将此敌斩于剑下。如今一道残魂再度拦路 —— 它似乎仍记得你。`
}

// ---------- 事件余波 ----------

export interface EventMemory { eventId: string; times: number; lastAt: number; lastChoiceIdx: number; aftermathSeen: boolean }

export const AFTERMATH_CHANCE = 0.2

export function recordEvent(
  memories: Record<string, EventMemory>, eventId: string, choiceIdx: number, now: number
): Record<string, EventMemory> {
  const cur = memories[eventId]
  return {
    ...memories,
    [eventId]: {
      eventId, times: (cur?.times ?? 0) + 1, lastAt: now, lastChoiceIdx: choiceIdx,
      aftermathSeen: cur?.aftermathSeen ?? false
    }
  }
}

export function shouldTriggerAftermath(memories: Record<string, EventMemory>, eventId: string, rand: number): boolean {
  const m = memories[eventId]
  return !!m && m.times >= 1 && !m.aftermathSeen && rand < AFTERMATH_CHANCE
}

export function aftermathText(title: string, tone: 'good' | 'echo' | 'silence'): string {
  if (tone === 'good') return `你想起那次「${title}」—— 有些缘,是要还的。`
  if (tone === 'echo') return `「${title}」的余波未平:当年那一念,如今又找上门来。`
  return `你路过旧地,「${title}」已无人再提。`
}

// ---------- 镇压 ----------

export interface RegionStats {
  totalFights: number
  avgRounds: number
  avgDamageTakenPct: number
  consecutiveWins: number
  lastUpdateAt: number
}

export const SUPPRESS_THRESHOLDS = { minFights: 20, maxAvgRounds: 3, maxAvgDamageTaken: 0.1 }

/** 镇压后区域的被动物产:按地界气质给(首个匹配的标签生效,顺序重要) */
export const YIELD_BY_TAG: { tag: string; resource: 'herb' | 'ore' | 'page' | 'dust'; perHour: number }[] = [
  { tag: 'forest', resource: 'herb', perHour: 6 },
  { tag: 'water', resource: 'herb', perHour: 5 },
  { tag: 'fire', resource: 'ore', perHour: 4 },
  { tag: 'mountain', resource: 'ore', perHour: 3 },
  { tag: 'ghost', resource: 'page', perHour: 2 },
  { tag: 'battle', resource: 'ore', perHour: 3 },
  { tag: 'void', resource: 'dust', perHour: 3 },
  { tag: 'karma', resource: 'page', perHour: 3 },
  { tag: 'fortune', resource: 'dust', perHour: 2 },
  { tag: 'wild', resource: 'herb', perHour: 4 }
]

export const RESOURCE_NAMES: Record<string, string> = { herb: '灵草', ore: '矿石', page: '秘籍残页', dust: '器灵尘' }

export interface SuppressYieldEntry { resource: string; name: string; perHour: number }

export function suppressYield(regionTags: string[], tier: number): SuppressYieldEntry | null {
  const hit = YIELD_BY_TAG.find((y) => regionTags.includes(y.tag))
  if (!hit) return null
  return {
    resource: hit.resource,
    name: RESOURCE_NAMES[hit.resource],
    perHour: Math.round(hit.perHour * (1 + tier * 0.15))
  }
}

export interface SuppressionProgress {
  fights: number
  needFights: number
  avgRounds: number
  maxAvgRounds: number
  avgDamagePct: number
  maxDamagePct: number
  fightsOk: boolean
  roundsOk: boolean
  damageOk: boolean
  hasStats: boolean
  qualified: boolean
}

export function suppressionProgress(stats: RegionStats | undefined): SuppressionProgress {
  const hasStats = !!stats
  const fights = stats?.totalFights ?? 0
  const avgRounds = stats?.avgRounds ?? Number.POSITIVE_INFINITY
  const avgDamagePct = stats?.avgDamageTakenPct ?? 1
  const fightsOk = fights >= SUPPRESS_THRESHOLDS.minFights
  const roundsOk = avgRounds <= SUPPRESS_THRESHOLDS.maxAvgRounds
  const damageOk = avgDamagePct <= SUPPRESS_THRESHOLDS.maxAvgDamageTaken
  return {
    fights, needFights: SUPPRESS_THRESHOLDS.minFights,
    avgRounds, maxAvgRounds: SUPPRESS_THRESHOLDS.maxAvgRounds,
    avgDamagePct, maxDamagePct: SUPPRESS_THRESHOLDS.maxAvgDamageTaken,
    fightsOk, roundsOk, damageOk, hasStats, qualified: fightsOk && roundsOk && damageOk
  }
}

export function checkSuppression(stats: RegionStats | undefined, alreadySuppressed: boolean): boolean {
  if (alreadySuppressed) return false
  return suppressionProgress(stats).qualified
}

export interface SuppressRate { stonePerHour: GNum; resource: SuppressYieldEntry | null }

/** 界面展示速率与实际入账的唯一出口(两处各写一遍必然对不上) */
export function suppressRateFor(tier: number, regionTags: string[], stonePerTier150: (tier: number, n: number) => GNum): SuppressRate {
  return { stonePerHour: stonePerTier150(tier, 150), resource: suppressYield(regionTags, tier) }
}

export const MEMORIAL_CHANCE = 0.04

/**
 * 区域阶数 → 残页品阶(1 凡 / 2 真解 / 3 仙篆)。
 * 低阶区域出凡品残页,高阶区域才出真解与仙篆 —— 与 materials 里三件残页
 * (rank 2/4/5)同向,但收敛到 1~3 这一档,免得出现没有对应物的「四阶残页」。
 */
export function pageRankOfTier(tier: number): number {
  if (tier >= 7) return 3
  if (tier >= 4) return 2
  return 1
}

/** 镇压久远成念:一年以上给一句追忆(纯叙事) */
export function memorialLine(suppressedAt: number | undefined, regionName: string, now: number): string | null {
  if (suppressedAt === undefined) return null
  const years = Math.max(1, Math.floor((now - suppressedAt) / 31_536_000))
  return `${regionName}已镇压 ${years} 载 —— 那片地方如今认得你。`
}
