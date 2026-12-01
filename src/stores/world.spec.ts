import { beforeEach, describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { useWorld, START_MAP_ID } from './world'
import { MAPS } from '@/data/tables/maps'
import { DAILY_BATTLE_CAP } from '@/data/tables/battleConst'
import { dayNumberOf, DAY_MS } from '@/core/daily'

// M7 世界分片:地图推进(§10.3)+ 每日打怪次数账(§10.4)。
// 与区域链(adventure)并行,各记各的进度 —— 这里只锁世界分片自己的纪律。

describe('世界分片:地图 / 层数 / 每日打怪次数账', () => {
  beforeEach(() => freshStores())

  it('初始:停在首图且只解锁首图', () => {
    const w = useWorld()
    expect(w.currentMapId).toBe(START_MAP_ID)
    expect(w.unlockedMaps).toEqual([START_MAP_ID])
  })

  it('挑战首领成功按阶开放:破第 t 阶 → 该阶四图全开,到顶返回空数组', () => {
    const w = useWorld()
    for (let t = 1; t <= 12; t++) {
      const opened = w.unlockMapsUpToTier(t)
      // 首阶的阶首图(大道宗)本就是起始图,故第 1 阶只新开 3 张
      expect(opened.length, `第 ${t} 阶新开数量`).toBe(t === 1 ? 3 : 4)
      expect(opened.every((id) => MAPS.find((m) => m.id === id)!.tier === t), `第 ${t} 阶开放的不是本阶图`).toBe(true)
      expect(w.unlockedMaps.length).toBe(t * 4)
    }
    // 已是最后一阶:再开返回空数组,不越界
    expect(w.unlockMapsUpToTier(12)).toEqual([])
    expect(w.unlockedMaps.length).toBe(MAPS.length)
  })

  it('enterMap:未解锁不可进,解锁后可进', () => {
    const w = useWorld()
    expect(w.enterMap(MAPS[1].id)).toBe(false)
    w.unlockMapsUpToTier(1)
    expect(w.enterMap(MAPS[1].id)).toBe(true)
    expect(w.currentMapId).toBe(MAPS[1].id)
    expect(w.mapDef().id).toBe(MAPS[1].id)
  })

  it('层数夹在 [1, floors],只增不减', () => {
    const w = useWorld()
    const map = MAPS[0]
    expect(w.floorOf(map.id)).toBe(1)
    w.setMaxFloor(map.id, map.floors + 100)
    expect(w.floorOf(map.id)).toBe(map.floors)
    w.setMaxFloor(map.id, 3)
    expect(w.floorOf(map.id)).toBe(map.floors) // 只增不减
    w.setMaxFloor(map.id, -5)
    expect(w.floorOf(map.id)).toBe(map.floors)
  })

  it('每日打怪次数账:3000 封顶记 overflow,跨 UTC 日归零', () => {
    const w = useWorld()
    const r = w.recordBattles(DAILY_BATTLE_CAP + 50)
    expect(r.counted).toBe(DAILY_BATTLE_CAP)
    expect(r.overflow).toBe(50)
    expect(w.remainingCap()).toBe(0)
    // 跨日:切到次日 → 次数归零(§20.1 每日重置点)
    const nextDay = dayNumberOf(Date.now()) + 1
    w.ensureDaily(nextDay * DAY_MS + 1000)
    expect(w.battleCount).toBe(0)
    expect(w.remainingCap()).toBe(DAILY_BATTLE_CAP)
  })

  it('sanitize:坏值夹回合法域,悬空地图剔除', () => {
    const w = useWorld()
    w.currentMapId = 'ghost'
    w.unlockedMaps = ['ghost', START_MAP_ID]
    w.maxFloorPerMap = { ghost: 5, [START_MAP_ID]: -3 }
    w.battleCount = 1e9
    w.sanitize()
    expect(w.currentMapId).toBe(START_MAP_ID)
    expect(w.unlockedMaps).toEqual([START_MAP_ID])
    expect(w.maxFloorPerMap[START_MAP_ID]).toBe(1)
    expect(w.maxFloorPerMap.ghost).toBeUndefined()
    expect(w.battleCount).toBe(DAILY_BATTLE_CAP)
  })
})
