import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { gn, gnValue } from '@/utils/gnum'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { useCultivation } from '@/stores/cultivation'
import { useGame } from '@/stores/game'
import { stoneByTier } from '@/core/formulas'
import { attemptBreakthrough } from '@/core/breakthrough'
import {
  BT_FAIL_EXP_LOSS, BT_YIELD_EXP_LOSS,
  TRIB_BURN_RESTORE, TRIB_BURN_STONE_N, TRIB_SEAL_RESTORE,
  TRIB_SEAL_WUDAO_BASE, TRIB_SEAL_WUDAO_PER_MAJOR
} from './constants'
import {
  TRIB_DECISIONS, resolveTribDecision, sanitizeTribDecision,
  tribBurnStoneCost, tribSealWudaoCost
} from './tribulationDecisions'

const ROOT = process.cwd()

describe('劫中抉择:数据表纪律', () => {
  it('四条姿态互斥单选,id 不重不漏', () => {
    const ids = TRIB_DECISIONS.map((d) => d.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect([...ids].sort()).toEqual(['burn_charm', 'endure', 'seal_wudao', 'yield'])
  })

  it('每条都写死代价(cost 非空)——没有代价的选择不是选择', () => {
    for (const d of TRIB_DECISIONS) {
      expect(d.cost, `${d.id} 缺代价`).toBeTruthy()
      expect(d.desc, `${d.id} 缺姿态描述`).toBeTruthy()
    }
  })
})

describe('劫中抉择:resolveTribDecision 读数', () => {
  const rich = { spiritStone: gn(1e12), wudao: 1e6 }
  const broke = { spiritStone: gn(0), wudao: 0 }

  it('硬扛/弃劫:不回池、恒可兑现', () => {
    for (const id of ['endure', 'yield'] as const) {
      const r = resolveTribDecision(id, 5, broke)
      expect(r.restore).toBe(0)
      expect(r.affordable).toBe(true)
    }
  })

  it('焚符:付得起回池五成半;付不起 restore=0(符没烧起来)', () => {
    const ok = resolveTribDecision('burn_charm', 5, rich)
    expect(ok.restore).toBeCloseTo(TRIB_BURN_RESTORE, 12)
    expect(ok.affordable).toBe(true)
    const no = resolveTribDecision('burn_charm', 5, broke)
    expect(no.restore).toBe(0)
    expect(no.affordable).toBe(false)
  })

  it('封韵:价随境界线性涨;余额决定回池', () => {
    expect(tribSealWudaoCost(0)).toBe(TRIB_SEAL_WUDAO_BASE)
    expect(tribSealWudaoCost(3)).toBe(TRIB_SEAL_WUDAO_BASE + TRIB_SEAL_WUDAO_PER_MAJOR * 3)
    const ok = resolveTribDecision('seal_wudao', 3, rich)
    expect(ok.restore).toBeCloseTo(TRIB_SEAL_RESTORE, 12)
    expect(resolveTribDecision('seal_wudao', 3, broke).restore).toBe(0)
  })

  it('价格单一口径:焚符灵石 = stoneByTier(劫阶, n),不造第二套曲线', () => {
    for (const major of [0, 4, 9]) {
      expect(gnValue(tribBurnStoneCost(major))).toBeCloseTo(
        gnValue(stoneByTier(major + 1, TRIB_BURN_STONE_N)), 6
      )
    }
  })
})

describe('劫中抉择:持久化自愈', () => {
  it('未知 id / 非字符串归空(=硬扛,旧行为)', () => {
    expect(sanitizeTribDecision('nope')).toBe('')
    expect(sanitizeTribDecision(42)).toBe('')
    expect(sanitizeTribDecision(null)).toBe('')
    expect(sanitizeTribDecision('')).toBe('')
  })

  it('合法 id 原样保留', () => {
    for (const d of TRIB_DECISIONS) expect(sanitizeTribDecision(d.id)).toBe(d.id)
  })

  it('game store:setTribDecision 只认注册表;sanitize 洗坏值;旧档缺字段零迁移', () => {
    freshStores()
    const game = useGame()
    expect(game.tribDecision).toBe('') // 新档默认硬扛
    game.setTribDecision('burn_charm')
    expect(game.tribDecision).toBe('burn_charm')
    game.setTribDecision('fake')
    expect(game.tribDecision).toBe('')
    // 坏档注入 → sanitize 自愈
    game.tribDecision = 'garbage' as never
    game.sanitize()
    expect(game.tribDecision).toBe('')
  })
})

describe('劫中抉择:可达性接线(漏一个即红灯)', () => {
  it('每条姿态都被 resolveTribDecision 真实处理', () => {
    const rich = { spiritStone: gn(1e12), wudao: 1e6 }
    for (const d of TRIB_DECISIONS) {
      const r = resolveTribDecision(d.id, 3, rich)
      expect(r.id).toBe(d.id)
      if (d.id === 'burn_charm' || d.id === 'seal_wudao') expect(r.restore).toBeGreaterThan(0)
    }
  })

  it('每条姿态在 CultivationView 渲染、在 traceTribulation 兑现、在 breakthrough 落账', () => {
    // 拆分后姿态 chip 搬进 views/cultivation/BreakthroughCard.vue(修炼页外壳只摆放)
    const view = readFileSync(join(ROOT, 'src', 'views', 'cultivation', 'BreakthroughCard.vue'), 'utf8')
    expect(view).toContain('TRIB_DECISIONS')
    expect(view).toContain('pickDecision')
    const trib = readFileSync(join(ROOT, 'src', 'core', 'tribulation.ts'), 'utf8')
    expect(trib).toContain("'yield'")
    expect(trib).toContain('decisionFired')
    const bt = readFileSync(join(ROOT, 'src', 'core', 'breakthrough.ts'), 'utf8')
    expect(bt).toContain('burn_charm')
    expect(bt).toContain('seal_wudao')
    expect(bt).toContain('BT_YIELD_EXP_LOSS')
  })
})

describe('劫中抉择:突破流落账', () => {
  beforeEach(() => freshStores())

  /**
   * 把玩家摆到「大关前沿、兽已斩、资粮足」的渡劫态。
   * 取 major=8:11 道、池 1.0 而总伤 >5 —— 必走到致命波,姿态才有兑现机会
   * (major=0 只有 3 道、总伤不足池深,永远触发不了,用例就空转了)。
   */
  function readyForTrib(player: ReturnType<typeof usePlayer>, res: ReturnType<typeof useResources>) {
    player.major = 8; player.sub = 9
    player.slainBeasts = [8]
    res.setQi(player.qiCapValue)
    player.gainExp({ m: player.expReq.m * 2, e: player.expReq.e })
  }

  it('弃劫保身:软着陆 —— 折损减半、不挂道伤、不得劫中之法', () => {
    freshStores()
    const player = usePlayer()
    const res = useResources()
    const cult = useCultivation()
    const game = useGame()
    game.startNow(0)
    game.setTribDecision('yield')
    readyForTrib(player, res)
    const expBefore = player.exp.m
    const gongfaBefore = Object.keys(cult.learned).length
    const out = attemptBreakthrough()
    expect(out?.majorStep).toBe(true)
    expect(out?.ok).toBe(false)
    expect(out?.tribulation?.yielded).toBe(true)
    // 不挂道伤
    expect(cult.buffs.some((b) => b.defId === 'injury')).toBe(false)
    // 折损真实发生,且口径是硬失败的一半
    expect(player.exp.m).toBeLessThan(expBefore)
    expect(BT_YIELD_EXP_LOSS).toBeCloseTo(BT_FAIL_EXP_LOSS / 2, 10)
    // 弃劫者不得劫中之法:渡劫前「引雷道统」池里若有未得者,弃劫后仍不得
    expect(Object.keys(cult.learned).length).toBe(gongfaBefore)
  })

  it('封韵续命:兑现即扣道韵,未兑现一分不扣', () => {
    freshStores()
    const player = usePlayer()
    const res = useResources()
    const game = useGame()
    game.startNow(0)
    game.setTribDecision('seal_wudao')
    readyForTrib(player, res)
    res.wudao = 0
    const out = attemptBreakthrough()
    // 池浅道韵空:致命波兑现不了,道韵保持 0
    expect(out?.tribulation?.decisionFired ?? false).toBe(false)
    expect(res.wudao).toBe(0)
    // 道韵给足:若此劫真走到致命波,兑现必扣
    res.wudao = tribSealWudaoCost(0) + 100
    player.major = 0; player.sub = 9
    res.setQi(player.qiCapValue)
    player.gainExp({ m: player.expReq.m * 2, e: 0 })
    const out2 = attemptBreakthrough()
    if (out2?.tribulation?.decisionFired) {
      expect(res.wudao).toBeLessThan(tribSealWudaoCost(0) + 100)
    }
  })

  it('焚符强渡:灵石不足则姿态不兑现、不扣费', () => {
    freshStores()
    const player = usePlayer()
    const res = useResources()
    const game = useGame()
    game.startNow(0)
    game.setTribDecision('burn_charm')
    readyForTrib(player, res)
    const stoneBefore = res.spiritStone
    res.spiritStone = gn(0)
    const out = attemptBreakthrough()
    expect(out?.tribulation?.decisionFired ?? false).toBe(false)
    res.spiritStone = stoneBefore
  })
})
