import { describe, expect, it } from 'vitest'
import { createApp, nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { freshStores } from '@/utils/test-setup'
import { guixuPersist } from '@/utils/persistPlugin'
import { flushSaveWrites } from '@/utils/storage'
import { useAdventure } from './adventure'
import { useStorySave, STORY_SLOT_COUNT } from './storySave'
import { chapterOpenId, interludeId, branchId } from '@/data/story'
import { saveStorySlot, loadStorySlot, clearStorySlot } from '@/core/storySave'

// 剧情存储分片(guixu.story):galgame 多存档位 + 章节排序偏好。
// 三条纪律:走 sanitize 自愈、读档完整回滚、随世清空。

/** 不吐 localStorage,单纯重建一组带持久化插件的 store(即「重进游戏」) */
function rehydrate() {
  const pinia = createPinia()
  createApp({}).use(pinia)
  pinia.use(guixuPersist)
  setActivePinia(pinia)
}

describe('剧情存储:存档位往返', () => {
  it('存档位与章节排序随分片往返;转世清空', async () => {
    freshStores()
    const adv = useAdventure()
    const story = useStorySave()
    adv.seenStories = [chapterOpenId(1), interludeId(1, 1)]
    story.setProgress(1, interludeId(1, 1))
    story.recordChoice(interludeId(1, 3), 'give')
    expect(saveStorySlot(1, 1_000)).toBe(true)

    story.setChapterOrder([3, 1, 2, 4, 5])
    await nextTick()
    expect(flushSaveWrites()).toBe(true)

    // 重进游戏:建新一组 store,从同一份档 hydrate
    rehydrate()
    const story2 = useStorySave()
    story2.sanitize()
    expect(story2.slots).toHaveLength(STORY_SLOT_COUNT)
    const slot = story2.slotAt(1)
    expect(slot).not.toBeNull()
    expect(slot!.sectionId).toBe(interludeId(1, 1))
    expect(slot!.choices[interludeId(1, 3)]).toBe('give')
    expect(slot!.unlocked).toEqual([chapterOpenId(1), interludeId(1, 1)])
    expect(story2.chapterOrder).toEqual([3, 1, 2, 4, 5, 6, 7])

    // 转世:存档位与排序是「这一世」的,随世清空
    story2.resetForRebirth()
    expect(story2.slots.every((s) => s === null)).toBe(true)
    expect(story2.chapterOrder).toEqual([1, 2, 3, 4, 5, 6, 7])
    expect(story2.progress).toEqual({ chapter: 0, sectionId: '' })
    expect(story2.liveChoices).toEqual({})
  })
})

describe('剧情存储:坏档自愈', () => {
  it('非法存档位、脏分支、越界章号、重复排序被清理', () => {
    freshStores()
    const story = useStorySave()
    story.slots = [
      { id: 1, savedAt: NaN, label: 42, chapter: 99, sectionId: 'st_nope', choices: { ugh: 'x' }, unlocked: ['st_nope', chapterOpenId(1)], cleared: ['r_nope'], unlockedRegions: ['r_nope'], grid: 'oops' },
      'oops',
      { id: 99, savedAt: 1, label: 'x', chapter: 1, sectionId: '', choices: {}, unlocked: [], cleared: [], unlockedRegions: [], grid: null }
    ] as never
    story.liveChoices = { [interludeId(1, 3)]: 'give', [branchId(1, 1)]: 'nope' } as never
    story.progress = { chapter: 99, sectionId: 'st_nope' } as never
    story.setChapterOrder([3, 3, 99, 1] as number[])

    story.sanitize()

    expect(story.slots).toHaveLength(STORY_SLOT_COUNT)
    const s = story.slotAt(1)!
    expect(s.savedAt).toBe(0)                 // NaN 夹回 0
    expect(s.label).toBe('')                  // 非字符串置空
    expect(s.chapter).toBe(1)                 // 越界章号夹回 1
    expect(s.sectionId).toBe('')              // 不存在的 beat 置空
    expect(s.choices).toEqual({})             // 脏分支清空
    expect(s.unlocked).toEqual([chapterOpenId(1)])   // 只留真实 beat
    expect(s.cleared).toEqual([])             // 只留真实区域
    expect(s.grid).toBeNull()                 // 非对象网格作废
    expect(story.slotAt(99)).toBeNull()       // 越界位丢弃
    // 只有真含该选项的分支记录被保留
    expect(story.liveChoices).toEqual({ [interludeId(1, 3)]: 'give' })
    expect(story.progress).toEqual({ chapter: 0, sectionId: '' })
    // 去重 + 只留真实章号 + 缺失章补全
    expect(story.chapterOrder).toEqual([3, 1, 2, 4, 5, 6, 7])
  })

  it('slots 非数组时归一成整排空位,不炸', () => {
    freshStores()
    const story = useStorySave()
    story.slots = 'oops' as never
    story.sanitize()
    expect(story.slots).toHaveLength(STORY_SLOT_COUNT)
    expect(story.slots.every((s) => s === null)).toBe(true)
  })
})

describe('剧情存储:读档完整回滚', () => {
  it('读档把关卡/区域/格子/已看剧情/分支/进度一并回滚到存档时刻', () => {
    freshStores()
    const adv = useAdventure()
    const story = useStorySave()

    // 存档时刻的进度
    adv.cleared = ['r_qingyun']
    adv.unlocked = ['r_qingyun', 'r_snakemount']
    adv.seenStories = [chapterOpenId(1), interludeId(1, 1)]
    adv.grid = {
      regionId: 'r_qingyun', seed: 42, pos: 3, visited: [0, 3], explored: [0, 3],
      battles: 2, wins: 2, lossStreak: 0, bossTried: 0, finished: false
    }
    story.recordChoice(interludeId(1, 3), 'give')
    story.setProgress(1, interludeId(1, 1))
    expect(saveStorySlot(1, 5_000)).toBe(true)

    // 之后进度往前走了(并清掉了格子)
    adv.cleared = ['r_qingyun', 'r_snakemount']
    adv.unlocked = ['r_qingyun', 'r_snakemount', 'r_ashfield']
    adv.seenStories = [chapterOpenId(1), interludeId(1, 1), interludeId(1, 2)]
    adv.grid = null
    story.recordChoice(interludeId(1, 3), 'refuse')
    story.setProgress(2, interludeId(2, 1))

    // 读档:完整回滚
    expect(loadStorySlot(1)).toBe(true)
    expect(adv.cleared).toEqual(['r_qingyun'])
    expect(adv.unlocked).toEqual(['r_qingyun', 'r_snakemount'])
    expect(adv.seenStories).toEqual([chapterOpenId(1), interludeId(1, 1)])
    expect(adv.grid).not.toBeNull()
    expect(adv.grid!.regionId).toBe('r_qingyun')
    expect(adv.grid!.pos).toBe(3)
    expect(adv.grid!.visited).toEqual([0, 3])
    expect(story.liveChoices).toEqual({ [interludeId(1, 3)]: 'give' })
    expect(story.progress).toEqual({ chapter: 1, sectionId: interludeId(1, 1) })

    // 读回的是快照副本:改动 adv.grid 不回写存档
    adv.grid!.pos = 99
    expect(story.slotAt(1)!.grid!.pos).toBe(3)
  })

  it('空位读档/清档/存非法位都按规矩来', () => {
    freshStores()
    expect(loadStorySlot(1)).toBe(false)      // 空位读不了
    expect(saveStorySlot(0)).toBe(false)      // 非法位存不了
    expect(saveStorySlot(STORY_SLOT_COUNT + 1)).toBe(false)
    saveStorySlot(2)
    expect(useStorySave().slotAt(2)).not.toBeNull()
    clearStorySlot(2)
    expect(useStorySave().slotAt(2)).toBeNull()
  })
})