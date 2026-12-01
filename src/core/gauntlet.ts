import type { CombatantSnap, CombatResult, CombatRules, StatMods, WorldFoeShape } from '@/types'
import type { RandomService } from '@/utils/random'
import { gnMulN, type GNum } from '@/utils/gnum'
import { resolveCombat } from './combat'
import { powerScale, tierToMajor } from './formulas'
import { modDepth } from './statsCalc'

// 连战解算 + 天界判定。
// 两条纪律:
//   ① 逐场携带血量:上一场收尾血量 + 场间恢复,带进下一场(封顶 startCap);
//   ② 规则合并:多层规则叠加时逐字段取「更严」的一方。
//
// 天界的核心机制是「道之理解」:**敌人不跟你的三维走,而是跟着你的构筑厚度走** ——
// 你堆得越厚,守关者越有备而来;换方向、或再破一境,它自会退回去。
// 这解决了「敌人跟着你长所以堆装备没意义」与「堆爆就碾压」的两难。

export const CELESTIAL_BASE_DEPTH = 2.6
export const CELESTIAL_JUDGE_RATE = 0.15
export const CELESTIAL_JUDGE_CAP = 0.35
export const CELESTIAL_SUPPRESS_BONUS = 0.25

export const JUDGEMENT_DIRECTION = '判定随你的厚度与境界而来 —— 换个方向而非继续堆,或再破一境,它自会退回去。'

export interface CelestialJudgement {
  thicken: number
  damageBonus: number
  damageReduction: number
  suppressed: boolean
}

export const NO_JUDGEMENT: CelestialJudgement = { thicken: 1, damageBonus: 0, damageReduction: 0, suppressed: false }

/** 锚点是「这一界的常量」,与玩家此刻的三维无关 —— 玩家越强,天界战力越高,而敌人一动不动 */
export function celestialAnchor(anchorTier: number): { attack: GNum; defense: GNum; maxHp: GNum } {
  const scale = powerScale(anchorTier)
  return {
    attack: { m: scale * 12, e: 0 },
    defense: { m: scale * 7, e: 0 },
    maxHp: { m: scale * 150, e: 0 }
  }
}

export function celestialDepthScale(playerMods: StatMods): number {
  const depth = modDepth(playerMods)
  return depth <= CELESTIAL_BASE_DEPTH ? 1 : depth / CELESTIAL_BASE_DEPTH
}

export function celestialJudgement(playerMods: StatMods, playerMajor: number, anchorTier: number): CelestialJudgement {
  const thicken = celestialDepthScale(playerMods)
  const over = thicken - 1
  const judge = Math.min(CELESTIAL_JUDGE_CAP, over * CELESTIAL_JUDGE_RATE)
  const suppressed = playerMajor < tierToMajor(anchorTier)
  const suppress = suppressed ? CELESTIAL_SUPPRESS_BONUS : 0
  return { thicken, damageBonus: judge + suppress, damageReduction: judge, suppressed }
}

export interface FoeOrigin {
  label: string
  ratio: number
  damageBonus: number
  damageReduction: number
  parts: string[]
  note: string
}

function celestialFoeOrigin(j: CelestialJudgement): FoeOrigin | undefined {
  const parts: string[] = []
  if (j.thicken > 1) parts.push(`道之理解 ×${j.thicken.toFixed(2)}`)
  if (j.damageBonus > 0) parts.push(`增伤 +${Math.round(j.damageBonus * 100)}%`)
  if (j.damageReduction > 0) parts.push(`减伤 +${Math.round(j.damageReduction * 100)}%`)
  if (j.suppressed) parts.push('境界压制')
  if (!parts.length) return undefined
  return { label: '天界判定', ratio: j.thicken, damageBonus: j.damageBonus, damageReduction: j.damageReduction, parts, note: JUDGEMENT_DIRECTION }
}

/** 天界敌人的统一构造出口:任何一条造敌路径都必须走这里(否则「所见即所打」不成立) */
export function worldFoeSnap(
  shape: WorldFoeShape, ref: { attack: GNum; defense: GNum; maxHp: GNum },
  escalation = 1, judgement: CelestialJudgement = NO_JUDGEMENT
): CombatantSnap & { origin?: FoeOrigin } {
  const mods: StatMods = { ...(shape.mods ?? {}) }
  if (judgement.damageBonus > 0) (mods as Record<string, number>).damageBonus = ((mods as Record<string, number>).damageBonus ?? 0) + judgement.damageBonus
  if (judgement.damageReduction > 0) (mods as Record<string, number>).damageReduction = ((mods as Record<string, number>).damageReduction ?? 0) + judgement.damageReduction
  const thicken = escalation * judgement.thicken
  const origin = celestialFoeOrigin(judgement)
  if (origin && escalation !== 1) {
    origin.parts = [...origin.parts, `连战加码 ×${escalation.toFixed(2)}`]
  }
  return {
    name: shape.name,
    attack: gnMulN(ref.attack, shape.atkR * thicken),
    defense: gnMulN(ref.defense, shape.defR * thicken),
    maxHp: gnMulN(ref.maxHp, shape.hpR * thicken),
    speed: shape.speed,
    mods,
    skills: shape.skills,
    phases: shape.phases,
    origin
  }
}

