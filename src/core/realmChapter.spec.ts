import { describe, expect, it } from 'vitest'
import { SUB_PER_MAJOR } from '@/data/constants'
import { MAX_MAJOR, REALMS } from '@/data/realms'
import { BUILDINGS } from '@/data/buildings'
import { DONGTIAN } from '@/data/dongtian'
import { COMPANIONS } from '@/data/companions'
import { BAND_SPANS, REALM_CHAPTERS, realmChapterOf } from '@/data/realmChapters'
import {
  bandIndexOf, bandOf, chapterOf, chapterProgress, currentLessonOf, nextLessonOf
} from './realmChapter'

// 境界章是**内容层**:只有文案与索引,不参与任何结算。
// 但内容层最容易烂在「少一章 / 段边界错一格 / 引用了不存在的解锁门槛」这三处,
// 且这些错不会让编译失败 —— 只会在玩家走到第 7 境时,静默显示上一境的话。
// 所以这组用例守三条:覆盖齐、边界对、门槛真。

describe('境界章 · 覆盖与结构', () => {
  it('一章对一境,不多不少', () => {
    expect(REALM_CHAPTERS.length).toBe(MAX_MAJOR + 1)
    expect(REALM_CHAPTERS.length).toBe(REALMS.length)
    REALM_CHAPTERS.forEach((c, i) => expect(c.major, `第 ${i} 章 major 错位`).toBe(i))
  })

  it('章名两字且互不重复,也不与境界名撞车', () => {
    const titles = REALM_CHAPTERS.map((c) => c.title)
    expect(new Set(titles).size).toBe(titles.length)
    for (const c of REALM_CHAPTERS) {
      expect(c.title.length, `${c.title} 不是两字`).toBe(2)
      expect(REALMS[c.major].name).not.toBe(c.title)
    }
  })

  it('每章都有三段,且段名固定为 入境/精进/圆满', () => {
    for (const c of REALM_CHAPTERS) {
      expect(c.bands.length).toBe(3)
      expect(c.bands.map((b) => b.key)).toEqual(['enter', 'deepen', 'perfect'])
      expect(c.bands.map((b) => b.name)).toEqual(['入境', '精进', '圆满'])
    }
  })

  it('三段首尾相接,恰好铺满 [0, SUB_PER_MAJOR-1],不留缝不重叠', () => {
    expect(BAND_SPANS.length).toBe(3)
    expect(BAND_SPANS[0].from).toBe(0)
    expect(BAND_SPANS[BAND_SPANS.length - 1].to).toBe(SUB_PER_MAJOR - 1)
    for (let i = 1; i < BAND_SPANS.length; i++) {
      expect(BAND_SPANS[i].from).toBe(BAND_SPANS[i - 1].to + 1)
    }
    for (const c of REALM_CHAPTERS) {
      c.bands.forEach((b, i) => {
        expect({ from: b.from, to: b.to }).toEqual({ from: BAND_SPANS[i].from, to: BAND_SPANS[i].to })
      })
    }
    // 逐层扫一遍:每一层都必须且只能落在一段里
    for (let s = 0; s < SUB_PER_MAJOR; s++) {
      const hit = BAND_SPANS.filter((b) => s >= b.from && s <= b.to)
      expect(hit.length, `第 ${s + 1} 层落在 ${hit.length} 段里`).toBe(1)
    }
  })

  it('文案全部非空,且没有留下占位符', () => {
    for (const c of REALM_CHAPTERS) {
      expect(c.theme.trim().length).toBeGreaterThan(4)
      expect(c.lesson.name.trim().length).toBeGreaterThan(0)
      expect(c.lesson.detail.trim().length).toBeGreaterThan(4)
      for (const b of c.bands) {
        expect(b.motto.trim().length, `${c.title}·${b.name} 缺小记`).toBeGreaterThan(4)
        expect(b.focus.trim().length, `${c.title}·${b.name} 缺去处`).toBeGreaterThan(4)
        expect(`${b.motto}${b.focus}`).not.toMatch(/TODO|TBD|待补|xxx/i)
      }
    }
  })

  it('同一境内的三段小记互不重复(不做复制粘贴式填充)', () => {
    for (const c of REALM_CHAPTERS) {
      const all = c.bands.flatMap((b) => [b.motto, b.focus])
      expect(new Set(all).size, `${c.title} 有重复文案`).toBe(all.length)
    }
  })
})

