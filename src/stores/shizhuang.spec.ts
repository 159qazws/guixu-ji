import { describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import { freshStores } from '@/utils/test-setup'
import { flushSaveWrites } from '@/utils/storage'
import { gn } from '@/utils/gnum'
import { profileFromLegacy } from '@/core/linggenGen'
import { shizhuangInSlot } from '@/data/shizhuang'
import { usePlayer } from '@/stores/player'
import { useShizhuang } from '@/stores/shizhuang'
import { useResources } from '@/stores/resources'

// 时装分片:添置/穿戴账 + provider 注入 + 存档自愈。

function newChar() {
  freshStores()
  const player = usePlayer()
  player.initCharacter('试衣者', profileFromLegacy('wood'))
  return player
}
/** 前期外观(门槛 2):先升到 2 境再买 */
const lowRobe = () => shizhuangInSlot('robe')[0]              // sz_yunwen reqMajor 2
const lowCrown = () => shizhuangInSlot('crown')[0]

describe('时装:添置与穿戴', () => {
  it('境界不足不许添置;灵石不足不许添置', () => {
    const player = newChar()
    const sz = useShizhuang()
    const robe = lowRobe()
    expect(sz.buyOutfit(robe.id).ok).toBe(false)              // major 0 < 2
    player.major = 2
    useResources().spiritStone = gn(0)
    expect(sz.buyOutfit(robe.id).ok).toBe(false)              // 灵石不足
    useResources().addStone(gn(1e18))
    expect(sz.buyOutfit(robe.id).ok).toBe(true)
    expect(sz.buyOutfit(robe.id).ok).toBe(false)              // 已添置
    expect(sz.buyOutfit('sz_nope').ok).toBe(false)
  })

  it('穿上须已添置;同槽自动替旧;脱下即摘', () => {
    const player = newChar()
    const sz = useShizhuang()
    const res = useResources()
    player.major = 2
    res.addStone(gn(1e18))
    const [a, b] = shizhuangInSlot('robe')
    expect(sz.wearOutfit(a.id).ok).toBe(false)                // 未添置
    sz.buyOutfit(a.id)
    expect(sz.wearOutfit(a.id).ok).toBe(true)
    expect(sz.wearOutfit(a.id).ok).toBe(false)                // 已在身上
    // 同槽换新:须先添置 b(b 门槛更高,升境后买)
    player.major = 12
    sz.buyOutfit(b.id)
    expect(sz.wearOutfit(b.id).ok).toBe(true)
    expect(sz.worn).toEqual([b.id])                           // 同槽只留一件
    expect(sz.wornInSlot('robe')).toBe(b.id)
    expect(sz.unwearOutfit(b.id).ok).toBe(true)
    expect(sz.worn).toEqual([])
    expect(sz.unwearOutfit(b.id).ok).toBe(false)
  })

  it('在着件数按槽归一', () => {
    const player = newChar()
    const sz = useShizhuang()
    player.major = 2
    useResources().addStone(gn(1e18))
    const robe = lowRobe()
    const crown = lowCrown()
    sz.buyOutfit(robe.id)
    sz.buyOutfit(crown.id)
    sz.wearOutfit(robe.id)
    sz.wearOutfit(crown.id)
    expect(sz.wornCount).toBe(2)
  })
})

describe('时装:加成经唯一出口进面板', () => {
  it('穿上后本体词条真的进 finalStats;脱下即消失', () => {
    const player = newChar()
    const sz = useShizhuang()
    player.major = 2
    useResources().addStone(gn(1e18))
    const robe = shizhuangInSlot('robe').find((s) => s.base.attackPct)!  // sz_yunwen
    const before = player.finalStats.mods.attackPct ?? 0
    sz.buyOutfit(robe.id)
    sz.wearOutfit(robe.id)
    expect(player.finalStats.mods.attackPct ?? 0).toBeGreaterThan(before)
    sz.unwearOutfit(robe.id)
    expect(player.finalStats.mods.attackPct ?? 0).toBeCloseTo(before, 10)
  })
})

describe('时装:存档自愈', () => {
  it('假 id / 重复 / 同槽两件 / 未添置却穿着 被清掉,旧档零迁移', () => {
    newChar()
    const sz = useShizhuang()
    const [a, b] = shizhuangInSlot('robe')
    sz.owned = [a.id, a.id, b.id, 'sz_nope']
    // robe 两件(同槽)+ 未添置的冠 + 假 id
    sz.worn = [a.id, b.id, lowCrown().id, 'sz_nope']
    sz.sanitize()
    expect(sz.owned).toEqual([a.id, b.id])                     // 去重 + 剔假 id
    expect(sz.worn).toEqual([b.id])                            // 同槽留后者;未添置的冠被剔
    // 旧档没这两个字段 → 归空,不炸
    sz.owned = undefined as never
    sz.worn = undefined as never
    sz.sanitize()
    expect(sz.owned).toEqual([])
    expect(sz.worn).toEqual([])
  })

  it('未添置的外观不许留在在着账里', () => {
    newChar()
    const sz = useShizhuang()
    sz.owned = []
    sz.worn = [lowRobe().id]
    sz.sanitize()
    expect(sz.worn).toEqual([])
  })

  it('添置与穿戴真的落盘到 shizhuang 分片', async () => {
    const player = newChar()
    const sz = useShizhuang()
    player.major = 2
    useResources().addStone(gn(1e18))
    sz.buyOutfit(lowRobe().id)
    sz.wearOutfit(lowRobe().id)
    await nextTick()
    flushSaveWrites()
    const raw = localStorage.getItem('guixu.shizhuang') ?? ''
    expect(raw).toContain(lowRobe().id)
  })
})
