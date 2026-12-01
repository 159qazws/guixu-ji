import { beforeEach, describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { useGame } from '@/stores/game'
import { useSect } from '@/stores/sect'
import { gnValue } from '@/utils/gnum'
import {
  BT_FAIL_EXP_LOSS, BT_RATE_CEIL, BT_RATE_FLOOR, BT_QI_COST_RATIO, DIAMOND_PER_MINOR, SUB_PER_MAJOR
} from '@/data/constants'
import { MAX_MAJOR } from '@/data/realms'
import { BT_PATHS, btPathDef, sanitizeBtPath } from '@/data/breakthroughPaths'
import { attemptBreakthrough, breakthroughInfo } from './breakthrough'

/**
 * 境中三途(UPGRADE_CONTENT_DESIGN §5.2)的守卫。
 *
 * 它守的是四件最容易悄悄退化的事:
 *   ① 表本身 —— 三条路必须真的不一样(否则就是换个名字的同一个按钮);
 *   ② 单一数值源 —— 面板上的率与结算掷的率是同一条钳制;
 *   ③ 边界 —— 参悟真的必成、真的不发钻石、真的不算连渡;
 *   ④ 不越界 —— 大关走天劫,不该冒出第二个旋钮。
 */

/** 把玩家摆到「修为满 + 灵气满」的可叩关状态 */
function ready(major = 0, sub = 0): ReturnType<typeof usePlayer> {
  freshStores()
  useGame().startNow(0)
  const player = usePlayer()
  player.major = major
  player.sub = sub
  player.gainExp(player.expReq)
  useResources().setQi(player.qiCapValue)
  return player
}

/**
 * 把玩家**按在原地**再叩一次关:每次先把 sub 拨回原位、补满修为与灵气。
 * 不这么做的话,成功一次就换层、换层就换门槛,后面的断言全在测另一层。
 */
function arm(player: ReturnType<typeof usePlayer>, major: number, sub: number): void {
  player.major = major
  player.sub = sub
  player.gainExp(player.expReq)
  useResources().setQi(player.qiCapValue)
}

describe('四途:表本身', () => {
  it('恰好四条,id/名称/口诀互不重复', () => {
    expect(BT_PATHS).toHaveLength(4)
    expect(new Set(BT_PATHS.map((p) => p.id)).size).toBe(4)
    expect(new Set(BT_PATHS.map((p) => p.name)).size).toBe(4)
    expect(new Set(BT_PATHS.map((p) => p.motto)).size).toBe(4)
    for (const p of BT_PATHS) expect(p.desc.length, `${p.id} 缺说明`).toBeGreaterThan(10)
  })

  it('灵气价四档必须真的不同 —— 否则「付多少」这一维就是假的', () => {
    const ratios = BT_PATHS.map((p) => p.qiRatio)
    expect(new Set(ratios).size, `四途灵气比例撞车:${ratios.join(',')}`).toBe(4)
    const byId = Object.fromEntries(BT_PATHS.map((p) => [p.id, p.qiRatio]))
    // 险进最便宜(半口气就敢叩),稳进最贵(先攒满),参悟居中(即原制),借势略高于参悟
    expect(byId.risky).toBeLessThan(byId.insight)
    expect(byId.insight).toBeLessThan(byId.borrow)
    expect(byId.borrow).toBeLessThan(byId.steady)
    expect(byId.insight).toBeCloseTo(BT_QI_COST_RATIO, 6)
  })

  it('率加减有界:单条路的调整不超过一档(0.12),谁也翻不掉曲线', () => {
    for (const p of BT_PATHS) {
      expect(Math.abs(p.rateDelta), `${p.id} 的率调整过大`).toBeLessThanOrEqual(0.12 + 1e-9)
    }
  })

  it('借势要门派贡献,且价目随层序单调不减(与层序同步涨、不写死)', () => {
    const borrow = btPathDef('borrow')!
    expect(borrow.contributionCost).toBeTypeOf('function')
    const rows = [0, 10, 30, 60, 90, MAX_MAJOR * SUB_PER_MAJOR].map(borrow.contributionCost!)
    for (let i = 1; i < rows.length; i++) expect(rows[i]).toBeGreaterThanOrEqual(rows[i - 1])
    expect(rows[0]).toBeGreaterThan(0)
  })

  it('只有参悟是「必成」,且必成那条必须同时放弃钻石与连渡(否则它就是白给)', () => {
    const sure = BT_PATHS.filter((p) => p.sure)
    expect(sure).toHaveLength(1)
    expect(sure[0].id).toBe('insight')
    expect(sure[0].diamonds).toBe(false)
    expect(sure[0].streak).toBe(false)
    expect(sure[0].wudaoCost).toBeTypeOf('function')
  })

  it('两条路加折损倍率:险进最重且不吃连败保底(吃保底 + 低门槛 = 可刷),借势稍轻', () => {
    const heavy = BT_PATHS.filter((p) => p.lossMult > 1)
    expect(heavy.map((p) => p.id).sort()).toEqual(['borrow', 'risky'])
    const risky = btPathDef('risky')!
    expect(risky.eatsFailBonus).toBe(false)
    expect(risky.wudaoGain).toBeTypeOf('function')
    const borrow = btPathDef('borrow')!
    expect(borrow.lossMult).toBeLessThan(risky.lossMult)
    expect(borrow.contributionCost).toBeTypeOf('function')
  })

  it('参悟的道韵价随层序单调不减(前 20 层便宜、后 20 层贵)', () => {
    const cost = btPathDef('insight')!.wudaoCost!
    const rows = [0, 10, 30, 60, 90, MAX_MAJOR * SUB_PER_MAJOR].map(cost)
    for (let i = 1; i < rows.length; i++) expect(rows[i]).toBeGreaterThanOrEqual(rows[i - 1])
    expect(rows[0]).toBeGreaterThan(0)
    expect(rows[rows.length - 1]).toBeLessThan(200) // 高阶层别贵到没人数得清
  })

  it('坏档 / 未知路径一律归「稳进」(最保守的一条,不会把人送进赌局)', () => {
    expect(sanitizeBtPath('risky')).toBe('risky')
    expect(sanitizeBtPath('乱写的')).toBe('steady')
    expect(sanitizeBtPath(undefined)).toBe('steady')
    expect(sanitizeBtPath(123)).toBe('steady')
  })
})

describe('四途:面板读数', () => {
  it('小关给四条路的读数,大关不给(天劫已有自己的接劫姿态)', () => {
    ready(0, 0)
    expect(breakthroughInfo().path?.options).toHaveLength(4)
    ready(3, SUB_PER_MAJOR - 1) // 本境最后一层 = 大关
    expect(breakthroughInfo().path).toBeUndefined()
  })

  it('灵气价 = 上限 × 该路比例(面板与结算同一个折算口)', () => {
    const player = ready(0, 0)
    const info = breakthroughInfo()
    for (const o of info.path!.options) {
      const def = btPathDef(o.id)!
      expect(o.qiCost).toBe(Math.floor(player.qiCapValue * def.qiRatio))
    }
  })

  it('率恒落在 [地板, 天花板] —— 120 层全扫,四条路都不许越界', () => {
    const player = ready(0, 0)
    for (let layer = 0; layer < MAX_MAJOR * SUB_PER_MAJOR; layer++) {
      player.major = Math.floor(layer / SUB_PER_MAJOR)
      player.sub = layer % SUB_PER_MAJOR
      const info = breakthroughInfo()
      if (!info.path) continue // 大关走天劫,不掷率
      for (const o of info.path.options) {
        if (o.rate >= 1) continue // 参悟的「必成」不走掷率
        expect(o.rate, `第 ${layer} 层 ${o.id} 率越界:${o.rate}`).toBeGreaterThanOrEqual(BT_RATE_FLOOR - 1e-9)
        expect(o.rate, `第 ${layer} 层 ${o.id} 率越界:${o.rate}`).toBeLessThanOrEqual(BT_RATE_CEIL + 1e-9)
      }
    }
  })

  it('稳进恒不比险进低(同为小关、同一层,只差 ±0.08/0.10)', () => {
    const player = ready(0, 0)
    for (const [major, sub] of [[0, 0], [2, 5], [6, 8], [11, 8]] as const) {
      player.major = major
      player.sub = sub
      const opts = breakthroughInfo().path!.options
      const steady = opts.find((o) => o.id === 'steady')!
      const risky = opts.find((o) => o.id === 'risky')!
      expect(steady.rate, `第 ${major}-${sub} 层:稳进低于险进`).toBeGreaterThanOrEqual(risky.rate)
    }
  })

  it('参悟显示「必成」而不是一个小数 —— 必成的东西不该摆成赌局', () => {
    ready(0, 0)
    const insight = breakthroughInfo().path!.options.find((o) => o.id === 'insight')!
    expect(insight.rate).toBe(1)
    expect(insight.wudaoCost).toBeGreaterThan(0)
  })

  it('道韵不够时参悟不可走,且原因说得出来(不是笼统的「不可」)', () => {
    ready(0, 0)
    useResources().wudao = 0
    const info = breakthroughInfo()
    const insight = info.path!.options.find((o) => o.id === 'insight')!
    expect(insight.ok).toBe(false)
    expect(insight.reason).toContain('道韵')
    // 另外两条不受道韵影响
    expect(info.path!.options.find((o) => o.id === 'steady')!.ok).toBe(true)
  })

  it('借势:贡献不足不可走,原因说得出来;够了才可走', () => {
    ready(0, 0)
    const sect = useSect()
    const before = breakthroughInfo().path!.options.find((o) => o.id === 'borrow')!
    expect(before.contributionCost).toBeGreaterThan(0)
    expect(before.ok).toBe(false)
    expect(before.reason).toContain('贡献')
    sect.addContribution(before.contributionCost!)
    const after = breakthroughInfo().path!.options.find((o) => o.id === 'borrow')!
    expect(after.ok).toBe(true)
    expect(after.reason).toBe('')
  })

  it('灵气只够险进时:稳进不可走、险进可走(这才是四途存在的理由)', () => {
    const player = ready(0, 0)
    useResources().setQi(Math.floor(player.qiCapValue * 0.3))
    const info = breakthroughInfo()
    const steady = info.path!.options.find((o) => o.id === 'steady')!
    const risky = info.path!.options.find((o) => o.id === 'risky')!
    expect(steady.ok).toBe(false)
    expect(steady.reason).toContain('灵气')
    expect(risky.ok).toBe(true)
  })

  it('面板的折损预告随路变:险进 = 基础折损 × 1.5', () => {
    ready(0, 0)
    const game = useGame()
    game.setBtPath('steady')
    expect(breakthroughInfo().failure.expLossPct).toBeCloseTo(BT_FAIL_EXP_LOSS, 6)
    game.setBtPath('risky')
    expect(breakthroughInfo().failure.expLossPct).toBeCloseTo(BT_FAIL_EXP_LOSS * 1.5, 6)
  })

  it('面板的钻石预告随路变:参悟 0 颗', () => {
    ready(0, 0)
    const game = useGame()
    game.setBtPath('steady')
    expect(breakthroughInfo().rewards.diamonds).toBe(DIAMOND_PER_MINOR)
    game.setBtPath('insight')
    expect(breakthroughInfo().rewards.diamonds).toBe(0)
  })
})

describe('四途:结算', () => {
  beforeEach(() => freshStores())

  it('参悟:必成 —— 一百次里成功一百次,且不涨连渡、不发钻石、扣掉道韵', () => {
    const player = ready(0, 0)
    const res = useResources()
    const game = useGame()
    game.setBtPath('insight')
    const cost = btPathDef('insight')!.wudaoCost!(0)
    let ok = 0
    for (let i = 0; i < 100; i++) {
      arm(player, 0, 0)
      res.wudao = 999
      const before = gnValue(res.currencyOf('zuanshi'))
      const out = attemptBreakthrough()
      if (!out) continue
      if (out.ok) {
        ok += 1
        expect(gnValue(res.currencyOf('zuanshi')), '参悟不该发钻石').toBe(before)
        expect(res.wudao, `第 ${i} 次的道韵没扣对`).toBe(999 - cost)
      }
    }
    expect(ok).toBe(100)
    expect(player.btWinStreak, '参悟不算连渡').toBe(0)
  })

  it('险进失手:折损比基础重,且**不累积**连败保底(双向一致,才不会被拿来刷保底)', () => {
    const player = ready(0, 8) // sub 8:率最低,容易失手
    useGame().setBtPath('risky')
    let failed = false
    for (let i = 0; i < 300 && !failed; i++) {
      arm(player, 0, 8)
      const out = attemptBreakthrough()
      if (out && !out.ok) failed = true
    }
    expect(failed, '300 次都没失手,这个率不对劲').toBe(true)
    expect(player.btFailStreak, '险进失手不该攒连败').toBe(0)
  })

  it('借势:叩关先扣门派贡献,成与不成都不退(借来的势没有退的道理)', () => {
    const player = ready(0, 0)
    const sect = useSect()
    useGame().setBtPath('borrow')
    const cost = btPathDef('borrow')!.contributionCost!(player.major * SUB_PER_MAJOR + player.sub)
    sect.addContribution(cost + 50)
    const before = sect.contribution
    const out = attemptBreakthrough()
    expect(out).not.toBeNull()
    expect(sect.contribution).toBe(before - cost)
  })

  it('稳进失手照常累积连败(与险进对照:同一条失败出口,只有累积开关不同)', () => {
    const player = ready(0, 8)
    useGame().setBtPath('steady')
    let failed = false
    for (let i = 0; i < 300 && !failed; i++) {
      arm(player, 0, 8)
      const out = attemptBreakthrough()
      if (out && !out.ok) failed = true
    }
    expect(failed).toBe(true)
    expect(player.btFailStreak).toBeGreaterThan(0)
  })

  it('大关不吃三途:选了参悟也照旧引劫,不会因为「想必成」就跳过大关', () => {
    // 大关 = 本境最后一层(sub 9),且须先斩本境巅峰妖兽
    const player = ready(4, SUB_PER_MAJOR - 1)
    player.slainBeasts.push(4)
    useGame().setBtPath('insight')
    useResources().wudao = 9999
    const info = breakthroughInfo()
    expect(info.majorStep).toBe(true)
    expect(info.path, '大关不该有第二个旋钮').toBeUndefined()
    const out = attemptBreakthrough()
    expect(out).not.toBeNull()
    // 大关走天劫:结果里带 tribulation,而不是「小关功成」
    expect(!!out!.tribulation).toBe(true)
  })
})
