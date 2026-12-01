import type { Posting } from '@/data/disciples'
import { buildingStaffMult, MASTERY_HOURS_PER_LEVEL, MASTERY_MAX } from '@/data/disciples'
import { fieldMaterialPerHour, fieldPerHour, libraryPerHour, springPerHour, synergyPerHour } from '@/data/buildings'
import { EMPTY_LORE, MATERIALS, SEEN_FOR_NATURE, type LoreEntry } from '@/data/materials'
import { pointYieldPerHour } from '@/data/sects'

// 结算子系统:洞府产出/驻守熟练、闭关参悟、藏经阁抄经、宗门资源点。
//
// 这一段原先各自内嵌在 store 动作里(useDongfu.produce / useCultivation.settleStudy /
// useLore.studyTick / useSect.settlePoints)。为了「服务端权威」——让纯模块与 store
// 复用**同一份实现**——把状态全部改为入参、产出全部作为返回值,挪到这里。
//
// 纪律:本文件不得 import 任何 `@/stores/**`、不得触碰 localStorage/sessionStorage、
// 不得出现裸 `Date.now()` 与 `Math.random()`。纯函数,入参即状态、返回即增量。

/** 抄经「向外求索新方」的进度门槛(原先定义在 stores/lore.ts) */
export const NEW_RECIPE_COST = 0.25

/** 参悟在途状态(结构对齐 stores/cultivation.ts 的 StudyState,避免反向依赖 store) */
export interface StudyStateLike {
  gongfaId: string
  startedAt: number
  needSec: number
  cost: number
  toLevel: number
}

// ---------- 洞府产出 ----------

/** 每时产出(道韵含「阵阁相生」那一份,与藏经阁同走一条出口) */
export function dongfuRates(levels: Record<string, number>): { herb: number; ore: number; wudao: number; yuan: number } {
  const field = levels['field'] ?? 0
  const library = levels['library'] ?? 0
  return {
    herb: fieldPerHour(field).herb,
    ore: fieldPerHour(field).ore,
    wudao: libraryPerHour(library) + synergyPerHour(levels).dao,
    // 仙元力:灵泉台(§9.1),仙界才立得起来的第六座
    yuan: springPerHour(levels['lingquan'] ?? 0)
  }
}

export interface DongfuProduceResult {
  herb: number
  ore: number
  wudao: number
  /** 本段凝聚的仙元力(§9.1 灵泉台) */
  yuan: number
  materials: Record<string, number>
  /** 更新后的小数累加器(不足一件的零头,跨会话不丢) */
  frac: Record<string, number>
}

/**
 * dt 秒产出。**这是唯一的产出出口** —— 在线 tick 与离线结算都调它。
 * 灵材与建筑联动也走这里;灵材的零头存进 `mat:<id>` 累加器。
 */
export function produceResources(
  levels: Record<string, number>,
  fracIn: Record<string, number>,
  postings: Posting[],
  dtSec: number
): DongfuProduceResult {
  const frac: Record<string, number> = { ...fracIn }
  const give = (key: 'herb' | 'ore' | 'wudao' | 'yuan', perHour: number, bid: string): number => {
    perHour *= buildingStaffMult(postings, bid as never)
    frac[key] = (frac[key] ?? 0) + (perHour * dtSec) / 3600
    const whole = Math.floor(frac[key])
    if (whole > 0) {
      frac[key] -= whole
      return whole
    }
    return 0
  }
  const materials: Record<string, number> = {}
  const mult = buildingStaffMult(postings, 'field')
  for (const [id, perHour] of Object.entries(fieldMaterialPerHour(levels['field'] ?? 0))) {
    const key = `mat:${id}`
    frac[key] = (frac[key] ?? 0) + (perHour * mult * dtSec) / 3600
    const whole = Math.floor(frac[key])
    if (whole > 0) {
      frac[key] -= whole
      materials[id] = whole
    }
  }
  for (const [id, perHour] of Object.entries(synergyPerHour(levels).mats)) {
    const key = `mat:${id}`
    frac[key] = (frac[key] ?? 0) + (perHour * dtSec) / 3600
    const whole = Math.floor(frac[key])
    if (whole > 0) {
      frac[key] -= whole
      materials[id] = (materials[id] ?? 0) + whole
    }
  }
  const r = dongfuRates(levels)
  return {
    herb: give('herb', r.herb, 'field'),
    ore: give('ore', r.ore, 'field'),
    wudao: give('wudao', r.wudao, 'library'),
    yuan: give('yuan', r.yuan, 'lingquan'),
    materials,
    frac
  }
}

/** 驻守熟练:驻守越久越熟(换岗即从头累积) */
export function tickPostingsPure(postings: Posting[], dtSec: number): Posting[] {
  if (!postings.length) return postings
  const dtHours = dtSec / 3600
  return postings.map((x) => {
    if (x.mastery >= MASTERY_MAX) return x
    return { ...x, mastery: Math.min(MASTERY_MAX, x.mastery + dtHours / MASTERY_HOURS_PER_LEVEL) }
  })
}

// ---------- 闭关参悟 ----------

export interface StudySettleResult {
  completed: string | null
  leveled: number
  studying: StudyStateLike | null
  learned: Record<string, number>
}

/**
 * 结算参悟:到了时长就升一层并清空状态,否则原样留着。
 * now 由调用方给(在线传结算时刻,离线传离线结算时刻),不在纯模块里读时钟。
 */
