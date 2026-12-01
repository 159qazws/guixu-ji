import { useEndgame } from '@/stores/endgame'
import { useInventory } from '@/stores/inventory'
import { useUi } from '@/stores/ui'
import { useGame } from '@/stores/game'
import { canRefine, previewSoul, refineSoul } from './soulForge'

// 凝炼台:销毁原器(不可逆)+ 付一笔道源,换一缕形意。
// 已装备 / 上锁的器不许炼 —— 烧掉身上的东西必须有明确步骤挡着。

export const SOUL_REFINE_COST = 20

export function refineEquipment(uid: string): { ok: boolean; reason: string } {
  const inv = useInventory()
  const eg = useEndgame()
  const ui = useUi()
  const inst = inv.items.find((i) => i.uid === uid)
  if (!inst) return { ok: false, reason: '无此器物' }
  if (Object.values(inv.equipped).includes(uid)) return { ok: false, reason: '正着在身上,先卸下' }
  if (!canRefine(inst)) return { ok: false, reason: '此器词条无方向,凝不出形意' }
  if (!eg.spendDaoSource(SOUL_REFINE_COST)) return { ok: false, reason: `道源不足(需 ${SOUL_REFINE_COST})` }

  const soul = refineSoul(inst)
  if (!soul) {
    // 理论到不了这:canRefine 已挡过;真到了就把道源退回去
    eg.addDaoSource(SOUL_REFINE_COST)
    return { ok: false, reason: '凝炼失败,道源已退' }
  }
  inv.remove(uid)
  eg.addSoul(soul)
  useGame().track('soulsRefined')
  ui.toast('器物已化,凝出一缕形意', 'good')
  return { ok: true, reason: '' }
}

export { canRefine, previewSoul }
