import { beforeEach, describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { useAdventure } from '@/stores/adventure'
import { useUi } from '@/stores/ui'
import { useStorySave } from '@/stores/storySave'
import { chapterOpenId, chapterCloseId, levelBriefId, interludeId, branchId, finaleBeatId } from '@/data/story'
import {
  regionCode, chapterRegions, chapterList, isChapterLast, chapterProgress,
  storyOnEnter, storyOnChapterClear, dismissStory,
  chapterSections, sectionCount, chapterStatus, chapterUnlocked, chapterTimeline,
  playStoryBeats, chooseStory
} from './mainline'

// 主线唯一出口的行为:编号、分章、剧情触发时机、出队落档。

describe('主线:编号与分章', () => {
  beforeEach(() => freshStores())

  it('章节区返回「章-关」编号,非章节区/未知 id 返回空串', () => {
    expect(regionCode('r_qingyun')).toBe('1-1')
    expect(regionCode('r_snakemount')).toBe('1-2')
    expect(regionCode('r_weiming')).toBe('5-3')
    expect(regionCode('不存在的区域')).toBe('')
  })

  it('章内关卡按 index 升序', () => {
    expect(chapterRegions(1).map((r) => r.id)).toEqual(['r_qingyun', 'r_snakemount'])
    const idx = chapterRegions(3).map((r) => r.index)
    expect(idx).toEqual([...idx].sort((a, b) => a - b))
  })

  it('chapterList 覆盖全部章表', () => {
    expect(chapterList().length).toBeGreaterThanOrEqual(5)
    for (const { def, regions } of chapterList()) {
      expect(regions.every((r) => r.chapter === def.id)).toBe(true)
    }
  })

  it('末关判定只认本章最后一关', () => {
    expect(isChapterLast('r_snakemount')).toBe(true)
    expect(isChapterLast('r_qingyun')).toBe(false)
    expect(isChapterLast('不存在的区域')).toBe(false)
  })

  it('章进度 = 已通关数 / 总关数', () => {
    expect(chapterProgress(1, [])).toEqual({ cleared: 0, total: 2 })
    expect(chapterProgress(1, ['r_qingyun'])).toEqual({ cleared: 1, total: 2 })
  })
})

describe('主线:剧情触发时机', () => {
  beforeEach(() => freshStores())

  it('首次进某章首关:序章起头、本关简报收尾,中间过场一起播', () => {
    const q = storyOnEnter('r_qingyun', [])
    expect(q[0]).toBe(chapterOpenId(1))
    expect(q[q.length - 1]).toBe(levelBriefId(1, 1))
    expect(q.length).toBeGreaterThanOrEqual(2)
  })

  it('序章看过后再进同章后续关:只播未看过的(本关简报居末)', () => {
    const q = storyOnEnter('r_snakemount', [chapterOpenId(1)])
    expect(q).not.toContain(chapterOpenId(1))
    expect(q[q.length - 1]).toBe(levelBriefId(1, 2))
  })

  it('全看过则不再返回任何剧情(不重播)', () => {
    const all = storyOnEnter('r_qingyun', [])
    expect(storyOnEnter('r_qingyun', all)).toEqual([])
  })

  it('收束只在通关本章末关时触发(章末剧情节以收束居末)', () => {
    const tail = storyOnChapterClear('r_snakemount', [])
    expect(tail[tail.length - 1]).toBe(chapterCloseId(1))
    expect(storyOnChapterClear('r_qingyun', [])).toEqual([])
    expect(storyOnChapterClear('r_snakemount', [chapterCloseId(1)])).not.toContain(chapterCloseId(1))
  })
})

describe('主线:出队落档', () => {
  beforeEach(() => freshStores())

  it('dismissStory 同时出队并把该段标记已看', () => {
    const ui = useUi()
    const adv = useAdventure()
    ui.pushStory([chapterOpenId(1), levelBriefId(1, 1)])
    dismissStory()
    expect(ui.storyQueue).toEqual([levelBriefId(1, 1)])
    expect(adv.seenStories).toEqual([chapterOpenId(1)])
  })

  it('空队时 dismissStory 不落档、不炸', () => {
    const ui = useUi()
    const adv = useAdventure()
    dismissStory()
    expect(ui.storyQueue).toEqual([])
    expect(adv.seenStories).toEqual([])
  })
})

describe('主线:已看表自愈与跨世保留', () => {
  beforeEach(() => freshStores())

  it('sanitize 只留真实存在的剧情 id,去重、剔除脏数据', () => {
    const adv = useAdventure()
    adv.seenStories = [chapterOpenId(1), 'st_不存在', 42 as never, chapterOpenId(1)]
    adv.sanitize()
    expect(adv.seenStories).toEqual([chapterOpenId(1)])
  })

  it('seenStories 非数组时归一成空表', () => {
    const adv = useAdventure()
    adv.seenStories = 'oops' as never
    adv.sanitize()
    expect(adv.seenStories).toEqual([])
  })

  it('转世保留已看剧情(认知跨世)', () => {
    const adv = useAdventure()
    adv.seenStories = [chapterOpenId(1)]
    adv.resetForRebirth()
    expect(adv.seenStories).toEqual([chapterOpenId(1)])
  })
})

describe('主线:章节小节与状态', () => {
  beforeEach(() => freshStores())

  it('chapterSections 按 order 升序,首段是序章,数量 ≥10', () => {
    const secs = chapterSections(1)
    expect(secs.length).toBeGreaterThanOrEqual(10)
    expect(secs[0].id).toBe(chapterOpenId(1))
    for (let i = 1; i < secs.length; i++) expect(secs[i].order).toBeGreaterThanOrEqual(secs[i - 1].order)
    // 分支结果/终章不进小节
    expect(secs.some((s) => s.branchOnly || s.kind === 'finale')).toBe(false)
  })

  it('sectionCount 与 chapterSections 一致', () => {
    for (const n of [1, 2, 3, 4, 5]) expect(sectionCount(n)).toBe(chapterSections(n).length)
  })

  it('章节状态四态:未解锁 / 未开始 / 进行中 / 已完成', () => {
    // 第 2 章须先通第 1 章
    expect(chapterStatus(2, [], [])).toBe('未解锁')
    expect(chapterStatus(2, ['r_qingyun'], [chapterOpenId(2)])).toBe('未解锁')
    expect(chapterStatus(1, [], [])).toBe('未开始')
    expect(chapterStatus(1, [], [chapterOpenId(1)])).toBe('进行中')
    expect(chapterStatus(1, ['r_qingyun'], [])).toBe('进行中')
    expect(chapterStatus(1, ['r_qingyun', 'r_snakemount'], [])).toBe('已完成')
    // 第 1 章全通 → 第 2 章解锁
    expect(chapterStatus(2, ['r_qingyun', 'r_snakemount'], [])).toBe('未开始')
  })

  it('章节顺序解锁:上一章全通才开下一章,不许跳关', () => {
    expect(chapterUnlocked(1, [])).toBe(true)
    expect(chapterUnlocked(2, ['r_qingyun'])).toBe(false)
    expect(chapterUnlocked(2, ['r_qingyun', 'r_snakemount'])).toBe(true)
    const ch2 = chapterRegions(2).map((r) => r.id)
    // 只通第 1 章 → 第 3 章仍锁;补上第 2 章才开
    expect(chapterUnlocked(3, ['r_qingyun', 'r_snakemount'])).toBe(false)
    expect(chapterUnlocked(3, ['r_qingyun', 'r_snakemount', ...ch2])).toBe(true)
  })
})

describe('主线:章节时间线(战斗节为主)', () => {
  beforeEach(() => freshStores())

  it('每个关卡都是一个战斗节,剧情节至多一节 —— 剧情不能多于战斗', () => {
    for (const n of [1, 2, 3, 4, 5]) {
      const nodes = chapterTimeline(n, [], [])
      const battles = nodes.filter((x) => x.kind === 'battle')
      const story = nodes.filter((x) => x.kind === 'story')
      expect(battles).toHaveLength(chapterRegions(n).length)
      expect(story.length, `第 ${n} 章剧情节过多`).toBeLessThanOrEqual(1)
      expect(story.length, `第 ${n} 章剧情节不该多于战斗节`).toBeLessThan(battles.length)
      // 序号连续、1 起
      expect(nodes.map((x) => x.no)).toEqual(nodes.map((_, i) => i + 1))
    }
  })

  it('每段剧情都恰好归位一次(不重不漏):各节 beats 拼起来 = 本章小节表', () => {
    for (const n of [1, 2, 3, 4, 5]) {
      const placed = chapterTimeline(n, [], []).flatMap((x) => x.beats)
      expect(placed.sort()).toEqual(chapterSections(n).map((s) => s.id).sort())
    }
  })

  it('战斗节的前置剧情以本关简报收尾(开打前先有戏)', () => {
    const nodes = chapterTimeline(1, [], [])
    for (const r of chapterRegions(1)) {
      const node = nodes.find((x) => x.regionId === r.id)!
      expect(node.beats.length, `${r.id} 没有前置剧情`).toBeGreaterThan(0)
      expect(node.beats[node.beats.length - 1]).toBe(levelBriefId(r.chapter, r.index))
    }
  })

  it('完成度跟着真实进度走:通关 = 战斗节 done,读全 = 剧情节 done', () => {
    const [first] = chapterRegions(1)
    const nodes = chapterTimeline(1, [first.id], [])
    expect(nodes.find((x) => x.regionId === first.id)!.done).toBe(true)
    expect(nodes.filter((x) => x.kind === 'battle' && x.regionId !== first.id).every((x) => !x.done)).toBe(true)
  })
})

describe('主线:小节播放与分支选择', () => {
  beforeEach(() => freshStores())

  it('未解锁 / 未开始的章不许播小节', () => {
    expect(playStoryBeats(2, [chapterOpenId(2)])).toBe(false)
    expect(playStoryBeats(1, [chapterOpenId(1)])).toBe(false)
    expect(useUi().storyQueue).toEqual([])
  })

  it('已开始的章可按序播一组小节', () => {
    useAdventure().seenStories = [chapterOpenId(1)]
    const ids = [interludeId(1, 1), levelBriefId(1, 1)]
    expect(playStoryBeats(1, ids)).toBe(true)
    expect(useUi().storyQueue).toEqual(ids)
  })

  it('分支结果与终章不会混进播放队列', () => {
    useAdventure().seenStories = [chapterOpenId(1)]
    expect(playStoryBeats(1, [branchId(1, 1), finaleBeatId('pre')])).toBe(false)
    expect(useUi().storyQueue).toEqual([])
  })

  it('chooseStory 记录分支 + 出队落档 + 续播分支结果', () => {
    const ui = useUi()
    const adv = useAdventure()
    const story = useStorySave()
    adv.seenStories = [chapterOpenId(1)]
    ui.pushStory([interludeId(1, 3)])
    expect(chooseStory(interludeId(1, 3), 'give')).toBe(true)
    expect(story.liveChoices[interludeId(1, 3)]).toBe('give')
    expect(adv.seenStories).toContain(interludeId(1, 3))
    expect(ui.storyQueue).toEqual([branchId(1, 1)])
  })

  it('未知选项不动队列', () => {
    const ui = useUi()
    ui.pushStory([chapterOpenId(1)])
    expect(chooseStory(chapterOpenId(1), 'nope')).toBe(false)
    expect(ui.storyQueue).toEqual([chapterOpenId(1)])
  })
})
