// 败退之罚:历练/秘境中被打败的代价。
//
// 设计原则(与「通关要自己打」同一条线):**惩罚必须看得见、算得出、还能扛过去**。
//
//   · 渐进:输一场只受轻伤,连败才升级到重伤、道基受损 —— 不让人一把被挖掉一小时
//   · 强制退出:连败满 FAILS_TO_FORCE_OUT 场,历练中止(按实际时长照常出账)
//   · 三档伤势:轻伤 / 重伤 / 道基受损,各自的减益与时长都不同
//   · 除属性外还扣修为与资源 —— 但**不掉境界、不掉装备**(那是不可逆的,不该由一次失手决定)
//
// 与「疗伤」的关系:伤势都是 kind:'bad' 的 buff,既有的「以灵气洗去道伤」能一次清掉,
// 所以惩罚是**可解的**,不是死路。
//
// 词汇分工(ROADMAP §4.3,勿混):本文件只发 wound_light/heavy/broken 三档「败退之伤」;
// 际遇/奇缘链的「受创」后果与突破失手走的是另一个 buff「injury 道伤」——
// 来源不同、语义不同,两套并存是刻意的,不是待合并的重复。

import { gnValue, gn, type GNum } from '@/utils/gnum'
import { buffDef } from '@/data/buffs'
import { statModsText } from '@/utils/statFormat'

/**
 * 连败多少场强制退出历练。
 *
 * 高境界 3 场 —— 到那时你已有丹药、装备、灵兽可依,连败说明确实打不过,收队是对的。
 * 但**低境界必须放宽**:实测新号在起始区域 12 战能败 4 场(约 1/3 败率),
 * 若一律 3 场就退,新手会被随机性反复踢出历练 —— 那是挫败,不是教学。
 * 故按大境界给梯度:炼气 5 场,筑基 4 场,金丹及以上 3 场。
 */
export function failsToForceOut(major: number): number {
  if (major >= 2) return 3   // 金丹及以上
  if (major >= 1) return 4   // 筑基
  return 5                   // 炼气:给新手留足容错
}

/** 高境界口径的默认值(供不持有 major 的调用方与测试引用) */
export const FAILS_TO_FORCE_OUT = 3

/** 伤势档位 */
export type WoundTier = 'light' | 'heavy' | 'broken'

export interface WoundDef {
  tier: WoundTier
  buffId: string
  name: string
  /** 第几场连败起用这一档 */
  fromFails: number
}

/** 档位表:连败 1 场轻伤,2 场重伤,3 场及以上道基受损 */
export const WOUNDS: WoundDef[] = [
  { tier: 'light', buffId: 'wound_light', name: '轻伤', fromFails: 1 },
  { tier: 'heavy', buffId: 'wound_heavy', name: '重伤', fromFails: 2 },
  { tier: 'broken', buffId: 'wound_broken', name: '道基受损', fromFails: 3 }
]

/** 按连败场数取伤势(1 → 轻伤,2 → 重伤,3+ → 道基受损) */
export function woundForFails(fails: number): WoundDef {
  let out = WOUNDS[0]
  for (const w of WOUNDS) if (fails >= w.fromFails) out = w
  return out
}

export interface DefeatPenalty {
  /** 给哪一档伤势 */
  wound: WoundDef
  /**
   * 扣掉的修为**比例**(0~1)。
   *
   * 这里给比例而不是 GNum 是有原因的:扣修为走 player.loseExpPct(比例),
   * 若给绝对值,调用方很容易顺手写成 gainExp(负数) —— 而 gainExp 会
   * 静默忽略负数(守卫 `gnValue(g) <= 0 return`),结果是「罚了但一分没扣」。
   * 接口形状本身堵住这条错路。
   */
  expFrac: number
  /** 扣掉的修为绝对值(仅供展示) */
  expLoss: GNum
  /** 扣掉的灵石 */
  stoneLoss: GNum
  /** 碎掉的丹药数(整数) */
  pillLoss: number
  /** 是否因此被迫退出历练 */
  forcedOut: boolean
  /** 人话说明,供 UI 直接显示 */
  lines: string[]
}

/**
 * 算一次败退的代价。**纯函数**:不碰任何 store,给定输入就有确定的输出。
 * 落账由 applyDefeatPenalty 做,这边只负责「该罚多少」——UI 与结算读同一份。
 */
