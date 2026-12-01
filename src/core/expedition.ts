import type { CombatRules, WorldFoeShape, WorldRouteNode } from '@/types'
import type { RandomService } from '@/utils/random'
import { createRandom } from '@/utils/random'
import { FURNACE_RATES, CELESTIAL_WORLDS, EXPEDITION_GUARDIAN_LAYER, EXPEDITION_ROUTE_LAYERS, TRIALS, TRIAL_FOES, MUTATION_FOES, celestialWorldDef, daoPathDef, trialDef } from '@/data/endgame'
import { MUTATORS, mutatorDef, themeIdentity } from '@/data/mutators'
import { pactDef } from '@/data/pacts'
import { useEndgame } from '@/stores/endgame'
import { gateDef } from '@/data/qimen'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { useUi } from '@/stores/ui'
import { buildPlayerSnap } from './playerSnap'
import { celestialFoeCaliber, mergeRules, runGauntlet, worldFoeSnap, type GauntletReport } from './gauntlet'

// 远征:一趟 = 入界战 → 三层各二择一 → 界主。逐场携带血量,契约叠加规则,道途全程随行。
// 规则合并顺序:道途 → 世界 → 契约 → 路线节点 → 变数。

export const MUTATION_ENTRY_COST = 18
export const MUTATION_BASE_REWARD = 55
export const MUTATION_FIGHTS = 6
export const MUTATION_ESCALATION = 1.06
export const VOID_REROLL_COST = 10
export const REWRITE_ENTRY_COST = 10

/** 道途规则(此道在世,一切战斗皆循此规则) */
export function daoRules(): CombatRules | undefined {
  const eg = useEndgame()
  return eg.daoPath ? daoPathDef(eg.daoPath)?.rules : undefined
}

/** 一趟远征的完整规则链 */
export function expeditionRules(worldId: string | undefined, pactId: string | null, node?: WorldRouteNode, mutatorIds?: string[]): CombatRules | undefined {
  const world = worldId ? celestialWorldDef(worldId) : undefined
  const pact = pactId ? pactDef(pactId) : undefined
  let rules = mergeRules(daoRules(), world?.rules)
  // 奇门八门:这一趟择的门。放在契约之前合并 —— 门改战术、契约改经济,
  // 两者职责不混(见 data/qimen.ts 的红线)。
  rules = mergeRules(rules, gateRules())
  rules = mergeRules(rules, pact?.rules)
  if (node?.rules) rules = mergeRules(rules, node.rules)
  for (const id of mutatorIds ?? []) rules = mergeRules(rules, mutatorDef(id)?.rules)
  return rules
}

/**
 * 当前所择之门的规则。
 *
 * 这套数据原先**没有任何引擎消费** —— 八门只是列在星命页给人看,
 * 选不了、选了也不生效。这里把它接进规则链,让「择门」真的改打法。
 */
export function gateRules(): CombatRules | undefined {
  const eg = useEndgame()
  return eg.gateId ? gateDef(eg.gateId)?.rules : undefined
}

/** 预估与实战必须共用同一份「携带血量」写法,否则低血时预估会偏乐观 */
export function withCarriedHp(rules: CombatRules | undefined, carried: number): CombatRules {
  return { ...(rules ?? {}), playerStartHpPct: Math.min(rules?.playerStartHpPct ?? 1, carried) } as CombatRules
}

function foeSnaps(shapes: WorldFoeShape[], playerMajor: number, anchorTier: number, escalationAt: (i: number) => number) {
  const player = usePlayer()
  const { ref, judgement } = celestialFoeCaliber(playerMajor, player.finalStats.mods, anchorTier)
  return shapes.map((s, i) => worldFoeSnap(s, ref, escalationAt(i), judgement))
}

/** 入界战 → 逐层 → 界主:整趟一次解算 */
export function runExpedition(worldId: string, pactId: string | null, rng: RandomService = createRandom(), mutatorIds: string[] = []): { world: string; report: GauntletReport } | null {
  const world = celestialWorldDef(worldId)
  if (!world) return null
  const player = usePlayer()
  const pact = pactId ? pactDef(pactId) : undefined

  // 敌手构成:foes 铺满 fights 场,尾场为界主
  const shapes: WorldFoeShape[] = []
  for (let i = 0; i < world.fights - 1; i++) shapes.push(world.foes[i % world.foes.length])
  shapes.push(world.guardian)

  const foes = foeSnaps(shapes, player.major, world.anchorTier, () => 1)
  // 变异词条:今日天道「应劫」会带入本局的变数,必须落到实战规则上 ——
  // 否则界面报的难度(按变数模拟定价)与实际可打的这一趟对不上。
  const rules = expeditionRules(worldId, pactId, undefined, mutatorIds)
  const opts = pact?.special === 'endHp80' ? { minHpAfterFight: 0.8 } : {}
  const perWin = useEndgame().daoPath === 'sword' || useEndgame().daoPath === 'slaughter'
    ? daoPathDef(useEndgame().daoPath!)?.rules?.playerExtraMods
    : undefined

  const report = runGauntlet(buildPlayerSnap(), foes, rules, world.healBetweenPct, rng, {
    ...opts,
    perWinPlayerMods: perWin
  })
  return { world: world.name, report }
}

