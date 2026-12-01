// 唯一的成长曲线模块。玩家三维、敌人三维、装备基线、经验需求、
// 灵石掉落全部从这里出发 —— 「一条曲线管三张嘴」是全游戏数值纪律:
// 任何一侧想要新的强度轴,先改这里,再改数据,不许在业务代码里藏倍率。

import { gn, type GNum } from '@/utils/gnum'
import { cfg } from '@/core/remoteConfig'
import {
  BT_FAIL_EXP_LOSS, BT_MAJOR_BASE_RATE, BT_MAJOR_RATE_STEP, BT_MINOR_BASE_RATE, BT_MINOR_LOSS_FLOOR,
  BT_MINOR_LOSS_STEP, BT_MINOR_RATE_STEP,
  BT_RATE_CEIL, BT_RATE_FLOOR, BT_SCAR_POOL_CAP, BT_SCAR_POOL_STEP,
  BT_STREAK_BONUS_CAP, BT_STREAK_BONUS_STEP, BUILDING_COST_GROWTH,
  COMBAT_ATTACK_BASE, COMBAT_DEFENSE_BASE,
  COMBAT_HP_BASE, COMBAT_MAJOR_GROWTH, COMBAT_SUB_GROWTH, CULT_BASE, CULT_LATE_GROWTH, CULT_MAJOR_GROWTH,
  CULT_SUB_GROWTH, DAO_FRUIT_PER_MAJOR, ENEMY_GEAR_BASE, ENEMY_GEAR_GROWTH, EXP_BASE, EXP_LATE_GROWTH,
  EXP_MAJOR_GROWTH, EXP_SUB_GROWTH, GONGFA_UP_COST_BASE, LATE_COMBAT_GROWTH, LATE_SPLIT_MAJOR,
  QI_CAP_BASE, QI_CAP_LATE_GROWTH, QI_CAP_MAJOR_GROWTH, QI_CAP_SUB_GROWTH, QI_REGEN_BASE, QI_REGEN_LATE_GROWTH,
  QI_REGEN_MAJOR_GROWTH, STONE_BASE, STONE_TIER_GROWTH, SUB_PER_MAJOR, TRIB_WAVES_BASE, WORLD_STEP_EXP_MULT,
  POWER_ATK_W, POWER_DEF_W, POWER_HP_W
} from '@/data/constants'

/** 人间界内走一条底数,出界换另一条:曲线形状同构原作,底数为归墟纪自调 */
function earlyLate(major: number): { early: number; late: number } {
  return { early: Math.min(major, LATE_SPLIT_MAJOR), late: Math.max(0, major - LATE_SPLIT_MAJOR) }
}

export function majorCombatFactor(major: number): number {
  const { early, late } = earlyLate(major)
  return COMBAT_MAJOR_GROWTH ** early * LATE_COMBAT_GROWTH ** late
}

export function realmScale(major: number, sub: number): number {
  return majorCombatFactor(major) * COMBAT_SUB_GROWTH ** sub
}

/** 区域阶 → 境界位:一阶对一境,小层恒 0。
 *  敌人强度 = 「该境圆满玩家的基础线」再乘 danger,由调用端负责。 */
export function tierToMajor(tier: number): number {
  return Math.max(0, tier - 1)
}

export function powerScale(tier: number): number {
  return realmScale(tierToMajor(tier), 0)
}

export function baseCombatStats(major: number, sub: number) {
  const s = realmScale(major, sub)
  return { attack: s * COMBAT_ATTACK_BASE, defense: s * COMBAT_DEFENSE_BASE, maxHp: s * COMBAT_HP_BASE }
}

/** 敌人携带的装备等效强度:随阶缓涨,让高区小怪永远比低区玩家强一截。
 *  后台可调数值 `enemyPower` 的**唯一接入点** —— 敌人三维在三处(战斗/禁地/推演)
 *  都从这里取,一个倍率即全局改难度。 */
export function enemyGearFactor(tier: number): number {
  return ENEMY_GEAR_BASE * ENEMY_GEAR_GROWTH ** (tier - 1) * cfg('enemyPower')
}

// ---------- 修为 / 灵气 ----------

/** 当前小层升下一层所需经验。圆满层(s=SUB-1)升大境界 = 世界壁,单独加倍。 */
export function expRequirement(major: number, sub: number): GNum {
  const { early, late } = earlyLate(major)
  const worldStep = sub >= SUB_PER_MAJOR - 1 ? WORLD_STEP_EXP_MULT : 1
  return gn(EXP_BASE * EXP_MAJOR_GROWTH ** early * EXP_LATE_GROWTH ** late * EXP_SUB_GROWTH ** sub * worldStep)
}

