import { describe, expect, it } from 'vitest'
import {
  SMELT_CHAIN, SMELT_DAILY_LIMIT, SMELT_COLOR_MIN_RANK, canSmeltMore, smeltChainIndex,
  smeltColorOf, smeltNextColor, smeltNextRank, smeltRemaining
} from './smelt'

// 熔炼(§5.8):灰 → 绿 → 蓝 → 黄 → 红,与五档品质一一对应;每日次数固定上限。

describe('熔炼色链', () => {
  it('链序为灰 → 绿 → 蓝 → 黄 → 红,红为终点', () => {
    expect(SMELT_CHAIN).toEqual(['grey', 'green', 'blue', 'yellow', 'red'])
    expect(smeltNextColor('grey')).toBe('green')
    expect(smeltNextColor('green')).toBe('blue')
    expect(smeltNextColor('blue')).toBe('yellow')
    expect(smeltNextColor('yellow')).toBe('red')
    expect(smeltNextColor('red')).toBeNull()
    expect(smeltChainIndex('grey')).toBe(0)
    expect(smeltChainIndex('red')).toBe(4)
  })

  it('品质 rank(1~5) 与五档色一一对应', () => {
    expect([1, 2, 3, 4, 5].map(smeltColorOf)).toEqual(['grey', 'green', 'blue', 'yellow', 'red'])
    expect(smeltColorOf(0)).toBe('grey') // 越界按最近合法档
    expect(smeltColorOf(99)).toBe('red')
  })

  it('下一档品质 rank 沿链递进,红为终点返回 null', () => {
    expect(smeltNextRank(1)).toBe(2)
    expect(smeltNextRank(2)).toBe(3)
    expect(smeltNextRank(4)).toBe(5)
    expect(smeltNextRank(5)).toBeNull()
    expect(SMELT_COLOR_MIN_RANK.red).toBe(5)
  })
})

describe('每日熔炼次数上限', () => {
  it('固定上限 5(青铜档)', () => {
    expect(SMELT_DAILY_LIMIT).toBe(5)
  })

  it('canSmeltMore / smeltRemaining 随已用次数递减', () => {
    expect(canSmeltMore(0)).toBe(true)
    expect(smeltRemaining(0)).toBe(5)
    expect(canSmeltMore(4)).toBe(true)
    expect(smeltRemaining(4)).toBe(1)
    expect(canSmeltMore(5)).toBe(false)
    expect(smeltRemaining(5)).toBe(0)
    expect(canSmeltMore(99)).toBe(false)
    expect(smeltRemaining(-3)).toBe(5) // 坏值不吞次数
  })
})
