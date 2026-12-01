import { describe, expect, it } from 'vitest'
import { CHAPTERS, chapterDef } from '@/data/chapters'
import { REGIONS } from '@/data/regions'

// 主线章节完整性:章节号连续、每章有归属、每章内关卡编号连续唯一。
// 加了新章/新关却忘了编号,这里立刻红灯。

/** 章节区(非挂机合成区;合成区 chapter=0) */
const chapterRegions = (ch: number) => REGIONS.filter((r) => r.chapter === ch)

describe('主线章节:编号与归属', () => {
  it('章节号从 1 起连续、无重复', () => {
    const ids = CHAPTERS.map((c) => c.id).sort((a, b) => a - b)
    expect(ids).toEqual(ids.map((_, i) => i + 1))
  })

  it('每章都有区域归属(没有空章)', () => {
    for (const c of CHAPTERS) {
      expect(chapterRegions(c.id).length, `第 ${c.id} 章没有任何关卡`).toBeGreaterThan(0)
    }
  })

  it('每个章节区的 chapter 都能在章节表里找到', () => {
    for (const r of REGIONS) {
      if (r.chapter <= 0) continue
      expect(chapterDef(r.chapter), `区域 ${r.id} 归属了不存在的第 ${r.chapter} 章`).toBeTruthy()
    }
  })

  it('每章内 index 从 1 起连续无缺号、无重复', () => {
    for (const c of CHAPTERS) {
      const idx = chapterRegions(c.id).map((r) => r.index).sort((a, b) => a - b)
      expect(idx, `第 ${c.id} 章关卡编号不连续`).toEqual(idx.map((_, i) => i + 1))
    }
  })

  it('非章节区(挂机合成)chapter/index 一律为 0', () => {
    for (const r of REGIONS) {
      if (r.chapter === 0) expect(r.index).toBe(0)
    }
  })

  it('章名与提要都不为空', () => {
    for (const c of CHAPTERS) {
      expect(c.name.length).toBeGreaterThan(0)
      expect(c.title.length).toBeGreaterThan(0)
      expect(c.intro.length).toBeGreaterThan(0)
    }
  })
})
