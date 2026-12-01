import { describe, expect, it } from 'vitest'
import {
  DAO_NAME_MAX, DAO_NAME_MIN, DAO_NAME_PRESETS, canSetDaoName, checkDaoName, daoNameMods, daoNameModText, displayWidth
} from './daoName'

describe('道号:飞升门槛', () => {
  it('只有踏入仙界(major ≥ 9)才能题道号', () => {
    expect(canSetDaoName(8)).toBe(false)
    expect(canSetDaoName(9)).toBe(true)
    expect(canSetDaoName(11)).toBe(true)
  })
})

describe('道号:清洗与校验', () => {
  it('正常名号通过', () => {
    const r = checkDaoName('归墟散人')
    expect(r.ok).toBe(true)
    expect(r.value).toBe('归墟散人')
  })

  it('剔掉会破坏渲染的字符', () => {
    expect(checkDaoName('<img src=x>').value).toBe('img src=x')
    expect(checkDaoName('归墟"散人`').value).toBe('归墟散人')
    expect(checkDaoName('归墟\\散人').value).toBe('归墟散人')
  })

  it('换行与首尾空白去掉后仍按清洗结果判定', () => {
    const r = checkDaoName('  归墟\n散人  ')
    expect(r.ok).toBe(true)
    expect(r.value).toBe('归墟散人')
  })

  it('空、纯数字、过短一律拒绝', () => {
    expect(checkDaoName('').ok).toBe(false)
    expect(checkDaoName('   ').ok).toBe(false)
    expect(checkDaoName('12345').ok).toBe(false)
    expect(checkDaoName('一').ok).toBe(false)
  })

  it('非字符串输入不炸,直接判不合法', () => {
    expect(checkDaoName(undefined).ok).toBe(false)
    expect(checkDaoName(null).ok).toBe(false)
    expect(checkDaoName(123).ok).toBe(false)
  })

  it('长度按显示宽度算,宽名被拒', () => {
    // ASCII 每个算 0.5,故 16 个字母 = 宽度 8(正好到顶),再多就不合法
    expect(checkDaoName('QWERTY').ok).toBe(true)
    expect(checkDaoName('QWERTYUIOPASDFGH').ok).toBe(true)
    expect(checkDaoName('QWERTYUIOPASDFGHJ').ok).toBe(false)
  })

  it('超长汉字名被拒', () => {
    expect(checkDaoName('归'.repeat(DAO_NAME_MAX)).ok).toBe(true)
    expect(checkDaoName('归'.repeat(DAO_NAME_MAX + 1)).ok).toBe(false)
  })

  it('边界:恰好到下限通过', () => {
    expect(checkDaoName('歸墟').ok).toBe(true)
    expect(displayWidth('歸墟')).toBe(DAO_NAME_MIN)
  })

  it('预置候选本身必须全部合法 —— 否则按钮点下去就报错', () => {
    for (const p of DAO_NAME_PRESETS) {
      expect(checkDaoName(p).ok, `预置「${p}」应当合法`).toBe(true)
    }
  })
})

describe('道号:显示宽度', () => {
  it('汉字算 1,ASCII 算 0.5', () => {
    expect(displayWidth('归墟')).toBe(2)
    expect(displayWidth('AB')).toBe(1)
    expect(displayWidth('归A')).toBe(1.5)
  })
})

// ── 题名一次 + 有加成:这两条是配套的 ──
// 先前「不加成」的理由是「能随时改 + 有加成 = 免费增益开关」。
// 改成一次性之后那个理由不成立:只能选一次,代价是永远放弃其余选择。

describe('道号:加成', () => {
  it('题名即有常驻加成,且只覆盖攻/防/气运三处', () => {
    const m = daoNameMods('归墟散人')
    expect(m.attackPct).toBeGreaterThan(0)
    expect(m.defensePct).toBeGreaterThan(0)
    expect(m.luck).toBeGreaterThan(0)
    // 不碰暴击与渡劫这类关键维度 —— 免得变成「必须题」的硬门槛
    expect(m.critRate).toBeUndefined()
    expect(m.tribulationResist).toBeUndefined()
    expect(m.cultivationSpeed).toBeUndefined()
  })

  it('无名号则无加成', () => {
    expect(daoNameMods('')).toEqual({})
  })

  it('名号越长给得略多,但封顶在 8 字', () => {
    const short = daoNameMods('归墟')
    const mid = daoNameMods('归墟散人')
    const capped = daoNameMods('归墟散人一个很长的名字')
    expect(mid.attackPct!).toBeGreaterThan(short.attackPct!)
    // 超过上限后不再增长(与校验上限同口径)
    expect(capped.attackPct).toBe(daoNameMods('归墟散人一二三四').attackPct)
  })

  it('加成刻意压得小 —— 它不该盖过挣来的称号', () => {
    const m = daoNameMods('归墟散人')
    // 单维不超过 6%
    expect(m.attackPct!).toBeLessThanOrEqual(0.06)
  })

  it('加成人话可读', () => {
    expect(daoNameModText('归墟散人')).toContain('攻击')
    expect(daoNameModText('')).toBe('无')
  })
})
