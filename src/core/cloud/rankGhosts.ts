import { SUB_PER_MAJOR } from '@/data/constants'
import { MAX_MAJOR } from '@/data/realms'
import { rankEntries, type LocalScore } from './leaderboard'
import type { LeaderboardEntry, LeaderboardMetric } from './types'

// 天机虚影:榜上的「常驻榜民」。
//
// 为什么需要它:云功能默认关闭,且无论线上线下,新服的榜单在很长一段时间里
// **只有自己一条**(mock 库只有本机账号,真服也要等真人陆续上榜)。空榜看不出
// 名次、看不出目标、也没有「往上爬」的参照 —— 所以补一层本地推演的陪榜者。
//
// 三条纪律:
//   ① **纯展示层**,不写任何 store、不入存档、不改玩法数值 —— 与 leaderboard.ts 同性质;
//   ② **确定性**,同一个 anchor 必得同一批人、同一组数值:刷新不跳变、可测试、可复现。
//      名字与因子由固定种子推出,唯一随玩家变化的是「基准锚点」(见 FLOOR / ANCHOR_K);
//   ③ **自洽**,一个人的塔层 / 战力 / 境界由同一个实力因子 s 派生 —— 榜上不会出现
//      「战力榜首但塔层垫底」这种一眼假的组合。
//
// 名字用「姓 + 双字名」在固定词库里取,不走随机数生成器以外的东西 —— 不用 Math.random,
// 否则每次进榜单都是一批新人,玩家会看出这是假的。

/** 陪榜人数上限。真人够多时不补(见 mergeLeaderboard),线上真人满员后本模块自动退场。 */
export const GHOST_MAX = 18

/** userId 前缀:与真人 uid(`u_xxx` / Tap 的 `t_xxx`)**不可能撞**,也是界面上识别虚影的唯一依据 */
export const GHOST_PREFIX = 'ghost:'

/** 固定种子:换这个数就等于「换一批榜民」,但代码里必须是常量 —— 变了才有意义 */
const GHOST_SEED = 0x9e3b1f

/**
 * 各榜的「世界基准」下限:新号的 anchor 近 0,若直接按比例缩放,榜上会是一群塔层 1、
 * 战力个位数的人,反而没有参照感。给一个下限,让榜上始终有「江湖前辈」。
 * 纯展示量,与 data/ 里的成长曲线无关,不参与任何解算。
 */
const FLOOR: Record<LeaderboardMetric, number> = {
  tower: 24,
  power: 240,
  realm: 28
}

/**
 * 玩家自身三项值折算成「基准」的比例。取 <1 是刻意的:玩家刚上榜时应略高于中位数,
 * 而不是永远卡在自己锚定的中游 —— 变强要看得见名次往前挪。
 */
const ANCHOR_K = 0.85

/** 实力因子的取值区间(对数均匀:多数人弱于基准,少数几个是大佬) */
const S_MIN = 0.35
const S_MAX = 1.8

/** 三项值对实力因子的敏感度:境界涨得最慢(不会人人飞升),战力最陡 */
const EXP_TOWER = 0.8
const EXP_POWER = 1.3
const EXP_REALM = 0.35

/** 境界序号上限(最高大境的圆满层),与 leaderboard.realmLabelOf 的夹取同口径 */
const REALM_IDX_MAX = MAX_MAJOR * SUB_PER_MAJOR + SUB_PER_MAJOR - 1

/** 塔层展示上限:塔本身无尽,榜上的数字只是「这个人爬到过哪」,给个硬顶防止脏值 */
const TOWER_MAX = 1000

const SURNAMES = [
  '沈', '陆', '顾', '白', '苏', '萧', '江', '谢', '裴', '温',
  '秦', '楚', '云', '宁', '叶', '李', '赵', '韩', '燕', '柳',
  '姜', '卫', '宋', '虞', '商', '殷', '闻', '岑', '钟', '段'
]

const GIVEN = [
  '青崖', '墨白', '寒山', '长庚', '无咎', '不器', '玄照', '听雪', '拂衣', '守拙',
  '望舒', '孤鸿', '白石', '知白', '观澜', '栖迟', '照野', '行舟', '见素', '忘机',
  '栖梧', '夜雨', '空山', '钓雪', '残碑', '枯禅', '行云', '渡厄', '问津', '无相',
  '抱一', '乘月', '拾遗', '止水', '临渊', '负笈', '旧砚', '南枝', '北冥', '青冥',
  '沧溟', '赤松', '白鹿', '归尘', '燃灯', '焚舟', '照夜', '涉川', '听风', '卧云',
  '煮石', '担山', '负薪', '抱朴', '观棋', '叩关', '问剑', '斩月', '拾阶', '拾年'
]

