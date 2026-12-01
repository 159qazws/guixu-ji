import { describe, expect, it, beforeEach } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { useAdventure } from './adventure'
import { gridCellCount } from '@/data/grid'
import { regionDef } from '@/data/regions'
import type { GridRunState } from '@/types'

// 诸域格子进度的坏档自愈:坏 regionId 作废、pos 夹回、visited 去重含 pos、
// 非有限数值归 0,以及「grid 与旧 session 并存」的一次性清理。

const base = (over: Partial<GridRunState> = {}): GridRunState => ({
  regionId: 'r_qingyun', seed: 1, pos: 0, visited: [0], explored: [0],
  battles: 0, wins: 0, lossStreak: 0, bossTried: 0, finished: false,
  ...over
})

describe('诸域格子进度自愈', () => {
  beforeEach(() => freshStores())

  it('坏 regionId → grid 整块作废', () => {
    const adv = useAdventure()
    adv.grid = base({ regionId: 'nope' })
    adv.sanitize()
    expect(adv.grid).toBeNull()
  })

  it('pos 越界夹回 [0, cells-1]', () => {
    const adv = useAdventure()
    const cells = gridCellCount(regionDef('r_qingyun')!)
    adv.grid = base({ pos: 9999 })
    adv.sanitize()
    expect(adv.grid!.pos).toBe(cells - 1)
  })

  it('visited 去重,且必含 pos', () => {
    const adv = useAdventure()
    adv.grid = base({ pos: 2, visited: [2, 2, 0] })
    adv.sanitize()
    expect(adv.grid!.visited).toEqual([2, 0])

    adv.grid = base({ pos: 3, visited: [0, 1] })
    adv.sanitize()
    expect(adv.grid!.visited).toContain(3)
  })

  it('非有限数值字段归 0', () => {
    const adv = useAdventure()
    adv.grid = base({ seed: Number.NaN, battles: Number.NaN, wins: Infinity, lossStreak: Number.NaN, bossTried: Number.NaN })
    adv.sanitize()
    expect(adv.grid!.seed).toBe(0)
    expect(adv.grid!.battles).toBe(0)
    expect(adv.grid!.wins).toBe(0)
    expect(adv.grid!.lossStreak).toBe(0)
    expect(adv.grid!.bossTried).toBe(0)
  })

  it('一次性自愈:grid 与 session 并存 → 清掉 session(旧时间驱动遗留)', () => {
    const adv = useAdventure()
    adv.grid = base()
    adv.startSession('r_qingyun', Date.now())
    expect(adv.session).not.toBeNull()
    expect(adv.tally).not.toBeNull()
    adv.sanitize()
    expect(adv.session).toBeNull()
    expect(adv.tally).toBeNull()
    expect(adv.grid).not.toBeNull()
  })
})

describe('荒驿问土:一次性记录自愈与转世清空', () => {
  beforeEach(() => freshStores())

  it('旧档无 postTributes → 空账,不补发', () => {
    const adv = useAdventure()
    ;(adv as unknown as { postTributes: unknown }).postTributes = undefined
    adv.sanitize()
    expect(adv.postTributes).toEqual({})
  })

  it('只留真实地域 + 该地域真实土贡 id', () => {
    const adv = useAdventure()
    adv.postTributes = {
      r_qingyun: 'm_herb_common',
      r_snakemount: 'm_herb_common', // 蛇盘岭的土贡不是寻常灵草
      nope: 'm_beast_hide'
    }
    adv.sanitize()
    expect(adv.postTributes).toEqual({ r_qingyun: 'm_herb_common' })
  })

  it('转世清空:一世只问一回,新一世可重新问', () => {
    const adv = useAdventure()
    adv.postTributes = { r_qingyun: 'm_herb_common' }
    adv.resetForRebirth()
    expect(adv.postTributes).toEqual({})
  })
})

describe('战争迷雾:已探索集合自愈(旧档零迁移)', () => {
  beforeEach(() => freshStores())

  it('旧档无 explored → 回填 visited', () => {
    const adv = useAdventure()
    adv.grid = { ...base({ pos: 2, visited: [0, 2] }), explored: undefined } as unknown as GridRunState
    adv.sanitize()
    expect(adv.grid!.explored).toEqual([0, 2])
  })

  it('空 explored 数组同样回填 visited(不是只有缺失才回填)', () => {
    const adv = useAdventure()
    adv.grid = base({ pos: 1, visited: [0, 1], explored: [] })
    adv.sanitize()
    expect(adv.grid!.explored).toEqual([0, 1])
  })

  it('坏 explored:去重、剔除越界/非整数、必含 pos、升序', () => {
    const adv = useAdventure()
    const cells = gridCellCount(regionDef('r_qingyun')!)
    adv.grid = base({ pos: 1, visited: [0, 1], explored: [2, 2, 9999, -1, NaN, cells] })
    adv.sanitize()
    expect(adv.grid!.explored).toEqual([1, 2])
  })

  it('pos 不在 explored 里 → sanitize 补上', () => {
    const adv = useAdventure()
    adv.grid = base({ pos: 3, visited: [0, 3], explored: [0] })
    adv.sanitize()
    expect(adv.grid!.explored).toContain(3)
  })
})