export function settleStudyPure(
  studying: StudyStateLike | null,
  learnedIn: Record<string, number>,
  now: number,
  hasGongfa: (id: string) => boolean = () => true
): StudySettleResult {
  if (!studying) return { completed: null, leveled: 0, studying, learned: learnedIn }
  const elapsed = (now - studying.startedAt) / 1000
  if (elapsed < studying.needSec) return { completed: null, leveled: 0, studying, learned: learnedIn }
  const cur = learnedIn[studying.gongfaId] ?? 0
  const next = Math.max(cur, studying.toLevel)
  const learned = { ...learnedIn }
  if (hasGongfa(studying.gongfaId)) learned[studying.gongfaId] = next
  return { completed: studying.gongfaId, leveled: next, studying: null, learned }
}

// ---------- 藏经阁抄经 ----------

export interface StudyTickResult {
  materials: Record<string, LoreEntry>
  frac: number
  completed: number
  overflowKept: number
}

/**
 * 藏经阁被动钻研:先补最生的已知方子,都读通了才向外求索新方。
 * **溢出吞噬的修法**:用 room 夹住增量,剩余留在进度里(不是 clamp 后归零)。
 */
export function studyTickPure(
  materialsIn: Record<string, LoreEntry>,
  fracIn: number,
  dtSec: number,
  libraryLevel: number
): StudyTickResult {
  if (libraryLevel <= 0) return { materials: materialsIn, frac: fracIn, completed: 0, overflowKept: 0 }
  let materials = materialsIn
  const entryOf = (id: string): LoreEntry => materials[id] ?? { ...EMPTY_LORE }
  const setEntry = (id: string, e: LoreEntry) => { materials = { ...materials, [id]: e } }

  const ratePerHour = libraryLevel * 0.6
  let frac = fracIn + (ratePerHour * dtSec) / 3600
  let completed = 0

  // 找最生的、已知但未通途的方子
  const candidates = MATERIALS
    .map((m) => ({ m, e: entryOf(m.id) }))
    .filter((x) => x.e.stage >= 1 && x.e.stage < 3)
    .sort((a, b) => a.e.stage - b.e.stage)

  for (const c of candidates) {
    if (frac <= 0) break
    const cur = entryOf(c.m.id)
    const need = cur.stage === 1 ? 0.6 : 0.4
    if (frac < need) {
      // 未完成:这一档一分不扣,连同已有进度原样留在 frac 里(进度蒸发是这里最要防的 bug)
      return { materials, frac, completed, overflowKept: frac }
    }
    // 完成:只扣掉这一档所需,剩余继续用于下一档(溢出不被吞)
    frac -= need
    setEntry(c.m.id, { seen: cur.seen, stage: (cur.stage + 1) as LoreEntry['stage'] })
    completed += 1
  }

  // 已知的都读通了:向外求索新方(更贵)
  if (frac >= NEW_RECIPE_COST && candidates.length === 0) {
    const unknown = MATERIALS.filter((m) => entryOf(m.id).stage === 0)
    if (unknown.length) {
      const pick = unknown[0]
      frac -= NEW_RECIPE_COST
      setEntry(pick.id, { seen: SEEN_FOR_NATURE, stage: 1 })
      completed += 1
    }
  }

  return { materials, frac, completed, overflowKept: frac }
}

// ---------- 宗门资源点 ----------

export interface SectSettleResult {
  contribution: number
  pointFrac: number
  gained: number
}

/**
 * 结算资源点产出:dt 秒 → 贡献。**在线 tick 与离线结算都调它**(唯一出口)。
 * tierOf 由调用方注入(线上传 regionDef 查询,离线传纯查询)。
 */
export function settleSectPointsPure(
  heldPoints: string[],
  pointFracIn: number,
  contribution: number,
  dtSec: number,
  tierOf: (regionId: string) => number
): SectSettleResult {
  if (!heldPoints.length || dtSec <= 0) return { contribution, pointFrac: pointFracIn, gained: 0 }
  const perHour = heldPoints.reduce((sum, rid) => sum + pointYieldPerHour(tierOf(rid)), 0)
  const frac = pointFracIn + (perHour * dtSec) / 3600
  const whole = Math.floor(frac)
  if (whole > 0) return { contribution: contribution + whole, pointFrac: frac - whole, gained: whole }
  return { contribution, pointFrac: frac, gained: 0 }
}

// ---------- 随行维持费 ----------

export interface UpkeepSettleResult {
  /** 该扣多少(整石灵;不足 1 时为 0) */
  cost: number
  /** 结余的零头(写回,免得每次都从头攒) */
  frac: number
  /** 是否因付不出而散伙 */
  parted: boolean
}

/**
 * 结算随行维持费:dt 秒 → 灵石。**在线 tick 与离线结算都调它**(唯一出口)。
 *
 * 口径(与在线 companions.settleUpkeep 逐字一致):
 *   · 道侣维持费为 0 → 一律不扣
 *   · 零头累积到整 1 才扣,免得每拍都算小数
 *   · 付不出则散伙(而不是默默欠账)
 *
 * 此前只在在线 tick 调,离线不扣 —— 玩家离线越久越划算,这是白送的好处。
 * 抽成纯函数就是为了让两侧走同一条路。
 */
export function settleUpkeepPure(
  upkeepPerHour: number, fracIn: number, dtSec: number, stoneOwned: number
): UpkeepSettleResult {
  if (upkeepPerHour <= 0 || dtSec <= 0) return { cost: 0, frac: fracIn, parted: false }
  const need = (upkeepPerHour * dtSec) / 3600
  if (need <= 0) return { cost: 0, frac: fracIn, parted: false }
  const frac = fracIn + need
  const whole = Math.floor(frac)
  if (whole <= 0) return { cost: 0, frac, parted: false }
  if (stoneOwned < whole) return { cost: 0, frac: 0, parted: true }
  return { cost: whole, frac: frac - whole, parted: false }
}
