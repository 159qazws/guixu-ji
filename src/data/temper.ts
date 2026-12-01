import type { EquipmentInstance } from '@/types'

// ============================================================
// 淬炼(§5.4)。
//
// 原作口径:初始上限 30 级;满级后用 1 颗「天机重铸石」→ 淬炼等级清零、上限 +1
// (31 → … → 40)。隐藏属性在淬炼 **10 / 20 / 40** 各激活一条,最优序
// 爆伤 > 暴击 ≈ 命中 > 其他 —— 这里用 affix 池里的词条实现,值取该词条满级。
//
// 本文件只管「数据与推导」;真正扣材料/清零在 stores/inventory(材料来源 M5 门派炼器阁)。
// ============================================================

/** 淬炼初始上限(硬数字锚点 §21.3) */
export const TEMPER_CAP_BASE = 30
/** 淬炼极值上限(天机重铸石封顶) */
export const TEMPER_CAP_MAX = 40
/** 一次重铸(清零 + 上限 +1)耗「天机重铸石」颗数 */
export const REFORGE_STONE_COST = 1
/** 天机重铸石 materialId */
export const TIANJI_STONE_ID = 'm_tianji_stone'

/** 隐藏属性解锁节点 → 该节点激活的 affix(值取满级);序:爆伤 > 暴击 > 命中 */
export const TEMPER_HIDDEN_STEPS: { level: number; affixId: string }[] = [
  { level: 10, affixId: 'a_critd' }, // 贯甲(暴击伤害)
  { level: 20, affixId: 'a_crit' },  // 见隙(暴击率)
  { level: 40, affixId: 'a_acc' }    // 追魂(命中)
]

/**
 * 器件当前的淬炼等级。
 * 强化与淬炼已**拆为两条独立赛道**:temper 缺省即 0(不再从 invested.times 回填)。
 * 老档的「强化即淬炼」在 sanitize 时一次性落到 temper 字段(normalizeEquipment),
 * 之后两者各自独立推进。
 */
export function temperOf(item: EquipmentInstance): number {
  return Math.max(0, item.temper ?? 0)
}

/** 器件当前的淬炼上限(缺省初始 30,封顶 40) */
export function temperCapOf(item: EquipmentInstance): number {
  return Math.min(TEMPER_CAP_MAX, Math.max(1, item.temperCap ?? TEMPER_CAP_BASE))
}

/** 已解锁的隐藏属性 affix id 列表(按淬炼等级) */
export function hiddenAffixesOf(temper: number): string[] {
  return TEMPER_HIDDEN_STEPS.filter((s) => temper >= s.level).map((s) => s.affixId)
}

/** 该件是否已达上限、可吃天机重铸石(且上限未到极值) */
export function canReforgeTemper(item: EquipmentInstance): boolean {
  return temperOf(item) >= temperCapOf(item) && temperCapOf(item) < TEMPER_CAP_MAX
}
