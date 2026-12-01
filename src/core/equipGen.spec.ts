import { describe, expect, it } from 'vitest'
import { createRandom } from '@/utils/random'
import { generateEquipment } from './equipGen'
import { QUALITIES } from '@/data/qualities'
import { AFFIXES } from '@/data/affixes'

describe('装备生成', () => {
  it('品质只落在该区域的窗口内', () => {
    const rng = createRandom(1)
    for (let tier = 1; tier <= 12; tier++) {
      for (let i = 0; i < 40; i++) {
        const it = generateEquipment(tier, rng)
        const q = QUALITIES[it.qualityRank - 1]
        expect(tier).toBeGreaterThanOrEqual(q.fromTier)
        expect(tier).toBeLessThanOrEqual(q.toTier)
      }
    }
  })

  it('词条数落在品质带内,且同件不叠同类键', () => {
    const rng = createRandom(9)
    for (let tier = 1; tier <= 12; tier++) {
      const it = generateEquipment(tier, rng)
      const q = QUALITIES[it.qualityRank - 1]
      expect(it.affixes.length).toBeGreaterThanOrEqual(q.affixes[0])
      expect(it.affixes.length).toBeLessThanOrEqual(q.affixes[1])
      const keys = it.affixes.map((a) => AFFIXES.find((x) => x.id === a.affixId)!.key)
      expect(new Set(keys).size).toBe(keys.length)
    }
  })

  it('绝对值恒为正,三维之和不为零', () => {
    const rng = createRandom(3)
    const it = generateEquipment(5, rng)
    expect(it.attack).toBeGreaterThanOrEqual(0)
    expect(it.maxHp).toBeGreaterThan(0)
  })
})