/** 玩家侧一次成形:锚点 + 判定 —— 远征/挑战/忆战/变数一律走它 */
export function celestialFoeCaliber(playerMajor: number, playerMods: StatMods, anchorTier: number) {
  return { ref: celestialAnchor(anchorTier), judgement: celestialJudgement(playerMods, playerMajor, anchorTier) }
}

export function celestialJudgementLines(playerMods: StatMods, playerMajor: number, anchorTier: number): string[] {
  const j = celestialJudgement(playerMods, playerMajor, anchorTier)
  const lines: string[] = []
  if (j.thicken > 1) lines.push(`守关者已对你的道之理解胸有成竹,身法加厚至 ${j.thicken.toFixed(2)} 倍`)
  if (j.damageBonus > 0) lines.push(`它能看破你的破绽,增伤 +${Math.round(j.damageBonus * 100)}%`)
  if (j.damageReduction > 0) lines.push(`它挡得住你的路数,减伤 +${Math.round(j.damageReduction * 100)}%`)
  if (j.suppressed) lines.push('你尚未及本界该有的境界,守关者额外增伤')
  if (lines.length) lines.push(JUDGEMENT_DIRECTION)
  return lines
}

/** 逐字段合并两条规则:a 未定义的字段才看 b;数值型取对玩家更不利的一方 */
export function mergeRules(a: CombatRules | undefined, b: CombatRules | undefined): CombatRules | undefined {
  if (!a) return b
  if (!b) return a
  const min = (x: number | undefined, y: number | undefined) =>
    x === undefined ? y : y === undefined ? x : Math.min(x, y)
  const mul = (x: number | undefined, y: number | undefined) => (x ?? 1) * (y ?? 1)
  const out: CombatRules = {
    maxRounds: min(a.maxRounds, b.maxRounds),
    playerAtkMult: mul(a.playerAtkMult, b.playerAtkMult),
    enemyAtkMult: mul(a.enemyAtkMult, b.enemyAtkMult),
    enemyHpMult: mul(a.enemyHpMult, b.enemyHpMult),
    healMult: mul(a.healMult, b.healMult),
    shieldCapRatio: min(a.shieldCapRatio, b.shieldCapRatio),
    playerStartHpPct: min(a.playerStartHpPct, b.playerStartHpPct),
    playerExtraMods: { ...(a.playerExtraMods ?? {}), ...(b.playerExtraMods ?? {}) },
    enemyExtraMods: { ...(a.enemyExtraMods ?? {}), ...(b.enemyExtraMods ?? {}) },
    perRounds: a.perRounds ?? b.perRounds // 首个优先,不做合并
  }
  return out
}

export interface GauntletFightRow {
  foeName: string
  win: boolean
  rounds: number
  hpLeftPct: number
  result?: CombatResult
  foe?: CombatantSnap
}

export interface GauntletReport {
  cleared: boolean
  fightsWon: number
  totalRounds: number
  rows: GauntletFightRow[]
  pactBroken?: boolean
}

export interface GauntletOpts {
  minHpAfterFight?: number
  perWinPlayerMods?: StatMods
}

function stackMods(base: StatMods, add: StatMods, layers: number): StatMods {
  const out: Record<string, number> = { ...(base as Record<string, number>) }
  for (const [k, v] of Object.entries(add)) out[k] = (out[k] ?? 0) + (v as number) * layers
  return out as StatMods
}

export function runGauntlet(
  player: CombatantSnap, foes: readonly CombatantSnap[], rules: CombatRules | undefined,
  healBetweenPct: number, rng: RandomService, opts: GauntletOpts = {}
): GauntletReport {
  const startCap = rules?.playerStartHpPct ?? 1
  let carried = startCap
  let fightsWon = 0
  let totalRounds = 0
  const rows: GauntletFightRow[] = []

  for (const foe of foes) {
    const snap: CombatantSnap = opts.perWinPlayerMods && fightsWon > 0
      ? { ...player, mods: stackMods(player.mods, opts.perWinPlayerMods, fightsWon) }
      : player
    const fightRules: CombatRules = { ...(rules ?? {}), playerStartHpPct: Math.min(startCap, carried) }
    const result = resolveCombat(snap, foe, rng, fightRules)
    totalRounds += result.rounds
    const row: GauntletFightRow = { foeName: foe.name, win: result.win, rounds: result.rounds, hpLeftPct: result.playerHpPct, result, foe }
    if (!result.win) {
      rows.push(row)
      return { cleared: false, fightsWon, totalRounds, rows }
    }
    rows.push(row)
    if (opts.minHpAfterFight !== undefined && result.playerHpPct < opts.minHpAfterFight) {
      return { cleared: false, fightsWon, totalRounds, rows, pactBroken: true }
    }
    fightsWon += 1
    carried = Math.min(startCap, result.playerHpPct + healBetweenPct)
  }

  return { cleared: true, fightsWon, totalRounds, rows }
}
