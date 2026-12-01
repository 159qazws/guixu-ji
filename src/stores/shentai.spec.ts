import { describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import { freshStores } from '@/utils/test-setup'
import { flushSaveWrites } from '@/utils/storage'
import { gn } from '@/utils/gnum'
import { profileFromLegacy } from '@/core/linggenGen'
import { SHENTAI_COMBOS, SHENTAI_SLOT_MAX, SHENTONG, shentongDef } from '@/data/shentai'
import { usePlayer } from '@/stores/player'
import { useShentai } from '@/stores/shentai'
import { useResources } from '@/stores/resources'

// 神台分片:收集/安台/升级账 + provider 注入 + 存档自愈。

function newChar() {
  freshStores()
  const player = usePlayer()
  player.initCharacter('试法者', profileFromLegacy('wood'))
  return player
}

describe('神台:收集与安台', () => {
  it('收下神通去重,未知 id 不收', () => {
    newChar()
    const s = useShentai()
    expect(s.obtain(SHENTONG[0].id)).toBe(true)
    expect(s.obtain(SHENTONG[0].id)).toBe(false)
    expect(s.obtain('st_nope')).toBe(false)
    expect(s.owned).toEqual([SHENTONG[0].id])
  })

  it('安台须已收集;超台位被拒;不重复安', () => {
    newChar()
    const s = useShentai()
    const ids = SHENTONG.slice(0, SHENTAI_SLOT_MAX + 1).map((x) => x.id)
    expect(s.place(ids[0]).ok).toBe(false)              // 未收集
    for (const id of ids) s.obtain(id)
    for (let i = 0; i < SHENTAI_SLOT_MAX; i++) expect(s.place(ids[i]).ok).toBe(true)
    const over = s.place(ids[SHENTAI_SLOT_MAX])
    expect(over.ok).toBe(false)
    expect(over.reason).toContain('满')
    expect(s.place(ids[0]).ok).toBe(false)              // 已在台上
    expect(s.placed.length).toBe(SHENTAI_SLOT_MAX)
  })

  it('撤下后腾出台位', () => {
    newChar()
    const s = useShentai()
    const id = SHENTONG[0].id
    s.obtain(id)
    s.place(id)
    expect(s.unplace(id).ok).toBe(true)
    expect(s.placed).not.toContain(id)
    expect(s.unplace(id).ok).toBe(false)
  })

  it('一键安台按级高者先,填满台位', () => {
    newChar()
    const s = useShentai()
    const res = useResources()
    res.addStone(gn(1e18))
    for (const x of SHENTONG) s.obtain(x.id)
    // 把前两门升到顶,让「级高者先」有区分
    const hot = [SHENTONG[0].id, SHENTONG[1].id]
    for (const id of hot) for (let i = 0; i < shentongDef(id)!.maxLevel; i++) s.upgrade(id)
    const n = s.placeBest()
    expect(n).toBe(SHENTAI_SLOT_MAX)
    expect(s.placed[0]).toBe(hot[0])                    // 满级者排在最前
    expect(s.placed[1]).toBe(hot[1])
  })
})

describe('神台:升级', () => {
  it('升级花灵石,级数递增,到顶拒', () => {
    newChar()
    const s = useShentai()
    const res = useResources()
    const id = SHENTONG[0].id
    s.obtain(id)
    res.spiritStone = gn(0)
    expect(s.upgrade(id).ok).toBe(false)               // 无灵石
    res.addStone(gn(1e18))
    const max = shentongDef(id)!.maxLevel
    for (let i = 1; i <= max; i++) {
      expect(s.upgrade(id).ok).toBe(true)
      expect(s.levelOf(id)).toBe(i)
    }
    expect(s.upgrade(id).ok).toBe(false)               // 已至顶
    expect(s.upgrade(id).reason).toContain('极')
  })

  it('未收集不许升级,未知 id 不炸', () => {
    newChar()
    const s = useShentai()
    expect(s.upgrade(SHENTONG[0].id).ok).toBe(false)
    expect(s.upgrade('st_nope').ok).toBe(false)
  })
})

describe('神台:加成经唯一出口进面板', () => {
  it('安台后本体词条真的进 finalStats;撤下即消失', () => {
    const player = newChar()
    const s = useShentai()
    const id = SHENTONG.find((x) => x.base.attackPct)!.id
    const before = player.finalStats.mods.attackPct ?? 0
    s.obtain(id)
    s.place(id)
    expect(player.finalStats.mods.attackPct ?? 0).toBeGreaterThan(before)
    s.unplace(id)
    expect(player.finalStats.mods.attackPct ?? 0).toBeCloseTo(before, 10)
  })

  it('升级后同一门加成更大', () => {
    const player = newChar()
    const s = useShentai()
    const res = useResources()
    res.addStone(gn(1e18))
    const id = SHENTONG.find((x) => x.base.attackPct)!.id
    s.obtain(id)
    s.place(id)
    const lv0 = player.finalStats.mods.attackPct ?? 0
    s.upgrade(id)
    s.upgrade(id)
    expect(player.finalStats.mods.attackPct ?? 0).toBeGreaterThan(lv0)
  })

  it('台上凑齐组合成员,组合档也进面板', () => {
    const player = newChar()
    const s = useShentai()
    const combo = SHENTAI_COMBOS[0]
    for (const id of combo.members) { s.obtain(id); s.place(id) }
    const on = player.finalStats.mods.attackPct ?? 0
    // 撤掉其中一位 → 组合失效,攻击加成应下降
    s.unplace(combo.members[0])
    expect(player.finalStats.mods.attackPct ?? 0).toBeLessThan(on)
  })
})

describe('神台:存档自愈', () => {
  it('假 id / 重复 / 台位越界 / 级数越界 被清掉,旧档零迁移', () => {
    newChar()
    const s = useShentai()
    s.owned = [SHENTONG[0].id, SHENTONG[0].id, 'st_nope']
    s.placed = [SHENTONG[0].id, 'st_nope', ...SHENTONG.slice(1, SHENTAI_SLOT_MAX + 3).map((x) => x.id)]
    s.levels = { [SHENTONG[0].id]: 99, st_nope: 3 } as never
    s.sanitize()
    expect(s.owned).toEqual([SHENTONG[0].id])
    expect(s.placed.every((id) => s.owned.includes(id))).toBe(true)
    expect(s.placed.length).toBeLessThanOrEqual(SHENTAI_SLOT_MAX)
    expect(s.levels[SHENTONG[0].id]).toBe(shentongDef(SHENTONG[0].id)!.maxLevel)
    expect(s.levels.st_nope).toBeUndefined()
    // 旧档没这三个字段 → 归空,不炸
    s.owned = undefined as never
    s.placed = undefined as never
    s.levels = undefined as never
    s.sanitize()
    expect(s.owned).toEqual([])
    expect(s.placed).toEqual([])
    expect(s.levels).toEqual({})
  })

  it('未收集的神通不许留在台位/级数账里', () => {
    newChar()
    const s = useShentai()
    s.owned = []
    s.placed = [SHENTONG[0].id]
    s.levels = { [SHENTONG[0].id]: 3 }
    s.sanitize()
    expect(s.placed).toEqual([])
    expect(s.levels).toEqual({})
  })

  it('安台账真的落盘到 shentai 分片', async () => {
    newChar()
    const s = useShentai()
    s.obtain(SHENTONG[0].id)
    s.place(SHENTONG[0].id)
    await nextTick()
    flushSaveWrites()
    const raw = localStorage.getItem('guixu.shentai') ?? ''
    expect(raw).toContain(SHENTONG[0].id)
  })
})
