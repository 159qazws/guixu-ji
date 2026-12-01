import { describe, expect, it, beforeEach } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { useAdventure } from '@/stores/adventure'
import { useCultivation } from '@/stores/cultivation'
import { useInventory } from '@/stores/inventory'
import { useResources } from '@/stores/resources'
import { transcribe } from '@/core/transcribe'
import {
  consumeTributePaper, tributePaperGate, tributePaperOptions, tributePaperStatus
} from '@/core/tributePaper'
import {
  REGION_TRIBUTES, tributeScribePageRank, tributeUseLimit, tributeHasAnyUse
} from '@/data/regionTributes'

const allTributes = () => Object.values(REGION_TRIBUTES).flat().map((r) => r.materialId)

/** 土贡代纸:抄经门九条土贡,按残页阶一一对应,不混入丹炉器炉。 */
describe('土贡代纸 · 分门与资格', () => {
  beforeEach(() => freshStores())

  it('42 条土贡里,抄经门 9 条、3 味各 3 处产地;资格合计 9 次', () => {
    const ids = allTributes()
    expect(ids.length).toBe(42)
    expect(ids.filter((id) => tributeScribePageRank(id) === 1).length).toBe(3)
    expect(ids.filter((id) => tributeScribePageRank(id) === 2).length).toBe(3)
    expect(ids.filter((id) => tributeScribePageRank(id) === 3).length).toBe(3)
    const unique = [...new Set(ids)].filter((id) => tributeScribePageRank(id) !== null)
    expect(unique.sort()).toEqual(['m_page_immortal', 'm_page_old', 'm_page_true'])
    expect(unique.reduce((n, id) => n + tributeUseLimit(id), 0)).toBe(9)
  })

  it('三味抄经土贡各对一阶:残页→残页、真解→真解、仙篆→仙篆', () => {
    expect(tributeScribePageRank('m_page_old')).toBe(1)
    expect(tributeScribePageRank('m_page_true')).toBe(2)
    expect(tributeScribePageRank('m_page_immortal')).toBe(3)
    expect(tributeScribePageRank('m_herb_common')).toBeNull()
    expect(tributeScribePageRank('m_hunyuan_crystal')).toBeNull()
  })

  it('错阶、错门、无库存、用尽各自拒绝,不扣其他材料', () => {
    const inv = useInventory()
    inv.addMaterial('m_page_old', 1)
    inv.addMaterial('m_page_true', 1)

    expect(tributePaperGate('m_page_old', 2).reason).toContain('只代残页')
    expect(tributePaperGate('m_page_true', 1).reason).toContain('只代真解残章')
    expect(tributePaperGate('m_herb_common', 1).reason).toContain('不入抄经纸')
    expect(tributePaperGate('m_page_immortal', 3).reason).toContain('不在囊中')

    expect(consumeTributePaper('m_page_old', 1)).toEqual({ ok: true, reason: '' })
    expect(inv.materialCount('m_page_old')).toBe(0)
    expect(inv.materialCount('m_page_true')).toBe(1) // 错阶不误扣
    // 三次产地资格用满;再放回同味也无效
    inv.addMaterial('m_page_old', 3)
    expect(consumeTributePaper('m_page_old', 1).ok).toBe(true)
    expect(consumeTributePaper('m_page_old', 1).ok).toBe(true)
    expect(tributePaperGate('m_page_old', 1).reason).toContain('已抄过纸')
    expect(consumeTributePaper('m_page_old', 1).ok).toBe(false)
    expect(inv.materialCount('m_page_old')).toBe(1)
  })

  it('签名土贡不另开代纸/入炉门:混元天晶就是落签料,不重复记账', () => {
    const adv = useAdventure()
    expect(tributeHasAnyUse('m_hunyuan_crystal')).toBe(false)
    expect(adv.noteTributeUse('m_hunyuan_crystal')).toBe(false)
    expect(adv.tributeUses.m_hunyuan_crystal).toBeUndefined()
    expect(tributePaperStatus('m_hunyuan_crystal')).toBeNull()
  })

  it('选项只列对应阶、有库存且还有资格的土贡', () => {
    const inv = useInventory()
    inv.addMaterial('m_page_old', 1)
    inv.addMaterial('m_page_true', 2)
    const rows = tributePaperOptions(1)
    expect(rows.map((r) => r.id)).toEqual(['m_page_old'])
    expect(rows[0]).toMatchObject({ pageRank: 1, pageName: '残页', owned: 1, used: 0, left: 3 })
    expect(tributePaperOptions(2).map((r) => r.id)).toEqual(['m_page_true'])
    expect(tributePaperOptions(3)).toHaveLength(0)
  })

  it('抄经记账保留在存档净化里,仍拒绝签名与假 id', () => {
    const adv = useAdventure()
    adv.tributeUses = {
      m_page_old: 9,
      m_page_true: 2,
      m_hunyuan_crystal: 1,
      m_nonexistent: 4
    } as never
    adv.sanitize()
    expect(adv.tributeUses.m_page_old).toBe(3)
    expect(adv.tributeUses.m_page_true).toBe(2)
    expect(adv.tributeUses.m_hunyuan_crystal).toBeUndefined()
    expect(adv.tributeUses.m_nonexistent).toBeUndefined()
  })
})

