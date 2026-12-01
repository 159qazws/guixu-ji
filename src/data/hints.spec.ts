import { describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { useUi } from '@/stores/ui'
import { HINTS, MIXED_ROOTS_MIN, nextHint, sanitizeSeenHints, type HintSnapshot } from './hints'

/**
 * 情境轻提示的三条红线:
 * 1) 条件没到绝不出现(轻提示不催人);
 * 2) 一次性 —— 看过就永不再出;
 * 3) 坏档自愈 —— seenHints 被灌了垃圾也能洗干净。
 * nextHint 是纯函数,所有边界都在快照上钉死,不碰 store。
 */

const base: HintSnapshot = {
  major: 0,
  expFull: false,
  btFailed: false,
  injured: false,
  rootsCount: 1,
  stones: 0,
  cheapestBuildingCost: null,
  marketUnlocked: false,
  chainStarted: false,
  following: false
}

const allTrue: HintSnapshot = {
  major: 9,
  expFull: true,
  btFailed: true,
  injured: true,
  rootsCount: 5,
  stones: 1e9,
  cheapestBuildingCost: 100,
  marketUnlocked: true,
  chainStarted: true,
  following: true
}

describe('nextHint:条件派生', () => {
  it('条件全空时一条都不出(不强凑)', () => {
    expect(nextHint(base, {})).toBeNull()
  })

  it('优先级即 HINTS 数组顺序:全满足时从第一条开始,看过的依次让位', () => {
    const seen: Record<string, boolean> = {}
    for (const h of HINTS) {
      expect(nextHint(allTrue, seen)?.id).toBe(h.id)
      seen[h.id] = true
    }
    expect(nextHint(allTrue, seen)).toBeNull()
  })

  it('筑基线:major≥1 才指洞府投点', () => {
    expect(nextHint({ ...base, major: 0 }, {})).toBeNull()
    expect(nextHint({ ...base, major: 1 }, {})?.id).toBe('first_zhuji')
  })

  it('攒钱线:灵石恰够最便宜的建筑价才出;差一分不出;没得升不出', () => {
    expect(nextHint({ ...base, stones: 99, cheapestBuildingCost: 100 }, {})).toBeNull()
    expect(nextHint({ ...base, stones: 100, cheapestBuildingCost: 100 }, {})?.id).toBe('first_afford_building')
    expect(nextHint({ ...allTrue, cheapestBuildingCost: null }, { mixed_roots: true, first_exp_full: true, first_bt_fail: true, first_injured: true, first_zhuji: true })?.id).not.toBe('first_afford_building')
  })

  it('杂灵根线:根数达到 MIXED_ROOTS_MIN 才提醒', () => {
    expect(nextHint({ ...base, rootsCount: MIXED_ROOTS_MIN - 1 }, {})).toBeNull()
    expect(nextHint({ ...base, rootsCount: MIXED_ROOTS_MIN }, {})?.id).toBe('mixed_roots')
  })

  it('布尔线:修为满/失败/受伤/坊市/链/同游各自独立触发', () => {
    expect(nextHint({ ...base, expFull: true }, {})?.id).toBe('first_exp_full')
    expect(nextHint({ ...base, btFailed: true }, {})?.id).toBe('first_bt_fail')
    expect(nextHint({ ...base, injured: true }, {})?.id).toBe('first_injured')
    expect(nextHint({ ...base, marketUnlocked: true }, {})?.id).toBe('first_market')
    expect(nextHint({ ...base, chainStarted: true }, {})?.id).toBe('first_chain')
    expect(nextHint({ ...base, following: true }, {})?.id).toBe('first_companion')
  })

  it('中期里程碑:元婴 / 化神 / 真仙各跨过门槛才出现', () => {
    const seenEarly = { first_zhuji: true }
    expect(nextHint({ ...base, major: 2 }, seenEarly)).toBeNull()
    expect(nextHint({ ...base, major: 3 }, seenEarly)?.id).toBe('mid_yuanying')
    expect(nextHint({ ...base, major: 3 }, { ...seenEarly, mid_yuanying: true })).toBeNull()
    expect(nextHint({ ...base, major: 4 }, { ...seenEarly, mid_yuanying: true })?.id).toBe('mid_huashen')
    expect(nextHint({ ...base, major: 9 }, {
      ...seenEarly, mid_yuanying: true, mid_huashen: true
    })?.id).toBe('late_celestial')
    expect(nextHint({ ...base, major: 8 }, {
      ...seenEarly, mid_yuanying: true, mid_huashen: true
    })).toBeNull()
  })

  it('一次性:进过 seen 的条目永不再出,哪怕条件仍满足', () => {
    const snap: HintSnapshot = { ...base, expFull: true }
    expect(nextHint(snap, {})?.id).toBe('first_exp_full')
    expect(nextHint(snap, { first_exp_full: true })).toBeNull()
  })

  it('markHint 走的就是同一份 seen(ui store)', () => {
    freshStores()
    const ui = useUi()
    expect(ui.seenHints).toEqual({})
    ui.markHint('first_zhuji')
    expect(ui.seenHints).toEqual({ first_zhuji: true })
    expect(nextHint({ ...base, major: 2 }, ui.seenHints)).toBeNull()
  })
})

describe('sanitizeSeenHints:坏档自愈', () => {
  it('只留字符串键 + 严格 true 的条目', () => {
    expect(sanitizeSeenHints({
      first_zhuji: true,
      bad_false: false,
      bad_str: 'yes',
      bad_num: 1,
      '': true
    })).toEqual({ first_zhuji: true })
  })

  it('非对象输入一律给空表', () => {
    for (const junk of [null, undefined, 42, 'x', [], true]) {
      expect(sanitizeSeenHints(junk)).toEqual({})
    }
  })

  it('超长键丢弃、条目数封顶(防被灌垃圾)', () => {
    const longKey = 'k'.repeat(65)
    expect(sanitizeSeenHints({ [longKey]: true, ok: true })).toEqual({ ok: true })
    const flood: Record<string, boolean> = {}
    for (let i = 0; i < 100; i++) flood[`h${i}`] = true
    expect(Object.keys(sanitizeSeenHints(flood)).length).toBe(64)
  })

  it('读档自愈:hydrate 后的 seenHints 被清洗成合法形态', () => {
    // freshStores 已 pinia.use(guixuPersist),真实的 afterHydrate 挂钩点由
    // utils/persistPlugin.spec.ts 锁定(建店读档即洗)。这里再钉一遍清洗函数本体。
    freshStores()
    const ui = useUi()
    // 模拟读进来一份被灌过垃圾的存档态(绕过类型直接塞)
    ;(ui as unknown as { seenHints: Record<string, unknown> }).seenHints = {
      first_zhuji: true, junk: 'not-bool', oops: 1
    }
    ui.sanitizeHints()
    expect(ui.seenHints).toEqual({ first_zhuji: true })
  })
})

describe('提示数据本身', () => {
  it('条目数量在 8~12,文案非空', () => {
    expect(HINTS.length).toBeGreaterThanOrEqual(8)
    expect(HINTS.length).toBeLessThanOrEqual(12)
    for (const h of HINTS) {
      expect(h.id.length).toBeGreaterThan(0)
      expect(h.text.length).toBeGreaterThan(6)
    }
  })
})
