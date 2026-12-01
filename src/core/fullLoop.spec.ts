import { profileFromLegacy } from './linggenGen'
import { describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { useGame } from '@/stores/game'
import { useCultivation } from '@/stores/cultivation'
import { useResources } from '@/stores/resources'
import { useAdventure } from '@/stores/adventure'
import { attemptBreakthrough } from './breakthrough'
import { settleOffline } from './offline'
import { buildGrid, resetGridRegion, startGridRegion, triggerCell } from '@/core/gridExplore'
import { gnValue } from '@/utils/gnum'

// 全流程冒烟:开局 → 修炼 → 历练 → 小关突破 → 离线。
// 用真实 store/tick 代码,不 mock —— 这条链断了游戏就不能玩。

function newChar() {
  freshStores()
  const player = usePlayer()
  player.initCharacter('试法者', profileFromLegacy('wood'))
  useCultivation().learn('gf_duanchao')
  useCultivation().setMain('gf_duanchao')
  useGame().startNow(Date.now())
  return player
}

describe('full loop', () => {
  it('修炼累积:持续给修为会涨、灵气到顶、寿元在走', () => {
    const player = newChar()
    const res = useResources()
    const exp0 = gnValue(player.exp)
    for (let i = 0; i < 300; i++) {
      player.gainExp({ m: player.cultPerSec, e: 0 })
      res.setQi(Math.min(player.qiCapValue, res.qi + player.qiRegenPerSec))
      player.addAge(1 / 3600)
    }
    expect(gnValue(player.exp)).toBeGreaterThan(exp0)
    expect(res.qi).toBeGreaterThan(0)
    expect(player.ageYears).toBeGreaterThan(16)
  })

  it('诸域:踩中战斗格必产出战果并落账', () => {
    newChar()
    const adv = useAdventure()
    expect(startGridRegion('r_qingyun')).toBe(true)
    // 踩格触发:找一张含战斗/恶战格的图,踩上去必有战果(lastBattle)
    let lb = adv.lastBattle
    for (let attempt = 0; attempt < 30 && !lb; attempt++) {
      const run = adv.grid!
      const cells = buildGrid(run.regionId, run.seed)
      const battle = cells.find((c) => c.type === 'battle' || c.type === 'elite')
      if (battle) triggerCell(battle.idx)
      lb = adv.lastBattle
      if (!lb) resetGridRegion()
    }
    expect(lb).not.toBeNull()
    expect(lb!.result.log.length).toBeGreaterThan(1)
  })

  it('小关突破:成功后境界+1、溢出修为留账、灵气被扣', () => {
    const player = newChar()
    const res = useResources()
    player.gainExp({ m: gnValue(player.expReq) * 2, e: 0 })
    res.setQi(player.qiCapValue)
    const reqBefore = gnValue(player.expReq)
    let out = null
    // 每次尝试前补满灵气:突破失手会扣灵气,不补的话循环到后来会因「灵气不足」返回 null
    for (let i = 0; i < 200 && !out?.ok; i++) {
      res.setQi(player.qiCapValue)
      player.gainExp({ m: gnValue(player.expReq) * 2, e: 0 })
      out = attemptBreakthrough()
    }
    expect(out).not.toBeNull()
    expect(out!.ok).toBe(true)
    expect(player.sub).toBe(1)
    expect(gnValue(player.exp)).toBeGreaterThanOrEqual(reqBefore)
    expect(res.qi).toBeLessThan(player.qiCapValue)
  })

  it('离线一小时:归来账本非空且寿元按真实时间扣', () => {
    const player = newChar()
    const game = useGame()
    game.lastActiveAt = Date.now() - 3600_000
    player.gainExp({ m: 0, e: 0 })
    const expBefore = gnValue(player.exp)
    const s = settleOffline(Date.now())!
    expect(s.seconds).toBeGreaterThanOrEqual(3500)
    expect(gnValue(s.exp)).toBeGreaterThan(0)
    expect(s.ageYears).toBeCloseTo(1, 0)
    // 无在途历练时另走「按层逐场结算」(§10.3),打怪修为一并计入总修为
    expect(gnValue(s.battleExp ?? { m: 0, e: 0 })).toBeGreaterThan(0)
    // 际遇代拍板也产修为,与打怪修为分列
    expect(gnValue(player.exp)).toBeCloseTo(
      expBefore + gnValue(s.exp) + gnValue(s.battleExp ?? { m: 0, e: 0 }) + gnValue(s.eventExp ?? { m: 0, e: 0 }), 0
    )
  })
})
