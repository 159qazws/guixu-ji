import { describe, expect, it } from 'vitest'
import { createApp, nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { freshStores } from '@/utils/test-setup'
import { guixuPersist } from '@/utils/persistPlugin'
import { flushSaveWrites } from '@/utils/storage'
import { useAdventure } from './adventure'
import { usePlayer } from '@/stores/player'
import { useGame } from '@/stores/game'
import { useSettings } from '@/stores/settings'
import { profileFromLegacy } from '@/core/linggenGen'
import { moveTo, startGridRegion } from '@/core/gridExplore'

// 诸域格子进度落在 adventure 分片里:退出重进要能沿同一 seed 续走。
// 「软重载」等价于新建一组 store(读同一份 localStorage)+ sanitize。

/** 不吐 localStorage,单纯重建一组带持久化插件的 store(即「重进游戏」) */
function rehydrate() {
  const pinia = createPinia()
  createApp({}).use(pinia)
  pinia.use(guixuPersist)
  setActivePinia(pinia)
}

describe('诸域格子进度持久化', () => {
  it('grid 随 adventure 分片往返(regionId/seed/pos/visited/explored 原样);转世清空', async () => {
    freshStores()
    usePlayer().initCharacter('试法者', profileFromLegacy('wood'))
    useGame().startNow(Date.now())
    useSettings().autoConfirmEvent = true // 免被际遇挂起挡住行走

    expect(startGridRegion('r_qingyun')).toBe(true)
    const adv = useAdventure()
    expect(moveTo(1).ok).toBe(true)
    expect(moveTo(5).ok).toBe(true)
    const saved = {
      regionId: adv.grid!.regionId,
      seed: adv.grid!.seed,
      pos: adv.grid!.pos,
      visited: [...adv.grid!.visited],
      explored: [...adv.grid!.explored]
    }
    // 迷雾:已探索 ⊇ 走过的格(没有视野半径后,两者通常相等)
    expect(saved.explored).toEqual(expect.arrayContaining(saved.visited))

    await nextTick()
    expect(flushSaveWrites()).toBe(true)

    // 重进游戏:建新一组 store,从同一份档 hydrate
    rehydrate()
    const adv2 = useAdventure()
    adv2.sanitize()
    expect(adv2.grid).not.toBeNull()
    expect(adv2.grid!.regionId).toBe(saved.regionId)
    expect(adv2.grid!.seed).toBe(saved.seed)
    expect(adv2.grid!.pos).toBe(saved.pos)
    expect(adv2.grid!.visited).toEqual(saved.visited)
    expect(adv2.grid!.explored).toEqual(saved.explored)

    // 转世:在途诸域清空
    adv2.resetForRebirth()
    expect(adv2.grid).toBeNull()
  })
})
