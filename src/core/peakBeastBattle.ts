// 破境兽关:大境界破境前的第一道关 —— 必须先斩「本境界巅峰妖兽」,才能引天劫。
//
// 为什么要两道关(玩家选定):
//   天劫考的是护持/减伤/抗性(渡劫那一套折算),妖兽考的是**实打实的战力**。
//   两者维度不同:一个可以靠堆词条与准备过,另一个只能靠练。
//   合并成一道的话,「战力够不够」这件事就没有独立的检验点了。
//
// 败北代价(玩家选定「加重」):扣修为 + 道伤 + **重伤**,并让妖兽变强。
//   变强是线性的(+8%/次,上限 8 层),刻意不做指数 —— 那是压力,不是死路。

import type { CombatResult } from '@/types'
import { createRandom, type RandomService } from '@/utils/random'
import { makeEnemySnap, resolveCombat } from './combat'
import { buildPlayerSnap } from './playerSnap'
import { peakBeastFor, beastEnrageMult, type PeakBeastDef } from '@/data/peakBeasts'
import { usePlayer } from '@/stores/player'
import { useCultivation } from '@/stores/cultivation'
import { useGame } from '@/stores/game'
import { useUi } from '@/stores/ui'
import { BT_FAIL_EXP_LOSS } from '@/data/constants'

export interface BeastFightView {
  def: PeakBeastDef
  /** 已经败过几次(决定它现在多强) */
  lossCount: number
  /** 当前的强化倍率 */
  enrageMult: number
  /** 是否已斩过(斩过则不必再战) */
  slain: boolean
}

/** 当前大境界该面对的那只妖兽(以及它现在的状态) */
export function currentBeast(): BeastFightView | undefined {
  const player = usePlayer()
  const def = peakBeastFor(player.major)
  if (!def) return undefined
  const lossCount = player.beastLosses[player.major] ?? 0
  return {
    def,
    lossCount,
    enrageMult: beastEnrageMult(lossCount),
    slain: player.slainBeasts.includes(player.major)
  }
}

/** 这一关过了没有 —— 破境的前置之一 */
export function beastSlain(): boolean {
  const player = usePlayer()
  return player.slainBeasts.includes(player.major)
}

export interface BeastFightOutcome {
  win: boolean
  result: CombatResult
  /** 败了之后妖兽因何变强(给界面一句人话) */
  enrageNote: string
}

/**
 * 与巅峰妖兽一战。
 *
 * 用与历练同一套无头解算(resolveCombat):同一把尺、同一处曲线,
 * 不另写一套「破境专用战斗」—— 否则两边的数值口径迟早分家。
 */
export function fightPeakBeast(rng: RandomService = createRandom()): BeastFightOutcome | null {
  const player = usePlayer()
  const cult = useCultivation()
  const ui = useUi()
  const view = currentBeast()
  if (!view) return null
  if (view.slain) {
    ui.toast('此关已过,不必再战', 'info')
    return null
  }

  const snap = makeEnemySnap(view.def, view.enrageMult)
  const result = resolveCombat(buildPlayerSnap(), snap, rng)

  if (result.win) {
    player.slainBeasts = [...player.slainBeasts, player.major]
    useGame().track('peakBeastsSlain')
    ui.toast(`斩${view.def.name}!此关已过,可以引劫了`, 'good')
    return { win: true, result, enrageNote: '' }
  }

  // 败:扣修为 + 道伤 + 重伤,并让妖兽更强
  player.loseExpPct(BT_FAIL_EXP_LOSS)
  cult.addBuff('injury', Date.now())
  cult.addBuff('wound_heavy', Date.now())
  const next = (player.beastLosses[player.major] ?? 0) + 1
  player.beastLosses = { ...player.beastLosses, [player.major]: next }

  const note = `${view.def.name}记得你 —— 它比上次更强了(${Math.round(beastEnrageMult(next) * 100)}%)`
  ui.toast(`败于${view.def.name},道伤加身`, 'bad')
  return { win: false, result, enrageNote: note }
}
