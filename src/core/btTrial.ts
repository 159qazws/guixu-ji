// 劫前试炼:大关引劫前可先与「劫影」斗一场,赢下则本境界这一劫的池/减免各厚一档。
//
// 纪律:
//   · 战斗只用既有无头解算(resolveCombat + makeEnemySnap),不新写战斗管线;
//   · 加成只进 buildTribulationPanel 那一份面板 —— 预估与结算同源;
//   · 不加任何资源代价,失败也不扣修为;唯一代价是「劫影」变强(与兽关同一节奏);
//   · 破境成功后由 core/breakthrough 调 clearBtTrial 把加成收掉。

import type { CombatResult } from '@/types'
import { makeEnemySnap, resolveCombat } from './combat'
import { buildPlayerSnap } from './playerSnap'
import { createRandom, type RandomService } from '@/utils/random'
import {
  BT_TRIAL_POOL_BONUS, BT_TRIAL_RESIST_BONUS, BT_TRIAL_INTRO,
  btTrialAvailable, btTrialEnrage, btTrialFoe
} from '@/data/btTrial'
import { usePlayer } from '@/stores/player'
import { useUi } from '@/stores/ui'

export interface BtTrialView {
  /** 此刻能否试炼(大关未至界尽头) */
  available: boolean
  /** 本境界是否已试炼成功 */
  cleared: boolean
  /** 本境界败过几次(决定劫影多硬) */
  fails: number
  enrage: number
  intro: string
  /** 过关可得(界面展示;结算走同一份常量) */
  poolBonus: number
  resistBonus: number
}

/** 本境界的试炼进度(纯读) */
export function readBtTrial(): BtTrialView {
  const player = usePlayer()
  const cleared = player.btTrial?.major === player.major
  const fails = player.btTrialFails[player.major] ?? 0
  return {
    available: btTrialAvailable(player.major) && player.isMajorStep && !player.dead,
    cleared,
    fails,
    enrage: btTrialEnrage(fails),
    intro: BT_TRIAL_INTRO,
    poolBonus: BT_TRIAL_POOL_BONUS,
    resistBonus: BT_TRIAL_RESIST_BONUS
  }
}

/** 本境界试炼是否已过 —— 面板加成只认这一条 */
export function btTrialCleared(): boolean {
  const player = usePlayer()
  return player.btTrial?.major === player.major
}

/** 试炼带来的劫初气血池加项(未过关为 0) */
export function btTrialPoolBonus(): number {
  return btTrialCleared() ? BT_TRIAL_POOL_BONUS : 0
}

/** 试炼带来的渡劫减免加项(未过关为 0) */
export function btTrialResistBonus(): number {
  return btTrialCleared() ? BT_TRIAL_RESIST_BONUS : 0
}

/** 破境成功后收掉试炼加成:那一劫既已过去,影也就散了 */
export function clearBtTrial(): void {
  usePlayer().btTrial = null
}

export interface BtTrialOutcome {
  win: boolean
  result: CombatResult
  /** 败了之后劫影因何变强 */
  enrageNote: string
}

/**
 * 与劫影一战。不是大关 / 已过关 / 身死 → 返回 null 并提示,不产生战报。
 * 胜:记下「本境界已试炼」;败:只把劫影的败次 +1(不扣修为、不占次数)。
 */
export function runBtTrial(rng: RandomService = createRandom()): BtTrialOutcome | null {
  const player = usePlayer()
  const ui = useUi()
  const view = readBtTrial()
  if (!view.available) {
    ui.toast(player.dead ? '身死道消,不可再战' : '非大关,不必试炼', 'info')
    return null
  }
  if (view.cleared) {
    ui.toast('这一劫的影已照过,不必再试', 'info')
    return null
  }

  const result = resolveCombat(buildPlayerSnap(), makeEnemySnap(btTrialFoe(player.major), view.enrage), rng)
  if (result.win) {
    player.btTrial = { major: player.major, at: Date.now() }
    ui.toast('斗过劫影:这一劫的池与减免各厚一档', 'good')
    return { win: true, result, enrageNote: '' }
  }

  const next = view.fails + 1
  player.btTrialFails = { ...player.btTrialFails, [player.major]: next }
  const note = `劫影记得你 —— 它比上次更硬(${Math.round(btTrialEnrage(next) * 100)}%)`
  ui.toast('败于劫影。它只损心境,不折修为 —— 缓一缓再来', 'bad')
  return { win: false, result, enrageNote: note }
}
