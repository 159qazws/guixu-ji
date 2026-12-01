import { useAdventure } from '@/stores/adventure'
import { useInventory } from '@/stores/inventory'
import { useLore } from '@/stores/lore'
import { MATERIALS } from '@/data/materials'
import {
  TRIBUTE_SCRIBE_PAGE_NAMES, tributeScribeGateWithCounts, tributeScribePageRank,
  tributeUseLimit, type TributeScribePageRank
} from '@/data/regionTributes'

/**
 * 土贡代纸:抄经门土贡替一张对应阶的残页。
 *
 * 纪律:
 *   · 只代「一张」残页,不改参悟报价,不额外加时间;
 *   · 抄经土贡按阶一一对应:残页代残页、真解代真解、仙篆代仙篆,不能低阶充高阶;
 *   · 资格与物品都真扣,扣不动就整次不抄(不先扣一半);
 *   · 与丹炉/器炉共用 `adv.tributeUses` 一本账;转世清空。
 */
export interface TributePaperOption {
  id: string
  name: string
  rank: number
  pageRank: TributeScribePageRank
  pageName: string
  owned: number
  used: number
  left: number
}

/** 当前囊中还有资格、且对得上这一阶残页的抄经土贡 */
export function tributePaperOptions(pageRank: TributeScribePageRank): TributePaperOption[] {
  const inv = useInventory()
  const adv = useAdventure()
  return MATERIALS
    .filter((m) => tributeScribePageRank(m.id) === pageRank)
    .map((m) => {
      const used = adv.tributeUses[m.id] ?? 0
      return {
        id: m.id,
        name: m.name,
        rank: m.rank,
        pageRank,
        pageName: TRIBUTE_SCRIBE_PAGE_NAMES[pageRank],
        owned: inv.materialCount(m.id),
        used,
        left: Math.max(0, tributeUseLimit(m.id) - used)
      }
    })
    .filter((t) => t.owned > 0 && t.left > 0)
    .sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name, 'zh-Hans-CN'))
}

/** 只校验、不扣料:错阶 / 无库存 / 资格用尽各自给理由 */
export function tributePaperGate(
  materialId: string,
  pageRank: TributeScribePageRank
): { ok: boolean; reason: string } {
  const inv = useInventory()
  const adv = useAdventure()
  return tributeScribeGateWithCounts(
    materialId, pageRank, inv.materialCount(materialId), adv.tributeUses[materialId] ?? 0
  )
}

/** 扣一单位土贡并记账;扣不动则整次失败,不留半扣状态 */
export function consumeTributePaper(
  materialId: string,
  pageRank: TributeScribePageRank
): { ok: boolean; reason: string } {
  const gate = tributePaperGate(materialId, pageRank)
  if (!gate.ok) return gate
  const inv = useInventory()
  const adv = useAdventure()
  if (!inv.spendMaterial(materialId, 1)) return { ok: false, reason: '土贡不在囊中' }
  if (!adv.noteTributeUse(materialId)) {
    inv.addMaterial(materialId, 1)
    return { ok: false, reason: '此味土贡已抄过纸' }
  }
  // 真抄过一次,才算认得它怎么用
  useLore().noteUsed(materialId, true)
  return { ok: true, reason: '' }
}

/** 灵材谱展示用:某味抄经土贡的资格总量、已用与可代阶;非抄经土贡返回 null */
export function tributePaperStatus(materialId: string): {
  pageRank: TributeScribePageRank
  pageName: string
  limit: number
  used: number
  left: number
} | null {
  const pageRank = tributeScribePageRank(materialId)
  const limit = tributeUseLimit(materialId)
  if (!pageRank || limit <= 0) return null
  const adv = useAdventure()
  const used = Math.min(limit, adv.tributeUses[materialId] ?? 0)
  return {
    pageRank,
    pageName: TRIBUTE_SCRIBE_PAGE_NAMES[pageRank],
    limit,
    used,
    left: Math.max(0, limit - used)
  }
}

export { TRIBUTE_SCRIBE_PAGE_NAMES }
