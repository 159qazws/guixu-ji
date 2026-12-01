import { describe, expect, it } from 'vitest'
import { REGIONS } from '@/data/regions'
import { REGION_KEEPERS, regionKeeper, regionKeeperTotal } from '@/data/regionKeepers'

const MAINLINE = REGIONS.filter((r) => !r.side && r.chapter > 0)

describe('地脉人物 · 21 地域 × 1 位守人', () => {
  it('21 个主线地域一位不缺,顺序与地域表一致', () => {
    expect(MAINLINE.length).toBe(21)
    expect(regionKeeperTotal()).toBe(21)
    expect(REGION_KEEPERS.map((k) => k.regionId)).toEqual(MAINLINE.map((r) => r.id))
  })

  it('姓名不重复,身份与列传都写实且不空', () => {
    const names = REGION_KEEPERS.map((k) => k.name)
    expect(new Set(names).size).toBe(names.length)
    for (const keeper of REGION_KEEPERS) {
      expect(keeper.role.length, keeper.name).toBeGreaterThanOrEqual(2)
      expect(keeper.role.length, keeper.name).toBeLessThanOrEqual(6)
      expect(keeper.line.length, keeper.name).toBeGreaterThanOrEqual(20)
      expect(keeper.line.length, keeper.name).toBeLessThanOrEqual(56)
    }
  })

  it('支线关与名场没有守人,查询回退 undefined', () => {
    expect(regionKeeper('r_side_frost')).toBeUndefined()
    expect(regionKeeper('nm:whatever')).toBeUndefined()
    expect(regionKeeper('r_qingyun')?.name).toBe('陆青梧')
  })
})
