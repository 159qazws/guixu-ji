import { describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import { freshStores } from '@/utils/test-setup'
import { flushSaveWrites } from '@/utils/storage'
import { gn } from '@/utils/gnum'
import { profileFromLegacy } from '@/core/linggenGen'
import { GUBAO, GUBAO_REFINE_MAX, GUBAO_SLOT_MAX, GUBAO_SETS, gubaoInSet } from '@/data/gubao'
import { usePlayer } from '@/stores/player'
import { useGubao } from '@/stores/gubao'
import { useResources } from '@/stores/resources'

// 古宝分片:收集/供奉/养炼账 + provider 注入 + 存档自愈。

function newChar() {
  freshStores()
  const player = usePlayer()
  player.initCharacter('试法者', profileFromLegacy('wood'))
  return player
}

describe('古宝:收集与供奉', () => {
  it('收下古宝去重,未知 id 不收', () => {
    newChar()
    const g = useGubao()
    expect(g.obtain(GUBAO[0].id)).toBe(true)
    expect(g.obtain(GUBAO[0].id)).toBe(false)
    expect(g.obtain('gb_nope')).toBe(false)
    expect(g.owned).toEqual([GUBAO[0].id])
  })

  it('供奉须已收集;超宝位上限被拒;不重复供奉', () => {
    newChar()
    const g = useGubao()
    const ids = GUBAO.slice(0, GUBAO_SLOT_MAX + 1).map((x) => x.id)
    // 未收集 → 拒
    expect(g.activate(ids[0]).ok).toBe(false)
    for (const id of ids) g.obtain(id)
    for (let i = 0; i < GUBAO_SLOT_MAX; i++) expect(g.activate(ids[i]).ok).toBe(true)
    const over = g.activate(ids[GUBAO_SLOT_MAX])
    expect(over.ok).toBe(false)
    expect(over.reason).toContain('满')
    expect(g.activate(ids[0]).ok).toBe(false)   // 已在宝位
    expect(g.equipped.length).toBe(GUBAO_SLOT_MAX)
  })

  it('撤下后宝位腾出,一件可重新供奉', () => {
    newChar()
    const g = useGubao()
    const id = GUBAO[0].id
    g.obtain(id)
    g.activate(id)
    expect(g.deactivate(id).ok).toBe(true)
    expect(g.equipped).not.toContain(id)
    expect(g.deactivate(id).ok).toBe(false)
  })

  it('一键供奉按阶高者先,填满宝位', () => {
    newChar()
    const g = useGubao()
    for (const x of GUBAO) g.obtain(x.id)
    const n = g.activateBest()
    expect(n).toBe(GUBAO_SLOT_MAX)
    // 供上的是 fromTier 最高的几件
    const topTiers = [...GUBAO].sort((a, b) => b.fromTier - a.fromTier).slice(0, GUBAO_SLOT_MAX).map((x) => x.id)
    for (const id of g.equipped) expect(topTiers).toContain(id)
  })
})

describe('古宝:养炼(升级)', () => {
  it('养炼花灵石,层数递增,到顶拒', () => {
    newChar()
    const g = useGubao()
    const res = useResources()
    const id = GUBAO[0].id
    g.obtain(id)
    res.spiritStone = gn(0)
    expect(g.refineGubao(id).ok).toBe(false)      // 无灵石
    res.addStone(gn(1e18))
    for (let i = 1; i <= GUBAO_REFINE_MAX; i++) {
      expect(g.refineGubao(id).ok).toBe(true)
      expect(g.refineOf(id)).toBe(i)
    }
    expect(g.refineGubao(id).ok).toBe(false)      // 已至顶
    expect(g.refineGubao(id).reason).toContain('顶')
  })

  it('未收集不许养炼', () => {
    newChar()
    expect(useGubao().refineGubao(GUBAO[0].id).ok).toBe(false)
  })
})

describe('古宝:加成经唯一出口进面板', () => {
  it('供奉后本体词条真的进 finalStats;撤下即消失', () => {
    const player = newChar()
    const g = useGubao()
    const id = GUBAO.find((x) => x.base.attackPct)!.id
    const before = player.finalStats.mods.attackPct ?? 0
    g.obtain(id)
    g.activate(id)
    const on = player.finalStats.mods.attackPct ?? 0
    expect(on).toBeGreaterThan(before)
    g.deactivate(id)
    expect((player.finalStats.mods.attackPct ?? 0)).toBeCloseTo(before, 10)
  })

  it('养炼后同一件的加成更大', () => {
    const player = newChar()
    const g = useGubao()
    const res = useResources()
    res.addStone(gn(1e18))
    const id = GUBAO.find((x) => x.base.attackPct)!.id
    g.obtain(id)
    g.activate(id)
    const lv0 = player.finalStats.mods.attackPct ?? 0
    g.refineGubao(id)
    g.refineGubao(id)
    const lv2 = player.finalStats.mods.attackPct ?? 0
    expect(lv2).toBeGreaterThan(lv0)
  })

  it('凑齐同套 2 件激活套装档', () => {
    const player = newChar()
    const g = useGubao()
    const set = GUBAO_SETS[0]
    const members = gubaoInSet(set.id).map((x) => x.id)
    for (const id of members.slice(0, 2)) { g.obtain(id); g.activate(id) }
    // 套装 2 件档给 attackPct
    expect(player.finalStats.mods.attackPct ?? 0).toBeGreaterThan(0)
  })
})

describe('古宝:存档自愈', () => {
  it('假 id / 重复 / 宝位越界 / 层数越界 被清掉,旧档零迁移', () => {
    newChar()
    const g = useGubao()
    g.owned = [GUBAO[0].id, GUBAO[0].id, 'gb_nope']
    g.equipped = [GUBAO[0].id, 'gb_nope', ...GUBAO.slice(1, GUBAO_SLOT_MAX + 3).map((x) => x.id)]
    g.refine = { [GUBAO[0].id]: 99, gb_nope: 3 } as never
    g.sanitize()
    expect(g.owned).toEqual([GUBAO[0].id])
    // 宝位 ⊆ 已收集,且不超上限
    expect(g.equipped.every((id) => g.owned.includes(id))).toBe(true)
    expect(g.equipped.length).toBeLessThanOrEqual(GUBAO_SLOT_MAX)
    expect(g.refine[GUBAO[0].id]).toBe(GUBAO_REFINE_MAX)
    expect(g.refine.gb_nope).toBeUndefined()
    // 旧档没这三个字段 → 归空,不炸
    g.owned = undefined as never
    g.equipped = undefined as never
    g.refine = undefined as never
    g.sanitize()
    expect(g.owned).toEqual([])
    expect(g.equipped).toEqual([])
    expect(g.refine).toEqual({})
  })

  it('供奉账真的落盘到 gubao 分片', async () => {
    newChar()
    const g = useGubao()
    g.obtain(GUBAO[0].id)
    g.activate(GUBAO[0].id)
    await nextTick()
    flushSaveWrites()
    const raw = localStorage.getItem('guixu.gubao') ?? ''
    expect(raw).toContain(GUBAO[0].id)
  })
})
