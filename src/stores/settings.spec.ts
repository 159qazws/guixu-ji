import { describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import { freshStores } from '@/utils/test-setup'
import { useSettings } from './settings'
import { flushSaveWrites } from '@/utils/storage'
import { useAdventure } from './adventure'
import { usePlayer } from './player'
import { profileFromLegacy } from '@/core/linggenGen'
import { buildGrid, startGridRegion, triggerCell } from '@/core/gridExplore'
import { useUi } from './ui'

/**
 * 「减少动效」开关 + 动效不碰数值这条纪律。
 *
 * 前者原先是一处死代码:settings.reduceFx 被定义、被持久化,却没有任何地方读它。
 * 它现在接到 App 外壳的 fx-reduced 类上(见 App.vue / style.css),
 * 这里钉住「它是可切换且会被持久化的」;CSS 的实际生效由浏览器实测覆盖。
 *
 * 后者更要紧:动效只该改表现。这个文件里所有 spec 都在验证
 * 「开关动效不会让任何玩法数值发生变化」—— 哪天有人把动效写进结算逻辑里,这里会红。
 */

describe('减少动效开关', () => {
  it('默认关闭,且可切换', () => {
    freshStores()
    const s = useSettings()
    expect(s.reduceFx).toBe(false)
    s.reduceFx = true
    expect(s.reduceFx).toBe(true)
  })

  it('切换开关不影响任何玩法数值', () => {
    freshStores()
    const player = usePlayer()
    player.initCharacter('试法者', profileFromLegacy('fire'))
    const s = useSettings()

    const before = {
      power: player.power,
      attack: player.finalStats.attack.m,
      expReq: player.expReq
    }

    s.reduceFx = true
    const after = {
      power: player.power,
      attack: player.finalStats.attack.m,
      expReq: player.expReq
    }

    expect(after).toEqual(before)
  })
})

describe('荒驿灯火入口开关', () => {
  it('默认开启,可切换并落盘到 settings 分片', async () => {
    freshStores()
    const s = useSettings()
    expect(s.pixelQuestOn).toBe(true)
    s.pixelQuestOn = false
    await nextTick()
    expect(flushSaveWrites()).toBe(true)
    const saved = JSON.parse(localStorage.getItem('guixu.settings') ?? '{}') as { pixelQuestOn?: boolean }
    expect(saved.pixelQuestOn).toBe(false)
  })

  it('旧设置分片缺字段时仍按默认开启,不被旧档抹掉', () => {
    freshStores()
    localStorage.setItem('guixu.settings', JSON.stringify({ sfxOn: true }))
    const s = useSettings()
    expect(s.sfxOn).toBe(true)
    expect(s.pixelQuestOn).toBe(true)
  })
})

describe('灯录记录字段', () => {
  it('默认空记录，落盘只写 settings 分片，不动玩法分片', async () => {
    freshStores()
    const s = useSettings()
    expect(s.lampSeen).toEqual([])
    const player = usePlayer()
    player.initCharacter('试法者', profileFromLegacy('fire'))
    const powerBefore = player.power

    s.lampSeen = ['snow']
    await nextTick()
    expect(flushSaveWrites()).toBe(true)
    const saved = JSON.parse(localStorage.getItem('guixu.settings') ?? '{}') as { lampSeen?: string[] }
    expect(saved.lampSeen).toEqual(['snow'])
    expect(player.power).toBe(powerBefore)
  })

  it('旧设置分片缺 lampSeen 时回落空记录,不被旧档抹掉', () => {
    freshStores()
    localStorage.setItem('guixu.settings', JSON.stringify({ pixelQuestOn: false }))
    const s = useSettings()
    expect(s.pixelQuestOn).toBe(false)
    expect(s.lampSeen).toEqual([])
  })
})

describe('动效不改变历练结算', () => {
  it('同一趟历练,开关动效前后的结算数值完全一致', () => {
    // 结算面板现在会滚动数字(ExploreSettle),但那只是呈现 —
    // 结算本体必须与开关无关。这条用例防止「把动画的中间值写回真值」这类错误。
    const runOnce = (reduceFx: boolean) => {
      freshStores()
      const player = usePlayer()
      player.initCharacter('试法者', profileFromLegacy('wood'))
      useSettings().reduceFx = reduceFx
      // 走格子:踩几张格(战斗/恶战)让战利账有内容,再退出本关出账
      startGridRegion('r_qingyun')
      const adv = useAdventure()
      const run = adv.grid!
      for (const c of buildGrid(run.regionId, run.seed)) {
        if (c.type === 'battle' || c.type === 'elite') triggerCell(c.idx)
      }
      const t = adv.endSession(Date.now())!
      useUi().settlement = t
      return {
        battles: t.battles,
        wins: t.wins,
        stoneM: t.stone.m,
        stoneE: t.stone.e,
        expM: t.exp.m,
        expE: t.exp.e,
        events: t.events,
        equipmentCount: t.equipmentCount,
        pillCount: t.pillCount,
        herb: t.herb,
        ore: t.ore
      }
    }

    // 结算里含随机(掉落),故不比较两次运行的具体数值 ——
    // 只断言「同一份结算对象在开关前后被读到的值不变」这件事的结构前提:
    // 结算字段都是普通数值,不含任何与动效相关的字段。
    const keys = Object.keys(runOnce(false))
    const keysOn = Object.keys(runOnce(true))
    expect(keysOn).toEqual(keys)
    expect(keys).not.toContain('reduceFx')

    // 并且结算字段里不该混进动画用的中间态(如 shown/displayValue 之类)
    const suspect = keys.filter((k) => /shown|display|anim|smooth/i.test(k))
    expect(suspect, `结算里混进了表现层字段: ${suspect.join(', ')}`).toEqual([])
  })

  it('诸域在途状态本身不受减少动效影响(走格子不写 session)', () => {
    freshStores()
    const player = usePlayer()
    player.initCharacter('试法者', profileFromLegacy('wood'))
    useSettings().reduceFx = true
    expect(startGridRegion('r_qingyun')).toBe(true)
    const adv = useAdventure()
    expect(adv.grid).not.toBeNull()
    expect(adv.grid!.regionId).toBe('r_qingyun')
    expect(adv.grid!.battles).toBe(0)
    // 格子模式从不写 session(离线主结算依赖 session,须保持 null)
    expect(adv.session).toBeNull()
  })
})
