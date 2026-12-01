import { describe, expect, it } from 'vitest'
import { MATERIALS } from '@/data/materials'
import { REGIONS } from '@/data/regions'
import { REGION_TRIBUTES, materialRegionSources, regionTributeTotal, regionTributes } from '@/data/regionTributes'

const MAINLINE = REGIONS.filter((r) => !r.side && r.chapter > 0)
const MATERIAL_IDS = new Set(MATERIALS.map((m) => m.id))

describe('地域土贡 · 既有灵材的区域出处', () => {
  it('21 个主线地域各两味,总数 42', () => {
    expect(Object.keys(REGION_TRIBUTES)).toHaveLength(21)
    expect(regionTributeTotal()).toBe(42)
    for (const region of MAINLINE) {
      expect(REGION_TRIBUTES[region.id], region.id).toBeDefined()
      expect(REGION_TRIBUTES[region.id]).toHaveLength(2)
    }
  })

  it('每条土贡都指向灵材谱里的既有 id,不新造物品', () => {
    for (const [regionId, rows] of Object.entries(REGION_TRIBUTES)) {
      expect(MAINLINE.some((r) => r.id === regionId), regionId).toBe(true)
      for (const row of rows) {
        expect(MATERIAL_IDS.has(row.materialId), `${regionId} / ${row.materialId}`).toBe(true)
        expect(row.note.length).toBeGreaterThanOrEqual(10)
        expect(row.note.length).toBeLessThanOrEqual(45)
        const view = regionTributes(regionId).find((t) => t.id === row.materialId)
        expect(view?.name).toBeTruthy()
        expect(view?.use).toBeTruthy()
      }
    }
  })

  it('土贡注不重复,地域之间不复制同一句风土', () => {
    const notes = Object.values(REGION_TRIBUTES).flatMap((rows) => rows.map((r) => r.note))
    expect(notes).toHaveLength(42)
    expect(new Set(notes).size).toBe(42)
  })

  it('未登记地域返回空表,调用方可整块隐去', () => {
    expect(regionTributes('r_side_frost')).toEqual([])
    expect(regionTributes('nm:whatever')).toEqual([])
    expect(materialRegionSources('m_not_exist')).toEqual([])
  })

  it('反向索引:同一味灵材可查到多处土贡产地', () => {
    expect(materialRegionSources('m_herb_common')).toEqual(['苍梧林海'])
    expect(materialRegionSources('m_page_old')).toEqual(['无量法场', '潮生故城', '帖背滩'])
    expect(materialRegionSources('m_ore_chaos')).toEqual(['衔烛之渊', '归墟之眼'])
  })
})
