import type { RegionDef } from '@/types'
import { gn, type GNum } from '@/utils/gnum'
import { OFFLINE_EFFICIENCY, EXPLORE_BATTLE_INTERVAL } from '@/data/constants'
import { cfg } from '@/core/remoteConfig'
import { DAILY_BATTLE_CAP } from '@/data/tables/battleConst'
import { type MapDef } from '@/data/tables/maps'
import { mapEncounterOf } from '@/data/tables/mapEncounters'
import { ENEMIES } from '@/data/enemies'

// 离线「按层挂机结算」的纯核心:每场耗时估算、日上限、层数倍率、逐场结算。
// 原先内嵌在 core/offline.ts;这里抽出纯部分,使 core/settle/offline 的服务端
// 可复用结算能在无 Pinia 环境下复用同一套公式(core/offline.ts 原样 re-export)。

/** 每场战斗基础耗时(秒):基准速度下对齐在线遭遇间隔 EXPLORE_BATTLE_INTERVAL */
export const BATTLE_TIME_BASE_SEC = EXPLORE_BATTLE_INTERVAL
/** 速度对战斗耗时的折算系数(边际递减):速度越高,单场打得越快 */
export const BATTLE_SPEED_TIME_FACTOR = 0.01
/** 单场耗时下限(秒):再快也得打完一套 */
export const BATTLE_TIME_MIN_SEC = 1
/** 默认层深标尺:41 层满额(旧口径;实际结算一律传本图 floors) */
export const OFFLINE_FLOOR_REWARD_BASE_FLOORS = 41
/** 同一地图内每深一层,离线收益的加成步长(§10.3「层数越高收益越好」) */
export const OFFLINE_FLOOR_REWARD_STEP = 0.05
/**
 * 每深一层所需的挂机场数:层深是「在这张图扎根」的进度,不是一次离线就能走完的。
 * 20 场 ≈ 基准速度下 400 息;30 层的图满层 ≈ 600 场,140 层的图 ≈ 2800 场。
 */
export const FLOOR_BATTLES_PER_STEP = 20
/** 层数收益加成上限(防止深图收益无限膨胀) */
export const OFFLINE_FLOOR_REWARD_CAP = 3
/** 离线逐场模拟掉落的场数上限(经验/金币按全量场数结算,掉落只抽样到此处防卡顿) */
export const OFFLINE_LOOT_SIM_CAP = 120
/** 打怪入口类型:天机副本 / 禁地 BOSS 不计入日上限(§10.4) */
export type BattleEntryKind = 'map' | 'tianji' | 'jindi'

/** 由队伍速度推算单场战斗耗时(秒):速度越高越快,下限 1 秒 */
export function estimateBattleTime(speed: number): number {
  const s = Number.isFinite(speed) ? Math.max(0, speed) : 0
  const raw = BATTLE_TIME_BASE_SEC / (1 + s * BATTLE_SPEED_TIME_FACTOR)
  return Math.max(BATTLE_TIME_MIN_SEC, raw)
}

/** 是否豁免每日打怪上限:天机副本/禁地 BOSS 豁免,或地图自身声明不计入(§10.4) */
export function isBattleCapExempt(countsTowardDailyCap: boolean, kind: BattleEntryKind = 'map'): boolean {
  if (kind === 'tianji' || kind === 'jindi') return true
  return !countsTowardDailyCap
}

/**
 * 层数收益倍率:第 1 层为基准,满层封顶 OFFLINE_FLOOR_REWARD_CAP(3 倍)。
 *
 * 步长由**本图层数**派生(2 / (floors - 1)),使 20~140 层的 48 张图落在同一把尺子上:
 * 每张图走到自己最深一层都恰好 3 倍,而不是「41 层之前封顶、41 层之后白走」——
 * 旧版统一 0.05 步长意味着 20 层的浅图永远够不到 3 倍、140 层的深图后 99 层毫无意义。
 * 不传 floors 时沿用 41 层旧口径(既有断言与外部调用签名不受影响)。
 */
export function floorRewardMult(floor: number, floors = OFFLINE_FLOOR_REWARD_BASE_FLOORS): number {
  const f = Number.isFinite(floor) ? Math.max(1, Math.floor(floor)) : 1
  const n = Number.isFinite(floors) ? Math.max(1, Math.floor(floors)) : OFFLINE_FLOOR_REWARD_BASE_FLOORS
  if (n > 1 && f >= n) return OFFLINE_FLOOR_REWARD_CAP
  const step = n > 1 ? (OFFLINE_FLOOR_REWARD_CAP - 1) / (n - 1) : 0
  return Math.min(OFFLINE_FLOOR_REWARD_CAP, 1 + (f - 1) * step)
}

/**
 * 本图在某层数的「每场实际产出」(已含层深倍率,未取整)。
 *
 * 挂机页预览与离线结算共用这一把尺(预览即结算):UI 不再自己乘倍率,
 * 否则卡片上写的每场经验会和实际到账差一个层深加成。
 */
