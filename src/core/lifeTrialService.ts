import type { CombatRules } from '@/types'
import { LIFE_TRIALS, lifeTrialDef, isPurelyAdverse } from '@/data/lifeTrials'
import { lifeThemeDef, themeProgress, type LifeThemeDef, type ThemeProgressCtx } from '@/data/lifeThemes'
import { usePlayer } from '@/stores/player'
import { useEndgame } from '@/stores/endgame'
import { useGame } from '@/stores/game'
import { useLore } from '@/stores/lore'
import { useUi } from '@/stores/ui'

// 逆旅契与人生主题的服务层:签约扣道果(不退)、主题破题只判成败不惩罚。

export interface LifeTrialState { trialId: string; at: number; paid: number }

export function activeLifeTrial(): LifeTrialState | null {
  return usePlayer().lifeTrial
}

export function lifeTrialRules(): CombatRules | undefined {
  const s = usePlayer().lifeTrial
  return s ? lifeTrialDef(s.trialId)?.rules : undefined
}

export function canSignLifeTrial(id: string): { ok: boolean; reason: string } {
  const player = usePlayer()
  if (player.lifeTrial) return { ok: false, reason: '一世只能签一份' }
  const def = lifeTrialDef(id)
  if (!def) return { ok: false, reason: '无此契' }
  // 契约只许加难:数据写坏了也签不下去
  if (!isPurelyAdverse(def.rules)) return { ok: false, reason: '此契含减难条款,不受' }
  if (player.reincarnation.daoFruit < def.cost) return { ok: false, reason: `道果不足(需 ${def.cost})` }
  return { ok: true, reason: '' }
}

export function signLifeTrial(id: string): boolean {
  const gate = canSignLifeTrial(id)
  if (!gate.ok) { useUi().toast(gate.reason, 'bad'); return false }
  const player = usePlayer()
  const def = lifeTrialDef(id)!
  // 真扣,不是只记一笔(执行落在 player 内部,避免循环依赖)
  if (!player.signTrialInternal(id, def.cost)) return false
  useGame().track('lifeTrials')
  useUi().toast(`立下${def.name}:此世皆循此约`, 'info')
  return true
}

export { LIFE_TRIALS }

// ---------- 人生主题 ----------

export function chooseTheme(id: string): { ok: boolean; reason: string } {
  const def = lifeThemeDef(id)
  const player = usePlayer()
  if (!def) return { ok: false, reason: '无此题' }
  if (player.lifeThemeId) return { ok: false, reason: '一世只有一题' }
  player.lifeThemeId = id
  useUi().toast(`此世之题:${def.name}`, 'good')
  return { ok: true, reason: '' }
}

export function currentTheme(): LifeThemeDef | undefined {
  const id = usePlayer().lifeThemeId
  return id ? lifeThemeDef(id) : undefined
}

/** 由各分片现况拼出进度上下文 */
export function themeCtx(): ThemeProgressCtx {
  const player = usePlayer()
  const game = useGame()
  const eg = useEndgame()
  const lore = useLore()
  return {
    major: player.major,
    counters: { ...game.counters },
    // 认知侧真实计数:此前这两项写死为 0,于是以「认得多少灵材 / 见过多少敌人」为题的
    // 命题(识百草 / 著书 / 阅敌)在破题判定里永远算不达标 —— 只有 PathView 展示时才就地补算。
    // 现与图鉴同源,收进这里,展示与结算共用一个口径。
    //   · 灵材:lore.materials.stage ≥ 1 记「见过/认得/通途」
    //   · 敌人:lore.enemies 记过照面(≥1)即入册
    materialLoreCount: Object.values(lore.materials).filter((e) => e.stage >= 1).length,
    enemyLoreCount: Object.values(lore.enemies).filter((n) => n >= 1).length,
    branchCount: Object.keys(player.gongfaBranchCount ?? {}).length,
    avengedCount: eg.marks.filter((m) => m.cleared).length
  }
}

export function themeProgressOf(def: LifeThemeDef): number {
  return themeProgress(def, themeCtx())
}

/**
 * 破题判定:达标即得见识;不达标只是落空。
 * **禁忌违犯只让主题作废,不给任何惩罚**。
 */
export function settleTheme(): { fulfilled: boolean; insight: number; reason: string } {
  const def = currentTheme()
  if (!def) return { fulfilled: false, insight: 0, reason: '此世未立题' }
  const p = themeProgressOf(def)
  if (p < 1) return { fulfilled: false, insight: 0, reason: `未竟:${def.goal}` }
  usePlayer().reincarnation.insight += def.insight
  return { fulfilled: true, insight: def.insight, reason: `破题:${def.goal}` }
}
