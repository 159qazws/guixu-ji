import { describe, expect, it } from 'vitest'
import { REGIONS } from './regions'
import { WIND_LORE, windLoreRows } from './windLore'

/**
 * 风物志的硬口径:
 *   · 只挂主线,每处主线恰好两条 —— 不多到泛滥,也不漏掉任何一关;
 *   · 条目正文是短记,不是剧情(20~90 字),读起来不压图鉴;
 *   · 解锁只认 cleared,未通关时既不给标题,也不给正文。
 */

const MAIN = REGIONS.filter((r) => !r.side)

describe('风物志数据', () => {
  it('主线 21 处,每处 2 条,共 42 条', () => {
    expect(MAIN).toHaveLength(21)
    expect(WIND_LORE).toHaveLength(42)
    for (const region of MAIN) {
      expect(WIND_LORE.filter((w) => w.regionId === region.id), `${region.name} 的风物条数不对`).toHaveLength(2)
    }
  })

  it('id、标题唯一;地域全部是主线', () => {
    expect(new Set(WIND_LORE.map((w) => w.id)).size).toBe(WIND_LORE.length)
    expect(new Set(WIND_LORE.map((w) => w.title)).size).toBe(WIND_LORE.length)
    const mainIds = new Set(MAIN.map((r) => r.id))
    for (const w of WIND_LORE) expect(mainIds.has(w.regionId), `${w.id} 指向了不存在或支线地域`).toBe(true)
  })

  it('正文长度与品类都在设计范围内', () => {
    const kinds = new Set(['山', '水', '人', '俗', '物'])
    for (const w of WIND_LORE) {
      expect(kinds.has(w.kind)).toBe(true)
      expect(w.title.length).toBeGreaterThanOrEqual(2)
      expect(w.title.length).toBeLessThanOrEqual(8)
      expect(w.text.length).toBeGreaterThanOrEqual(20)
      expect(w.text.length).toBeLessThanOrEqual(90)
    }
  })

  it('未通关全锁,通关一处只解两处,不给别的', () => {
    expect(windLoreRows([]).every((w) => !w.seen)).toBe(true)
    const rows = windLoreRows(['r_qingyun'])
    expect(rows.filter((w) => w.seen).map((w) => w.regionId)).toEqual(['r_qingyun', 'r_qingyun'])
    expect(rows.find((w) => w.regionId === 'r_qingyun')?.regionName).toBe('苍梧林海')
    expect(rows.find((w) => w.regionId === 'r_snakemount')?.seen).toBe(false)
  })

  it('条目名与地名不重复,避免同一条被记两次', () => {
    const regionNames = new Set(MAIN.map((r) => r.name))
    for (const w of WIND_LORE) expect(regionNames.has(w.title)).toBe(false)
  })
})
