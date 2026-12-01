import { describe, expect, it } from 'vitest'
import {
  BUILDINGS, SYNERGY_DAO_PER_MIN, SYNERGY_HERB_PER_MIN,
  fieldMaterialPerHour, fieldPerHour, fieldRankAt, libraryPerHour,
  rankMaterial, synergyPerHour
} from '@/data/buildings'
import { materialDef } from '@/data/materials'
import { freshStores } from '@/utils/test-setup'
import { useDongfu } from '@/stores/dongfu'

// 建筑联动:炉与田、阵与阁互相成全。纯函数纪律同 fieldMaterialPerHour ——
// 不掷骰、同入参同产出,在线 tick 与离线结算共用同一 produce 出口。

describe('联动:synergyPerHour 丹田相济(炼丹炉 × 灵田)', () => {
  it('两头都 ≥1 才产:任一头 0 级不产,空对象安全', () => {
    expect(synergyPerHour({ field: 5, alchemy: 0 }).mats).toEqual({})
    expect(synergyPerHour({ field: 0, alchemy: 5 }).mats).toEqual({})
    expect(synergyPerHour({}).mats).toEqual({})
  })

  it('品阶跟田走:田 2 级产 2 品丹材,数量 = 系数 × min(炉,田)', () => {
    const s = synergyPerHour({ field: 2, alchemy: 9 })
    expect(s.mats).toEqual({ [rankMaterial('炼丹', fieldRankAt(2))!]: SYNERGY_HERB_PER_MIN * 2 })
  })

  it('短板取 min:炉 3 田 9 只按 3 出,品阶仍看田', () => {
    const s = synergyPerHour({ field: 9, alchemy: 3 })
    const entries = Object.entries(s.mats)
    expect(entries.length).toBe(1)
    const [id, perHour] = entries[0]
    expect(perHour).toBeCloseTo(SYNERGY_HERB_PER_MIN * 3, 12)
    expect(materialDef(id)!.rank).toBe(fieldRankAt(9))
  })

  it('线性:min 每加一级,丹材多一份系数', () => {
    const one = Object.values(synergyPerHour({ field: 4, alchemy: 1 }).mats)[0]
    const two = Object.values(synergyPerHour({ field: 4, alchemy: 2 }).mats)[0]
    const three = Object.values(synergyPerHour({ field: 4, alchemy: 3 }).mats)[0]
    expect(one).toBeCloseTo(SYNERGY_HERB_PER_MIN, 12)
    expect(two).toBeCloseTo(one * 2, 12)
    expect(three).toBeCloseTo(one * 3, 12)
  })

  it('全等级扫描:产出必是真实材料,且不超田的品阶(与灵田同一道纪律)', () => {
    for (let f = 1; f <= 9; f++) {
      for (let a = 1; a <= 9; a++) {
        for (const [id, perHour] of Object.entries(synergyPerHour({ field: f, alchemy: a }).mats)) {
          expect(materialDef(id), `${id} 不是真实材料`).toBeTruthy()
          expect(materialDef(id)!.rank, `联动出了超阶材料 ${id}`).toBeLessThanOrEqual(fieldRankAt(f))
          expect(perHour).toBeGreaterThan(0)
        }
      }
    }
  })
})

describe('联动:synergyPerHour 阵阁相生(聚灵阵 × 藏经阁)', () => {
  it('两头都 ≥1 才产:任一头 0 级道韵为 0', () => {
    expect(synergyPerHour({ array: 5, library: 0 }).dao).toBe(0)
    expect(synergyPerHour({ array: 0, library: 5 }).dao).toBe(0)
    expect(synergyPerHour({}).dao).toBe(0)
  })

  it('线性:min 每加一级,道韵多一份系数', () => {
    const one = synergyPerHour({ array: 1, library: 9 }).dao
    const two = synergyPerHour({ array: 2, library: 9 }).dao
    const three = synergyPerHour({ array: 3, library: 9 }).dao
    expect(one).toBeCloseTo(SYNERGY_DAO_PER_MIN, 12)
    expect(two).toBeCloseTo(one * 2, 12)
    expect(three).toBeCloseTo(one * 3, 12)
  })

  it('短板取 min:阵 4 阁 9 按 4 算,反过来按阁算', () => {
    expect(synergyPerHour({ array: 4, library: 9 }).dao).toBeCloseTo(SYNERGY_DAO_PER_MIN * 4, 12)
    expect(synergyPerHour({ array: 9, library: 2 }).dao).toBeCloseTo(SYNERGY_DAO_PER_MIN * 2, 12)
  })
})

describe('联动:纪律', () => {
  it('确定性:同入参两次调用同产出(不掷骰)', () => {
    const lv = { field: 6, alchemy: 4, array: 3, library: 7 }
    const a = synergyPerHour(lv)
    const b = synergyPerHour({ ...lv })
    expect(b).toEqual(a)
    expect(Object.keys(b.mats)).toEqual(Object.keys(a.mats))
  })

  it('联动引用的建筑 id 都真实存在(跨表审计)', () => {
    const ids = new Set(BUILDINGS.map((b) => b.id))
    for (const key of ['field', 'alchemy', 'array', 'library'] as const) expect(ids.has(key)).toBe(true)
  })

  it('与灵田/藏经阁既有产出并存不冲突(各自口径原样)', () => {
    expect(fieldPerHour(5)).toEqual({ herb: 10, ore: 7.5 })
    expect(libraryPerHour(5)).toBeCloseTo(3, 12)
    expect(fieldMaterialPerHour(0)).toEqual({})
  })
})

describe('联动:并入 produce(在线/离线同一出口)', () => {
  it('联动丹材与道韵走同一条 produce 出口(离线自动同享)', () => {
    freshStores()
    const dong = useDongfu()
    dong.levels.field = 4
    dong.levels.alchemy = 9
    dong.levels.array = 9
    dong.levels.library = 5
    const out = dong.produce(3600)
    // 丹材:田 4 级 → 3 品 m_herb_moon。灵田本产 2.4 + 联动 0.3×min(9,4)=1.2 → 3.6 → 整 3 件
    // (若联动没并入,只会是 2 件 —— 这个断言抓的就是「算了没入账」)
    expect(out.materials['m_herb_moon']).toBe(3)
    // 道韵:藏经阁 3.0 + 联动 0.2×min(9,5)=1.8 → 4.8 → 一小时整 4(没并入只会是 3)
    expect(out.wudao).toBe(4)
  })
})
