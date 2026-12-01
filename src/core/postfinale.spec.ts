import { describe, expect, it, beforeEach } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { useEndgame } from '@/stores/endgame'
import { useAdventure } from '@/stores/adventure'
import { useUi } from '@/stores/ui'
import { postFinaleUnlocked, postFinaleAvailable, postFinaleHooks, postFinaleDone, playPostFinale } from '@/core/postfinale'
import { POSTGAME_HOOKS } from '@/data/postgame'
import { storyDef } from '@/data/story'
import { applyFeatureFlags, clearFeatureFlags } from '@/core/featureFlags'

// 余波章:终章之后的内容延伸接口。
// 硬前置是「终章既平」;软门是功能开关 content.postgame 与各钩子 unlock。
// 播放走既有 ui.storyQueue,出队落档走既有 mainline.dismissStory —— 不新造第二套。

function markSeen(id: string) {
  useAdventure().markStorySeen(id)
}

describe('余波章:解锁门', () => {
  beforeEach(() => { freshStores(); clearFeatureFlags() })

  it('终章未破时整条余波线不可见', () => {
    expect(postFinaleUnlocked()).toBe(false)
    expect(postFinaleAvailable()).toEqual([])
    expect(postFinaleDone()).toBe(false)
  })

  it('终章既破后,三个余波钩子全部可玩', () => {
    useEndgame().markFinaleCleared()
    expect(postFinaleUnlocked()).toBe(true)
    expect(postFinaleAvailable().map((h) => h.id)).toEqual(POSTGAME_HOOKS.map((h) => h.id))
  })

  it('功能开关关闭时,即使终章已破也不可见', () => {
    useEndgame().markFinaleCleared()
    applyFeatureFlags({ 'content.postgame': false })
    expect(postFinaleUnlocked()).toBe(false)
    expect(postFinaleAvailable()).toEqual([])
  })

  it('钩子表的所有 beat 都真实存在于剧情表', () => {
    for (const h of POSTGAME_HOOKS) {
      expect(h.beats.length).toBeGreaterThan(0)
      for (const b of h.beats) expect(storyDef(b), `余波 ${h.id} 指向不存在的 beat ${b}`).toBeTruthy()
    }
  })
})

describe('余波章:播放与看完收束', () => {
  beforeEach(() => { freshStores(); clearFeatureFlags(); useEndgame().markFinaleCleared() })

  it('播放一个余波钩子会把它的 beat 入队', () => {
    const h = POSTGAME_HOOKS[0]
    expect(playPostFinale(h.id)).toBe(true)
    expect(useUi().storyQueue).toEqual(h.beats)
  })

  it('未知 / 未解锁的门一律不许播', () => {
    expect(playPostFinale('pf_不存在')).toBe(false)
    expect(useUi().storyQueue).toEqual([])
  })

  it('看过的钩子从可玩列表里消失;全部看完即收束', () => {
    for (const h of POSTGAME_HOOKS) for (const b of h.beats) markSeen(b)
    expect(postFinaleAvailable()).toEqual([])
    expect(postFinaleDone()).toBe(true)
    // 已看完的再播则无未看 beat,返回 false
    expect(playPostFinale(POSTGAME_HOOKS[0].id)).toBe(false)
  })

  it('只看部分:可玩列表按未看数量收缩', () => {
    markSeen(POSTGAME_HOOKS[0].beats[0])
    const left = postFinaleAvailable().map((h) => h.id)
    expect(left).not.toContain(POSTGAME_HOOKS[0].id)
    expect(left.length).toBe(POSTGAME_HOOKS.length - 1)
    expect(postFinaleDone()).toBe(false)
  })

  it('postFinaleHooks 含未解锁的全表(供界面展示「灰着的下一段」)', () => {
    expect(postFinaleHooks().map((h) => h.id)).toEqual(POSTGAME_HOOKS.map((h) => h.id))
  })
})
