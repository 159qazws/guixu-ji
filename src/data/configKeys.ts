// 运行时可调数值的**白名单** —— 运营后台「数值配置」页与客户端落地层（core/remoteConfig）
// 共用同一份，服务端与游戏包因此不会各写一套、悄悄漂移。
//
// 为什么是显式白名单，而不是「把 constants.ts 全开放」：
//   · 常量是**编译进游戏包**的静态值，能远程改的只有「单一接入点」的那些；
//   · 每个 key 在业务代码里**只有一个接入点**（逐条注在下面），改一处即全局生效，
//     不会出现「改了价格、掉落却没变」这种半生效状态；
//   · 不在表内的常量一律不可远程改 —— 这是纪律，不是遗漏。
//
// ⚠️ 新增 key 必须**同时**落接入点，否则后台改了不生效（tests 守不住这件事，靠注释）。
//
// 接入点一览：
//   stoneRate    → stores/resources.ts  addStone      （灵石入账唯一出口）
//   priceRate    → stores/resources.ts  spendStone    （灵石扣费唯一出口）
//   expRate      → core/formulas.ts     baseCultPerSec（修为速率的唯一来源）
//   dropRate     → core/loot.ts         afterWin      （战斗装备掉落闸）
//   eventRate    → core/exploration.ts                （际遇触发概率）
//   offlineRate  → core/settle/offline.ts 与 mapField.ts（两条独立离线收益路径）
//   enemyPower   → core/formulas.ts     enemyGearFactor（敌人强度）
//   adStoneN     → stores/daily.ts + components/DailyPanel.vue（激励视频单次灵石）
//   adDailyLimit → stores/daily.ts + components/DailyPanel.vue（激励视频每日上限）

import { AD_DAILY_LIMIT, AD_STONE_N } from './constants'

/** 数值配置的分域 —— 运营后台据此分页归类,长线迭代时按域整体审视 */
export type ConfigDomain = 'economy' | 'growth' | 'combat' | 'system'

export interface ConfigSpec {
  key: string
  label: string
  desc: string
  /** 分域:影响收益/消耗的归 economy,影响成长速度的归 growth,影响战斗难度的归 combat,其余归 system */
  domain: ConfigDomain
  /** 缺省值 = constants.ts 里那条常量的原值（不覆盖时行为与从前逐位一致） */
  def: number
  min: number
  max: number
  /** 后台输入框步进（倍率类 0.1，次数/数量类 1 或 100） */
  step: number
}

export const CONFIG_SPECS: ConfigSpec[] = [
  { key: 'stoneRate', label: '灵石收益倍率', desc: '所有灵石入账的倍率（掉落 / 赏金 / 成就 / 返还）', domain: 'economy', def: 1, min: 0, max: 100, step: 0.1 },
  { key: 'priceRate', label: '灵石物价倍率', desc: '所有灵石扣费的倍率（坊市 / 强化 / 门票 / 封印）', domain: 'economy', def: 1, min: 0, max: 100, step: 0.1 },
  { key: 'expRate', label: '修为获取倍率', desc: '修炼与战斗 / 丹药所得修为的整体倍率', domain: 'growth', def: 1, min: 0.1, max: 100, step: 0.1 },
  { key: 'dropRate', label: '装备掉落倍率', desc: '普通怪掉落装备的概率倍率（首领必掉不受影响）', domain: 'economy', def: 1, min: 0, max: 10, step: 0.1 },
  { key: 'eventRate', label: '际遇触发倍率', desc: '历练中遭遇际遇的概率倍率', domain: 'system', def: 1, min: 0, max: 10, step: 0.1 },
  { key: 'offlineRate', label: '离线收益倍率', desc: '离线结算的效率倍率（含地图挂机）', domain: 'growth', def: 1, min: 0, max: 10, step: 0.1 },
  { key: 'enemyPower', label: '敌人强度倍率', desc: '所有敌人三维的倍率（大于 1 更难）', domain: 'combat', def: 1, min: 0.1, max: 10, step: 0.1 },
  { key: 'adStoneN', label: '激励视频单次灵石', desc: '看一条激励视频所得灵石（n 口径，按阶折算）', domain: 'economy', def: AD_STONE_N, min: 0, max: 1e9, step: 100 },
  { key: 'adDailyLimit', label: '激励视频每日上限', desc: '每日可领激励视频次数', domain: 'system', def: AD_DAILY_LIMIT, min: 0, max: 100, step: 1 },
]

export const CONFIG_BY_KEY: Record<string, ConfigSpec> = Object.fromEntries(
  CONFIG_SPECS.map((s) => [s.key, s])
)

/** 把任意输入夹到该 key 的合法区间；key 不在白名单 / 值非有限数 → null */
export function clampConfigValue(key: string, raw: unknown): number | null {
  const spec = CONFIG_BY_KEY[key]
  if (!spec) return null
  const n = typeof raw === 'number' ? raw : Number(raw)
  if (!Number.isFinite(n)) return null
  return Math.min(spec.max, Math.max(spec.min, n))
}
