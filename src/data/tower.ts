import type { WorldFoeShape } from '@/types'

// 镇虚塔:层数无限的无尽爬塔。**不手写任何敌人** —— 第 n 层的敌人全部由本文件
// 的纯函数从「玩家当前境界 + 层数」派生,战斗结算复用 gauntlet 管线
// (celestialFoeCaliber → worldFoeSnap → runGauntlet),禁止另造战斗系统。
//
// 数值纪律(与 gauntlet/secretRealm 同口径):
//   ① 双重锚定:锚定阶 = 玩家当前境界阶 + 层数加给的一阶偏移,偏移有硬顶 ——
//      塔不能脱离境界乱给奖励。玩家破境后塔锚点随之上移(同 gauntlet 的天界口径)。
//   ② 同一段(每 10 层)内三维只按 TOWER_FLOOR_GROWTH 平滑加厚;跨段的大跳来自
//      锚点本身的 powerScale(与玩家/装备共享的唯一成长曲线),不另立公式。
//   ③ 每 10 层一名守将,强度口径取首领曲线(高气血比例 + 两段技能),
//      而非普通影级比例的简单放大。

/** 塔名(「镇虚」永恒之塔:战绩跨转世保留,见 stores/tower.ts) */
export const TOWER_NAME = '镇虚塔'

/** 守将间隔:每逢 10 的整数层一名守将 */
export const TOWER_GUARDIAN_EVERY = 10

/** 层数加给的锚定阶步进:每 10 层允许高出当前境界一阶 */
export const TOWER_TIER_STEP = 10
/** 锚定阶最多高出玩家当前境界一阶 —— 双重锚定的硬顶,塔奖励不许脱离境界 */
export const TOWER_TIER_AHEAD = 1
/** 锚定阶上限(全游戏阶位天花板,与 secretRealm 的 min(12, …) 同尺) */
export const TOWER_TIER_CAP = 12

/**
 * 同段内每层三维成长(喂给 worldFoeSnap 的 escalation)。
 * 1.03 → 每层 +3%,一段(10 层)累计约 ×1.34,平滑可感但不陡;
 * 跨段的大台阶由锚点 tier 的 powerScale 承担,不靠这里复利爆炸。
 */
export const TOWER_FLOOR_GROWTH = 1.03

// ── 普通影级的三种身段(比例带对齐 data/endgame.ts 的天界小怪 shape) ──
// atkR/defR/hpR 是相对 celestialAnchor 锚点三维的比例,三种身段**共用同一基底** ——
// 三维只许随层数平滑增长(escalation),身段差异只落在速度与技能上,
// 免得「高层反而比低层脆」。

/** 普通影级共用的三维比例基底 */
const TOWER_NORMAL_RATIOS = { atkR: 0.74, defR: 0.5, hpR: 1.1 } as const

interface TowerArchetype {
  label: string
  speed: number
  skills: WorldFoeShape['skills']
}

const TOWER_ARCHETYPES: readonly TowerArchetype[] = [
  { // 疾影:薄血高速不体现在三维上,而在速度与高频技能上
    label: '疾影', speed: 1.35,
    skills: [{ name: '抹喉', mult: 1.5, rate: 0.4 }]
  },
  { // 甲影:缓、沉,技能带眩晕
    label: '甲影', speed: 0.85,
    skills: [{ name: '镇压', mult: 2.0, rate: 0.3, stun: 0.12 }]
  },
  { // 灰衣:中庸
    label: '灰衣行者', speed: 1.1,
    skills: [{ name: '还招', mult: 1.7, rate: 0.35 }]
  }
]

/** 守将名号池:按「第几座」循环,纯派生,不逐个手写守将 */
const TOWER_GUARDIAN_TITLES = [
  '镇阙', '断澜', '焚约', '悬镜', '朽戈', '吞声', '无面', '归墟', '永夜', '听潮'
] as const

/** 守将身段:首领曲线口径 —— 气血比例 2.1(小怪带 1.1)、两段技能 */
const TOWER_GUARDIAN: {
  atkR: number; defR: number; hpR: number; speed: number; skills: WorldFoeShape['skills']
} = {
  atkR: 0.9, defR: 0.6, hpR: 2.1, speed: 1.15,
  skills: [
    { name: '镇虚一击', mult: 1.9, rate: 0.4 },
    { name: '万古', mult: 2.5, rate: 0.22 }
  ]
}

export interface TowerFloorDef {
  floor: number
  /** 该层锚定阶(灵石/装备都按此阶发,塔不脱离境界) */
  tier: number
  guardian: boolean
  shape: WorldFoeShape
  /** 同段平滑加厚倍数 = TOWER_FLOOR_GROWTH ** (floor-1) */
  escalation: number
}

/** 第 n 层的锚定阶:当前境界阶(major+1) + 层偏移,偏移每 10 层 +1、硬顶 +1 阶 */
export function towerAnchorTier(major: number, floor: number): number {
  const f = Math.max(1, Math.floor(floor))
  const base = Math.max(1, Math.floor(major) + 1)
  const ahead = Math.min(TOWER_TIER_AHEAD, Math.floor((f - 1) / TOWER_TIER_STEP))
  return Math.min(TOWER_TIER_CAP, base + ahead)
}

export function isGuardianFloor(floor: number): boolean {
  return Math.max(1, Math.floor(floor)) % TOWER_GUARDIAN_EVERY === 0
}

