import { describe, expect, it, beforeEach } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { useInventory, enhanceDustCost, enhanceStoneCost } from '@/stores/inventory'
import { useResources } from '@/stores/resources'
import { usePlayer } from '@/stores/player'
import { useCultivation } from '@/stores/cultivation'
import { useGame } from '@/stores/game'
import { profileFromLegacy } from '@/core/linggenGen'
import { enhancePlan } from '@/core/inventoryServices'
import { generateEquipment } from '@/core/equipGen'
import { createRandom } from '@/utils/random'
import { SLOTS } from '@/data/slots'
import { gnValue } from '@/utils/gnum'
import type { EquipmentInstance } from '@/types'

// 一键强化:只强已穿装备。
//
// 这组用例盯三件事:
//   ① **预览的合计 = 实际扣除的合计**(不然预览比不做还糟);
//   ② 资源不够时**只强到能强的那件为止**,不半途扣钱、也不跳过前面去强后面;
//   ③ 未穿的装备一律不动(这是「只强已穿」的字面要求)。

function makeItem(tier = 3, rank = 3, seed = 1): EquipmentInstance {
  return generateEquipment(tier, createRandom(seed), rank)
}

/** 建号 + 穿满装备,并给足资源(默认够强 8 件) */
function boot(opts: { dust?: number; stone?: number; worn?: number } = {}) {
  freshStores()
  const player = usePlayer()
  player.initCharacter('试法者', profileFromLegacy('fire'))
  useCultivation().learn('gf_duanchao')
  useCultivation().setMain('gf_duanchao')
  useGame().startNow(Date.now())
  const inv = useInventory()
  inv.unlocked = true
  const worn = opts.worn ?? 3
  let i = 0
  for (const s of SLOTS) {
    if (i >= worn) break
    const it = makeItem(2, 2, 10 + i)
    inv.items.push(it)
    inv.equipped[s.id] = it.uid
    i++
  }
  const res = useResources()
  res.dust = opts.dust ?? 9999
  res.spiritStone = { m: opts.stone ?? 9, e: opts.stone === undefined ? 7 : 0 }
  return { inv, res }
}

const planOf = (inv: ReturnType<typeof useInventory>, res: ReturnType<typeof useResources>) =>
  enhancePlan(inv.equippedItems, { dust: res.dust, stone: gnValue(res.spiritStone) },
    { dust: enhanceDustCost, stone: enhanceStoneCost })

describe('一键强化:只动已穿的', () => {
  beforeEach(() => freshStores())

  it('未装备的一件都不动', () => {
    const { inv, res } = boot({ worn: 2 })
    // 再塞两件到行囊(不穿)
    inv.items.push(makeItem(2, 2, 90), makeItem(2, 2, 91))
    const spareBefore = inv.items
      .filter((x) => !Object.values(inv.equipped).includes(x.uid))
      .map((x) => x.invested?.times ?? 0)
    inv.enhanceMany()
    const spareAfter = inv.items
      .filter((x) => !Object.values(inv.equipped).includes(x.uid))
      .map((x) => x.invested?.times ?? 0)
    expect(spareAfter, '行囊里的备用件被强化了').toEqual(spareBefore)
    void res
  })

  it('空行囊不炸', () => {
    freshStores()
    const inv = useInventory()
    expect(inv.enhanceMany()).toEqual({ count: 0, dust: 0, stone: 0, stoppedBy: '' })
  })

  it('装备数量与强化件数一致', () => {
    const { inv } = boot({ worn: 3 })
    expect(inv.enhanceMany().count).toBe(3)
  })
})

describe('一键强化:预览与实际一致', () => {
  beforeEach(() => freshStores())

  it('预览的合计 = 实际扣掉的合计', () => {
    const { inv, res } = boot({ worn: 3 })
    const plan = planOf(inv, res)
    const dustBefore = res.dust
    const stoneBefore = gnValue(res.spiritStone)
    const r = inv.enhanceMany()
    expect(r.count, '实际强化件数与预览不符').toBe(plan.count)
    expect(r.dust, '实际耗尘与预览不符').toBe(plan.totalDust)
    expect(dustBefore - res.dust).toBe(plan.totalDust)
    expect(stoneBefore - gnValue(res.spiritStone)).toBeCloseTo(plan.totalStone, 6)
  })

  it('每件的次数都真的涨了(不是只扣钱)', () => {
    const { inv } = boot({ worn: 3 })
    const before = inv.equippedItems.map((x) => x.invested?.times ?? 0)
    inv.enhanceMany()
    const after = inv.equippedItems.map((x) => x.invested?.times ?? 0)
    expect(after).toEqual(before.map((n) => n + 1))
  })

  it('三维真的涨了', () => {
    const { inv } = boot({ worn: 2 })
    const before = inv.equippedItems.map((x) => x.attack)
    inv.enhanceMany()
    const after = inv.equippedItems.map((x) => x.attack)
    after.forEach((v, i) => expect(v, '强化后攻击没涨').toBeGreaterThan(before[i]))
  })
})

