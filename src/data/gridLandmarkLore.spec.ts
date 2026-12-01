import { describe, expect, it } from 'vitest'
import { REGIONS } from '@/data/regions'
import { GRID_LANDMARK_TYPES } from '@/data/grid'
import { GRID_LANDMARK_LORE, gridLandmarkLore, landmarkLoreRows } from '@/data/gridLandmarkLore'

const MAINLINE = REGIONS.filter((r) => !r.side && r.chapter > 0)

describe('地标风土题记 · 21 地域 × 6 类', () => {
  it('每个主线地域六类地标都有专属题记,支线/名场不硬编', () => {
    expect(MAINLINE.length).toBe(21)
    for (const region of MAINLINE) {
      for (const type of GRID_LANDMARK_TYPES) {
        const line = gridLandmarkLore(region.id, type)
        expect(line, `${region.id} / ${type}`).toBeTruthy()
        expect(line!.length).toBeGreaterThanOrEqual(10)
        expect(line!.length).toBeLessThanOrEqual(56)
      }
    }
    // 支线关没有条目,弹窗回退通用面语
    expect(gridLandmarkLore('r_side_frost', 'shrine')).toBeUndefined()
    expect(gridLandmarkLore('nm:whatever', 'post')).toBeUndefined()
  })

  it('总条目 126 条且不重复,同一句不跨地域复用', () => {
    const lines = Object.values(GRID_LANDMARK_LORE).flatMap((byType) => Object.values(byType))
    expect(lines.length).toBe(MAINLINE.length * GRID_LANDMARK_TYPES.length)
    expect(new Set(lines).size).toBe(lines.length)
  })

  it('按地域取句:苍梧林海的山神庙与归墟之眼不是同一句', () => {
    expect(gridLandmarkLore('r_qingyun', 'shrine')).toContain('青苔')
    expect(gridLandmarkLore('r_guixu', 'shrine')).toContain('归墟')
    expect(gridLandmarkLore('r_qingyun', 'shrine')).not.toBe(gridLandmarkLore('r_guixu', 'shrine'))
  })
})

describe('图鉴·地脉册', () => {
  it('主线 21 格、每格固定六类,顺序与图上地标一致', () => {
    const rows = landmarkLoreRows([])
    expect(rows.length).toBe(21)
    for (const row of rows) {
      expect(row.lines.map((l) => l.type)).toEqual(['stele', 'clinic', 'tear', 'ferry', 'shrine', 'post'])
      expect(row.lines.map((l) => l.name)).toEqual(['古碑', '药庐', '劫眼', '渡口', '山神庙', '荒驿'])
      expect(row.seenCount).toBe(0)
    }
  })

  it('只认 adv.cleared 通关:通关一处才解六条,不提前泄露题记', () => {
    const rows = landmarkLoreRows(['r_qingyun', 'r_guixu'])
    const qingyun = rows.find((r) => r.regionId === 'r_qingyun')!
    const guixu = rows.find((r) => r.regionId === 'r_guixu')!
    const locked = rows.find((r) => r.regionId === 'r_snakemount')!
    expect(qingyun.seen).toBe(true)
    expect(qingyun.seenCount).toBe(6)
    expect(guixu.seen).toBe(true)
    expect(locked.seen).toBe(false)
    expect(locked.seenCount).toBe(0)
    // 数据层保留全文供渲染层按 seen 收起;UI 不得在未通关时展示
    expect(qingyun.lines[4].text).toContain('青苔')
    expect(qingyun.tributes).toHaveLength(2)
    expect(qingyun.tributeCount).toBe(2)
    expect(locked.tributeCount).toBe(0)
    // 地脉人物数据随行,未通关也不在 UI 展开
    expect(qingyun.keeper?.name).toBe('陆青梧')
    expect(locked.keeper).toBeTruthy()
  })

  it('21 格 × 6 类共 126 条,全部来自地标题记表', () => {
    const rows = landmarkLoreRows(MAINLINE.map((r) => r.id))
    const lines = rows.flatMap((r) => r.lines.map((l) => l.text))
    expect(lines.length).toBe(126)
    expect(new Set(lines).size).toBe(126)
    expect(rows.every((r) => r.seen && r.seenCount === 6)).toBe(true)
  })
})

