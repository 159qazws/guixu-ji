import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { QUESTS, questDef, questsOfChapter } from '@/data/quests'
import { CHAPTERS } from '@/data/chapters'
import { REGIONS, regionDef } from '@/data/regions'
import { chapterSections } from '@/core/mainline'
import { DERIVED_COUNTERS } from '@/data/achievements'
import {
  chapterQuestView, questDone, questProgress, questsToClaim, type QuestState
} from './quest'

// 章节任务链(P1-1)的两头守卫:
//   数据侧 —— 每条任务引用的区域/剧情段/计数必须真实存在,否则玩家永远做不完;
//   逻辑侧 —— 顺序推进不许被「后面那条已经满足」越过去,发奖不许重复。

const ROOT = process.cwd()

const EMPTY: QuestState = { cleared: [], seenStories: [], regionWins: {}, counters: {} }

/** 已通关全表 + 全计数拉满的「什么都能做」状态 */
const ALL_DONE_STATE: QuestState = {
  cleared: REGIONS.map((r) => r.id),
  seenStories: CHAPTERS.flatMap((c) => chapterSections(c.id).map((s) => s.id)),
  regionWins: Object.fromEntries(REGIONS.map((r) => [r.id, 99])),
  counters: { explores: 999, bossKills: 999, realms_advanced: 999 }
}

describe('任务表:自洽', () => {
  it('id 唯一、章号真实、名字与提示非空', () => {
    const ids = QUESTS.map((q) => q.id)
    expect(new Set(ids).size).toBe(ids.length)
    const chapters = new Set(CHAPTERS.map((c) => c.id))
    for (const q of QUESTS) {
      expect(chapters.has(q.chapter), `${q.id} 挂在不存在的第 ${q.chapter} 章`).toBe(true)
      expect(q.name.length, `${q.id} 没名字`).toBeGreaterThan(0)
      expect(q.hint.length, `${q.id} 没提示`).toBeGreaterThan(4)
      expect(q.stoneN, `${q.id} 奖励为 0`).toBeGreaterThan(0)
      expect(q.stoneTier, `${q.id} 奖励阶越界`).toBe(Math.min(12, q.chapter * 2))
    }
  })

  it('每章 6~7 条 —— 少于 6 就撑不起「这一章该做什么」', () => {
    for (const c of CHAPTERS) {
      const n = questsOfChapter(c.id).length
      expect(n, `第 ${c.id} 章只有 ${n} 条任务`).toBeGreaterThanOrEqual(6)
      expect(n, `第 ${c.id} 章有 ${n} 条任务,主线页塞不下`).toBeLessThanOrEqual(7)
    }
  })

  it('引用的区域 / 剧情段 / 计数必须真实存在', () => {
    const sections = new Set(CHAPTERS.flatMap((c) => chapterSections(c.id).map((s) => s.id)))
    const src = ['core', 'stores'].flatMap((d) =>
      readdirSync(join(ROOT, 'src', d), { recursive: true })
        .filter((f) => String(f).endsWith('.ts') && !String(f).endsWith('.spec.ts'))
        .map((f) => readFileSync(join(ROOT, 'src', d, String(f)), 'utf8'))
    ).join('\n')
    const counters = new Set([...src.matchAll(/track\(\s*'([A-Za-z_]+)'/g)].map((m) => m[1]))
    expect(counters.size).toBeGreaterThan(5)

    for (const q of QUESTS) {
      const g = q.goal
      if (g.kind === 'clear' || g.kind === 'wins') {
        expect(regionDef(g.regionId), `${q.id} 指向不存在的区域 ${g.regionId}`).toBeDefined()
        // 任务必须挂在本章的区域上,否则「第三章的任务」要通关第五章才能做
        expect(regionDef(g.regionId)!.chapter, `${q.id} 的 ${g.regionId} 不在第 ${q.chapter} 章`)
          .toBe(q.chapter)
      }
      if (g.kind === 'story') {
        expect(sections.has(g.sectionId), `${q.id} 指向不存在的剧情段 ${g.sectionId}`).toBe(true)
      }
      if (g.kind === 'counter') {
        expect(
          counters.has(g.counter) || g.counter in DERIVED_COUNTERS,
          `${q.id} 的计数 ${g.counter} 无 track() 出处`
        ).toBe(true)
        expect(g.n).toBeGreaterThan(0)
      }
    }
  })

  it('每章的区域都被 clear 任务点到 —— 不许有「跳过某关也算通关本章」', () => {
    for (const c of CHAPTERS) {
      const cleared = new Set(
        questsOfChapter(c.id)
          .filter((q) => q.goal.kind === 'clear')
          .map((q) => (q.goal as { regionId: string }).regionId)
      )
      for (const r of REGIONS.filter((x) => x.chapter === c.id)) {
        expect(cleared.has(r.id), `第 ${c.id} 章没有「通关 ${r.name}」的任务`).toBe(true)
      }
    }
  })
})

describe('判定与推进', () => {
  it('什么都还没做 → 所有进度为 0,一条都没完成', () => {
    for (const q of QUESTS) {
      const p = questProgress(q.goal, EMPTY)
      expect(p.cur, `${q.id} 空档却已有进度`).toBe(0)
      expect(questDone(q, EMPTY), `${q.id} 空档却算完成`).toBe(false)
    }
    expect(questsToClaim(EMPTY, {})).toEqual([])
  })

  it('顺序推进:本章第一条没达成,后面即使条件已满足也不算', () => {
    const first = questsOfChapter(1)[0]
    const rest = questsOfChapter(1).slice(1)
    // 只把「后面几条」的条件凑齐,唯独第一条(读序章)不做
    const s: QuestState = {
      ...ALL_DONE_STATE,
      seenStories: ALL_DONE_STATE.seenStories.filter((id) => id !== (first.goal as { sectionId: string }).sectionId)
    }
    const claimed = questsToClaim(s, {})
    expect(claimed.some((q) => q.id === first.id), '第一条未达成却被跳过').toBe(false)
    for (const q of rest) {
      expect(claimed.some((x) => x.id === q.id), `${q.id} 越过了未完成的前置任务`).toBe(false)
    }
  })

  it('条件全满足 → 全表一次结清,且按章序返回', () => {
    const claimed = questsToClaim(ALL_DONE_STATE, {})
    expect(claimed.length).toBe(QUESTS.length)
    const orders = claimed.map((q) => q.chapter)
    expect([...orders].sort((a, b) => a - b)).toEqual(orders)
  })

  it('已发奖的不再返回(发奖幂等)', () => {
    const done = Object.fromEntries(QUESTS.map((q) => [q.id, true])) as Record<string, true>
    expect(questsToClaim(ALL_DONE_STATE, done)).toEqual([])
  })

  it('章视图:未做时给出第一条;全做完则没有 next', () => {
    const fresh = chapterQuestView(1, EMPTY, {})
    expect(fresh.next?.id).toBe(questsOfChapter(1)[0].id)
    expect(fresh.done).toBe(0)
    expect(fresh.total).toBe(questsOfChapter(1).length)

    const done = Object.fromEntries(questsOfChapter(1).map((q) => [q.id, true])) as Record<string, true>
    const finished = chapterQuestView(1, ALL_DONE_STATE, done)
    expect(finished.next).toBeUndefined()
    expect(finished.done).toBe(finished.total)
  })

  it('questDef 查不到时返回 undefined(坏档自愈要用)', () => {
    expect(questDef('nope')).toBeUndefined()
    expect(questDef(QUESTS[0].id)?.id).toBe(QUESTS[0].id)
  })
})
