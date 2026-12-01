import type { EquipSlot, EquipmentInstance } from '@/types'
import { templateDef } from '@/data/equipment'
import { SLOTS, slotMeta } from '@/data/slots'
import { equippablePower } from './inventoryServices'
import { useInventory } from '@/stores/inventory'
import { usePlayer } from '@/stores/player'
import { useUi } from '@/stores/ui'

// 一键装备:每个槽位挑「真实战力」最高的那件穿上。
//
// 两条纪律:
//   ① 用 equippablePower(平铺三维 + 暴击联乘 + 词条),而不是「品质→阶数」粗排 ——
//      后者会把强化满的老件压在新胚子之下;
//   ② 只换不拆 —— 换下来的回到行囊,绝不顺手销毁(销毁是不可逆的,得玩家自己点)。

export interface EquipBestResult {
  changed: { slot: EquipSlot; from?: string; to: string }[]
  unchanged: number
}

export function equipAllBest(): EquipBestResult {
  const inv = useInventory()
  const result: EquipBestResult = { changed: [], unchanged: 0 }
  // 境界绑定(向下兼容):只挑所需境界 ≤ 本境界( tier <= major+1 )的装备,高境界件不参与
  const wantTier = usePlayer().major + 1

  for (const meta of SLOTS) {
    const slot = meta.id
    const wearingUid = inv.equipped[slot]
    const wearing = wearingUid ? inv.items.find((i) => i.uid === wearingUid) : undefined
    const candidates = inv.items.filter((i) => templateDef(i.templateId).slot === slot && templateDef(i.templateId).tier <= wantTier)
    if (!candidates.length) {
      result.unchanged += 1
      continue
    }
    // 已在身上的那件也参与比较:若它最强就不动它(免得来回抖动)
    const best = candidates.reduce((a: EquipmentInstance, b: EquipmentInstance) =>
      equippablePower(b) > equippablePower(a) ? b : a
    )
    if (wearing && best.uid === wearing.uid) {
      result.unchanged += 1
      continue
    }
    if (wearing) result.changed.push({ slot, from: templateDef(wearing.templateId).name, to: templateDef(best.templateId).name })
    else result.changed.push({ slot, to: templateDef(best.templateId).name })
    inv.equip(best.uid)
  }
  return result
}

export function describeEquipBest(r: EquipBestResult): string {
  if (!r.changed.length) return '每处槽位都已是当下最优'
  const names = r.changed.map((c) => slotMeta(c.slot).name).join('、')
  return `已换 ${r.changed.length} 处:${names}`
}

/** 供 UI 直接调用并提示 */
export function runEquipBest(): EquipBestResult {
  const r = equipAllBest()
  useUi().toast(describeEquipBest(r), r.changed.length ? 'good' : 'info')
  return r
}
