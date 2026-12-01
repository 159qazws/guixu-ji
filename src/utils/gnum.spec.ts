import { describe, expect, it } from 'vitest'
import { gn, gnAdd, gnMulN, gnRatio, gnSubClamp, gnValue, gnParse } from './gnum'

describe('gnum 大数', () => {
  it('基本算术与十亿级量不失真', () => {
    const a = gn(1e9)
    const b = gn(2e9)
    expect(gnValue(gnAdd(a, b))).toBeCloseTo(3e9, 0)
    expect(gnValue(gnMulN(a, 3))).toBeCloseTo(3e9, 0)
    expect(gnRatio(b, a)).toBeCloseTo(2, 10)
  })

  it('subClamp 把欠费钳到 0,绝不出负资产', () => {
    expect(gnValue(gnSubClamp(gn(10), gn(99)))).toBe(0)
  })

  it('指数越界饱和,不产生 Infinity 渗进存档', () => {
    const big = gnMulN(gn(5), 1e400)
    expect(Number.isFinite(big.m * 10 ** big.e)).toBe(true)
  })

  it('parse 守卫:坏字段一律回落 0', () => {
    expect(gnParse(null)).toEqual({ m: 0, e: 0 })
    expect(gnParse({ m: 'x', e: 1 })).toEqual({ m: 0, e: 0 })
    expect(gnParse({ m: Number.NaN, e: 0 })).toEqual({ m: 0, e: 0 })
    expect(gnValue(gnParse({ m: 1.5, e: 3 }))).toBe(1500)
  })
})