describe('境界章 · 主课门槛必须真实存在', () => {
  it('每条 gate 都能在对应数据表里查到,且门槛与标注一致', () => {
    for (const c of REALM_CHAPTERS) {
      const g = c.lesson.gate
      if (g.table === 'buildings') {
        const def = BUILDINGS.find((b) => b.id === g.id)
        expect(def, `第 ${c.major} 章引用了不存在的建筑 ${g.id}`).toBeTruthy()
        expect(def!.unlockMajor, `${g.id} 的真实解锁境不是 ${g.major}`).toBe(g.major)
      } else if (g.table === 'dongtian') {
        const def = DONGTIAN.find((d) => d.id === g.id)
        expect(def, `第 ${c.major} 章引用了不存在的洞天 ${g.id}`).toBeTruthy()
        expect(def!.reqMajor, `${g.id} 的真实门槛不是 ${g.major}`).toBe(g.major)
      } else {
        const def = COMPANIONS.find((x) => x.id === g.id)
        expect(def, `第 ${c.major} 章引用了不存在的同游者 ${g.id}`).toBeTruthy()
        expect(def!.minMajor, `${g.id} 的真实门槛不是 ${g.major}`).toBe(g.major)
      }
    }
  })

  it('主课名指向的系统在该境确实已经开门(不预告还没到的东西)', () => {
    for (const c of REALM_CHAPTERS) {
      expect(c.lesson.gate.major).toBeLessThanOrEqual(c.major)
    }
  })
})

describe('境界章 · 定位函数', () => {
  it('chapterOf 越界钳到两端', () => {
    expect(chapterOf(-5).major).toBe(0)
    expect(chapterOf(999).major).toBe(MAX_MAJOR)
    expect(chapterOf(4.7).major).toBe(4)
  })

  it('bandIndexOf 在三个边界上不左不右', () => {
    expect(bandIndexOf(0)).toBe(0)
    expect(bandIndexOf(2)).toBe(0)
    expect(bandIndexOf(3)).toBe(1)
    expect(bandIndexOf(6)).toBe(1)
    expect(bandIndexOf(7)).toBe(2)
    expect(bandIndexOf(SUB_PER_MAJOR - 1)).toBe(2)
    // 坏值夹住,不抛
    expect(bandIndexOf(-1)).toBe(0)
    expect(bandIndexOf(SUB_PER_MAJOR + 5)).toBe(2)
  })

  it('bandOf 取的是当前境的段,不是第 0 章的', () => {
    expect(bandOf(5, 1).motto).toBe(REALM_CHAPTERS[5].bands[0].motto)
    expect(bandOf(0, 1).motto).toBe(REALM_CHAPTERS[0].bands[0].motto)
    expect(bandOf(5, 1).motto).not.toBe(bandOf(0, 1).motto)
  })

  it('chapterProgress 的读数是自洽的', () => {
    const p = chapterProgress(4, 5)
    expect(p.chapterNo).toBe(5)
    expect(p.chapterTotal).toBe(REALM_CHAPTERS.length)
    expect(p.layerNo).toBe(6)
    expect(p.bandIndex).toBe(1)
    expect(p.band.key).toBe('deepen')
    expect(p.toBandEnd).toBe(6 - 5)
    expect(p.atRealmEnd).toBe(false)

    const last = chapterProgress(MAX_MAJOR, SUB_PER_MAJOR - 1)
    expect(last.atRealmEnd).toBe(true)
    expect(last.toBandEnd).toBe(0)
  })

  it('每一层都能给出非空的小记与去处(全 120 层扫一遍)', () => {
    for (let m = 0; m <= MAX_MAJOR; m++) {
      for (let s = 0; s < SUB_PER_MAJOR; s++) {
        const p = chapterProgress(m, s)
        expect(p.band.motto.length, `${REALMS[m].name}·第 ${s + 1} 层缺小记`).toBeGreaterThan(4)
        expect(p.band.focus.length, `${REALMS[m].name}·第 ${s + 1} 层缺去处`).toBeGreaterThan(4)
      }
    }
  })
})

describe('境界章 · 下一境主课预告', () => {
  it('预告的就是下一章的主课,境界名取真实表', () => {
    for (let m = 0; m < MAX_MAJOR; m++) {
      const n = nextLessonOf(m)
      expect(n).not.toBeNull()
      expect(n!.realmName).toBe(REALMS[m + 1].name)
      expect(n!.lessonName).toBe(REALM_CHAPTERS[m + 1].lesson.name)
      expect(n!.title).toBe(REALM_CHAPTERS[m + 1].title)
    }
  })

  it('界尽头不硬凑预告', () => {
    expect(nextLessonOf(MAX_MAJOR)).toBeNull()
    expect(nextLessonOf(MAX_MAJOR + 3)).toBeNull()
  })

  it('currentLessonOf 与章表一致', () => {
    for (let m = 0; m <= MAX_MAJOR; m++) {
      expect(currentLessonOf(m)).toBe(realmChapterOf(m).lesson)
    }
  })
})
