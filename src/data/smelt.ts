// ============================================================
// 熔炼(§5.8)。
//
// 品质体系重构后,熔炼直接沿**五档品质色链**递进:
//   灰(下品) → 绿(中品) → 蓝(上品) → 黄(极品) → 红(仙品)
// 与 data/qualities 的一一对应关系只用一份映射(smeltColorOf),不另造曲线。
//
// 每日上限先落**固定常量**(青铜档 5 次);会员加成的挂点在 M6(§14)。
// ============================================================

export type SmeltColor = 'grey' | 'green' | 'blue' | 'yellow' | 'red'

/** 熔炼色链(§5.8):灰 → 绿 → 蓝 → 黄 → 红 */
export const SMELT_CHAIN: SmeltColor[] = ['grey', 'green', 'blue', 'yellow', 'red']

/** 熔炼色中文名(UI 直读) */
export const SMELT_COLOR_NAME: Record<SmeltColor, string> = {
  grey: '灰',
  green: '绿',
  blue: '蓝',
  yellow: '黄',
  red: '红'
}

/** 每日熔炼次数固定上限(青铜档;会员加成挂点在 M6) */
export const SMELT_DAILY_LIMIT = 5

/** 品质 rank(1~5) → 熔炼色:与五档品质一一对应 */
export function smeltColorOf(qualityRank: number): SmeltColor {
  const r = Math.max(1, Math.min(SMELT_CHAIN.length, Math.round(qualityRank)))
  return SMELT_CHAIN[r - 1]
}

/** 该颜色在链上的位置(0~4) */
export function smeltChainIndex(color: SmeltColor): number {
  return SMELT_CHAIN.indexOf(color)
}

/** 下一色(红为终点,返回 null) */
export function smeltNextColor(color: SmeltColor): SmeltColor | null {
  const i = smeltChainIndex(color)
  return i >= 0 && i < SMELT_CHAIN.length - 1 ? SMELT_CHAIN[i + 1] : null
}

/** 今日是否还能熔炼(次数未触顶) */
export function canSmeltMore(todayCount: number): boolean {
  return todayCount < SMELT_DAILY_LIMIT
}

/** 今日剩余熔炼次数 */
export function smeltRemaining(todayCount: number): number {
  return Math.max(0, SMELT_DAILY_LIMIT - Math.max(0, Math.floor(todayCount)))
}

/** 各熔炼色的品质 rank:灰 1 / 绿 2 / 蓝 3 / 黄 4 / 红 5 */
export const SMELT_COLOR_MIN_RANK: Record<SmeltColor, number> = {
  grey: 1, green: 2, blue: 3, yellow: 4, red: 5
}

/**
 * 熔炼目标品质 rank:沿色链升到**下一档**(灰→2 / 绿→3 / 蓝→4 / 黄→5)。
 * 红为终点,返回 null(已无处可炼)。
 */
export function smeltNextRank(qualityRank: number): number | null {
  const next = smeltNextColor(smeltColorOf(qualityRank))
  return next ? SMELT_COLOR_MIN_RANK[next] : null
}

/**
 * 熔炼一次的灵石成本(_N 口径,经 stoneByTier(器阶, n) 折算)。
 * 按**目标色**定价,故键不含 grey —— 灰是起点,没有「炼成灰」这回事。
 */
export const SMELT_STONE_COST_N: Record<Exclude<SmeltColor, 'grey'>, number> = {
  green: 30, blue: 90, yellow: 240, red: 600
}
