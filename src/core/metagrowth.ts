import { flag } from '@/core/featureFlags'
import type { StatMods } from '@/types'
import { studiedModsOf } from '@/core/scriptures'
import { btCodexMods, readBtCodex, type BtCodexView } from '@/data/btCodex'
import {
  COLLECTION_GOALS, COLLECTION_TARGETS, ERAS, META_EXP_FINALE, META_EXP_REBIRTH,
  META_EXP_SEASON, META_EXP_TRIAL_CLEAR, META_EXP_WORLD_CLEAR, META_EXP_WEIGHTS,
  META_LEVEL_TIERS, PRESTIGE_TIERS, type CollectionCategory, type CollectionGoal,
  type EraDef, type MetaLevelTier, type PrestigeTier
} from '@/data/metagrowth'

// P3 长线成长的**唯一出口**。
//
// 定位:修行簿/传承/收集完成度/纪元「怎么算」只在这里算一遍 —— 全是**纯函数**,
// 不碰 store,谁都能安全复用(含未来的服务端校验)。store 只负责从各分片拼出 MetaStateInputs,
// 再交给这里的纯函数;**provider 注入也走这里唯一的合并出口**(见 metaProviderMods)。
// 界面侧 readMetaView 只把拼好的输入**读出来**摆成视图,不自算落地。

/** 长线系统开关(功能开关;默认开,flag 只作紧急关停) */
export function metaEnabled(): boolean {
  return flag('content.meta')
}

// ============ 输入 ============

/** 收集完成度的六类「见过数」(由 store 从各图鉴分片取值,不新造写入点) */
export interface CollectionInputs {
  pet: number
  gongfa: number
  artifact: number
  ending: number
  mark: number
  /** 藏书阁:已收集的典籍数 */
  scripture: number
}

/**
 * 破境长线纪录(修行簿「破境记录」栏用):
 *   · curWin  本世当前连渡(curWin 为 0 表示当下正断连);
 *   · bestWin 生涯最高连渡(跨世只增不减);
 *   · curFail 本世当前连败;
 *   · bestFail 生涯最长连败(跨世只增不减)。
 * 纯读数:由 store 从 player 直接取,core 只负责夹到合法区间,不做任何派生计算。
 */
export interface BreakthroughRecords {
  curWin: number
  bestWin: number
  curFail: number
  bestFail: number
  /** 道基铭刻:最近一次渡劫留下的四字评语(纯身份记录,不挂加成);无则空串 */
  epitaph: string
}

/** 拼合后的长线状态输入:store 负责组装,core 只消费 */
export interface MetaStateInputs {
  counters: Record<string, number>
  /** 累计转世次数 */
  lives: number
  /** 累计道果数 */
  fruit: number
  worldClears: Record<string, number>
  /** 试炼累计通关次数 */
  trialClears: number
  finaleCleared: boolean
  seasonExp: number
  collection: CollectionInputs
  /**
   * 已研读的典籍 id(藏书阁):研读词条并入本模块的唯一合并出口,
   * 不新开第二条加成注入路径。缺省(旧档/纯测试构造)按空处理。
   */
  studiedScriptures?: readonly string[]
  /** 破境长线纪录(可选:旧档/纯测试构造缺省时按全 0 处理) */
  records?: BreakthroughRecords
  /** 破境谱:踏入过的境界 id(可选;缺省按空处理) */
  btCodex?: readonly number[]
}

// ============ 修行簿(账号等级) ============

const num = (v: unknown): number => (Number.isFinite(v) ? Math.max(0, v as number) : 0)

/** 由跨世累计行为派生账号经验(唯一算法:权重表 × 计数 + 各终局/赛季加成项) */
export function metaExpOf(input: MetaStateInputs): number {
  let exp = 0
  for (const [key, weight] of Object.entries(META_EXP_WEIGHTS)) {
    exp += num(input.counters[key]) * weight
  }
  exp += num(input.lives) * META_EXP_REBIRTH
  for (const n of Object.values(input.worldClears)) exp += num(n) * META_EXP_WORLD_CLEAR
  exp += num(input.trialClears) * META_EXP_TRIAL_CLEAR
  if (input.finaleCleared) exp += META_EXP_FINALE
  exp += num(input.seasonExp) * META_EXP_SEASON
  return Math.floor(exp)
}