describe('一键强化:资源不足时只强到能强的那件', () => {
  beforeEach(() => freshStores())

  it('尘只够前 2 件时,只强 2 件,且不半途扣钱', () => {
    // 先算 3 件各需多少尘,给"前两件够、第三件不够"的量
    const probe = boot({ worn: 3 })
    const costs = probe.inv.equippedItems.map((x) => enhanceDustCost((x.invested?.times ?? 0) + 1))
    const exactTwo = costs[0]! + costs[1]!

    const { inv, res } = boot({ worn: 3, dust: exactTwo })
    const r = inv.enhanceMany()
    expect(r.count, '没有按余量停在第二件').toBe(2)
    expect(res.dust, '扣的尘不是刚好两件的量').toBe(0)
    expect(r.stoppedBy).toBeTruthy() // 说明了为何停下
  })

  it('尘一件都不够时不强、不扣、并说明原因', () => {
    const { inv, res } = boot({ worn: 2, dust: 0 })
    const r = inv.enhanceMany()
    expect(r.count).toBe(0)
    expect(res.dust).toBe(0)
    expect(r.stoppedBy).toContain('器灵尘')
  })

  it('灵石不够时同样停下并说明', () => {
    const { inv } = boot({ worn: 2, dust: 9999, stone: 0 })
    const r = inv.enhanceMany()
    expect(r.count).toBe(0)
    expect(r.stoppedBy).toContain('灵石')
  })

  it('预览也按余量递减:尘只够一件时,第二件标为强不了', () => {
    const probe = boot({ worn: 2 })
    const c0 = enhanceDustCost((probe.inv.equippedItems[0]!.invested?.times ?? 0) + 1)

    const { inv, res } = boot({ worn: 2, dust: c0 })
    const plan = planOf(inv, res)
    expect(plan.count).toBe(1)
    expect(plan.steps[0]!.affordable).toBe(true)
    expect(plan.steps[1]!.affordable, '余量已耗尽却仍标为可强 —— 预览会骗人').toBe(false)
    expect(plan.steps[1]!.reason).toBeTruthy()
  })

  it('预览在尘刚好够时,合计等于余量(不会算多)', () => {
    const probe = boot({ worn: 2 })
    const need = probe.inv.equippedItems
      .map((x) => enhanceDustCost((x.invested?.times ?? 0) + 1))
      .reduce((a, b) => a + b, 0)
    const { inv, res } = boot({ worn: 2, dust: need })
    const plan = planOf(inv, res)
    expect(plan.count).toBe(2)
    expect(plan.totalDust).toBe(need)
    expect(plan.leftDust).toBe(0)
  })
})

describe('一键强化:与逐件强化同源', () => {
  beforeEach(() => freshStores())

  it('批量结果 = 逐件单独强化的结果', () => {
    const batch = (() => {
      const { inv, res } = boot({ worn: 3 })
      const d0 = res.dust
      const r = inv.enhanceMany()
      return { r, spentDust: d0 - res.dust, times: inv.equippedItems.map((x) => x.invested?.times ?? 0) }
    })()
    const oneByOne = (() => {
      const { inv, res } = boot({ worn: 3 })
      const d0 = res.dust
      let count = 0, dust = 0
      for (const it of inv.equippedItems) {
        const r = inv.enhance(it.uid)
        if (r.ok) { count++; dust += r.spent?.dust ?? 0 }
      }
      return { count, dust, spentDust: d0 - res.dust, times: inv.equippedItems.map((x) => x.invested?.times ?? 0) }
    })()
    expect(batch.r.count).toBe(oneByOne.count)
    expect(batch.r.dust).toBe(oneByOne.dust)
    expect(batch.spentDust).toBe(oneByOne.spentDust)
    expect(batch.times).toEqual(oneByOne.times)
  })

  it('强化成本口径只有一处(ItemOps 与 store 同源)', () => {
    // 第 1 次强化:4 × 1.35^0 = 4
    expect(enhanceDustCost(1)).toBe(4)
    expect(enhanceDustCost(2)).toBe(Math.round(4 * 1.35))
    expect(enhanceDustCost(3)).toBe(Math.round(4 * 1.35 ** 2))
    // 单调递增(越强越贵是这套机制的张力来源)
    for (let n = 2; n <= 12; n++) {
      expect(enhanceDustCost(n), `第 ${n} 次的耗尘没有比前一次高`).toBeGreaterThan(enhanceDustCost(n - 1))
    }
  })
})
