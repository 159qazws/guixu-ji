import { describe, expect, it } from 'vitest'
import { SCRIPTURES, scriptureDef } from '@/data/scriptures'
import { copyPriceOf, studiedModsOf, studyCheck, studyOrderViolations, studyScripture } from '@/core/scriptures'
import { gnValue } from '@/utils/gnum'

// 藏书阁研读的**唯一出口**用例:门槛/前置/去重的判定只在这一个函数里,不另算。

const CTX = (owned: string[], studied: string[], major = 11) => ({ major, owned, studied })

describe('藏书阁研读:唯一判定', () => {
  const basic = SCRIPTURES.find((s) => !s.prereq && s.minMajor === 0)!      // 卷一·太玄真经
  const gated = SCRIPTURES.find((s) => s.prereq)!                          // 有前置的,如丹珠小录
  const highVol = SCRIPTURES.find((s) => s.volume === 5)!                   // 卷五

  it('收集 + 门槛 + 前置皆满足 → 可研读', () => {
    const pre = gated.prereq!
    const ctx = CTX([gated.id, pre], [pre], gated.minMajor)
    expect(studyCheck(gated, ctx).ok).toBe(true)
  })

  it('未收集 → 不许研读', () => {
    const r = studyCheck(basic, CTX([], [], 0))
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('收集')
  })

  it('境界不够 → 报门槛(取境界名)', () => {
    const r = studyCheck(highVol, CTX([highVol.id], [], 0))
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('境')
  })

  it('前置未读 → 指名道姓报前置', () => {
    const pre = scriptureDef(gated.prereq!)!
    const r = studyCheck(gated, CTX([gated.id], [], gated.minMajor))
    expect(r.ok).toBe(false)
    expect(r.reason).toContain(pre.name)
  })

  it('已研读 → 不重复', () => {
    const r = studyCheck(basic, CTX([basic.id], [basic.id], 11))
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('已研读')
  })

  it('未知 id 不炸', () => {
    const r = studyScripture('sc_nope', CTX([], [], 11))
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('无此典籍')
  })

  it('studyScripture 与 studyCheck 同一判定(穿越 id 走同一门)', () => {
    const ctx = CTX([basic.id], [], 0)
    expect(studyScripture(basic.id, ctx).ok).toBe(studyCheck(basic, ctx).ok)
    expect(studyScripture(basic.id, ctx).ok).toBe(true)
  })
})

describe('藏书阁研读:词条合计(唯一算法)', () => {
  it('逐部 mods 相加,同一键叠加', () => {
    const a = SCRIPTURES.find((s) => s.mods.attackPct)!
    const merged = studiedModsOf([a.id])
    expect(merged.attackPct).toBeCloseTo(a.mods.attackPct as number, 10)
    // 两部落同名键:相加
    const both = SCRIPTURES.filter((s) => s.mods.attackPct).map((s) => s.id)
    if (both.length >= 2) {
      const sum = SCRIPTURES.filter((s) => s.mods.attackPct)
        .reduce((t, s) => t + (s.mods.attackPct as number), 0)
      expect(studiedModsOf(both).attackPct).toBeCloseTo(sum, 10)
    }
  })

  it('空 / 假 id 不白送', () => {
    expect(studiedModsOf([])).toEqual({})
    expect(studiedModsOf(['sc_nope'])).toEqual({})
  })

  it('前置顺序自检:悬空研读被抓出', () => {
    const gated = SCRIPTURES.find((s) => s.prereq)!
    expect(studyOrderViolations([gated.id])).toContain(gated.id)
    expect(studyOrderViolations([gated.id, gated.prereq!])).toEqual([])
  })
})

describe('藏书阁誊抄价:走灵石唯一尺度', () => {
  it('卷次越高越贵,价为正', () => {
    let prev = 0
    for (let v = 1; v <= 5; v++) {
      const def = SCRIPTURES.find((s) => s.volume === v)!
      const p = gnValue(copyPriceOf(def))
      expect(p).toBeGreaterThan(0)
      expect(p).toBeGreaterThan(prev)
      prev = p
    }
  })
})