/** 由累计经验取已达等级(封顶 META_LEVEL_TIERS 最高档,最低 1) */
export function metaLevelOf(exp: number): number {
  let lv = META_LEVEL_TIERS[0].level
  for (const t of META_LEVEL_TIERS) if (exp >= t.exp) lv = t.level
  return lv
}

/** 取某等级的定义(未知回 undefined) */
export function metaLevelDef(level: number): MetaLevelTier | undefined {
  return META_LEVEL_TIERS.find((t) => t.level === level)
}

/** 已达等级对应的累计词条(取该等级档) */
export function metaLevelMods(exp: number): StatMods {
  const def = metaLevelDef(metaLevelOf(exp))
  return { ...(def?.mods ?? {}) }
}

/** 距下一级还差多少经验(已满级回 null) */
export function metaExpToNext(exp: number): number | null {
  const next = META_LEVEL_TIERS.find((t) => t.exp > exp)
  return next ? next.exp - exp : null
}

// ============ 传承(Prestige) ============

/** 取已达传承阶:两者(转世次数 + 道果数)都达标的**最高**阶;未达任何档回 0 */
export function prestigeTierOf(lives: number, fruit: number): number {
  let tier = 0
  for (const row of PRESTIGE_TIERS) {
    if (num(lives) >= row.reqLives && num(fruit) >= row.reqFruit) tier = row.tier
  }
  return tier
}

/** 传承阶对应的词条(取该阶档;0 阶回空) */
export function prestigeModsOf(lives: number, fruit: number): StatMods {
  const tier = prestigeTierOf(lives, fruit)
  const def = PRESTIGE_TIERS.find((r) => r.tier === tier)
  return { ...(def?.mods ?? {}) }
}

// ============ 收集总目标 ============

export interface CollectionProgressRow {
  category: CollectionCategory
  name: string
  seen: number
  total: number
  ratio: number
}

const CATEGORY_NAMES: Record<CollectionCategory, string> = {
  pet: '灵兽', gongfa: '功法', artifact: '法宝', ending: '结局', mark: '道痕', scripture: '典籍'
}

/** 由各分类「见过数」算完成度行(比例夹在 0~1,总数取自真实表) */
export function collectionProgress(input: CollectionInputs): CollectionProgressRow[] {
  return (Object.keys(COLLECTION_TARGETS) as CollectionCategory[]).map((category) => {
    const total = COLLECTION_TARGETS[category]
    const seen = Math.min(total, Math.floor(num(input[category])))
    return { category, name: CATEGORY_NAMES[category], seen, total, ratio: total > 0 ? seen / total : 0 }
  })
}

/** 某目标是否达标 */
export function collectionGoalAchieved(goal: CollectionGoal, progress: CollectionProgressRow[]): boolean {
  const row = progress.find((r) => r.category === goal.category)
  return !!row && row.ratio >= goal.ratio
}

/** 达标目标汇总的全局词条 */
export function collectionModsOf(progress: CollectionProgressRow[]): StatMods {
  const out: Record<string, number> = {}
  for (const g of COLLECTION_GOALS) {
    if (!collectionGoalAchieved(g, progress)) continue
    for (const [k, v] of Object.entries(g.mods)) out[k] = (out[k] ?? 0) + (v as number)
  }
  return out
}

// ============ 里程碑纪元 ============

/** 某纪元是否已达成(等级门槛 + 目标完成度都要满足) */
export function eraReached(era: EraDef, level: number, progress: CollectionProgressRow[]): boolean {
  if (level < era.minLevel) return false
  const row = progress.find((r) => r.category === era.goal.category)
  return !!row && row.ratio >= era.goal.ratio
}

