import { describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { useDongfu } from '@/stores/dongfu'
import { useGame } from '@/stores/game'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { profileFromLegacy } from '@/core/linggenGen'
import { DAY_MS } from '@/core/daily'
import { DONGFU_ACTIVITIES, dongfuActivityById } from '@/data/dongfuActivities'
import { ACT_CHANT_YUELI, ACT_DREAM_DIAMOND, ACT_QIN_YUELI } from '@/data/constants'
import { gnValue } from '@/utils/gnum'
import { doChant, doDream, doDrinkSpring, doQin, dreamDiamondCost } from './dongfuService'

// 洞府日课(§9.1):饮灵泉 / 吟诗作赋 / 抚琴 / 入梦。
// 这一组守三件事:四桩日课真能落账、每日一次的刹车真管用、跨日真能重开。

/** 固定起点:北京时间某一日的正午附近,跨日只需 +DAY_MS */
const T0 = 1_700_000_000_000
const D1 = T0 + DAY_MS

function newChar(now = T0) {
  freshStores()
  const player = usePlayer()
  player.initCharacter('试法者', profileFromLegacy('wood'))
  useGame().startNow(now)
  return player
}

describe('洞府日课 · 数据表', () => {
  it('四桩日课各有正的上限、文案与规格书出处', () => {
    expect(DONGFU_ACTIVITIES.map((a) => a.id).sort()).toEqual(['chant', 'dream', 'drink_spring', 'qin'])
    for (const a of DONGFU_ACTIVITIES) {
      expect(a.dailyLimit, `${a.name} 上限`).toBeGreaterThanOrEqual(1)
      expect(a.effectText.length, `${a.name} 收益形态`).toBeGreaterThan(0)
      expect(a.spec, `${a.name} 出处`).toMatch(/§9\.1/)
    }
    expect(dongfuActivityById('dream')?.name).toBe('入梦')
    expect(dongfuActivityById('nope')).toBeUndefined()
  })
})

describe('洞府日课 · 效果落账', () => {
  it('饮灵泉:一次得修为;当日再来被拒', () => {
    const player = newChar()
    const before = gnValue(player.exp)
    const first = doDrinkSpring(T0)
    expect(first.ok).toBe(true)
    expect(gnValue(player.exp)).toBeGreaterThan(before)
    const second = doDrinkSpring(T0)
    expect(second.ok).toBe(false)
    expect(second.reason).toContain('今日')
  })

  it('吟诗作赋:修为与阅历一并入账', () => {
    const player = newChar()
    const expBefore = gnValue(player.exp)
    const yueBefore = gnValue(useResources().currencyOf('yueli'))
    expect(doChant(T0).ok).toBe(true)
    expect(gnValue(player.exp)).toBeGreaterThan(expBefore)
    expect(gnValue(useResources().currencyOf('yueli'))).toBe(yueBefore + ACT_CHANT_YUELI)
  })

  it('抚琴:只出阅历,不动修为', () => {
    const player = newChar()
    const expBefore = gnValue(player.exp)
    const yueBefore = gnValue(useResources().currencyOf('yueli'))
    expect(doQin(T0).ok).toBe(true)
    expect(gnValue(player.exp)).toBe(expBefore)
    expect(gnValue(useResources().currencyOf('yueli'))).toBe(yueBefore + ACT_QIN_YUELI)
  })

  it('未入道时一律不落账', () => {
    freshStores()
    const r = doQin(T0)
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('入道')
  })
})

describe('洞府日课 · 入梦', () => {
  it('首次免费推进挂机;翌日按钻石计价,钱不够则一步不动', () => {
    const player = newChar()
    const res = useResources()
    const dong = useDongfu()
    expect(dreamDiamondCost()).toBe(0)

    const expBefore = gnValue(player.exp)
    const ageBefore = player.ageYears
    expect(doDream(T0).ok).toBe(true)
    expect(dong.dreamFreeUsed).toBe(true)
    // 挂机真被推进:修为与寿元都往前走
    expect(gnValue(player.exp)).toBeGreaterThan(expBefore)
    expect(player.ageYears).toBeGreaterThan(ageBefore)

    // 翌日:要 100 钻石。账户里没有 → 拒,且今日次数**未被消耗**(先问后扣)
    expect(dreamDiamondCost()).toBe(ACT_DREAM_DIAMOND)
    const denied = doDream(D1)
    expect(denied.ok).toBe(false)
    expect(denied.reason).toContain('钻石')
    expect(dong.actRemaining('dream', D1)).toBe(1)

    // 备足钻石再入梦:按价扣款
    res.addCurrency('zuanshi', ACT_DREAM_DIAMOND)
    const owned = gnValue(res.currencyOf('zuanshi'))
    expect(doDream(D1).ok).toBe(true)
    expect(gnValue(res.currencyOf('zuanshi'))).toBe(owned - ACT_DREAM_DIAMOND)
    expect(dong.actRemaining('dream', D1)).toBe(0)
  })
})

describe('洞府日课 · 每日刹车与跨日重开', () => {
  it('跨日重开:翌日次数复原', () => {
    newChar()
    const dong = useDongfu()
    expect(doQin(T0).ok).toBe(true)
    expect(dong.actRemaining('qin', T0)).toBe(0)
    expect(dong.actRemaining('qin', D1)).toBe(1)
    expect(doQin(D1).ok).toBe(true)
  })

  it('转世归零:日课次数与入梦免费一并清空', () => {
    newChar()
    const dong = useDongfu()
    doQin(T0)
    doDream(T0)
    expect(dong.dreamFreeUsed).toBe(true)
    dong.resetForRebirth()
    expect(dong.actDay).toBe(0)
    expect(dong.actUsed).toEqual({})
    expect(dong.dreamFreeUsed).toBe(false)
  })

  it('坏档自愈:非法日号 / 未知日课 / 越界次数都被夹回', () => {
    newChar()
    const dong = useDongfu()
    dong.actUsed = null as never
    dong.actDay = NaN
    dong.sanitize()
    expect(dong.actDay).toBe(0)
    expect(dong.actUsed).toEqual({})

    dong.actUsed = { qin: 99, nope: 5, chant: -3 }
    dong.actDay = -1
    dong.sanitize()
    expect(dong.actDay).toBe(0)
    // 已知日课夹到上限(1)、未知 id 丢弃、负值丢弃
    expect(dong.actUsed).toEqual({ qin: 1 })
  })
})
