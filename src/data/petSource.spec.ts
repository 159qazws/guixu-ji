import { describe, expect, it } from 'vitest'
import { PETS } from './pets'
import {
  PET_SOURCES, auditPetPaths, marketPets, petObtainDifficulty, petPathsOf, petPrice, petSourceDef,
  starterPetIds
} from './petSource'

// 这组用例守的是「灵兽要获得后才能随行」这条规则本身:
// 每只兽都必须有来路,且品级越高越难 —— 不能出现「随手就能带上仙禽」。

describe('灵兽取得:来路完备', () => {
  it('审计通过 —— 每只兽都有来路', () => {
    expect(auditPetPaths()).toEqual([])
  })

  it('六种来路都被真的用上(不是摆了六个名字只用两个)', () => {
    const used = new Set(PETS.flatMap((p) => petPathsOf(p.id).map((x) => x.source)))
    for (const s of PET_SOURCES) {
      expect(used.has(s.id), `来路「${s.name}」没有任何灵兽使用`).toBe(true)
    }
  })

  it('每只兽的途径至少一条,且都有说明文字', () => {
    for (const p of PETS) {
      const paths = petPathsOf(p.id)
      expect(paths.length, `${p.name} 途径数`).toBeGreaterThan(0)
      for (const path of paths) {
        expect(path.detail.length, `${p.name} 的 ${path.source} 缺少说明`).toBeGreaterThan(0)
      }
    }
  })
})

describe('灵兽取得:品级越高越难', () => {
  it('3 品及以上一律买不到', () => {
    for (const p of PETS) {
      if (p.quality >= 3) {
        expect(petPathsOf(p.id).some((x) => x.source === 'market'), `${p.name} 不应在坊市出售`).toBe(false)
      }
    }
  })

  it('难度随品级单调不减', () => {
    const byQuality = new Map<number, number[]>()
    for (const p of PETS) {
      const list = byQuality.get(p.quality) ?? []
      list.push(petObtainDifficulty(p))
      byQuality.set(p.quality, list)
    }
    const avg = (q: number) => {
      const l = byQuality.get(q) ?? []
      return l.reduce((a, b) => a + b, 0) / (l.length || 1)
    }
    const q1 = avg(1)
    const q2 = avg(2)
    const q3 = avg(3)
    expect(q2).toBeGreaterThanOrEqual(q1)
    expect(q3).toBeGreaterThanOrEqual(q2)
  })

  it('价目随品级上涨', () => {
    const p1 = PETS.find((p) => p.quality === 1)!
    const p3 = PETS.find((p) => p.quality === 3)!
    expect(petPrice(p3)).toBeGreaterThan(petPrice(p1))
  })

  it('只有 1 品凡兽能作为开局伙伴', () => {
    for (const id of starterPetIds()) {
      const def = PETS.find((p) => p.id === id)!
      expect(def.quality).toBe(1)
    }
    expect(starterPetIds().length).toBeGreaterThan(0)
  })
})

describe('灵兽取得:坊市', () => {
  it('坊市在售的都是 1~2 品', () => {
    for (const row of marketPets()) {
      expect(row.def.quality).toBeLessThanOrEqual(2)
      expect(row.price).toBe(petPrice(row.def))
    }
  })

  it('来源说明可查,未知名不炸', () => {
    expect(petSourceDef('tame').name).toBe('战而伏之')
    expect(petSourceDef('nope' as never).name).toBe(PET_SOURCES[0].name)
  })
})
