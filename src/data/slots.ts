import type { EquipSlot } from '@/types'

// 八个装备槽位:名称与顺序集中在此 —— 背包页、一键装备、词条限定都用它。
// 「槽位」是玩家认识自己这一身的最自然方式,所以背包第一屏就按它排。

export interface SlotMeta {
  id: EquipSlot
  name: string
  /** 该槽位主要在提供什么 */
  hint: string
}

export const SLOTS: SlotMeta[] = [
  { id: 'weapon', name: '兵器', hint: '攻伐之器' },
  { id: 'robe', name: '道袍', hint: '护体之衣' },
  { id: 'hat', name: '冠巾', hint: '束发之冠' },
  { id: 'boots', name: '云履', hint: '身法之靴' },
  { id: 'ring', name: '戒指', hint: '指上之器' },
  { id: 'pendant', name: '玉佩', hint: '随佩之玉' },
  { id: 'jade', name: '灵玉', hint: '养气之玉' },
  { id: 'scroll', name: '古卷', hint: '载道之卷' }
]

export function slotMeta(id: EquipSlot): SlotMeta {
  return SLOTS.find((s) => s.id === id) ?? SLOTS[0]
}

/** 行囊分类:按槽位归堆(找不到槽位的归「其他」) */
export function groupBySlot<T extends { slot: EquipSlot }>(items: T[]): { slot: EquipSlot; name: string; items: T[] }[] {
  return SLOTS
    .map((s) => ({ slot: s.id, name: s.name, items: items.filter((i) => i.slot === s.id) }))
    .filter((g) => g.items.length > 0)
}
