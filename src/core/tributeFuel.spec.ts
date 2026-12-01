import { describe, expect, it, beforeEach } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { useInventory } from '@/stores/inventory'
import { useResources } from '@/stores/resources'
import { useDongfu } from '@/stores/dongfu'
import { useAdventure } from '@/stores/adventure'
import { profileFromLegacy } from './linggenGen'
import { craftPill, craftability } from './pillService'
import { consumeTributeFuel, tributeFuelGate, tributeFuelOptions, tributeFuelStatus } from './tributeFuel'
import { REGION_TRIBUTES, tributeFurnaceUse, tributeUseLimit } from '@/data/regionTributes'
import { PILLS } from '@/data/pills'

const allTributes = () => Object.values(REGION_TRIBUTES).flat().map((r) => r.materialId)

/** 土贡入炉:42 条土贡按 MATERIALS.use 分门,只有炼丹/炼器两门能入炉。 */
describe('土贡入炉 · 资格与记账', () => {
  beforeEach(() => freshStores())

  it('42 条土贡里,32 条属炼丹/炼器门;抄经 9、签名 1 条不入炉', () => {
    const ids = allTributes()
    expect(ids.length).toBe(42)
    const eligible = ids.filter((id) => tributeFurnaceUse(id) !== null)
    expect(eligible.length).toBe(32)
    expect(ids.filter((id) => tributeFurnaceUse(id) === '炼丹').length).toBe(14)
    expect(ids.filter((id) => tributeFurnaceUse(id) === '炼器').length).toBe(18)
    const limits = [...new Set(ids)]
      .filter((id) => tributeFurnaceUse(id) !== null)
      .reduce((n, id) => n + tributeUseLimit(id), 0)
    expect(limits).toBe(32)
  })

  it('同味多产地各给一次资格:月华露三处产地,可用三次,第四次拒绝', () => {
    const adv = useAdventure()
    expect(tributeUseLimit('m_moon_dew')).toBe(3)
    expect(adv.noteTributeUse('m_moon_dew')).toBe(true)
    expect(adv.noteTributeUse('m_moon_dew')).toBe(true)
    expect(adv.noteTributeUse('m_moon_dew')).toBe(true)
    expect(adv.noteTributeUse('m_moon_dew')).toBe(false)
    expect(adv.tributeUses.m_moon_dew).toBe(3)
  })

  it('错门、无库存、用尽各自拒绝,且不扣料', () => {
    const inv = useInventory()
    const adv = useAdventure()
    inv.addMaterial('m_herb_common', 1)
    inv.addMaterial('m_page_true', 1)

    expect(tributeFuelGate('m_herb_common', '炼器').reason).toContain('不入器炉')
    expect(tributeFuelGate('m_page_true', '炼丹').reason).toContain('不入丹炉')
    expect(tributeFuelGate('m_beast_hide', '炼器').reason).toContain('不在囊中')

    expect(consumeTributeFuel('m_herb_common', '炼丹')).toBe(true)
    expect(inv.materialCount('m_herb_common')).toBe(0)
    expect(adv.tributeUses.m_herb_common).toBe(1)
    // 再放回同味也无效:资格已用尽
    inv.addMaterial('m_herb_common', 1)
    expect(tributeFuelGate('m_herb_common', '炼丹').reason).toContain('已入过炉')
    expect(consumeTributeFuel('m_herb_common', '炼丹')).toBe(false)
  })

  it('旧档坏次数被夹回上限,签名与假 id 清掉;抄经代纸账保留', () => {
    const adv = useAdventure()
    adv.tributeUses = {
      m_herb_common: 9,
      m_moon_dew: 2,
      m_page_true: 3,
      m_hunyuan_crystal: 1,
      m_nonexistent: 4,
      m_ore_iron: -1
    } as never
    adv.sanitize()
    expect(adv.tributeUses.m_herb_common).toBe(1)
    expect(adv.tributeUses.m_moon_dew).toBe(2)
    expect(adv.tributeUses.m_page_true).toBe(3)
    expect(adv.tributeUses.m_hunyuan_crystal).toBeUndefined()
    expect(adv.tributeUses.m_nonexistent).toBeUndefined()
    expect(adv.tributeUses.m_ore_iron).toBeUndefined()
  })

  it('转世清空入炉记账:下一世重新问土、重新入炉', () => {
    const adv = useAdventure()
    adv.noteTributeUse('m_herb_common')
    expect(adv.tributeUses.m_herb_common).toBe(1)
    adv.resetForRebirth()
    expect(adv.tributeUses).toEqual({})
    expect(adv.postTributes).toEqual({})
  })

  it('选项只列有库存且还有资格的土贡', () => {
    const inv = useInventory()
    inv.addMaterial('m_herb_common', 1)
    inv.addMaterial('m_moon_dew', 2)
    const rows = tributeFuelOptions('炼丹')
    expect(rows.map((r) => r.id)).toContain('m_herb_common')
    expect(rows.map((r) => r.id)).toContain('m_moon_dew')
    expect(rows.find((r) => r.id === 'm_moon_dew')?.left).toBe(3)
    expect(tributeFuelOptions('炼器')).toHaveLength(0)
  })
})

