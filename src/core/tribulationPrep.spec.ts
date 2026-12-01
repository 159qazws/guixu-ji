import { beforeEach, describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { useGame } from '@/stores/game'
import { profileFromLegacy } from '@/core/linggenGen'
import { gnValue } from '@/utils/gnum'
import { buffDef } from '@/data/buffs'
import { TRIB_PREPS, tribPrepCost } from '@/data/tribPreps'
import { buildTribulationPanel, tribulationKind } from './tribulation'
import { tribulationRelief } from './linggenAffinity'
import { prepActive, prepAffordable, usePrep } from './tribulationPrep'

// 劫前准备:备劫物的兑现与读数。守「buff 真注册 / 价随阶 / 付得起点得下 /
// 已备不重扣 / 买下后真的进渡劫面板」—— 防「加了物品却拿不到、或拿了不生效」。

function setup() {
  freshStores()
  const player = usePlayer()
  player.initCharacter('试法者', profileFromLegacy('wood'))
  useGame().startNow(0)
  const res = useResources()
  res.addStone({ m: 1e12, e: 0 })
  return { player, res }
}

describe('劫前准备:备劫物', () => {
  beforeEach(() => freshStores())

  it('每件备劫物的 buff 都真实注册(否则给了状态却查无此 buff)', () => {
    expect(TRIB_PREPS.length).toBeGreaterThan(0)
    for (const p of TRIB_PREPS) {
      expect(buffDef(p.buffId), `${p.name} 指向未注册的 buff ${p.buffId}`).toBeDefined()
    }
  })

  it('价随境界涨,且恒为正', () => {
    for (const p of TRIB_PREPS) {
      const c0 = tribPrepCost(p.id, 0)
      const c6 = tribPrepCost(p.id, 6)
      expect(gnValue(c0)).toBeGreaterThan(0)
      expect(gnValue(c6)).toBeGreaterThan(gnValue(c0))
    }
  })

  it('灵石不足时拒绝,且一分不扣、buff 不上身', () => {
    const { res } = setup()
    res.spiritStone = { m: 0, e: 0 }
    const before = JSON.stringify(res.spiritStone)
    const r = usePrep('ward', 3)
    expect(r.ok).toBe(false)
    expect(r.reason).toBe('灵石不足')
    expect(JSON.stringify(res.spiritStone)).toBe(before)
    expect(prepActive('ward')).toBe(false)
  })

  it('付得起即扣灵石、buff 上身', () => {
    const { res } = setup()
    const cost = tribPrepCost('ward', 3)
    const before = gnValue(res.spiritStone)
    expect(prepAffordable('ward', 3)).toBe(true)
    expect(usePrep('ward', 3).ok).toBe(true)
    expect(gnValue(res.spiritStone)).toBeLessThan(before)
    expect(gnValue(res.spiritStone)).toBeCloseTo(before - gnValue(cost), 0)
    expect(prepActive('ward')).toBe(true)
  })

  it('已备下再买则拒绝,不重复扣', () => {
    const { res } = setup()
    expect(usePrep('temper', 4).ok).toBe(true)
    const after = gnValue(res.spiritStone)
    const r = usePrep('temper', 4)
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('已备下')
    expect(gnValue(res.spiritStone)).toBe(after)
  })

  it('布阵符真的进了劫初气血池(与结算同源,不是纸面加成)', () => {
    const { player } = setup()
    const major = 3
    const kind = tribulationKind(major)
    const relief = tribulationRelief(player.linggen?.roots ?? [], kind.id)
    const before = buildTribulationPanel(player.finalStats, relief, major).pool
    expect(usePrep('ward', major).ok).toBe(true)
    const after = buildTribulationPanel(player.finalStats, relief, major).pool
    expect(after).toBeGreaterThan(before)
  })

  it('温养符真的抬了每波生机(非禁疗劫时)', () => {
    const { player } = setup()
    // 找一个不禁疗的境界
    let major = 0
    for (let i = 0; i < 40; i++) if (!tribulationKind(i).noHeal) { major = i; break }
    const kind = tribulationKind(major)
    const relief = tribulationRelief(player.linggen?.roots ?? [], kind.id)
    const before = buildTribulationPanel(player.finalStats, relief, major).regenFrac
    expect(usePrep('temper', major).ok).toBe(true)
    const after = buildTribulationPanel(player.finalStats, relief, major).regenFrac
    expect(after).toBeGreaterThan(before)
  })
})