export function effectiveBattleYield(map: MapDef, floor: number): { expPerBattle: number; coinPerBattle: number } {
  const mult = floorRewardMult(floor, map.floors)
  return {
    expPerBattle: map.expPerBattle * mult,
    coinPerBattle: map.coinPerBattle * mult
  }
}

export interface MapSettleResult {
  /** 实际结算(有收益)的场数 */
  battles: number
  /** 超日上限、无收益的场数 */
  overflow: number
  /** 单场耗时(秒,由速度推算) */
  perBattleSec: number
  /** 层数收益倍率 */
  floorMult: number
  /** 本趟推进的层数(每 FLOOR_BATTLES_PER_STEP 场深一层,封顶本图 floors) */
  floorsGained: number
  /** 结算后的层数(只增;由调用方 setMaxFloor 写回) */
  floorAfter: number
  /** 打怪所得修为 */
  exp: GNum
  /** 打怪所得金币 */
  coin: number
}

/**
 * 按层结算核心(纯函数,不写任何 store):§2.4 伪码的落点。
 * 场数 = floor(离线秒 / 每场耗时);受「每日上限 − 今日已用」截断,超出即 overflow;
 * 豁免入口不受上限约束。收益 = 地图每场经验/金币 × 层数倍率 × 场数 × 离线效率(90%)。
 */
export function settleMapBattlesPure(
  map: MapDef,
  floor: number,
  offlineSeconds: number,
  speed: number,
  usedToday: number,
  exempt = false
): MapSettleResult {
  const perBattleSec = estimateBattleTime(speed)
  const total = perBattleSec > 0 ? Math.floor(Math.max(0, offlineSeconds) / perBattleSec) : 0
  const allowance = exempt ? total : Math.max(0, DAILY_BATTLE_CAP - Math.max(0, usedToday))
  const battles = Math.min(total, allowance)
  const overflow = total - battles
  // 收益按**本趟出发时的层数**结算;推层记在 floorAfter,下一趟才吃新的倍率。
  const floorMult = floorRewardMult(floor, map.floors)
  const startFloor = Number.isFinite(floor) ? Math.max(1, Math.floor(floor)) : 1
  const floorsGained = Math.floor(Math.max(0, battles) / FLOOR_BATTLES_PER_STEP)
  const floorAfter = Math.min(Math.max(1, map.floors), startFloor + floorsGained)
  // 后台可调数值 `offlineRate` 的接入点之二(地图挂机是独立于探索挂机的一条离线收益路径,
  // 不经过 offline.ts 的 effSec,故两处都要接)。
  const eff = battles * OFFLINE_EFFICIENCY * cfg('offlineRate')
  const perBattle = effectiveBattleYield(map, floor)
  return {
    battles, overflow, perBattleSec, floorMult,
    floorsGained: floorAfter - startFloor, floorAfter,
    exp: gn(perBattle.expPerBattle * eff),
    coin: Math.round(perBattle.coinPerBattle * eff)
  }
}

/**
 * 地图 → 掉落出口(§10.3「掉落走 loot.ts 唯一出口」)所需的最小区域视图:只喂 afterWin 读的 tier。
 *
 * tier 直接读 map.tier —— 原先是「数组下标 +1」派生,只在地图正好 12 张时成立;
 * 扩到 48 张后 idx+1 会被 idx≥11 一路压到 12,高阶图的掉落品阶全错。
 * 阶是地图自身的字段,不该由它在表里的位置决定。
 *
 * enemies / boss / eventTags 原先一律返回空数组与空串,于是**同阶四张图的敌人池
 * 100% 相同**(实测 12 个 tier 各只有 1 种池),玩家换图只看到数字变化。
 * 现在从 data/tables/mapEncounters 读本图的配置;未登记的图回落到「按阶派生」。
 */
export function mapToRegion(map: MapDef): RegionDef {
  const tier = Math.min(12, Math.max(1, Math.floor(map.tier)))
  const conf = mapEncounterOf(map.id)
  const tierFallback = ENEMIES.filter((e) => !e.isBoss && Math.abs(e.tier - tier) <= 1).map((e) => e.id)
  return {
    id: map.id,
    name: map.name,
    desc: '',
    tier,
    minMajor: 0,
    danger: 1,
    // 挂机地图合成的区域不属主线章节:chapter/index 置 0 表示「非章节关卡」。
    // 主线编号只认 data/regions 里的登记,这里不参与章节审计。
    chapter: 0,
    index: 0,
    enemies: conf?.enemies ?? tierFallback,
    boss: conf?.boss ?? ENEMIES.find((e) => e.isBoss && e.tier === tier)?.id ?? '',
    eventTags: conf?.tags ?? [],
    // 掉落池(§19.1)必须带出去 —— afterWin 只认 region.dropPool,落在这里的池才有物可掷。
    // 此前 mapToRegion 不带此字段,48 张图各自声明的「本图特产」一件也掉不出来。
    dropPool: map.dropPool
  }
}