/** 字符串 → 32 位种子(djb2 变体);同输入必得同输出 */
function hashSeed(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/** mulberry32:小而稳的确定性 PRNG(纯函数,不依赖全局状态) */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function clampInt(v: number, lo: number, hi: number): number {
  if (!Number.isFinite(v)) return lo
  return Math.min(hi, Math.max(lo, Math.round(v)))
}

/** 对数均匀采样:少数人接近上限,多数人靠近下限 —— 榜单头部的稀疏感更像真的 */
function logUniform(u: number): number {
  return S_MIN * Math.pow(S_MAX / S_MIN, u)
}

/** 一条虚影的完整三项值(与真人 LeaderboardEntry 同形,只是数值不出自服务端) */
export interface Ghost {
  userId: string
  name: string
  towerFloor: number
  power: number
  realmIdx: number
}

/**
 * 生成整批榜民(不含 rank,由 mergeLeaderboard 统一排序赋名次)。
 *
 * anchor 传玩家自己的三项值(buildLocalScore 的产物):榜民会随玩家的成长同步上移,
 * 所以「升了 30 层,榜上却没一个人动」这种穿帮不会发生。anchor 为 0 时用 FLOOR 兜底。
 */
export function ghostRoster(anchor: LocalScore): Ghost[] {
  const rng = mulberry32(hashSeed(`guixu-ghost-${GHOST_SEED}`))

  // 名字先洗牌再取前 GHOST_MAX 个:保证同批内不重名(2400 种组合里取 18 个)。
  const total = SURNAMES.length * GIVEN.length
  const picked = new Set<number>()
  const names: string[] = []
  while (names.length < GHOST_MAX && picked.size < total) {
    const idx = Math.floor(rng() * total)
    if (picked.has(idx)) continue
    picked.add(idx)
    names.push(`${SURNAMES[idx % SURNAMES.length]}${GIVEN[Math.floor(idx / SURNAMES.length)]}`)
  }

  const baseTower = Math.max(FLOOR.tower, (anchor.towerFloor || 0) * ANCHOR_K)
  const basePower = Math.max(FLOOR.power, (anchor.power || 0) * ANCHOR_K)
  const baseRealm = Math.max(FLOOR.realm, (anchor.realmIdx || 0) * ANCHOR_K)

  return names.map((name, i) => {
    const s = logUniform(rng())
    // 小幅个体抖动:避免三项全部严格同比例,看起来像同一张表乘以一个系数
    const jitter = 0.94 + rng() * 0.12
    return {
      userId: `${GHOST_PREFIX}${i}`,
      name,
      towerFloor: clampInt(baseTower * Math.pow(s, EXP_TOWER) * jitter, 1, TOWER_MAX),
      power: clampInt(basePower * Math.pow(s, EXP_POWER) * jitter, 0, Number.MAX_SAFE_INTEGER),
      realmIdx: clampInt(baseRealm * Math.pow(s, EXP_REALM), 0, REALM_IDX_MAX)
    }
  })
}

/** 是否虚影行(界面据此标注 / 测试据此断言) */
export function isGhostId(userId: string): boolean {
  return userId.startsWith(GHOST_PREFIX)
}

function ghostValue(g: Ghost, metric: LeaderboardMetric): number {
  if (metric === 'tower') return g.towerFloor
  if (metric === 'power') return g.power
  return g.realmIdx
}

/**
 * 真人 + 虚影合并成一张榜。
 *
 * - **只补空位**:虚影数量 = clamp(limit − 真人数, 0, GHOST_MAX) —— 真人越多补得越少,
 *   真人满员时一条不补(线上真服自然退场,不需要任何开关);
 * - 排序 / 赋 rank 复用 rankEntries(与本地榜单同一套:值降序、同值按 userId 稳定),
 *   所以同一次输入必得同一张榜,刷新不会看到名次乱跳;
 * - 不修改传入的 real 数组。
 */
export function mergeLeaderboard(
  real: LeaderboardEntry[],
  metric: LeaderboardMetric,
  anchor: LocalScore,
  limit = 50
): LeaderboardEntry[] {
  const room = Math.max(0, Math.floor(limit) - real.length)
  const ghosts = room > 0 ? ghostRoster(anchor).slice(0, Math.min(GHOST_MAX, room)) : []
  const merged = [
    ...real.map((e) => ({
      userId: e.userId, name: e.name, value: e.value, power: e.power ?? 0, realmIdx: e.realmIdx ?? 0
    })),
    ...ghosts.map((g) => ({
      userId: g.userId, name: g.name, value: ghostValue(g, metric), power: g.power, realmIdx: g.realmIdx
    }))
  ]
  return rankEntries(merged).slice(0, Math.max(1, Math.floor(limit)))
}

/** 榜里有几条虚影(界面尾注只在 >0 时出现) */
export function countGhosts(entries: LeaderboardEntry[]): number {
  return entries.reduce((n, e) => n + (isGhostId(e.userId) ? 1 : 0), 0)
}