/** 同段平滑加厚:escalation 只随层数单调,不含锚点台阶 */
export function towerEscalation(floor: number): number {
  return TOWER_FLOOR_GROWTH ** (Math.max(1, Math.floor(floor)) - 1)
}

/** 第 n 层敌人形状(名字/身段纯派生;icon 留空 —— 界面用 SVG 剪影,禁止图片) */
export function towerFloorShape(floor: number): WorldFoeShape {
  const f = Math.max(1, Math.floor(floor))
  if (isGuardianFloor(f)) {
    const k = f / TOWER_GUARDIAN_EVERY
    const title = TOWER_GUARDIAN_TITLES[(k - 1) % TOWER_GUARDIAN_TITLES.length]
    return {
      name: `${title}守将`,
      icon: '',
      atkR: TOWER_GUARDIAN.atkR,
      defR: TOWER_GUARDIAN.defR,
      hpR: TOWER_GUARDIAN.hpR,
      speed: TOWER_GUARDIAN.speed,
      skills: TOWER_GUARDIAN.skills
    }
  }
  const arch = TOWER_ARCHETYPES[(f - 1) % TOWER_ARCHETYPES.length]
  return {
    name: `${arch.label}·${f}`,
    icon: '',
    atkR: TOWER_NORMAL_RATIOS.atkR,
    defR: TOWER_NORMAL_RATIOS.defR,
    hpR: TOWER_NORMAL_RATIOS.hpR,
    speed: arch.speed,
    skills: arch.skills
  }
}

/** 第 n 层的完整派生定义 */
export function towerFloor(major: number, floor: number): TowerFloorDef {
  const f = Math.max(1, Math.floor(floor))
  return {
    floor: f,
    tier: towerAnchorTier(major, f),
    guardian: isGuardianFloor(f),
    shape: towerFloorShape(f),
    escalation: towerEscalation(f)
  }
}

// ── 奖励(意图与数值集中处;折算 GNum 在 core/tower.ts 走 stoneByTier) ──

/**
 * 首通每层灵石的 n 口径 = 2。塔无门票、每日不限次数,故意压在历练一场胜仗(n=3)
 * 之下;即使在最高锚定阶(本阶 +1,1.9×)边际速率也低于历练的 1.5 倍线
 * (tower.spec.ts 有全墙高断言)。阶间复利由 stoneByTier(tier, n) 承担。
 */
export const TOWER_FIRST_STONE_N = 2
/** 守将首通额外发一件装备,品阶取「锚定阶 +1」的首领掉落口径(见 core/tower.ts) */
export const TOWER_GUARDIAN_EQUIP_TIER_BONUS = 1

/**
 * 重复层灵石相对首通的比例上限:≤ 20%。取 0.15 留余量。
 */
export const TOWER_REPEAT_RATIO = 0.15
/**
 * 当日重复收益再衰减:今日每多打一场重复层 ×0.6(第 2 场 0.09、第 3 场 0.054…)。
 * 登塔不限次数,但当日重复刷层的印钞速度快速归零 —— 防「打不过还能无限刮」。
 */
export const TOWER_REPEAT_DAILY_DECAY = 0.6
/** 比例小于此值视为 0(连 1 个灵石单位都没有,就不发账) */
export const TOWER_REPEAT_EPS = 1e-9

/** 今日第 repeatCount 场重复层(0 起)的灵石比例(首通的几分之几) */
export function towerRepeatRatio(repeatCount: number): number {
  const c = Math.max(0, Math.floor(repeatCount))
  const r = TOWER_REPEAT_RATIO * TOWER_REPEAT_DAILY_DECAY ** c
  return r < TOWER_REPEAT_EPS ? 0 : r
}

// ── checkpoint(只省操作,不省首通) ──

/**
 * 再次登塔的起爬层 = 历史最高层下方不超过 9 层的整十层;不足头一座则从第 1 层。
 *   topFloor 0~9 → 0(即第 1 层起);25 → 20;30 → 30;100 → 100。
 * 跳过得层不补发首通奖:首通判定只认真值 topFloor(见 core/tower.ts),
 * checkpoint 之下的层早已首通过 —— 从 checkpoint 重打它们只领重复层收益。
 */
export function towerCheckpoint(topFloor: number): number {
  const top = Math.max(0, Math.floor(topFloor))
  const c = Math.floor(top / TOWER_GUARDIAN_EVERY) * TOWER_GUARDIAN_EVERY
  if (c < TOWER_GUARDIAN_EVERY) return 0
  return top - c > TOWER_GUARDIAN_EVERY - 1 ? 0 : c
}

/** 自然日 key(UTC 日序):重复计数按日清零 */
export function towerDayKey(now: number): number {
  return Math.floor(now / 86_400_000)
}

/** 最近首通记录的裁剪上限(只留最近需要展示的;首通真值永远只认 topFloor) */
export const TOWER_RECENT_CAP = 30

/** 层间恢复比例:每层开场满血 —— 失败回低层不罚的温和口径 */
export const TOWER_HEAL_BETWEEN = 1

// ── 平衡核算口径(给 tower.spec.ts 的收益断言用,同 balanceAudit.spec.ts) ──

/** 一场战斗折算的秒数:与 balanceAudit 历练同口径(20s/遇 → 每时 180 场) */
export const TOWER_FIGHT_SECS = 20
/** 同阶历练胜场假设(balanceAudit 同值) */
export const TOWER_BALANCE_WIN = 0.9
