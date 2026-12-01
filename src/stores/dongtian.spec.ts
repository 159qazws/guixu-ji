import { describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import { freshStores } from '@/utils/test-setup'
import { flushSaveWrites } from '@/utils/storage'
import { gn } from '@/utils/gnum'
import { profileFromLegacy } from '@/core/linggenGen'
import { DONGTIAN, DONGTIAN_SLOT_MAX, dongtianDef } from '@/data/dongtian'
import { usePlayer } from '@/stores/player'
import { useDongtian } from '@/stores/dongtian'
import { useResources } from '@/stores/resources'

// 洞天分片:开辟/安府账 + provider 注入 + 存档自愈。

function newChar() {
  freshStores()
  const player = usePlayer()
  player.initCharacter('开府者', profileFromLegacy('wood'))
  return player
}

describe('洞天:开辟与安府', () => {
  it('境界不足不许开辟;灵石不足不许开辟;重复开辟拒', () => {
    const player = newChar()
    const dt = useDongtian()
    const def = dongtianDef('dt_qingwei')!                        // reqMajor 4
    expect(dt.openDongtian(def.id).ok).toBe(false)                // major 0 < 4
    player.major = 4
    useResources().spiritStone = gn(0)
    expect(dt.openDongtian(def.id).ok).toBe(false)                // 灵石不足
    useResources().addStone(gn(1e18))
    expect(dt.openDongtian(def.id).ok).toBe(true)
    expect(dt.openDongtian(def.id).ok).toBe(false)                // 已开辟
    expect(dt.openDongtian('dt_nope').ok).toBe(false)
  })

  it('安府须已开辟;府位满拒;撤出即释位', () => {
    const player = newChar()
    const dt = useDongtian()
    player.major = 11
    useResources().addStone(gn(1e18))
    const ids = DONGTIAN.map((d) => d.id)
    expect(dt.house(ids[0]).ok).toBe(false)                       // 未开辟
    for (const id of ids) dt.openDongtian(id)
    expect(dt.house(ids[0]).ok).toBe(true)
    expect(dt.house(ids[0]).ok).toBe(false)                       // 已安
    for (let i = 1; i < DONGTIAN_SLOT_MAX; i++) dt.house(ids[i])
    expect(dt.housedCount).toBe(DONGTIAN_SLOT_MAX)
    expect(dt.house(ids[DONGTIAN_SLOT_MAX]).ok).toBe(false)       // 府位满
    expect(dt.unhouse(ids[0]).ok).toBe(true)
    expect(dt.house(ids[DONGTIAN_SLOT_MAX]).ok).toBe(true)
    expect(dt.unhouse(ids[0]).ok).toBe(false)                     // 不在府中
  })

  it('一键安府:按门槛高者先,填到府位上限', () => {
    const player = newChar()
    const dt = useDongtian()
    player.major = 11
    useResources().addStone(gn(1e18))
    for (const d of DONGTIAN) dt.openDongtian(d.id)
    expect(dt.houseBest()).toBe(DONGTIAN_SLOT_MAX)
    expect(dt.housedCount).toBe(DONGTIAN_SLOT_MAX)
    // 高门槛的洞天优先在府
    const top = [...DONGTIAN].sort((a, b) => b.reqMajor - a.reqMajor)[0]
    expect(dt.isHoused(top.id)).toBe(true)
  })
})

describe('洞天:加成经唯一出口进面板', () => {
  it('安府后词条真的进 finalStats;撤出即消失', () => {
    const player = newChar()
    const dt = useDongtian()
    player.major = 4
    useResources().addStone(gn(1e18))
    const def = dongtianDef('dt_qingwei')!                        // attackPct
    const key = Object.keys(def.mods)[0]
    const modsOf = () => player.finalStats.mods as Record<string, number>
    const before = modsOf()[key] ?? 0
    dt.openDongtian(def.id)
    dt.house(def.id)
    expect(modsOf()[key] ?? 0).toBeGreaterThan(before)
    dt.unhouse(def.id)
    expect(modsOf()[key] ?? 0).toBeCloseTo(before, 10)
  })
})

describe('洞天:存档自愈', () => {
  it('假 id / 重复 / 未开辟却安府 / 超府位 被清掉,旧档零迁移', () => {
    newChar()
    const dt = useDongtian()
    const ids = DONGTIAN.map((d) => d.id)
    dt.owned = [ids[0], ids[0], 'dt_nope']
    dt.housed = [ids[0], ids[0], 'dt_nope', ...ids.slice(1)]      // 含未开辟者与超位
    dt.sanitize()
    expect(dt.owned).toEqual([ids[0]])
    expect(dt.housed).toEqual([ids[0]])                           // 未开辟者被剔
    // 旧档没这两个字段 → 归空,不炸
    dt.owned = undefined as never
    dt.housed = undefined as never
    dt.sanitize()
    expect(dt.owned).toEqual([])
    expect(dt.housed).toEqual([])
  })

  it('未开辟的洞天不许留在府中;府位夹到上限', () => {
    newChar()
    const dt = useDongtian()
    const ids = DONGTIAN.map((d) => d.id)
    dt.owned = ids.slice(0, 5)
    dt.housed = ids.slice(0, 5)
    dt.sanitize()
    expect(dt.housed.length).toBe(DONGTIAN_SLOT_MAX)
  })

  it('开辟与安府真的落盘到 dongtian 分片', async () => {
    const player = newChar()
    const dt = useDongtian()
    player.major = 4
    useResources().addStone(gn(1e18))
    dt.openDongtian('dt_qingwei')
    dt.house('dt_qingwei')
    await nextTick()
    flushSaveWrites()
    const raw = localStorage.getItem('guixu.dongtian') ?? ''
    expect(raw).toContain('dt_qingwei')
  })
})
