import { describe, expect, it } from 'vitest'
import { fmt, fmtDuration, pct } from './format'

// 这组用例锁的是一条真实踩过的坑:修为/灵气的量级一路涨到 1e20 以上,
// 而单位表旧版止于「垓」—— 超出后 toLocaleString 会把整串数字原样吐出来,
// 面板上一行横着溢出、把整页顶开。故此处钉死「任何量级都不许出现裸数字长串」。

describe('fmt 数值口径', () => {
  it('万以下走千分位与小数收敛', () => {
    expect(fmt(0)).toBe('0')
    expect(fmt(1234)).toBe('1,234')
    expect(fmt(9999)).toBe('9,999')
    expect(fmt(12.345)).toBe('12.3')
  })

  it('大数量级走中文单位,不出现裸数字', () => {
    expect(fmt(4.2e6)).toBe('420万')
    expect(fmt(5.96e7)).toBe('5,960万')
    expect(fmt(1.82e6)).toBe('182万')
  })

  it('单位表要覆盖到 1e60 这一档(原作铺到「极」的那一段)', () => {
    expect(fmt(9.9e52)).toContain('涧')
    expect(fmt(1e60)).toContain('载')
    expect(fmt(1e64)).toContain('极')
  })

  it('任何量级都不许返回 12 位以上的裸数字串', () => {
    const samples = [1e4, 1e8, 1e12, 1e16, 1e20, 1e24, 1e32, 1e40, 1e48, 1e56, 1e60, 1e64, 9.9e97, 1e300]
    for (const v of samples) {
      const s = fmt(v)
      // 去掉千分位逗号后,连续数字字符不得超过 12 位(超了就是没换到单位)
      const digits = s.replace(/[^\d]/g, '')
      expect(digits.length, `fmt(${v}) = ${s}`).toBeLessThanOrEqual(12)
    }
  })

  it('非有限值给 ∞ 而不是 NaN', () => {
    expect(fmt(Infinity)).toBe('∞')
    expect(fmt(NaN)).toBe('∞')
  })
})

describe('fmtDuration / pct', () => {
  it('时长按修真文案分档', () => {
    expect(fmtDuration(30)).toBe('30 息')
    expect(fmtDuration(300)).toBe('5 刻')
    expect(fmtDuration(7200)).toBe('2 时辰')
  })

  it('百分比统一出口,去掉多余的 .0', () => {
    expect(pct(0.35)).toBe('35%')
    expect(pct(0.0725, 1)).toBe('7.2%')
  })
})
