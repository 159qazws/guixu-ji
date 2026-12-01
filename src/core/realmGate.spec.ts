import { describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { useGame } from '@/stores/game'
import { usePlayer } from '@/stores/player'
import {
  GATE_LAYER_START, GATE_MARK_MAX, GATE_THEMES, GATE_TOTAL, REALM_GATES,
  gateFor, gateMarkDef, gateMarkEffectText, gateMods, sanitizeGateCleared, sanitizeGateMarks
} from '@/data/realmGates'
import { gateChance, gateChoiceView, resolveGate } from './realmGate'

describe('F-02 道关:12 层可达、6 类母题、三选一', () => {
  it('12 座关正好挂在 9/19/…/119,其余层没有关', () => {
    for (let i = 0; i < GATE_TOTAL; i++) {
      const layer = GATE_LAYER_START + i * 10
      const gate = gateFor(layer)
      expect(gate?.layer).toBe(layer)
      expect(gate?.layerNo).toBe((i + 1) * 10)
    }
    for (const layer of [0, 5, 10, 18, 20, 120, 121, -1]) expect(gateFor(layer)).toBeUndefined()
  })

  it('6 类母题各出现两次,每关都是 3 个选项', () => {
    expect(REALM_GATES).toHaveLength(12)
    expect(REALM_GATES.every((g) => g.choices.length === 3)).toBe(true)
    for (const theme of GATE_THEMES) {
      expect(REALM_GATES.filter((g) => g.theme.id === theme.id)).toHaveLength(2)
    }
  })

  it('每座关的两个成功选项各给一枚不同道基,退让不给', () => {
    for (const gate of REALM_GATES) {
      const face = gate.choices.find((c) => c.id === 'face')!
      const borrow = gate.choices.find((c) => c.id === 'borrow')!
      const yieldChoice = gate.choices.find((c) => c.id === 'yield')!
      expect(gateMarkDef(face.markId!)).toBeTruthy()
      expect(gateMarkDef(borrow.markId!)).toBeTruthy()
      expect(face.markId).not.toBe(borrow.markId)
      expect(yieldChoice.markId).toBeUndefined()
    }
  })
})

describe('F-02 道关:确定性结算', () => {
  const gate = REALM_GATES[0]

  it('同一 seed + 关 + 选项,结果稳定且成率同源', () => {
    for (const choice of ['face', 'borrow'] as const) {
      const a = resolveGate(gate, choice, 12345)
      const b = resolveGate(gate, choice, 12345)
      expect(a).toEqual(b)
      expect(a!.chance).toBe(gateChance(gate, choice))
    }
  })

  it('成与败都能掷出;失败不给道基', () => {
    const seen = new Set<boolean>()
    for (let seed = 1; seed <= 200; seed++) {
      const out = resolveGate(gate, 'face', seed)!
      seen.add(out.ok)
      if (!out.ok) expect(out.mark).toBeUndefined()
      else expect(out.mark?.id).toBe(gate.choices[0].markId)
    }
    expect(seen).toEqual(new Set([true, false]))
  })

  it('退让必成、无道基;未知选项返回 null', () => {
    const out = resolveGate(gate, 'yield', 1)!
    expect(out.ok).toBe(true)
    expect(out.mark).toBeUndefined()
    expect(resolveGate(gate, 'nope', 1)).toBeNull()
  })

  it('预览读出成率与道基', () => {
    const v = gateChoiceView(gate, 'borrow')
    expect(v.chance).toBe(0.78)
    expect(v.mark?.name).toBeTruthy()
  })
})

describe('F-02 道基:最多三枚、同名不叠、词条进面板', () => {
  it('sanitize 只认注册表 id、去重、保留最近三枚', () => {
    const ids = REALM_GATES.slice(0, 4).map((g) => g.choices[0].markId!)
    const clean = sanitizeGateMarks([...ids, ids[0], 'gm_fake'])
    expect(clean).toHaveLength(GATE_MARK_MAX)
    expect(clean).toEqual(ids.slice(-GATE_MARK_MAX))
    expect(sanitizeGateMarks('bad')).toEqual([])
  })

  it('gateMods 汇总词条,重复 id 只算一次,未知忽略', () => {
    const id = REALM_GATES[0].choices[0].markId!
    const one = gateMods([id])
    const twice = gateMods([id, id, 'gm_fake'])
    expect(twice).toEqual(one)
    expect(Object.keys(one).length).toBeGreaterThan(0)
    expect(gateMarkEffectText(gateMarkDef(id)!)).toMatch(/%/)
  })

  it('已过关层去重、升序,非道关层丢弃', () => {
    expect(sanitizeGateCleared([19, 9, 9, 20, 119, 'x'])).toEqual([9, 19, 119])
    expect(sanitizeGateCleared(null)).toEqual([])
  })

  it('存档:clearRealmGate 记层与道基;未知层不影响', () => {
    freshStores()
    const game = useGame()
    const mark = REALM_GATES[0].choices[0].markId!
    game.clearRealmGate(9, mark)
    game.clearRealmGate(10, mark)
    expect(game.gateCleared).toEqual([9])
    expect(game.gateMarks).toEqual([mark])
  })

  it('拒不接受别的关塞来的道基 id', () => {
    freshStores()
    const game = useGame()
    const wrong = REALM_GATES[1].choices[0].markId!
    game.clearRealmGate(9, wrong)
    expect(game.gateCleared).toEqual([9])
    expect(game.gateMarks).toEqual([])
  })

  it('满三枚后新道基替换最旧;同名不重复', () => {
    freshStores()
    const game = useGame()
    const marks = REALM_GATES.slice(0, 4).map((g) => g.choices[0].markId!)
    game.setGateMarks(marks.slice(0, 3))
    game.clearRealmGate(REALM_GATES[3].layer, marks[3])
    expect(game.gateMarks).toEqual(marks.slice(1, 4))
    game.clearRealmGate(REALM_GATES[3].layer, marks[3])
    expect(game.gateMarks).toEqual(marks.slice(1, 4))
  })

  it('道基词条被 player.finalStats 实际消费', () => {
    freshStores()
    const game = useGame()
    const player = usePlayer()
    const mark = REALM_GATES[4].choices[0].markId!
    const before = player.finalStats.mods.damageBonus ?? 0
    game.setGateMarks([mark])
    const bonus = gateMods([mark]).damageBonus ?? 0
    if (bonus) expect(player.finalStats.mods.damageBonus ?? 0).toBeCloseTo(before + bonus, 8)
  })
})
