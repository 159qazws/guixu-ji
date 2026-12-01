import { useAdventure } from '@/stores/adventure'
import { useInventory } from '@/stores/inventory'
import { useLore } from '@/stores/lore'
import { MATERIALS } from '@/data/materials'
import {
  TRIBUTE_FUEL_USES, tributeFuelGateWithCounts, tributeFurnaceUse, tributeUseLimit, type TributeFuelUse
} from '@/data/regionTributes'

/**
 * 土贡入炉:把荒驿问来的土贡,按 MATERIALS.use 分门用作一次「同类代料」。
 *
 * 纪律:
 *   · 只代「一株通用灵草」或「一枚矿石」,不动具名稀有材料、不改成品数值;
 *   · 每味土贡的资格上限 = 它被几处地域列为土贡(同味多产地各一次);
 *   · 资格与物品都真扣,扣不动就整炉不炼(不先扣一半);
 *   · 真用了才记「通途」;转世清空,重新问、重新用。
 */
export interface TributeFuelOption {
  id: string
  name: string
  rank: number
  use: TributeFuelUse
  owned: number
  used: number
  left: number
}

export interface TributeFuelGate {
  ok: boolean
  reason: string
}

/** 当前囊中还有资格、还能入某座炉的土贡 */
export function tributeFuelOptions(use: TributeFuelUse): TributeFuelOption[] {
  const inv = useInventory()
  const adv = useAdventure()
  return MATERIALS
    .filter((m) => m.use === use && tributeUseLimit(m.id) > 0)
    .map((m) => {
      const used = adv.tributeUses[m.id] ?? 0
      return {
        id: m.id,
        name: m.name,
        rank: m.rank,
        use: use as TributeFuelUse,
        owned: inv.materialCount(m.id),
        used,
        left: Math.max(0, tributeUseLimit(m.id) - used)
      }
    })
    .filter((t) => t.owned > 0 && t.left > 0)
    .sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name, 'zh-Hans-CN'))
}

/** 只校验、不扣料:错门 / 无库存 / 资格用尽各自给理由 */
export function tributeFuelGate(materialId: string, use: TributeFuelUse): TributeFuelGate {
  const inv = useInventory()
  const adv = useAdventure()
  return tributeFuelGateWithCounts(materialId, use, inv.materialCount(materialId), adv.tributeUses[materialId] ?? 0)
}

/**
 * 扣一单位土贡并记账。调用方必须先过 tributeFuelGate,且其余材料已校验齐全。
 * 先扣物、再记账;记账失败则把物退回,不留「扣了料没记上」的中间态。
 */
export function consumeTributeFuel(materialId: string, use: TributeFuelUse): boolean {
  if (!tributeFuelGate(materialId, use).ok) return false
  const inv = useInventory()
  const adv = useAdventure()
  if (!inv.spendMaterial(materialId, 1)) return false
  if (!adv.noteTributeUse(materialId)) {
    inv.addMaterial(materialId, 1)
    return false
  }
  // 真入炉,才算认得它怎么用(与普通灵材同一层「通途」口径)
  useLore().noteUsed(materialId, true)
  return true
}

/** 灵材谱展示用:某味土贡的资格总量、已用与门类;非土贡返回 null */
export function tributeFuelStatus(materialId: string): { use: TributeFuelUse; limit: number; used: number; left: number } | null {
  const use = tributeFurnaceUse(materialId)
  const limit = tributeUseLimit(materialId)
  if (!use || limit <= 0) return null
  const adv = useAdventure()
  const used = Math.min(limit, adv.tributeUses[materialId] ?? 0)
  return { use, limit, used, left: Math.max(0, limit - used) }
}

export { TRIBUTE_FUEL_USES }
