import { beforeEach, describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { useMarrow } from '@/stores/marrow'
import { useInventory } from '@/stores/inventory'
import { usePlayer } from '@/stores/player'
import { useGame } from '@/stores/game'
import { MARROW_AFFIXES, MARROW_SLOT_COUNT } from '@/data/marrow'
import { XISUI_DAN_ID } from './loot'
import { buildPlayerSnap } from './playerSnap'
import { prepareReincarnation, confirmReincarnation } from './reincarnation'
import { profileFromLegacy } from './linggenGen'
import { createRandom } from '@/utils/random'

describe('洗髓丹 · 道体', () => {
  beforeEach(() => freshStores())

  it('默认三槽全空,marrowMods 为空对象(进战等价旧行为)', () => {
    const m = useMarrow()
    expect(m.slots).toEqual([null, null, null])
    expect(m.marrowMods).toEqual({})
  })

  it('洗髓丹不足拒绝洗髓,不动槽不动丹', () => {
    const m = useMarrow()
    const inv = useInventory()
    expect(inv.materialCount(XISUI_DAN_ID)).toBe(0)
    const r = m.washSlot(0, createRandom(1))
    expect(r.ok).toBe(false)
    expect(m.pending).toBeNull()
    expect(m.slots[0]).toBeNull()
    // 槽位越界同样拒绝
    inv.addMaterial(XISUI_DAN_ID, 1)
    expect(m.washSlot(3, createRandom(1)).ok).toBe(false)
    expect(inv.materialCount(XISUI_DAN_ID)).toBe(1)
  })

  it('洗髓耗丹只生成候选,不立即覆盖槽内旧值', () => {
    const m = useMarrow()
    const inv = useInventory()
    inv.addMaterial(XISUI_DAN_ID, 2)
    // 先落一条旧值
    expect(m.washSlot(1, createRandom(7)).ok).toBe(true)
    m.accept()
    const old = m.slots[1]
    expect(old).toBeTruthy()
    expect(inv.materialCount(XISUI_DAN_ID)).toBe(1)
    // 再洗:候选挂起,槽内仍是旧值,丹已耗
    const r = m.washSlot(1, createRandom(99))
    expect(r.ok).toBe(true)
    expect(m.pending?.index).toBe(1)
    expect(m.slots[1]).toEqual(old)
    expect(inv.materialCount(XISUI_DAN_ID)).toBe(0)
  })

  it('accept/reject 语义:替换落槽 / 保留旧值且丹不还', () => {
    const m = useMarrow()
    const inv = useInventory()
    inv.addMaterial(XISUI_DAN_ID, 2)
    m.washSlot(0, createRandom(3))
    m.accept()
    const first = m.slots[0]
    expect(first).toBeTruthy()
    expect(m.pending).toBeNull()

    m.washSlot(0, createRandom(55))
    const cand = m.pending!.candidate
    m.reject()
    expect(m.pending).toBeNull()
    expect(m.slots[0]).toEqual(first) // 旧值不动
    expect(inv.materialCount(XISUI_DAN_ID)).toBe(0) // 丹照耗
    // 候选确实是一条结构完整的道体词条
    expect(MARROW_AFFIXES.some((a) => a.key === cand.key)).toBe(true)
    expect(cand.value).toBeGreaterThanOrEqual(0.03)
    expect(cand.value).toBeLessThanOrEqual(0.06)
  })

  it('marrowMods 汇总三槽,同键相加,并经 buildPlayerSnap 进战', () => {
    const p = usePlayer()
    p.initCharacter('x', profileFromLegacy('fire'))
    const m = useMarrow()
    m.slots = [
      { key: 'attackPct', value: 0.04 },
      { key: 'attackPct', value: 0.05 },
      { key: 'lifesteal', value: 0.03 }
    ]
    expect(m.marrowMods.attackPct).toBeCloseTo(0.09, 6)
    expect(m.marrowMods.lifesteal).toBeCloseTo(0.03, 6)
    // 面板本身可能已带同名键(如 attackPct 的基础 0.03)——断言「道体叠加的增量」,
    // 而不是绝对值,否则会被无关的基座加成带崩
    const base = p.finalStats.mods as Record<string, number>
    const snap = buildPlayerSnap()
    expect(snap.mods.attackPct).toBeCloseTo((base.attackPct ?? 0) + 0.09, 6)
    expect(snap.mods.lifesteal).toBeCloseTo((base.lifesteal ?? 0) + 0.03, 6)
  })

  it('词条池只含战斗向 8 键,值域 0.03~0.06', () => {
    const keys = MARROW_AFFIXES.map((a) => a.key)
    expect(keys.sort()).toEqual(
      ['armorPen', 'attackPct', 'critRate', 'damageReduction', 'defensePct', 'hpPct', 'lifesteal', 'regenPerRound'].sort()
    )
    for (const a of MARROW_AFFIXES) {
      expect(a.min).toBe(0.03)
      expect(a.max).toBe(0.06)
    }
    expect(MARROW_SLOT_COUNT).toBe(3)
  })

  it('sanitize:坏键弃槽、坏值夹回区间、长度恒定 3、坏候选丢弃', () => {
    const m = useMarrow()
    m.slots = [
      { key: 'attackPct', value: 0.04 },
      { key: 'cultivationSpeed', value: 0.5 }, // 跨轴坏键
      { key: 'hpPct', value: 9 } // 越界值
    ] as never
    m.pending = { index: 0, candidate: { key: 'luck', value: 0.1 } } as never // 坏候选
    m.sanitize()
    expect(m.slots.length).toBe(3)
    expect(m.slots[0]).toEqual({ key: 'attackPct', value: 0.04 })
    expect(m.slots[1]).toBeNull()
    expect(m.slots[2]).toEqual({ key: 'hpPct', value: 0.06 })
    expect(m.pending).toBeNull()

    // 长度异常补齐 / 截到 3
    m.slots = [{ key: 'attackPct', value: 0.03 }] as never
    m.sanitize()
    expect(m.slots).toEqual([{ key: 'attackPct', value: 0.03 }, null, null])
    m.slots = Array.from({ length: 5 }, () => ({ key: 'attackPct', value: 0.03 })) as never
    m.sanitize()
    expect(m.slots.length).toBe(3)
  })

  it('转世清场:confirmReincarnation 清空道体三槽与候选(道体是凡身)', () => {
    const player = usePlayer()
    const game = useGame()
    const m = useMarrow()
    game.startNow(0)
    player.initCharacter('x', profileFromLegacy('fire'))
    player.major = 3
    m.slots = [
      { key: 'attackPct', value: 0.05 },
      null,
      { key: 'critRate', value: 0.04 }
    ]
    m.pending = { index: 1, candidate: { key: 'hpPct', value: 0.03 } }
    const view = prepareReincarnation()
    expect(confirmReincarnation(view.talents[0].id)).toBe(true)
    expect(m.slots).toEqual([null, null, null])
    expect(m.pending).toBeNull()
  })

  it('resetForRebirth 直接清空', () => {
    const m = useMarrow()
    m.slots = [{ key: 'hpPct', value: 0.03 }, null, null]
    m.resetForRebirth()
    expect(m.slots).toEqual([null, null, null])
  })
})