/** 修为速率的唯一来源:被动修炼、战斗/丹药经验的换算基数都用它的返回值，
 *  故后台可调数值 `expRate` 的**唯一接入点**就是这里（乘在最后，不改曲线形状）。 */
export function baseCultPerSec(major: number, sub: number): number {
  const { early, late } = earlyLate(major)
  return CULT_BASE * CULT_MAJOR_GROWTH ** early * CULT_LATE_GROWTH ** late * CULT_SUB_GROWTH ** sub * cfg('expRate')
}

export function qiCap(major: number, sub: number): number {
  const { early, late } = earlyLate(major)
  return QI_CAP_BASE * QI_CAP_MAJOR_GROWTH ** early * QI_CAP_LATE_GROWTH ** late * QI_CAP_SUB_GROWTH ** sub
}

export function baseQiRegen(major: number): number {
  const { early, late } = earlyLate(major)
  return QI_REGEN_BASE * QI_REGEN_MAJOR_GROWTH ** early * QI_REGEN_LATE_GROWTH ** late
}

/** 突破耗灵气 = 上限 × 固定比例:永远留六成底,「一鼓作气」才有实感 */
/**
 * 按「占上限几成」折算灵气消耗 —— 三途(稳进 60% / 险进 25% / 参悟 40%)付的价不同,
 * 但折算口径只此一处。原 `breakthroughQiCost(cap)` 已被它收编(定值即参悟那条)。
 */
export function breakthroughQiCostOf(qiCapValue: number, ratio: number): number {
  return Math.floor(qiCapValue * ratio)
}

// ---------- 突破 / 渡劫 ----------

/** 小层 0.95 起、每层 −0.03;大关 0.78 起、每境 −0.05。钳 [0.15, 0.98]。 */
export function breakthroughBaseRate(majorStep: boolean, at: number): number {
  const raw = majorStep ? BT_MAJOR_BASE_RATE - BT_MAJOR_RATE_STEP * at
    : BT_MINOR_BASE_RATE - BT_MINOR_RATE_STEP * at
  return Math.min(BT_RATE_CEIL, Math.max(BT_RATE_FLOOR, raw))
}

export function tribulationWaves(major: number): number {
  return TRIB_WAVES_BASE + Math.min(major, 9)
}

/**
 * 连败保底率:小关连败后下次的成功率补偿,每败一次加一档、封顶。
 *
 * 只对小关计 —— 大关走天劫不掷率(保底挂上去就是假功能)。返回值为
 * 叠加到 `breakthroughBaseRate` 上的**加项**,由 breakthrough.ts 与既有
 * 词条/运气同在一条 `Math.min(BT_RATE_CEIL, ...)` 里钳制,不破 single-source。
 */
export function breakthroughStreakBonus(streak: number): number {
  return Math.min(BT_STREAK_BONUS_CAP, Math.max(0, Math.floor(streak)) * BT_STREAK_BONUS_STEP)
}

/**
 * 劫痕加成:大关渡劫连败的累积补偿,每留一道痕,下次渡劫**劫初气血池**厚一档、封顶。
 *
 * 大关不掷率,故保底不挂在「率」上,而是折进渡劫面板的气血池 ——
 * 面板是 `tribulationEstimate` 与 `traceTribulation` 的唯一同源,
 * 挂在这里等于「面板说的池深就是结算的池深」,不另造第二套口径。
 */
export function breakthroughScarBonus(scar: number): number {
  return Math.min(BT_SCAR_POOL_CAP, Math.max(0, Math.floor(scar)) * BT_SCAR_POOL_STEP)
}

/**
 * 小关修为折损:连败越久,败的代价越轻 —— 从 BT_FAIL_EXP_LOSS 起,每连败减一档,
 * 到 BT_MINOR_LOSS_FLOOR 封底(连败 4~5 次即到底)。
 *
 * 与 `breakthroughStreakBonus` 是同一件事的两面:一个抬高下次赢面,一个压低本次代价。
 * 面板预告的折损与真实结算的折损共用这一行(breakthrough.ts 两处都取自 info.failure),
 * 不破 single-source。大关不走此函数(仍用 BT_FAIL_EXP_LOSS / BT_YIELD_EXP_LOSS)。
 */
export function breakthroughMinorLossPct(streak: number): number {
  return Math.max(BT_MINOR_LOSS_FLOOR, BT_FAIL_EXP_LOSS - Math.max(0, Math.floor(streak)) * BT_MINOR_LOSS_STEP)
}

// ---------- 经济 / 消耗 ----------

export function stoneByTier(tier: number, n: number): GNum {
  return gn(STONE_TIER_GROWTH ** (tier - 1) * STONE_BASE * n * 0.1)
}

