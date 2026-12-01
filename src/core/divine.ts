// 八卦摊:坊市角落里的卦摊,花灵石抽**项目已有法宝**(data/artifacts 那 18 件,
// 不新造一件)。完全单机 —— 不接真钱、不接钻石,灵石是唯一卦资,法宝精华是唯一保底。
//
// 与现有系统的接口纪律:
//   · 卦池 = artifactsAtTier(玩家当前阶),与首领掉落(loot.ts)同一个池函数;
//   · 抽到新法宝走 endgame.addArtifact(首领掉落的同一个去重入口),不另保持有结构;
//   · 卦资走 resources.spendStone(扣费原子纪律),定价走 stoneByTier(经济唯一曲线);
//   · 「日」走 core/daily 的 UTC 日编号,全项目只有这一条日界。
// 本文件只放纯函数与常量,store 动作在 stores/divine.ts。

import type { RandomService } from '@/utils/random'
import type { GNum } from '@/utils/gnum'
import { artifactsAtTier, type ArtifactDef } from '@/data/artifacts'
import { stoneByTier } from './formulas'
import { dayNumberOf } from './daily'

/** 卦摊看的阶 = 大境界 + 1,封顶 12 —— 与坊市 market store 同一口径 */
export const DIVINE_TIER_CAP = 12

/**
 * 单卦卦资的 stoneByTier 档量:价 = stoneByTier(玩家阶, DIVINE_STONE_N)。
 * 一阶时 = 12 × 1.9^0 × 40 × 0.1 = 48 灵石,约是半日打怪的零花;
 * 往后每阶 ×1.9,与坊市/秘境门票同一把尺,不另立曲线。
 */
export const DIVINE_STONE_N = 40

/**
 * 品质权重:品质越高越低,对标「紫物稀有」的体感。
 *
 * 建议档是 100/55/28/12/5,但满池(tier 12)里有 5 件 q5 法宝,若 q5 单件权重给 5,
 * q5 一档的总占比会到 5×5/534 ≈ 4.7% —— 十卦两件橙,不稀有,紫物体感破产。
 * 故 q5 单件权重从 5 微降到 2:满池总权 519 下,q5 档占比 10/519 ≈ 1.93%、
 * 单件 0.39%(满池抽中**指定**一件 q5 期望约 260 卦),q5 主要靠精华保底换取 ——
 * 这正是保底存在的理由。其余四档维持建议值。
 */
export const DIVINE_WEIGHT_BY_QUALITY: Record<number, number> = {
  1: 100,
  2: 55,
  3: 28,
  4: 12,
  5: 2
}

/**
 * 重复卦折精:已拥有的法宝不发第二件(endgame.addArtifact 自带去重),
 * 当场化作「法宝精华」。品质越高折得越多:5/10/20/40/80。
 */
export const ESSENCE_GAIN_BY_QUALITY: Record<number, number> = {
  1: 5,
  2: 10,
  3: 20,
  4: 40,
  5: 80
}

/** 精华账上限:坏档/改档裁剪用,正常游玩几辈子也摸不到 */
export const ESSENCE_CAP = 999_999

/**
 * 精华保底兑价表(按品质)。
 *
 * 推导(满池口径,总权 W = 2×100 + 3×55 + 3×28 + 5×12 + 5×2 = 519):
 *   抽中**指定一件** q 品法宝的期望卦数 E_q = W / 单件权重 w_q:
 *     q1 5.19 卦 / q2 9.44 / q3 18.54 / q4 43.25 / q5 259.5
 *   满持有后每卦必为重复件,每卦的折精期望 = Σ(档总权 × 档折精)/W
 *     = (200×5 + 165×10 + 84×20 + 60×40 + 10×80)/519 ≈ 14.5 精华/卦。
 *   取一卦的精华等价 K = 15(略高于 14.5:保底买的是「确定性」,不该比硬抽期望更便宜),
 *   兑价 = round(E_q × K),再取整到好读的数:
 *     q1 80 / q2 150 / q3 280 / q4 650 / q5 4000。
 *   即兑一件 q5 约需 267 卦的重复折精 —— 与硬抽期望 259.5 卦同量级,
 *   保底不改变获取速率,只把「260 卦还歪了」的运气折成确定性。
 */
export const ESSENCE_COST_BY_QUALITY: Record<number, number> = {
  1: 80,
  2: 150,
  3: 280,
  4: 650,
  5: 4000
}

/** 玩家大境界 → 卦摊阶(与坊市同口径:阶 = 大境界 + 1,封顶 12) */
export function divineTierOf(major: number): number {
  return Math.min(DIVINE_TIER_CAP, Math.max(0, Math.floor(major)) + 1)
}

/** 该阶卦池:与首领掉落完全同源(artifactsAtTier),摊里没有怪身上掉不出的货 */
export function divinePool(tier: number): ArtifactDef[] {
  return artifactsAtTier(Math.max(1, tier))
}

/** 单件法宝的入卦权重(品质表查不到按 0:不进池) */
export function artifactWeight(a: ArtifactDef): number {
  return Math.max(0, DIVINE_WEIGHT_BY_QUALITY[a.quality] ?? 0)
}

/**
 * 按品质权重在卦池中抽一件(走项目唯一的 RandomService,不放任 Math.random)。
 * 空池返回 undefined —— 由调用端决定如何回绝,纯函数不替业务拿主意。
 */
export function drawArtifact(pool: readonly ArtifactDef[], rng: RandomService): ArtifactDef | undefined {
  if (!pool.length) return undefined
  return rng.weighted(pool, artifactWeight)
}

/** 某品质档在给定卦池中的理论占比(0~1;空池为 0):供测试钉死分布,不靠采样碰运气 */
export function qualityShare(pool: readonly ArtifactDef[], quality: number): number {
  let total = 0
  let hit = 0
  for (const a of pool) {
    const w = artifactWeight(a)
    total += w
    if (a.quality === quality) hit += w
  }
  return total > 0 ? hit / total : 0
}

/** 单卦卦资:一阶 48 灵石,随阶 ×1.9(石价唯一出口 stoneByTier) */
export function divinePrice(tier: number): GNum {
  return stoneByTier(Math.max(1, tier), DIVINE_STONE_N)
}

/**
 * 今日首卦是否免费:lastFreeDay = 上次用掉免费卦的 UTC 日编号
 * (0 = 从未卜过,首日也算新一天 —— 与 daily 签到同一语义)。
 * 纯判定,不写账;消费免费卦由 store 原子地落 lastFreeDay。
 */
export function canFreeDraw(lastFreeDay: number, now: number): boolean {
  return lastFreeDay !== dayNumberOf(now)
}

/** 重复件折精数量(非法品质给 0,不凭空发精华) */
export function essenceForDuplicate(quality: number): number {
  return ESSENCE_GAIN_BY_QUALITY[quality] ?? 0
}

/** 保底兑价(品质非法抛错:调用端必须先确认是真实法宝) */
export function essenceCostOf(quality: number): number {
  const cost = ESSENCE_COST_BY_QUALITY[quality]
  if (!cost) throw new Error(`unknown artifact quality: ${quality}`)
  return cost
}

/**
 * 兑换资格:法宝真实存在,且其 fromTier 已到(卦池按玩家阶解锁)。
 * 未到阶的货看得见卦影、摸不到实物 —— 拒在这一处,store 不另写判断。
 */
export function canRedeemArtifact(def: ArtifactDef | undefined, tier: number): boolean {
  return !!def && def.fromTier <= tier
}
