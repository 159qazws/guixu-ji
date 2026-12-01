// 劫前试炼:大关引劫之前,先与「劫影」斗一场。
//
// 定位:兽关考战力,天劫考护持,试炼考**临场**——
//   打过了,这道劫你已照过一次面,劫初气血池厚一截、减免也多一档;
//   打不过不扣修为、不占次数,只是「劫影」记得你,下次更硬。
//
// 纪律:
//   · 试炼只是一场普通无头解算(resolveCombat),复用兽关那套 makeEnemySnap,
//     不新写战斗管线;加成只进 buildTribulationPanel 的同一份面板(预估与结算同源)。
//   · 加成只对**本境界这一劫**有效:破境成功后由 core/breakthrough 清掉。

import type { CombatSkill, EnemyDef } from '@/types'
import { MAX_MAJOR } from './realms'

const S = (name: string, mult: number, rate: number, extra: Partial<CombatSkill> = {}): CombatSkill =>
  ({ name, mult, rate, ...extra })

/** 试炼胜过:劫初气血池加一截(与劫痕同一条口子,直接并进 panel.pool) */
export const BT_TRIAL_POOL_BONUS = 0.15
/** 试炼胜过:渡劫减免加一档(直接并进 panel.resist) */
export const BT_TRIAL_RESIST_BONUS = 0.03
/** 每败一次,劫影强一分(与兽关同一节奏:线性 +8%,八层封顶) */
export const BT_TRIAL_ENRAGE_STEP = 0.08
export const BT_TRIAL_ENRAGE_CAP = 8

/** 劫影的强度:略低于兽关(它不是那道硬关),但比寻常敌人硬 */
export const BT_TRIAL_FOE = {
  name: '劫影',
  icon: '☁',
  hpMult: 2.2,
  atkMult: 1.3,
  defMult: 1.1,
  speed: 1.0,
  skills: [
    S('影动', 1.5, 35, { controlType: '昏睡', controlValue: 60 }),
    S('劫息', 1.1, 25, { hits: 2 })
  ],
  isBoss: false
} as const

/** 劫前的说明(界面上说清你要面对什么) */
export const BT_TRIAL_INTRO = '劫云未落,先映出你自己的影子 —— 与它照过面,真劫落下时才不慌。'

/** 劫影使者:按玩家境界取模板阶(与大关锚定阶同一口径) */
export function btTrialFoe(major: number): EnemyDef {
  const tier = Math.min(12, Math.max(1, Math.floor(major) + 1))
  return {
    id: 'bt_trial',
    name: BT_TRIAL_FOE.name,
    icon: BT_TRIAL_FOE.icon,
    tier,
    hpMult: BT_TRIAL_FOE.hpMult,
    atkMult: BT_TRIAL_FOE.atkMult,
    defMult: BT_TRIAL_FOE.defMult,
    speed: BT_TRIAL_FOE.speed,
    skills: [...BT_TRIAL_FOE.skills],
    isBoss: false
  }
}

/** 劫影的强化倍率(败一次加一层,封顶) */
export function btTrialEnrage(fails: number): number {
  const n = Math.min(BT_TRIAL_ENRAGE_CAP, Math.max(0, Math.floor(fails) || 0))
  return 1 + n * BT_TRIAL_ENRAGE_STEP
}

/** 该境界是否还有下一境可渡(界尽头不设试炼) */
export function btTrialAvailable(major: number): boolean {
  return major >= 0 && major < MAX_MAJOR
}