describe('土贡代纸 · 抄经联动', () => {
  beforeEach(() => freshStores())

  it('以土贡代纸:扣土贡、记账、不扣残页,参悟起点照常前推', () => {
    const cult = useCultivation()
    const inv = useInventory()
    const res = useResources()
    const adv = useAdventure()
    cult.learn('gf_duanchao')
    const t0 = Date.now()
    cult.beginStudy({ gongfaId: 'gf_duanchao', startedAt: t0, needSec: 600, cost: 5, toLevel: 2 })
    inv.addMaterial('m_page_true', 1)
    res.addPage(2, 3)

    const r = transcribe(2, 'm_page_true')
    expect(r.ok).toBe(true)
    expect(r.viaTribute).toBe(true)
    expect(r.gainedSec).toBeGreaterThan(0)
    expect(inv.materialCount('m_page_true')).toBe(0)
    expect(adv.tributeUses.m_page_true).toBe(1)
    expect(res.pageOf(2)).toBe(3) // 残页一张未动
    expect(cult.studying!.startedAt).toBeLessThan(t0)
  })

  it('错阶代纸整次拒绝:不扣土贡、不扣残页、不推起点', () => {
    const cult = useCultivation()
    const inv = useInventory()
    const res = useResources()
    cult.learn('gf_duanchao')
    const t0 = Date.now()
    cult.beginStudy({ gongfaId: 'gf_duanchao', startedAt: t0, needSec: 600, cost: 5, toLevel: 2 })
    inv.addMaterial('m_page_old', 1)
    res.addPage(2, 2)

    const r = transcribe(2, 'm_page_old')
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('只代残页')
    expect(inv.materialCount('m_page_old')).toBe(1)
    expect(res.pageOf(2)).toBe(2)
    expect(cult.studying!.startedAt).toBe(t0)
  })

  it('土贡用满三次后第四次拒绝,残页兜底路径仍可用', () => {
    const cult = useCultivation()
    const inv = useInventory()
    const res = useResources()
    cult.learn('gf_duanchao')
    cult.beginStudy({ gongfaId: 'gf_duanchao', startedAt: Date.now(), needSec: 600, cost: 5, toLevel: 2 })
    inv.addMaterial('m_page_old', 4)
    res.addPage(1, 1)

    expect(transcribe(1, 'm_page_old').ok).toBe(true)
    expect(transcribe(1, 'm_page_old').ok).toBe(true)
    expect(transcribe(1, 'm_page_old').ok).toBe(true)
    const fourth = transcribe(1, 'm_page_old')
    expect(fourth.ok).toBe(false)
    expect(fourth.reason).toContain('已抄过纸')
    expect(useAdventure().tributeUses.m_page_old).toBe(3)
    expect(inv.materialCount('m_page_old')).toBe(1)

    // 土贡资格尽了,仍可照常花残页
    expect(transcribe(1).ok).toBe(true)
    expect(res.pageOf(1)).toBe(0)
  })
})
