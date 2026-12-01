import { beforeEach, describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { useEndgame } from '@/stores/endgame'
import { useAdventure } from '@/stores/adventure'
import { CHAPTERS, POSTGAME_CHAPTER_BASE } from '@/data/chapters'
import { STORY, postgameBeatId, storyDef } from '@/data/story'
import { regionDef } from '@/data/regions'
import { chapterRegions, chapterSections, chapterStatus, chapterTimeline, chapterUnlocked, regionCode } from './mainline'
import { canEnter } from './exploration'
import { applyFeatureFlags, clearFeatureFlags } from './featureFlags'

// 余波章(第六、七章)的守卫:
//   · 结构 —— 每章 3 个战斗节、至多 1 个章末剧情节,且每个战斗节都有前置剧情;
//   · 解锁 —— 六章起除「上一章全通」外,还必须终局页的归墟已平定;
//   · 归属 —— 原三段余波(st_postgame_ink/name/lamp)id 不变,正式归第六章开头。

function allCleared(...chapters: number[]): string[] {
  return chapters.flatMap((c) => chapterRegions(c).map((r) => r.id))
}

describe('余波章:章节与关卡', () => {
  it('六、七章在章表里,且 POSTGAME_CHAPTER_BASE 指向第六章', () => {
    expect(POSTGAME_CHAPTER_BASE).toBe(6)
    expect(CHAPTERS.some((c) => c.id === 6)).toBe(true)
    expect(CHAPTERS.some((c) => c.id === 7)).toBe(true)
  })

  it('各三关,编号 6-1~6-3 / 7-1~7-3', () => {
    expect(chapterRegions(6).map((r) => regionCode(r.id))).toEqual(['6-1', '6-2', '6-3'])
    expect(chapterRegions(7).map((r) => regionCode(r.id))).toEqual(['7-1', '7-2', '7-3'])
  })

  it('关卡解锁串行:每关都要求上一关已通关', () => {
    for (const c of [6, 7]) {
      const regions = chapterRegions(c)
      for (let i = 1; i < regions.length; i++) {
        expect(regions[i].requireCleared, `${regions[i].id} 未接上一关`).toBe(regions[i - 1].id)
      }
    }
  })
})

describe('余波章:小节结构', () => {
  it('每章小节数 ≥15(与 story.spec 同口径)', () => {
    expect(chapterSections(6).length).toBeGreaterThanOrEqual(15)
    expect(chapterSections(7).length).toBeGreaterThanOrEqual(15)
  })

  it('时间线:3 个战斗节 + 至多 1 个章末剧情节,剧情节排在最后', () => {
    for (const c of [6, 7]) {
      const nodes = chapterTimeline(c, [], [])
      expect(nodes.filter((n) => n.kind === 'battle'), `第 ${c} 章战斗节数`).toHaveLength(3)
      const story = nodes.filter((n) => n.kind === 'story')
      expect(story.length).toBeLessThanOrEqual(1)
      if (story.length) expect(nodes[nodes.length - 1].kind).toBe('story')
    }
  })

  it('每个战斗节都有前置剧情(进战斗前剧情已完整)', () => {
    for (const c of [6, 7]) {
      for (const n of chapterTimeline(c, [], []).filter((x) => x.kind === 'battle')) {
        expect(n.beats.length, `${n.code} 无前置剧情`).toBeGreaterThan(0)
      }
    }
  })

  it('章末剧情节以收束结尾', () => {
    for (const c of [6, 7]) {
      const tail = chapterTimeline(c, [], []).filter((n) => n.kind === 'story')[0]
      const last = storyDef(tail.beats[tail.beats.length - 1])!
      expect(last.kind).toBe('chapter-close')
      expect(last.chapter).toBe(c)
    }
  })
})

describe('余波章:三段余波转正', () => {
  it('id 不变,归第六章,排成 10/20/30', () => {
    const keys = ['ink', 'name', 'lamp'] as const
    const orders = keys.map((k) => {
      const beat = storyDef(postgameBeatId(k))!
      expect(beat, `st_postgame_${k} 丢了`).toBeTruthy()
      expect(beat.kind).toBe('interlude')
      expect(beat.chapter).toBe(6)
      return beat.order
    })
    expect(orders).toEqual([10, 20, 30])
  })

  it('三段都落在第一章战斗节(r_tiebei)之前,算它的前置剧情', () => {
    const first = chapterTimeline(6, [], []).find((n) => n.kind === 'battle')!
    expect(first.regionId).toBe('r_tiebei')
    for (const key of ['ink', 'name', 'lamp']) {
      expect(first.beats).toContain(postgameBeatId(key))
    }
  })

  it('全表不再有 kind=finale 的段落挂在第六章', () => {
    expect(STORY.filter((s) => s.chapter >= POSTGAME_CHAPTER_BASE && s.kind === 'finale')).toHaveLength(0)
  })
})

describe('余波章:终局前置门', () => {
  beforeEach(() => freshStores())

  it('前五章全通但归墟未平:第六章仍锁着', () => {
    const cleared = allCleared(1, 2, 3, 4, 5)
    expect(chapterUnlocked(6, cleared)).toBe(false)
    expect(chapterStatus(6, cleared, [])).toBe('未解锁')
  })

  it('归墟平定后才放行第六章', () => {
    const cleared = allCleared(1, 2, 3, 4, 5)
    useEndgame().markFinaleCleared()
    expect(chapterUnlocked(6, cleared)).toBe(true)
  })

  it('第六章未全通时,第七章照样锁着', () => {
    useEndgame().markFinaleCleared()
    expect(chapterUnlocked(7, allCleared(1, 2, 3, 4, 5))).toBe(false)
    expect(chapterUnlocked(7, allCleared(1, 2, 3, 4, 5, 6))).toBe(true)
  })

  it('前五章的解锁规则不受影响(不看归墟)', () => {
    expect(chapterUnlocked(2, allCleared(1))).toBe(true)
    expect(chapterUnlocked(3, allCleared(1, 2))).toBe(true)
  })
})

describe('余波章:区域入口不能绕过终局门', () => {
  beforeEach(() => {
    freshStores()
    clearFeatureFlags()
  })

  it('区域已解锁、终章未平:直接进「帖背滩」被拦住,理由指向终局页', () => {
    const adv = useAdventure()
    adv.unlocked.push('r_tiebei')
    const gate = canEnter(regionDef('r_tiebei')!)
    expect(gate.ok).toBe(false)
    expect(gate.reason).toContain('归墟')
  })

  it('终章已平后,同一区域才放人不看境界以外的额外门', () => {
    const adv = useAdventure()
    adv.unlocked.push('r_tiebei')
    useEndgame().markFinaleCleared()
    // 境界门槛另算(minMajor 11),这里只断言「不再卡在余波门」
    expect(canEnter(regionDef('r_tiebei')!).reason).not.toContain('归墟')
  })

  it('功能开关关停:终章已平也不放行,且理由说明内容未开', () => {
    const adv = useAdventure()
    adv.unlocked.push('r_tiebei')
    useEndgame().markFinaleCleared()
    applyFeatureFlags({ 'content.postgame': false })
    const gate = canEnter(regionDef('r_tiebei')!)
    expect(gate.ok).toBe(false)
    expect(gate.reason).toBe('余波内容暂未开放')
    expect(chapterUnlocked(6, allCleared(1, 2, 3, 4, 5))).toBe(false)
  })

  it('非余波章区域不受该门影响', () => {
    const adv = useAdventure()
    adv.unlocked.push('r_weiming')
    expect(canEnter(regionDef('r_weiming')!).reason).not.toContain('余波')
  })
})
