import { describe, expect, it } from 'vitest'
import { QUALITIES, QUALITY_MAX_RANK, qualityByRank, qualityHue, qualityMark } from '@/data/qualities'

// 品质「标识」的回归锁(五档:下品 → 仙品)。
//
// 数值(倍率/词条带/掉落窗口)在这组用例里一概不测 —— 那些有 equipGen.spec 守着。
// 这里守的是**看得见的那一层**:色阶是否成一条链、顶阶角标是否落在该落的位置。
// 需求锁定色阶:下品灰 / 中品绿 / 上品蓝 / 极品黄 / 仙品红。

describe('品质:色阶链', () => {
  it('五档各有一色,且互不重复', () => {
    expect(QUALITIES).toHaveLength(5)
    expect(QUALITY_MAX_RANK).toBe(5)
    const colors = QUALITIES.map((q) => q.color)
    expect(new Set(colors).size, '有两档同色,色阶就断链了').toBe(5)
  })

  it('色阶词与需求锚点对齐(灰 → 绿 → 蓝 → 黄 → 红)', () => {
    expect(qualityHue(1)).toBe('灰')
    expect(qualityHue(2)).toBe('绿')
    expect(qualityHue(3)).toBe('蓝')
    expect(qualityHue(4)).toBe('黄')
    expect(qualityHue(5)).toBe('红')
  })

  it('品名由低到高:下品 / 中品 / 上品 / 极品 / 仙品', () => {
    expect(QUALITIES.map((q) => q.name)).toEqual(['下品', '中品', '上品', '极品', '仙品'])
    expect(QUALITIES.map((q) => q.rank)).toEqual([1, 2, 3, 4, 5])
  })

  it('色阶词逐档递进,不缺档也不越界', () => {
    const words = QUALITIES.map((q) => qualityHue(q.rank))
    expect(words).toHaveLength(5)
    expect(words.every((w) => w.length > 0)).toBe(true)
    expect(new Set(words).size, '两档色阶词重复,玩家分不出高低').toBe(5)
    // 越界一律夹到两端,不返回 undefined
    expect(qualityHue(0)).toBe(words[0])
    expect(qualityHue(-5)).toBe(words[0])
    expect(qualityHue(99)).toBe(words[words.length - 1])
  })
})

describe('品质:顶阶角标', () => {
  it('仅仙品挂一枚角标,其余不挂', () => {
    expect(qualityMark(5)).toBe('仙品')
    for (const r of [1, 2, 3, 4]) expect(qualityMark(r), `${r} 档不该有角标`).toBe('')
  })
})

describe('品质:取用夹取', () => {
  it('rank 越界时夹到两端,不炸', () => {
    expect(qualityByRank(0).rank).toBe(1)
    expect(qualityByRank(-3).rank).toBe(1)
    expect(qualityByRank(99).rank).toBe(5)
  })
})