describe('土贡入炉 · 炼丹与炼器', () => {
  beforeEach(() => freshStores())

  it('炼丹:差一株灵草时,土贡代一株即可开炉,且只扣这味土贡一次', () => {
    const player = usePlayer()
    player.initCharacter('试法者', profileFromLegacy('wood'))
    player.major = 4
    useDongfu().levels.alchemy = 4
    const res = useResources()
    const inv = useInventory()
    const p = PILLS.find((x) => x.id === 'p_jinye')!
    res.addHerb(p.recipe!.herb - 1)
    res.spiritStone = { m: 9, e: 9 }
    for (const [id, n] of Object.entries(p.recipe!.materials!)) inv.addMaterial(id, n)
    inv.addMaterial('m_herb_common', 2)

    expect(craftability(p.id).ok).toBe(false)
    expect(craftability(p.id, 'm_herb_common').ok).toBe(true)
    expect(craftPill(p.id, 'm_herb_common')).toBe(true)
    expect(res.herb).toBe(0)
    expect(inv.materialCount('m_herb_common')).toBe(1)
    expect(useAdventure().tributeUses.m_herb_common).toBe(1)
    expect(tributeFuelStatus('m_herb_common')).toMatchObject({ use: '炼丹', limit: 1, used: 1, left: 0 })
  })

  it('炼器:五矿一炉,四矿 + 一味炼器土贡可成,且不再扣第五枚矿', () => {
    const inv = useInventory()
    const res = useResources()
    res.spiritStone = { m: 9, e: 9 }
    inv.addMaterial('m_ore_iron', 4)
    inv.addMaterial('m_beast_hide', 1)

    expect(inv.forge('m_ore_iron').ok).toBe(false)
    const r = inv.forge('m_ore_iron', undefined, 'm_beast_hide')
    expect(r.ok).toBe(true)
    expect(inv.materialCount('m_ore_iron')).toBe(0)
    expect(inv.materialCount('m_beast_hide')).toBe(0)
    expect(useAdventure().tributeUses.m_beast_hide).toBe(1)
    expect(inv.items.length).toBe(1)
  })

  it('炼器:错门土贡不代矿,原五矿照旧扣', () => {
    const inv = useInventory()
    const res = useResources()
    res.spiritStone = { m: 9, e: 9 }
    inv.addMaterial('m_ore_iron', 5)
    inv.addMaterial('m_herb_common', 1)

    const bad = inv.forge('m_ore_iron', undefined, 'm_herb_common')
    expect(bad.ok).toBe(false)
    expect(bad.reason).toContain('不入器炉')
    expect(inv.materialCount('m_ore_iron')).toBe(5)
    expect(inv.materialCount('m_herb_common')).toBe(1)

    const good = inv.forge('m_ore_iron')
    expect(good.ok).toBe(true)
    expect(inv.materialCount('m_ore_iron')).toBe(0)
  })
})
