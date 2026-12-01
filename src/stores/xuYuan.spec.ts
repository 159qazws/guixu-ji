import { describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import { freshStores } from '@/utils/test-setup'
import { flushSaveWrites } from '@/utils/storage'
import { gn, gnValue } from '@/utils/gnum'
import { profileFromLegacy } from '@/core/linggenGen'
import { XUYUAN } from '@/data/xuYuan'
import { usePlayer } from '@/stores/player'
import { useXuYuan } from '@/stores/xuYuan'
import { useResources } from '@/stores/resources'
import { useGame } from '@/stores/game'

// 心愿分片:许愿/还愿账 + provider 注入 + 存档自愈。

function newChar() {
  freshStores()
  const player = usePlayer()
  player.initCharacter('许愿者', profileFromLegacy('wood'))
  return player
}

describe('心愿:许愿', () => {
  it('许愿花灵石;重复许/未知 id/灵石不足均拒', () => {
    newChar()
    const xy = useXuYuan()
    const res = useResources()
    const def = XUYUAN[0]
    res.spiritStone = gn(0)
    expect(xy.makeWish(def.id).ok).toBe(false)               // 无灵石
    res.addStone(gn(1e18))
    expect(xy.makeWish(def.id).ok).toBe(true)
    expect(xy.makeWish(def.id).ok).toBe(false)               // 已许
    expect(xy.makeWish('xy_nope').ok).toBe(false)
    expect(xy.wished).toEqual([def.id])
  })

  it('许愿真的扣掉灵石', () => {
    newChar()
    const xy = useXuYuan()
    const res = useResources()
    res.addStone(gn(1e18))
    const before = gnValue(res.spiritStone)
    xy.makeWish(XUYUAN[0].id)
    expect(before - gnValue(res.spiritStone)).toBeGreaterThan(0)
  })
})

describe('心愿:还愿', () => {
  it('未许愿/未达成不许还愿;达成后还得词条', () => {
    const player = newChar()
    const xy = useXuYuan()
    const game = useGame()
    const res = useResources()
    res.addStone(gn(1e18))
    const def = XUYUAN[0]
    // 未许愿
    expect(xy.claimWish(def.id).ok).toBe(false)
    xy.makeWish(def.id)
    // 已许愿但未达成
    expect(xy.claimWish(def.id).ok).toBe(false)
    expect(xy.claimWish(def.id).reason).toContain('未成')
    // 达成
    game.track(def.counter, def.target)
    const key = Object.keys(def.rewardMods)[0]
    const modsOf = () => player.finalStats.mods as Record<string, number>
    const before = modsOf()[key] ?? 0
    expect(xy.claimWish(def.id).ok).toBe(true)
    expect(modsOf()[key] ?? 0).toBeGreaterThan(before)
    expect(xy.claimWish(def.id).ok).toBe(false)              // 已还
    expect(xy.fulfilled).toEqual([def.id])
  })

  it('许了未还愿时,一分词条都不给', () => {
    const player = newChar()
    const xy = useXuYuan()
    const res = useResources()
    res.addStone(gn(1e18))
    const def = XUYUAN[0]
    const key = Object.keys(def.rewardMods)[0]
    const modsOf = () => player.finalStats.mods as Record<string, number>
    const before = modsOf()[key] ?? 0
    xy.makeWish(def.id)
    expect(modsOf()[key] ?? 0).toBeCloseTo(before, 10)
  })
})

describe('心愿:存档自愈', () => {
  it('假 id / 重复 / 未许愿却已还愿 被清掉,旧档零迁移', () => {
    newChar()
    const xy = useXuYuan()
    xy.wished = [XUYUAN[0].id, XUYUAN[0].id, 'xy_nope']
    xy.fulfilled = [XUYUAN[0].id, XUYUAN[1].id, 'xy_nope']   // 第二愿没许过 → 剔除
    xy.sanitize()
    expect(xy.wished).toEqual([XUYUAN[0].id])
    expect(xy.fulfilled).toEqual([XUYUAN[0].id])
    // 旧档没这两个字段 → 归空,不炸
    xy.wished = undefined as never
    xy.fulfilled = undefined as never
    xy.sanitize()
    expect(xy.wished).toEqual([])
    expect(xy.fulfilled).toEqual([])
  })

  it('许愿与还愿真的落盘到 xuyuan 分片', async () => {
    newChar()
    const xy = useXuYuan()
    const game = useGame()
    useResources().addStone(gn(1e18))
    const def = XUYUAN[0]
    xy.makeWish(def.id)
    game.track(def.counter, def.target)
    xy.claimWish(def.id)
    await nextTick()
    flushSaveWrites()
    const raw = localStorage.getItem('guixu.xuyuan') ?? ''
    expect(raw).toContain(def.id)
  })
})
