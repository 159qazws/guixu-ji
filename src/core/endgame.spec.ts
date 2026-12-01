import { beforeEach, describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { useEndgame } from '@/stores/endgame'
import { useGame } from '@/stores/game'
import { useResources } from '@/stores/resources'
import { useCultivation } from '@/stores/cultivation'
import { profileFromLegacy } from './linggenGen'
import { createRandom } from '@/utils/random'
import { celestialJudgement, mergeRules, NO_JUDGEMENT, worldFoeSnap, celestialAnchor, celestialFoeCaliber } from './gauntlet'
import { CELESTIAL_WORLDS, DAO_PATHS, TRIALS } from '@/data/endgame'
import { PACTS } from '@/data/pacts'
import { MUTATORS, themeIdentity } from '@/data/mutators'
import { rulesetBefore, isStaleRuleset, rulesetChangesSince, RULESET_VERSION } from '@/data/ruleset'
import { runExpedition, expeditionReward, slaughterSpeedBonus, meltIntoDaoSource } from './expedition'

function char(major = 9) {
  freshStores()
  const p = usePlayer()
  p.initCharacter('试法者', profileFromLegacy('fire'))
  p.major = major
  useCultivation().learn('gf_duanchao'); useCultivation().setMain('gf_duanchao')
  useGame().startNow(Date.now())
  return p
}

describe('天界判定(道之理解)', () => {
  beforeEach(() => freshStores())

  it('浅构筑不加厚也不看破;厚构筑被加厚且被看破/挡下', () => {
    // 用「已及本界境界」的 major,单独看厚度这一项(否则会被境界压制干扰)
    const atTier = 25
    const thin = celestialJudgement({}, atTier, 22)
    const thick = celestialJudgement({ critRate: 2, lifesteal: 2, comboRate: 2, shieldPower: 2 }, atTier, 22)
    expect(thin.thicken).toBe(1)
    expect(thin.damageBonus).toBe(0)
    expect(thin.damageReduction).toBe(0)
    expect(thick.thicken).toBeGreaterThan(1)
    expect(thick.damageBonus).toBeGreaterThan(0)
    expect(thick.damageReduction).toBeGreaterThan(0)
  })

  it('判定有上限:堆到天上去也不超过封顶', () => {
    const absurd: Record<string, number> = {}
    for (let i = 0; i < 100; i++) absurd[`k${i}`] = 1
    const j = celestialJudgement(absurd, 9, 22)
    expect(j.damageBonus).toBeLessThanOrEqual(0.35 + 0.25 + 1e-9)
    expect(j.damageReduction).toBeLessThanOrEqual(0.35 + 1e-9)
  })

  it('境界压制:未及本界该有的境界,守关者额外增伤;到了就没有', () => {
    const low = celestialJudgement({}, 0, 32)
    const high = celestialJudgement({}, 99, 32)
    expect(low.suppressed).toBe(true)
    expect(high.suppressed).toBe(false)
    expect(low.damageBonus).toBeGreaterThan(high.damageBonus)
  })

  it('锚点与玩家此刻的三维无关,只随层级单调递增', () => {
    const a = celestialAnchor(22)
    const b = celestialAnchor(32)
    expect(b.attack.m * 10 ** b.attack.e).toBeGreaterThan(a.attack.m * 10 ** a.attack.e)
  })

  it('判定真的落在敌人身上:同一 shape,带判定者更厚', () => {
    const ref = celestialAnchor(22)
    const plain = worldFoeSnap(CELESTIAL_WORLDS[0].foes[0], ref, 1, NO_JUDGEMENT)
    const judged = worldFoeSnap(CELESTIAL_WORLDS[0].foes[0], ref, 1, { thicken: 2, damageBonus: 0.3, damageReduction: 0.3, suppressed: false })
    const pv = (g: { m: number; e: number }) => g.m * 10 ** g.e
    expect(pv(judged.maxHp)).toBeGreaterThan(pv(plain.maxHp))
  })

  it('造敌一律走统一出口:celestialFoeCaliber 给出 ref 与判定', () => {
    const { ref, judgement } = celestialFoeCaliber(9, { critRate: 0.5, lifesteal: 0.5 }, 22)
    expect(ref.maxHp.m).toBeGreaterThan(0)
    expect(judgement.thicken).toBeGreaterThanOrEqual(1)
  })
})

describe('规则合并与规则纪元', () => {
  it('逐字段取更严:回合上限取下限,敌方乘区取乘积', () => {
    const m = mergeRules({ maxRounds: 40, enemyAtkMult: 1.2, healMult: 1 }, { maxRounds: 25, enemyAtkMult: 1.5, healMult: 0.5 })!
    expect(m.maxRounds).toBe(25)
    expect(m.enemyAtkMult).toBeCloseTo(1.8, 10)
    expect(m.healMult).toBeCloseTo(0.5, 10)
  })

  it('点号分段比较:19.0 < 19.5 < 20.0;补零不影响', () => {
    expect(rulesetBefore('19.0', '19.5')).toBe(true)
    expect(rulesetBefore('19.5', '20.0')).toBe(true)
    expect(rulesetBefore('25', '25.0')).toBe(false)
    expect(rulesetBefore('25.0', '25')).toBe(false)
  })

  it('旧纪道痕能列出其后的每一次规则变更;无纪元者不装作知道', () => {
    expect(rulesetChangesSince(undefined)).toEqual([])
    const since = rulesetChangesSince('0.5')
    expect(since.length).toBeGreaterThan(0)
    expect(isStaleRuleset('0.5')).toBe(true)
    expect(isStaleRuleset(RULESET_VERSION)).toBe(false)
  })
})

describe('终局数据自洽', () => {
  it('四道途齐备,各有规则与规则文案', () => {
    expect(DAO_PATHS.length).toBe(4)
    for (const d of DAO_PATHS) {
      expect(d.ruleText.length).toBeGreaterThan(0)
      expect(Object.keys(d.rules).length).toBeGreaterThan(0)
    }
  })

  it('四界齐备:各 3 层择路 × 2 条,且有界主与锚点', () => {
    expect(CELESTIAL_WORLDS.length).toBe(4)
    for (const w of CELESTIAL_WORLDS) {
      expect(w.routes.length).toBe(3)
      for (const layer of w.routes) expect(layer.length).toBe(2)
      expect(w.guardian.name.length).toBeGreaterThan(0)
      expect(w.anchorTier).toBeGreaterThan(0)
      expect(w.fights).toBeGreaterThanOrEqual(2)
    }
  })

  it('锚点随四界纵深单调递增(赤炎 < 万刃 < 无生 < 无相)', () => {
    const tiers = CELESTIAL_WORLDS.map((w) => w.anchorTier)
    for (let i = 1; i < tiers.length; i++) expect(tiers[i]).toBeGreaterThan(tiers[i - 1])
  })

  it('契约越苛道源越多:逆命契 > 无伤契 > 血契 > 孤剑契', () => {
    const byId = (id: string) => PACTS.find((p) => p.id === id)!.sourceMult
    expect(byId('ni')).toBeGreaterThan(byId('wushang'))
    expect(byId('wushang')).toBeGreaterThan(byId('xue'))
    expect(byId('xue')).toBeGreaterThan(byId('gu'))
  })

  it('变数都有可生效规则;同主题凑齐给判词', () => {
    for (const m of MUTATORS) expect(Object.keys(m.rules).length).toBeGreaterThan(0)
    expect(themeIdentity(['heal_down', 'shield_thin'])).toBe('生机断绝')
    expect(themeIdentity(['heal_down'])).toBeNull()
  })

  it('三门试炼各有明确难度设定', () => {
    expect(TRIALS.length).toBe(3)
    for (const t of TRIALS) {
      expect(t.fights).toBeGreaterThan(0)
      expect(t.escalation).toBeGreaterThan(1)
    }
    // 无回试炼:禁疗
    expect(TRIALS.find((t) => t.id === 'wuhui')!.rules.healMult).toBe(0)
  })
})

describe('远征结算', () => {
  beforeEach(() => freshStores())

  it('道途一生一诺:择过就不能再择', () => {
    char(9)
    const eg = useEndgame()
    expect(eg.chooseDao('sword')).toBe(true)
    expect(eg.daoPath).toBe('sword')
    expect(eg.chooseDao('fate')).toBe(false) // 已择,不再改
    expect(eg.daoPath).toBe('sword')
  })

  it('道源结算:基础 + 加成,乘契约倍数', () => {
    char(9)
    useEndgame().daoPath = 'fate'
    const base = expeditionReward('chiyan', null, 0, 99, 6)
    const withPact = expeditionReward('chiyan', 'ni', 0, 99, 6)
    expect(withPact).toBe(base * 4)
    const withBonus = expeditionReward('chiyan', null, 16, 99, 6)
    expect(withBonus).toBeGreaterThan(base)
  })

  it('杀伐道速战之赏:每场平均回合越短越多(至多 25%)', () => {
    // 六场:平均 10 回合/场 → 最高档;25 回合/场 → 无赏
    expect(slaughterSpeedBonus(60, 6)).toBe(0.25)
    expect(slaughterSpeedBonus(150, 6)).toBe(0)
    expect(slaughterSpeedBonus(120, 6)).toBe(0.08)
  })

  it('熔炉:资源够就熔出道源,不够则拒', () => {
    char(9)
    const res = useResources()
    const eg = useEndgame()
    res.ore = 100
    const before = eg.daoSource
    expect(meltIntoDaoSource('ore').ok).toBe(true)
    expect(eg.daoSource).toBeGreaterThan(before)
    res.dust = 0
    expect(meltIntoDaoSource('dust').ok).toBe(false)
  })

  it('入真仙才可踏天', () => {
    char(8)
    expect(useEndgame().endgameUnlocked).toBe(false)
    usePlayer().major = 9
    expect(useEndgame().endgameUnlocked).toBe(true)
  })

  it('远征可完整跑一趟(不死循环·输出合法报告)', () => {
    char(9)
    useEndgame().daoPath = 'fate'
    const out = runExpedition('chiyan', null, createRandom(7))
    expect(out).not.toBeNull()
    expect(out!.report.rows.length).toBeGreaterThan(0)
    expect(typeof out!.report.cleared).toBe('boolean')
  })
})