export function gongfaUpCost(quality: number, level: number): number {
  return Math.ceil(GONGFA_UP_COST_BASE * (1 + 0.6 * quality) * 1.45 ** level)
}

/**
 * 建筑升级成本 = 平底基数 × 等级成长 × **玩家当前阶的灵石尺度**。
 *
 * ⚠️ 2026-10 实测记录的旧缺口(比审计说的更严重):
 *   此前 buildingCost 只看 `costBase × 1.7^level`,**完全不含阶**。
 *   而灵石收入是按阶复利的(STONE_TIER_GROWTH=1.9)。实测满级总成本 vs t12 挂机收入:
 *     洞府 1603 石 → 0.02 小时(1.2 分钟!)
 *     灵田 11423 石 → 0.16 小时(9.6 分钟)
 *     灵泉台 142785 石 → 2.04 小时
 *   也就是说**六座建筑在 t12 挂机下全部是「一泡茶就满」**,建筑这条成长维度实质已死。
 *
 * 修法:乘`stoneTierScale(tier)` —— 同一座灵田在 t1 便宜、在 t12 昂贵,
 * 于是升级顺序变成真决策(先升哪座、先攒多久再升),且与全局灵石曲线同源、不开第二套数值。
 *
 * 口径用 `stoneByTier(tier, 1)` 的**相对值**(除以 tier1)而不是绝对值,
 * 这样 t1 的成本与改动前逐字相同(不破坏早期节奏),只把高阶拉起来。
 */
export function buildingCost(costBase: number, level: number, tier = 1): { stone: GNum } {
  const base = costBase * BUILDING_COST_GROWTH ** level
  return { stone: gn(base * stoneTierScale(tier)) }
}

/**
 * 阶 → 建筑成本倍率(以 t1 为 1.0)。
 *
 * 取 STONE_TIER_GROWTH^(t-1)× BUILDING_TIER_SCALE^((t-1)/2) 的混合:
 * 纯 STONE_TIER_GROWTH(=1.9^11 = 1164.9)实测过 —— t12 下灵泉台要 2380 小时(≈100 天)才满级,
 * 太重、变成「反正升不满」的假选项。混入平方根项把高阶压到合理量级。
 *
 * 口径:BUILDING_TIER_SCALE^((t-1)/2) 让每阶只涨 √1.9 ≈ 1.378 倍,
 * 于是 t12 倍率 ≈ 1164.9/1.9^5.5 ≈ 54×(实测灵泉台 ≈ 110 小时 ≈ 4~5 天挂机,像个真目标)。
 * t1 仍是 1.0(逐字同改动前),早期节奏不动。
 */
export const BUILDING_TIER_SCALE = STONE_TIER_GROWTH

export function stoneTierScale(tier: number): number {
  const t = Math.min(12, Math.max(1, Math.floor(tier)))
  return STONE_TIER_GROWTH ** (t - 1) / BUILDING_TIER_SCALE ** ((t - 1) / 2)
}

// ---------- 统一结算尺 ----------

/** 全游戏唯一「一段时间值多少经验」的出口:丹药/事件/战斗奖励同尺。
 *  cap 语义:该笔收益不超过当前层需求的 cap 比例(防一丹跳境)。 */
export function expFromSecs(req: GNum, secs: number, cultPerSec: number, cap: number): GNum {
  const raw = cultPerSec * secs
  const lim = req.m * 10 ** req.e * cap
  return gn(Math.min(raw, lim))
}

/** 三维 → 战力分:UI 评级与「一键换装」共用同一定义 */
export function powerScore(attack: number, defense: number, maxHp: number): number {
  return attack * POWER_ATK_W + defense * POWER_DEF_W + maxHp * POWER_HP_W
}

/**
 * 门禁的「均势点」战力比:玩家战力达到守层者的这个比例,才谈得上五成把握。
 *
 * 0.98 是**实测量出来的**,不是拍的 —— 真跑解算扫过禁地各层:
 * 战力比 0.964 → 胜率 11%,0.983 → 48%,1.002 → 82%,1.045 → 100%;
 * 再往下(0.94 以下)场场必败,再往上近乎稳赢。
 *
 * 只此一份:禁地门禁(「不足者不得闯」)用它。**真实胜率一律走
 * combat.sampleWinRate 真跑取样**,不拿公式去猜 —— 同一份解算,才是同一份真值。
 */
export const EVEN_WIN_RATIO = 0.98

/** 一世积累的道果:Σ(境次)×常量 + 每三层 +1 —— 跨世复利的种子 */
export function daoFruitGain(major: number, sub: number): number {
  let sum = 0
  for (let i = 0; i <= major; i++) sum += (i + 1) * DAO_FRUIT_PER_MAJOR
  return sum + Math.floor(sub / 3)
}
