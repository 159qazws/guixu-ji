import type { BuildingId, StatMods } from '@/types'

// 驻守:洞府建筑的「人」这一面 —— 光有房子没用,得有人做事。
//
// 这是给洞府真正决策的地方:
//   ① 名额有限(随洞府等级 +1),五座建筑 + 四条灵脉都想要人,必须取舍;
//   ② 每位驻守者**带一身倾向**(偏产出 / 偏磨砺 / 偏钻研),派到不同的地方效果不同;
//   ③ 驻守期间这位修士**不能同时历练** —— 机会成本是实打实的;
//   ④ 驻守久了会长「熟练」:同一位在同一处越待越熟,换来的是复利,但换岗就清零。
//
// 「升满就没事干」的解药不是再加等级,而是让人事配置成为长期课题。

export type DiscipleTrait = 'diligent' | 'shrewd' | 'studious' | 'steadfast'

export interface TraitDef {
  id: DiscipleTrait
  name: string
  desc: string
  /** 该倾向专精哪些建筑(在专精处产出乘数更高) */
  affinity: BuildingId[]
}

export const TRAITS: TraitDef[] = [
  { id: 'diligent', name: '勤勉', desc: '手脚不闲,灵田与洞府之事最见成效。', affinity: ['field', 'mansion'] },
  { id: 'shrewd', name: '精算', desc: '精于火候与账目,炼丹与灵脉皆宜。', affinity: ['alchemy'] },
  { id: 'studious', name: '好学', desc: '终日抄录,藏经阁中一日千里。', affinity: ['library'] },
  { id: 'steadfast', name: '笃定', desc: '心不随境转,聚灵阵与洞府久守有功。', affinity: ['array', 'mansion'] }
]

export function traitDef(id: DiscipleTrait): TraitDef {
  return TRAITS.find((t) => t.id === id) ?? TRAITS[0]
}

/** 专精加成:在对口的建筑上,效率×1.5 */
export const AFFINITY_MULT = 1.5
/** 不熟 → 熟练所需驻守小时 */
export const MASTERY_HOURS_PER_LEVEL = 6
export const MASTERY_MAX = 5
/** 每级熟练带来的效率提升 */
export const MASTERY_STEP = 0.12

export interface DiscipleDef {
  id: string
  name: string
  /** 一句来历 */
  from: string
  trait: DiscipleTrait
  /** 招揽要多少灵石(随境界涨) */
  hireTier: number
}

/**
 * 可招揽的修士:12 位。
 *
 * 四种特质**恰好各 3 人**(实测 3/3/3/3)—— 原注释写「分布不均,想凑齐心仪配置需要挑」,
 * 与数据不符,已改正。仍需要挑的是**等级**:trait 均匀,但 hireTier 与专精建筑各有差别,
 * 名额又受洞府等级限制,所以「先招谁、派驻哪」依旧要取舍。
 */
export const DISCIPLES: DiscipleDef[] = [
  { id: 'd_ping', name: '平一', from: '山下药农之子', trait: 'diligent', hireTier: 1 },
  { id: 'd_suan', name: '算三', from: '当过账房', trait: 'shrewd', hireTier: 1 },
  { id: 'd_shu', name: '书九', from: '落第书生', trait: 'studious', hireTier: 1 },
  { id: 'd_ding', name: '定山', from: '守过山门', trait: 'steadfast', hireTier: 1 },
  { id: 'd_tian', name: '田禾', from: '一心想种出灵谷', trait: 'diligent', hireTier: 3 },
  { id: 'd_lu', name: '炉生', from: '曾在丹房打下手', trait: 'shrewd', hireTier: 3 },
  { id: 'd_juan', name: '倦书', from: '抄经抄到瞎了一只眼', trait: 'studious', hireTier: 3 },
  { id: 'd_shi', name: '石心', from: '以静坐为乐', trait: 'steadfast', hireTier: 3 },
  { id: 'd_qing', name: '青苹', from: '在灵田里长大', trait: 'diligent', hireTier: 6 },
  { id: 'd_zao', name: '灶七', from: '能闻出丹坏在哪一步', trait: 'shrewd', hireTier: 6 },
  { id: 'd_mo', name: '墨迟', from: '一生只抄一部经', trait: 'studious', hireTier: 6 },
  { id: 'd_an', name: '安如', from: '坐得住,也劝得住人', trait: 'steadfast', hireTier: 6 }
]

export function discipleDef(id: string): DiscipleDef | undefined {
  return DISCIPLES.find((d) => d.id === id)
}

/** 驻守位:一位修士 + 一处建筑 + 驻守起始时刻 + 熟练度 */
export interface Posting {
  discipleId: string
  buildingId: BuildingId
  since: number
  mastery: number
}

/** 驻守给建筑产出带来的倍率(专精 ×1.5,熟练每级 +12%) */
export function postingMultiplier(p: Posting): number {
  const def = discipleDef(p.discipleId)
  if (!def) return 1
  const aff = traitDef(def.trait).affinity.includes(p.buildingId) ? AFFINITY_MULT : 1
  return aff * (1 + p.mastery * MASTERY_STEP)
}

/** 该建筑的总驻守倍率(多位驻守者相乘) */
export function buildingStaffMult(postings: Posting[], buildingId: BuildingId): number {
  return postings
    .filter((p) => p.buildingId === buildingId)
    .reduce((acc, p) => acc * postingMultiplier(p), 1)
}

/** 驻守位上限:随洞府等级 +1(洞府 1 级即有 1 位) */
export function postCapacity(mansionLevel: number): number {
  return Math.max(1, mansionLevel)
}

/** 招揽价:随阶数与已有修士数上涨 */
export function hireCost(tier: number, owned: number): number {
  return Math.round(200 * 1.9 ** (tier - 1) * (1 + owned * 0.35))
}

/** 驻守也会给一点「洞府」类词条 —— 人在这儿,修为也在这儿 */
export function postingMods(postings: Posting[]): StatMods {
  const out: Record<string, number> = {}
  // 每有一位修士驻守,洞府整体修行 +1.5%(上限靠名额自然约束)
  const n = postings.length
  if (n > 0) out.cultivationSpeed = 0.015 * n
  return out as StatMods
}