export function computePenalty(input: {
  fails: number
  major: number
  expReq: GNum
  /** 当前总修为(用于估算展示的绝对值) */
  currentExp?: GNum
  stone: GNum
  pillsOwned: number
}): DefeatPenalty {
  const { fails, major, stone } = input
  const wound = woundForFails(fails)

  // 修为:按当前**总修为**的一个比例扣。连败越深扣得越多。
  //
  // 用总修为的比例(而不是「当层需求的绝对值」)有两个好处:
  //   ① 与 loseExpPct 的语义一致,调用方不可能写错成负数丢失;
  //   ② 比例恒 < 1,天然不可能扣到掉级(掉级需要 exp 归零并触发境界回退)。
  const fracByTier: Record<WoundTier, number> = { light: 0.04, heavy: 0.1, broken: 0.2 }
  const expFrac = fracByTier[wound.tier]
  // 展示用的绝对值:按当前总修为估
  const curExp = gnValue(input.currentExp ?? { m: 0, e: 0 })
  const expLoss = gn(Math.max(0, curExp * expFrac))

  // 灵石:轻伤不扣,重伤扣 5%,道基受损扣 12%。永不扣光(至少留 1)
  const stoneFrac: Record<WoundTier, number> = { light: 0, heavy: 0.05, broken: 0.12 }
  const stoneNum = gnValue(stone) * stoneFrac[wound.tier]
  const stoneLoss = gn(Math.floor(stoneNum))

  // 丹药:道基受损时才碎丹,且最多碎 1 枚(不让人一败清空背包)
  const pillLoss = wound.tier === 'broken' && input.pillsOwned > 0 ? 1 : 0

  const forcedOut = fails >= failsToForceOut(major)

  const lines: string[] = [`身负「${wound.name}」`]
  // 「伤在哪」:只报伤名、不报代价,玩家不知道这一败到底亏了多少 —— 减益与 buffDef 同源(见 woundMods)。
  const effect = statModsText(woundMods(wound.buffId))
  if (effect) lines.push(`伤及 ${effect}`)
  if (expLoss.m > 0) lines.push(`修为损 ${formatLossExp(expLoss)}`)
  if (stoneLoss.m > 0) lines.push(`灵石散落 ${Math.round(stoneLoss.m)}`)
  if (pillLoss > 0) lines.push(`碎丹 ${pillLoss} 枚`)

  return { wound, expFrac, expLoss, stoneLoss, pillLoss, forcedOut, lines }
}

/** 修为损失的读法:走中文大数单位,免得在界面上印出一长串数字 */
function formatLossExp(g: GNum): string {
  const n = gnValue(g)
  if (n >= 1e8) return `${(n / 1e8).toFixed(2)}亿`
  if (n >= 1e4) return `${(n / 1e4).toFixed(1)}万`
  return `${Math.round(n)}`
}

/**
 * 伤势的实际减益(只读副本)。
 *
 * 唯一读法:败退说明的「伤及 …」与状态卡的减益行都走这里,数值取自 data/buffs 的
 * buffDef.mods —— 不许在别处再抄一份,否则界面说的和结算扣的会分家。
 */
export function woundMods(buffId: string): Record<string, number> {
  const def = buffDef(buffId)
  return def ? { ...(def.mods as Record<string, number>) } : {}
}

// ---------- 落账 ----------

import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { useCultivation } from '@/stores/cultivation'
import { useInventory } from '@/stores/inventory'
import { useGame } from '@/stores/game'

/**
 * 把一次败退的惩罚真正落账,并返回可读的说明行。
 *
 * 这是唯一出口:历练的普通战败、首领战败、秘境失手都走它 ——
 * 免得三处各罚一套,玩家看到的与账上扣的对不上。
 */
export function applyDefeatPenalty(fails: number): DefeatPenalty {
  const player = usePlayer()
  const res = useResources()
  const cult = useCultivation()
  const inv = useInventory()

  const pillsOwned = Object.values(inv.pills).reduce((a, b) => a + (b > 0 ? b : 0), 0)
  const penalty = computePenalty({
    fails,
    major: player.major,
    expReq: player.expReq,
    currentExp: player.exp,
    stone: res.spiritStone,
    pillsOwned
  })

  // ① 伤势 buff:先清旧的同类伤势再上新的,避免「轻伤 + 重伤」并排显示、语义打架
  cult.clearWounds()
  cult.addBuff(penalty.wound.buffId, Date.now())

  // ② 修为:按比例扣,天然不到掉级。
  //
  // 不能用 gainExp(负数)—— 它开头是 `if (gnValue(g) <= 0) return`,
  // 负数会被静默忽略(那条守卫是给「只加不减」的正常收益路径用的,
  // 我第一版就踩了这个坑:罚了但一分没扣)。走 store 既有的 loseExpPct。
  if (penalty.expFrac > 0) player.loseExpPct(penalty.expFrac)

  // ③ 灵石:散落但不扣光
  if (gnValue(penalty.stoneLoss) > 0) res.spendStone(penalty.stoneLoss)

  // ④ 碎丹
  if (penalty.pillLoss > 0) inv.breakOnePill()

  useGame().track('defeats')

  const lines = [...penalty.lines]
  if (penalty.forcedOut) lines.push(`连败 ${failsToForceOut(player.major)} 阵,不得不退出历练`)
  return { ...penalty, lines }
}
