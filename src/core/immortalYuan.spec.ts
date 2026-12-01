import { describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { useDongfu } from '@/stores/dongfu'
import { useGame } from '@/stores/game'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { profileFromLegacy } from '@/core/linggenGen'
import { buildingDef, springPerHour } from '@/data/buildings'
import { IMMORTAL_BT_YUAN, SPRING_YUAN_PER_HOUR, SUB_PER_MAJOR } from '@/data/constants'
import { gnValue } from '@/utils/gnum'
import { attemptBreakthrough, breakthroughInfo } from './breakthrough'

// §13.1 仙元力(仙界核心货币)的两条腿 —— 收入(灵泉台凝聚)与支出(仙人阶突破)。
//
// 这味货币此前在 currencies 表里登记着,却**产不出也花不掉**:灵泉台没有,仙界突破
// 与凡界共用同一条 attemptBreakthrough。这组用例把两端都钉住,免得它再退回死货币。

/** 仙界起点:真仙(major 9);灵泉台正是在这一境解锁(§9.1) */
const MAJOR_IMMORTAL = 9

function newChar() {
  freshStores()
  const player = usePlayer()
  player.initCharacter('试法者', profileFromLegacy('wood'))
  useGame().startNow(Date.now())
  return player
}

/** 把角色推到「仙界内大关、其余门槛尽过、唯欠仙元力」的位置 */
function atImmortalGate() {
  const player = newChar()
  player.major = MAJOR_IMMORTAL
  player.sub = SUB_PER_MAJOR - 1
  player.slainBeasts = [MAJOR_IMMORTAL]
  player.setExp(player.expReq)
  useResources().setQi(player.qiCapValue)
  return player
}

describe('灵泉台 §9.1 · 收入端', () => {
  it('仙界(major 9)才立得起来,每级每时凝聚 0.5 仙元力', () => {
    expect(buildingDef('lingquan')?.unlockMajor).toBe(MAJOR_IMMORTAL)
    expect(springPerHour(0)).toBe(0)
    expect(springPerHour(3)).toBeCloseTo(3 * SPRING_YUAN_PER_HOUR)
    newChar()
    const dong = useDongfu()
    expect(dong.unlockedFor('lingquan', MAJOR_IMMORTAL - 1)).toBe(false)
    expect(dong.unlockedFor('lingquan', MAJOR_IMMORTAL)).toBe(true)
  })

  it('产出走 dongfu.produce 唯一出口(在线 tick 与离线结算同一份)', () => {
    newChar()
    const dong = useDongfu()
    expect(dong.produce(3600).yuan).toBe(0) // 未建 → 一滴不出
    dong.levels.lingquan = 4
    expect(dong.rates.yuan).toBeCloseTo(4 * SPRING_YUAN_PER_HOUR)
    expect(dong.produce(3600).yuan).toBeCloseTo(4 * SPRING_YUAN_PER_HOUR)
  })
})

describe('仙人阶突破 §13.1 · 支出端', () => {
  it('仙界内大关缺仙元力:不得叩关,理由点明是哪一样', () => {
    atImmortalGate()
    const info = breakthroughInfo()
    expect(info.majorStep).toBe(true)
    expect(info.yuanCost).toBe(IMMORTAL_BT_YUAN)
    expect(info.can).toBe(false)
    expect(info.reason).toBe('仙元力不足')
  })

  it('补足仙元力即可叩关,且叩关实扣 30 点', () => {
    atImmortalGate()
    const res = useResources()
    res.addCurrency('xianyuanli', IMMORTAL_BT_YUAN)
    expect(breakthroughInfo().can).toBe(true)
    expect(attemptBreakthrough()).not.toBeNull()
    expect(gnValue(res.currencyOf('xianyuanli'))).toBe(0)
  })

  it('人间界大关不设此关:渡劫飞升(8→9)不吃仙元力', () => {
    const player = newChar()
    player.major = 8
    player.sub = SUB_PER_MAJOR - 1
    player.slainBeasts = [8]
    player.setExp(player.expReq)
    useResources().setQi(player.qiCapValue)
    // 飞升那一关若也收仙元力,玩家在拿到第一座灵泉台之前就被卡死了
    expect(breakthroughInfo().yuanCost).toBe(0)
  })
})
