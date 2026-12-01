// 天机之争(参考游戏 TianJiZhiZhengData / tianJiCombatInfo 两份表的落地)。
//
// 参考游戏里「天机之争」是一场**跨服擂台**:摆一面天机镜,照着对手的样子生成敌影,
// 赢一场往上爬一段,输一场跌回来 —— 与单场「天机榜」是两回事(那是关卡,这是段位)。
//
// 本作落成一场**道之理解的段位赛**:天机镜照出的敌影不走固定数值,而是由
// `core/gauntlet` 的既有口径造出 —— 锚点按你的境界 + 段位偏移取阶,判定则随你的
// 构筑厚度走(道之理解)。于是「堆装备反而更难打」这一既有机制在擂台上也成立,
// 换个方向而非继续堆、或再破一境,镜中敌影自会退回去。
//
// 三条硬口径集中于此:
//   · 段位升/降只认**净胜星**(胜 +1 星,负 -1 星;满星升段,见血则跌,地板不降穿);
//   · 每日挑战次数上限固定(0 点重置),与「天机榜」那场不限次的关卡互不影响;
//   · 奖赏只走既有两把尺:名声(计入天机值)+ 灵石 stoneByTier,不新造数值曲线、不给任何属性。

/** 天机之争解锁境界:与天机榜同门槛(金丹起) */
export const ARENA_MIN_MAJOR = 2
/** 每人每日可挑战次数(北京时间 0 点重置) */
export const ARENA_DAILY_CHALLENGES = 3
/** 每段满星数:攒够即升段 */
export const ARENA_STARS_PER_RANK = 3

export interface ArenaRankDef {
  id: string
  /** 段位名(榜上所见) */
  name: string
  /** 锚点阶偏移:本段敌影比你的境界高出的阶数(0 = 同阶镜影) */
  tierOffset: number
  /** 敌影三维倍率(在锚点之上再乘,与 worldFoeSnap 的 shape 同口径) */
  atkR: number
  defR: number
  hpR: number
  /** 本段每胜一场的名声(计入天机值) */
  fame: number
  /** 本段每胜一场的灵石基准数(走 stoneByTier 按阶折算) */
  stoneN: number
  /** 榜上的一句话说明 */
  note: string
}

/**
 * 段位阶梯:九段,由「初照」至「天机之主」。
 * 敌影强度 = 锚点(你的境界 + tierOffset) × shape × 道之理解判定,逐段加压但留有余地 ——
 * 偏移最多 +3 阶,倍率最多 ×1.35,避免高段直接碾压(「可达性」见 spec)。
 */
export const ARENA_RANKS: readonly ArenaRankDef[] = [
  { id: 'ar_1', name: '初照', tierOffset: 0, atkR: 0.85, defR: 0.85, hpR: 0.85, fame: 2, stoneN: 2, note: '镜中只映出与你等身的影子。' },
  { id: 'ar_2', name: '照影', tierOffset: 0, atkR: 0.95, defR: 0.95, hpR: 0.95, fame: 3, stoneN: 3, note: '影子开始有模有样。' },
  { id: 'ar_3', name: '对影', tierOffset: 1, atkR: 0.9, defR: 0.9, hpR: 0.95, fame: 4, stoneN: 4, note: '镜中之影,已比你多半阶手段。' },
  { id: 'ar_4', name: '争锋', tierOffset: 1, atkR: 1.0, defR: 1.0, hpR: 1.05, fame: 5, stoneN: 6, note: '它出招的路数,与你越来越像。' },
  { id: 'ar_5', name: '问鼎', tierOffset: 1, atkR: 1.1, defR: 1.1, hpR: 1.15, fame: 6, stoneN: 8, note: '它已压你一头,须借巧劲。' },
  { id: 'ar_6', name: '夺机', tierOffset: 2, atkR: 1.05, defR: 1.05, hpR: 1.15, fame: 8, stoneN: 10, note: '跨了一境,天机给你的题更难了。' },
  { id: 'ar_7', name: '窥天', tierOffset: 2, atkR: 1.15, defR: 1.15, hpR: 1.25, fame: 10, stoneN: 13, note: '镜面上的雾气渐浓。' },
  { id: 'ar_8', name: '执天', tierOffset: 3, atkR: 1.2, defR: 1.2, hpR: 1.3, fame: 13, stoneN: 17, note: '影中之人,几乎与你所知的自己无异。' },
  { id: 'ar_9', name: '天机之主', tierOffset: 3, atkR: 1.35, defR: 1.35, hpR: 1.4, fame: 18, stoneN: 22, note: '照到最后,镜里镜外难分。' }
]

/** 升段奖:每上一层楼,额外给的灵石基准数(走 stoneByTier 按阶折算) */
export const ARENA_PROMOTE_STONE_N = 12
/** 升段奖:额外给的名声 */
export const ARENA_PROMOTE_FAME = 10

export function arenaRankByIndex(index: number): ArenaRankDef {
  const i = Math.min(ARENA_RANKS.length - 1, Math.max(0, Math.floor(index)))
  return ARENA_RANKS[i]
}

/** 最高段下标(封顶) */
export const ARENA_MAX_RANK = ARENA_RANKS.length - 1
