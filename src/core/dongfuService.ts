// 洞府日课(规格书 §9.1):饮灵泉 / 吟诗作赋 / 抚琴 / 入梦。
//
// 效果一律挂到既有真实标量上,不新造数值曲线(数值在 data/constants):
//   · 修为类 → expFromSecs(当层需求, 秒数, cultPerSec, cap) —— 与「服丹」同一条出口;
//   · 阅历类 → 十一货币出口 res.addCurrency('yueli', n) —— 与客栈抽碎片/塔读同一账本;
//   · 入梦   → 直接推一次在线生产 advanceProduction(「离线 = 同函数更大 dt」的老纪律)。
//
// 次数刹车统一走 stores/dongfu.recordActivity:达今日上限即**先问后扣**,不先落效果再补 ——
// 与「丹达周限不扣药」同一条纪律。

import { useDongfu } from '@/stores/dongfu'
import { useGame } from '@/stores/game'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { useUi } from '@/stores/ui'
import {
  ACT_CHANT_SEC, ACT_CHANT_YUELI, ACT_DREAM_DIAMOND, ACT_DREAM_SEC, ACT_QIN_YUELI, ACT_SPRING_SEC
} from '@/data/constants'
import { fmtG } from '@/utils/format'
import { gnValue } from '@/utils/gnum'
import { expFromSecs } from './formulas'
import { advanceProduction } from './tick'
import type { DongfuActivityId } from '@/data/dongfuActivities'

/** 一次日课的等效闭关上限:与服丹同为「当层需求的一半」,不许一桩日课越过当层大半 */
const ACT_EXP_CAP = 0.5

export interface ActivityOutcome {
  ok: boolean
  reason: string
  /** 落账摘要(成功时给界面/提示用;失败为空串) */
  text: string
}

/** 共同闸门:入道否 / 身死否 / 今日是否已做过。只读不写,写账留给各动作。 */
function guard(id: DongfuActivityId, now: number): { ok: boolean; reason: string } {
  if (!useGame().started) return { ok: false, reason: '尚未入道' }
  if (usePlayer().dead) return { ok: false, reason: '身死道消,且待转世' }
  const dong = useDongfu()
  if (dong.actRemaining(id, now) <= 0) return { ok: false, reason: '今日已做过这一桩,明朝再来' }
  return { ok: true, reason: '' }
}

/** 折算等效闭关修为入账(与挂机/服丹同一把尺),返回展示文本 */
function grantExp(secs: number): string {
  const player = usePlayer()
  const g = expFromSecs(player.expReq, secs, player.cultPerSec, ACT_EXP_CAP)
  player.gainExp(g)
  return `修为 +${fmtG(g)}`
}

/** 饮灵泉:一桩只补修为的静功(半时辰闭关)。 */
export function doDrinkSpring(now = Date.now()): ActivityOutcome {
  const gate = guard('drink_spring', now)
  if (!gate.ok) return { ok: false, reason: gate.reason, text: '' }
  useDongfu().recordActivity('drink_spring', now)
  const text = grantExp(ACT_SPRING_SEC)
  useUi().toast(`饮灵泉:${text}`, 'good')
  return { ok: true, reason: '', text }
}

/** 吟诗作赋:修为 + 阅历,一桩两得。 */
export function doChant(now = Date.now()): ActivityOutcome {
  const gate = guard('chant', now)
  if (!gate.ok) return { ok: false, reason: gate.reason, text: '' }
  useDongfu().recordActivity('chant', now)
  useResources().addCurrency('yueli', ACT_CHANT_YUELI)
  const text = `${grantExp(ACT_CHANT_SEC)} · 阅历 +${ACT_CHANT_YUELI}`
  useUi().toast(`吟诗作赋:${text}`, 'good')
  return { ok: true, reason: '', text }
}

/** 抚琴:只出阅历 —— 与吟诗错开,各自独立的一次日课。 */
export function doQin(now = Date.now()): ActivityOutcome {
  const gate = guard('qin', now)
  if (!gate.ok) return { ok: false, reason: gate.reason, text: '' }
  useDongfu().recordActivity('qin', now)
  useResources().addCurrency('yueli', ACT_QIN_YUELI)
  const text = `阅历 +${ACT_QIN_YUELI}`
  useUi().toast(`抚琴:${text}`, 'good')
  return { ok: true, reason: '', text }
}

/** 入梦当前要花的钻石(首次免费用掉之前为 0)—— 界面与扣费共用同一个判据。 */
export function dreamDiamondCost(): number {
  return useDongfu().dreamFreeUsed ? ACT_DREAM_DIAMOND : 0
}

/**
 * 入梦:挂机加速两个时辰 —— 直接推一次在线生产,与挂机/离线同一条 advanceProduction 出口。
 * 首次免费,其后每回耗钻石。免费那一份跨世重置(随洞府一起归零,见 dongfu.resetForRebirth)。
 *
 * 注:历练是「按真实时间戳推进」的派遣系统,不在这条 dt 推进之列 —— 入梦只加速挂机产出。
 */
export function doDream(now = Date.now()): ActivityOutcome {
  const gate = guard('dream', now)
  if (!gate.ok) return { ok: false, reason: gate.reason, text: '' }
  const dong = useDongfu()
  const res = useResources()
  const cost = dreamDiamondCost()
  // 先问后扣:钱不够就一步都不动(与 spendStone 同一条纪律)
  if (cost > 0 && gnValue(res.currencyOf('zuanshi')) < cost) {
    return { ok: false, reason: `钻石不足(需 ${cost})`, text: '' }
  }
  dong.recordActivity('dream', now)
  if (cost > 0) res.spendCurrency('zuanshi', cost)
  dong.dreamFreeUsed = true
  advanceProduction(ACT_DREAM_SEC, now)
  const text = `挂机推进 ${ACT_DREAM_SEC / 3600} 时辰`
  useUi().toast(`入梦:${text}`, 'good')
  return { ok: true, reason: '', text }
}