// ============ 合并出口(provider 唯一取值点) ============

function mergeMods(list: StatMods[]): StatMods {
  const out: Record<string, number> = {}
  for (const m of list) {
    for (const [k, v] of Object.entries(m)) out[k] = (out[k] ?? 0) + (v as number)
  }
  return out
}

/**
 * 长线加成的**唯一合并出口**:修行簿等级 + 传承阶 + 收集完成度 + 典籍研读四路词条
 * 合并成一份。store 侧注册的 provider 只调这一个函数 —— 不存在第二条注入路径。
 */
export function metaProviderMods(input: MetaStateInputs): StatMods {
  const progress = collectionProgress(input.collection)
  return mergeMods([
    metaLevelMods(metaExpOf(input)),
    prestigeModsOf(input.lives, input.fruit),
    collectionModsOf(progress),
    studiedModsOf(input.studiedScriptures ?? []),
    // 破境谱里程碑词条:并进本函数这唯一合并出口,不另开加成注入路径
    btCodexMods(input.btCodex ?? [])
  ])
}

// ============ 界面视图(只读,不自算落地) ============

export interface CollectionGoalRow {
  goal: CollectionGoal
  achieved: boolean
}

export interface EraViewRow {
  era: EraDef
  reached: boolean
  claimed: boolean
}

export interface MetaView {
  exp: number
  level: number
  levelDef: MetaLevelTier
  levelName: string
  /** 距下一级所需经验(满级回 null) */
  expToNext: number | null
  levelMods: StatMods
  prestigeTier: number
  prestigeDef: PrestigeTier | null
  prestigeMods: StatMods
  collection: CollectionProgressRow[]
  collectionGoals: CollectionGoalRow[]
  collectionMods: StatMods
  eras: EraViewRow[]
  /** 破境长线纪录(本世连渡/连败 + 生涯最高,纯读数) */
  records: BreakthroughRecords
  /** 破境谱(纯派生:走过的境界 + 里程碑档) */
  codex: BtCodexView
}

/** 读长线视图:把 store 拼好的输入摆成渲染用的行,**不自算进度** */
export function readMetaView(input: MetaStateInputs, claimedEras: string[]): MetaView {
  const exp = metaExpOf(input)
  const level = metaLevelOf(exp)
  const progress = collectionProgress(input.collection)
  const prestigeTier = prestigeTierOf(input.lives, input.fruit)
  return {
    exp,
    level,
    levelDef: metaLevelDef(level) ?? META_LEVEL_TIERS[0],
    levelName: metaLevelDef(level)?.name ?? META_LEVEL_TIERS[0].name,
    expToNext: metaExpToNext(exp),
    levelMods: metaLevelMods(exp),
    prestigeTier,
    prestigeDef: PRESTIGE_TIERS.find((r) => r.tier === prestigeTier) ?? null,
    prestigeMods: prestigeModsOf(input.lives, input.fruit),
    collection: progress,
    collectionGoals: COLLECTION_GOALS.map((goal) => ({ goal, achieved: collectionGoalAchieved(goal, progress) })),
    collectionMods: collectionModsOf(progress),
    eras: ERAS.map((era) => ({
      era,
      reached: eraReached(era, level, progress),
      claimed: Array.isArray(claimedEras) && claimedEras.includes(era.id)
    })),
    // 破境纪录:只把输入夹到合法非负整数,不派生(缺省全 0)
    records: {
      curWin: Math.floor(num(input.records?.curWin)),
      bestWin: Math.floor(num(input.records?.bestWin)),
      curFail: Math.floor(num(input.records?.curFail)),
      bestFail: Math.floor(num(input.records?.bestFail)),
      epitaph: typeof input.records?.epitaph === 'string' ? input.records.epitaph : ''
    },
    codex: readBtCodex(input.btCodex ?? [])
  }
}