/** 道源结算:基础 + 路线加成,乘契约倍数,杀伐道另加速战之赏 */
export function expeditionReward(worldId: string, pactId: string | null, bonus: number, totalRounds: number, fights: number): number {
  const world = celestialWorldDef(worldId)
  if (!world) return 0
  const pact = pactId ? pactDef(pactId) : undefined
  const speed = useEndgame().daoPath === 'slaughter' ? slaughterSpeedBonus(totalRounds, fights) : 0
  return Math.floor((world.rewardDaoSource + bonus) * (pact?.sourceMult ?? 1) * (1 + speed))
}

/** 杀伐道的速战之赏:每场平均回合越少,道源越高(至多 +25%) */
export function slaughterSpeedBonus(totalRounds: number, fights: number): number {
  const perFight = totalRounds / Math.max(1, fights)
  if (perFight < 12) return 0.25
  if (perFight < 18) return 0.15
  if (perFight < 24) return 0.08
  return 0
}

/** 变数连战战报:同主题变数凑齐时,判词随战报带回(themeNote,只报幕不加数值) */
export type MutationReport = GauntletReport & { themeNote?: string }

/** 变数连战:六个混编敌手,层层加码 */
export function runMutation(mutatorIds: string[], rng: RandomService = createRandom()): MutationReport {
  const player = usePlayer()
  const shapes = Array.from({ length: MUTATION_FIGHTS }, (_, i) => MUTATION_FOES[i % MUTATION_FOES.length])
  const foes = foeSnaps(shapes, player.major, 12, (i) => MUTATION_ESCALATION ** i)
  // 变数合并处:对抽中的变数问一句主题判词 —— 凑齐同主题时报幕(见 data/mutators.ts)
  const themeNote = themeIdentity(mutatorIds) ?? undefined
  const rules = expeditionRules(undefined, null, undefined, mutatorIds)
  const perWin = useEndgame().daoPath === 'sword' ? daoPathDef('sword')?.rules?.playerExtraMods : undefined
  const report = runGauntlet(buildPlayerSnap(), foes, rules, 0.4, rng, { perWinPlayerMods: perWin })
  return themeNote ? { ...report, themeNote } : report
}

/** 试炼:阵数固定、逐阵递增 */
export function runTrial(trialId: string, rng: RandomService = createRandom()): GauntletReport | null {
  const trial = trialDef(trialId)
  if (!trial) return null
  const player = usePlayer()
  const shapes = Array.from({ length: trial.fights }, (_, i) => TRIAL_FOES[i % TRIAL_FOES.length])
  const foes = foeSnaps(shapes, player.major, trial.anchorTier, (i) => trial.escalation ** i)
  const rules = mergeRules(daoRules(), trial.rules)
  return runGauntlet(buildPlayerSnap(), foes, rules, trial.healBetweenPct, rng)
}

/** 门槛:入真仙才可踏天 */
export function endgameUnlocked(): boolean {
  return usePlayer().major >= 9
}

export function chooseDaoPath(id: string): { ok: boolean; reason: string } {
  const eg = useEndgame()
  const ui = useUi()
  if (!eg.endgameUnlocked) return { ok: false, reason: '未至真仙,不可择道' }
  if (eg.daoPath) return { ok: false, reason: '道途一生一诺,不可改易' }
  if (!daoPathDef(id)) return { ok: false, reason: '无此道途' }
  eg.daoPath = id as never
  ui.toast(`择定${daoPathDef(id)!.name},此道在世`, 'good')
  return { ok: true, reason: '' }
}

/** 天道熔炉:把闲置资源熔作道源(唯一入口,furnace 表驱动 */
export function meltIntoDaoSource(which: 'ore' | 'page' | 'herb' | 'dust'): { ok: boolean; gained: number; reason: string } {
  const eg = useEndgame()
  const res = useResources()
  const rate = FURNACE_RATES.find((r) => r.resource === which)
  if (!rate) return { ok: false, gained: 0, reason: '无此熔法' }
  const have = which === 'ore' ? res.ore : which === 'herb' ? res.herb : res.dust
  const n = Math.floor(have / rate.per)
  if (n <= 0) return { ok: false, gained: 0, reason: `需至少 ${rate.per} ${rate.name}` }
  const used = n * rate.per
  if (which === 'ore') res.ore -= used
  else if (which === 'herb') res.herb -= used
  else res.dust -= used
  eg.addDaoSource(n)
  return { ok: true, gained: n, reason: '' }
}

export function celestialWorlds(): typeof CELESTIAL_WORLDS { return CELESTIAL_WORLDS }
export function allTrials(): typeof TRIALS { return TRIALS }
export function allMutators(): typeof MUTATORS { return MUTATORS }
export { EXPEDITION_ROUTE_LAYERS, EXPEDITION_GUARDIAN_LAYER }
