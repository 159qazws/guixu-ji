import { beforeEach, describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { useGame } from '@/stores/game'
import { gnValue } from '@/utils/gnum'
import { BT_STREAK_BONUS_CAP, BT_STREAK_BONUS_STEP, BT_RATE_CEIL } from '@/data/constants'
import { breakthroughStreakBonus } from './formulas'
import { attemptBreakthrough, breakthroughInfo } from './breakthrough'

// 连败保底:只对小关。每连败一次,下次小关成功率加一档,钳在同一条 BT_RATE_CEIL 之内。
// 大关走天劫不掷率,保底**不生效** —— 那才是真功能而非摆设。

describe('连败保底率:纯函数', () => {
  it('随连败数线性增,每档 BT_STREAK_BONUS_STEP', () => {
    expect(breakthroughStreakBonus(0)).toBe(0)
    expect(breakthroughStreakBonus(1)).toBeCloseTo(BT_STREAK_BONUS_STEP, 6)
    expect(breakthroughStreakBonus(3)).toBeCloseTo(BT_STREAK_BONUS_STEP * 3, 6)
  })

  it('封顶不超 BT_STREAK_BONUS_CAP', () => {
    expect(breakthroughStreakBonus(99)).toBeCloseTo(BT_STREAK_BONUS_CAP, 6)
    expect(breakthroughStreakBonus(1_000_000)).toBeCloseTo(BT_STREAK_BONUS_CAP, 6)
  })

  it('坏值夹到 0(负数/小数不产生负加成)', () => {
    expect(breakthroughStreakBonus(-5)).toBe(0)
    expect(breakthroughStreakBonus(2.9)).toBeCloseTo(BT_STREAK_BONUS_STEP * 2, 6)
  })
})

describe('连败保底率:接进突破流程', () => {
  beforeEach(() => freshStores())

  function minorReady() {
    const player = usePlayer()
    const res = useResources()
    useGame().startNow(0)
    player.major = 0; player.sub = 8 // 高 sub:小关率最低,便于撞见失败
    player.gainExp({ m: gnValue(player.expReq) * 2, e: 0 })
    res.setQi(player.qiCapValue)
    return { player, res }
  }

  it('小关失手后计数++,且下次展示率上升(UI 预估=结算)', () => {
    const { player, res } = minorReady()
    const base = breakthroughInfo().rate
    let failed = false
    for (let i = 0; i < 300 && !failed; i++) {
      // 复位到「可再突破」:修为盈、灵气满
      player.major = 0; player.sub = 8
      res.setQi(player.qiCapValue)
      player.gainExp({ m: gnValue(player.expReq) * 2, e: 0 })
      const before = player.btFailStreak
      const out = attemptBreakthrough()
      if (out && !out.ok) {
        expect(player.btFailStreak).toBe(before + 1)
        failed = true
      }
    }
    expect(failed, '300 次都没撞上失手,用例失去意义').toBe(true)
    expect(breakthroughInfo().rate).toBeGreaterThan(base)
  })

  it('小关成功后计数清零', () => {
    const { player, res } = minorReady()
    player.btFailStreak = 5 // 先垫高
    let ok = false
    for (let i = 0; i < 500 && !ok; i++) {
      player.major = 0; player.sub = 0 // 低 sub:小关率高
      res.setQi(player.qiCapValue)
      player.gainExp({ m: gnValue(player.expReq) * 2, e: 0 })
      const out = attemptBreakthrough()
      if (out?.ok) ok = true
    }
    expect(ok).toBe(true)
    expect(player.btFailStreak).toBe(0)
  })

  it('率仍钳在 BT_RATE_CEIL 之内:保底不造「必成」', () => {
    const { player, res } = minorReady()
    player.btFailStreak = 99
    player.major = 0; player.sub = 0
    player.gainExp({ m: gnValue(player.expReq) * 2, e: 0 })
    res.setQi(player.qiCapValue)
    expect(breakthroughInfo().rate).toBeLessThanOrEqual(BT_RATE_CEIL + 1e-9)
  })

  it('大关不吃保底:连败垫高也不进天劫(大关不掷率)', () => {
    const { player, res } = minorReady()
    player.btFailStreak = 99
    player.major = 0; player.sub = 9; player.slainBeasts = [0]
    player.gainExp({ m: gnValue(player.expReq) * 2, e: 0 })
    res.setQi(player.qiCapValue)
    const info = breakthroughInfo()
    expect(info.majorStep).toBe(true)
    // 大关用 tribulation.estimate 表达难度,rate 不参与结算
    expect(info.tribulation).toBeTruthy()
  })
})
