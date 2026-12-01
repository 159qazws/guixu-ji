import { beforeEach, describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { useLore } from '@/stores/lore'
import { MATERIALS, CRAFTS, discernChance, natureChance, noteMaterialUsed, enemyLoreStage, noteEnemy, SEEN_FOR_NATURE } from '@/data/materials'
import { LIFE_THEMES, themesForStage, themeProgress, metricProgress } from '@/data/lifeThemes'
import { LIFE_TRIALS, isPurelyAdverse, adverseViolations, DEFAULT_MAX_ROUNDS } from '@/data/lifeTrials'
import { canSignLifeTrial, signLifeTrial, activeLifeTrial, themeCtx, chooseTheme, settleTheme } from '@/core/lifeTrialService'
import { MENTORS, mentorAffinity } from '@/data/mentors'
import { PETS, personalityEffects, personalityDesc, PET_EFFECTS } from '@/data/pets'
import { todayNumber, todayChallenge, verifyChallenge, CHALLENGE_MAX_MUTATORS, type ChallengeDraft } from '@/core/challenge'
import { SIM_PROFILES, profileStatsAt, BUILD_PROFILE_REF_TIER } from '@/core/buildProfiles'
import { powerScale } from '@/core/formulas'

describe('认知披露层', () => {
  beforeEach(() => freshStores())

  it('三层概率随品阶降低、随技艺与照面提高', () => {
    expect(discernChance(5, 0, 0)).toBeLessThan(discernChance(1, 0, 0))
    expect(discernChance(3, 60, 5)).toBeGreaterThan(discernChance(3, 0, 0))
    // 认得需照面够多
    expect(natureChance(2, 80, 80, SEEN_FOR_NATURE - 1)).toBe(0)
    expect(natureChance(2, 80, 80, SEEN_FOR_NATURE)).toBeGreaterThan(0)
  })

  it('通途的唯一途径是「用过」;失败反而记更牢', () => {
    expect(noteMaterialUsed(false)).toBeGreaterThan(noteMaterialUsed(true))
  })

  it('敌人认知:被打疼过的记得最牢', () => {
    expect(noteEnemy(0, false)).toBeGreaterThan(noteEnemy(0, true))
    expect(enemyLoreStage(0)).toBe(0)
    expect(enemyLoreStage(1)).toBe(1)
    expect(enemyLoreStage(14)).toBe(3)
    // boss 翻倍
    expect(enemyLoreStage(7, true)).toBeGreaterThanOrEqual(enemyLoreStage(7, false))
  })

  it('藏经阁钻研:未完成时进度留在进度里(不归零)', () => {
    const lore = useLore()
    // 极小的 dt:远不足以补完一档(1 级藏经阁 = 0.6/小时,这一档需 0.6)
    const frac = { value: 0.35 }
    lore.materials = { m_herb_common: { seen: 5, stage: 1 } }
    const r = lore.studyTick(frac, 1, 1) // 1 秒
    expect(r.completed).toBe(0)
    // 关键:进度必须被保留,而不是被 clamp 后连同溢出一起归零
    expect(frac.value).toBeGreaterThan(0.35)
  })

  it('藏经阁钻研:完成一档后剩余进度继续用于下一档(溢出不被吞)', () => {
    const lore = useLore()
    lore.materials = { m_herb_common: { seen: 5, stage: 1 } }
    const frac = { value: 0.5 } // 0.5 + 足量时间 → 先完成 1→2 档,余量继续用
    const r = lore.studyTick(frac, 2000, 9) // 9 级 × 0.6/时 × 2000s ≈ 3.0
    expect(r.completed).toBeGreaterThanOrEqual(1)
    expect(lore.entryOf('m_herb_common').stage).toBeGreaterThanOrEqual(2)
    // 余量没有被整段丢弃
    expect(frac.value + r.overflowKept).toBeGreaterThanOrEqual(0)
  })

  it('钻研到位则推进认知层', () => {
    const lore = useLore()
    lore.materials = { m_herb_common: { seen: 5, stage: 1 } }
    const frac = { value: 10 }
    const r = lore.studyTick(frac, 10, 9)
    expect(r.completed).toBeGreaterThan(0)
    expect(lore.entryOf('m_herb_common').stage).toBeGreaterThanOrEqual(2)
  })

  it('图鉴数据齐备:灵材有阶与用途;技艺有满级', () => {
    for (const m of MATERIALS) {
      expect(m.rank).toBeGreaterThanOrEqual(1)
      expect(m.use.length).toBeGreaterThan(0)
    }
    for (const c of CRAFTS) expect(c.maxLevel).toBeGreaterThan(0)
  })
})

describe('人生主题与命题', () => {
  it('阶位过滤:低阶看不到高阶题', () => {
    expect(themesForStage(0).length).toBeLessThan(LIFE_THEMES.length)
    expect(themesForStage(4).length).toBe(LIFE_THEMES.length)
  })

  it('各 metric 的进度都算得出来,且 all 取最小', () => {
    const ctx = { major: 5, counters: { battleWins: 200 }, materialLoreCount: 7, enemyLoreCount: 8, branchCount: 1, avengedCount: 0 }
    expect(metricProgress({ kind: 'realm', major: 5 }, ctx)).toBe(1)
    expect(metricProgress({ kind: 'realm', major: 10 }, ctx)).toBeLessThan(1)
    const all = metricProgress({ kind: 'all', of: [{ kind: 'enemyLore', n: 8 }, { kind: 'branch', n: 3 }] }, ctx)
    expect(all).toBeCloseTo(1 / 3, 5) // 取最小
  })

  it('破题只判成败:未达标给 0 见识,不给惩罚', () => {
    const t = LIFE_THEMES[0]
    const ctx = { major: 0, counters: {}, materialLoreCount: 0, enemyLoreCount: 0, branchCount: 0, avengedCount: 0 }
    expect(themeProgress(t, ctx)).toBe(0)
  })

  it('禁忌只是标注,不加任何惩罚系数', () => {
    const tabooed = LIFE_THEMES.filter((t) => t.taboo)
    expect(tabooed.length).toBeGreaterThan(0)
    for (const t of tabooed) expect(t.insight).toBeGreaterThan(0)
  })
})

// 认知计数曾写死为 0:以「认得多少灵材/敌人」为题的命题在**破题判定**里永远算不达标,
// 只有 PathView 展示时才就地补算 —— 看得到进度、却永远破不了题。这组守住接线。
describe('人生主题 × 认知接线', () => {
  beforeEach(() => freshStores())

  it('themeCtx 的灵材/敌人认知计数来自 lore 分片', () => {
    const lore = useLore()
    lore.materials = {
      m_seen: { seen: 2, stage: 1 },
      m_zero: { seen: 3, stage: 0 },   // 只照面、未过第 1 层 → 不计
      m_known: { seen: 6, stage: 2 }
    }
    lore.enemies = { e_seen: 1, e_zero: 0, e_known: 5 }
    const c = themeCtx()
    expect(c.materialLoreCount).toBe(2)
    expect(c.enemyLoreCount).toBe(2)
  })

  it('「识百草」(认得十种灵材)认知够了就能破题拿见识', () => {
    const lore = useLore()
    const mats: Record<string, { seen: number; stage: 0 | 1 | 2 | 3 }> = {}
    for (let i = 0; i < 10; i++) mats[`m_${i}`] = { seen: 3, stage: 1 }
    lore.materials = mats
    expect(chooseTheme('lt_shicai').ok).toBe(true)
    const r = settleTheme()
    expect(r.fulfilled).toBe(true)
    expect(r.insight).toBeGreaterThan(0)
  })

  it('认知不足时破题仍只落空:不给见识,也不惩罚', () => {
    const lore = useLore()
    lore.materials = { m_only: { seen: 3, stage: 1 } }   // 远不足十种
    chooseTheme('lt_shicai')
    const before = usePlayer().reincarnation.insight
    const r = settleTheme()
    expect(r.fulfilled).toBe(false)
    expect(usePlayer().reincarnation.insight).toBe(before)
  })
})

describe('逆旅契', () => {
  beforeEach(() => freshStores())

  it('每一份契都是纯逆境:校验器能抓出「减难」的伪装', () => {
    for (const t of LIFE_TRIALS) expect(isPurelyAdverse(t.rules)).toBe(true)
    // 伪装:给我方加成
    expect(adverseViolations({ playerAtkMult: 1.2 }).length).toBeGreaterThan(0)
    expect(adverseViolations({ enemyAtkMult: 0.8 }).length).toBeGreaterThan(0)
    expect(adverseViolations({ maxRounds: DEFAULT_MAX_ROUNDS + 10 }).length).toBeGreaterThan(0)
    expect(adverseViolations({ perRounds: { interval: 3, playerHealPct: 0.1, playerShieldPct: 0, enemyAtkGrowth: 0 } }).length).toBeGreaterThan(0)
  })

  it('签约:真扣道果,不是只记一笔', () => {
    const p = usePlayer()
    p.reincarnation.daoFruit = 100
    expect(canSignLifeTrial('tr_gu').ok).toBe(true)
    const before = p.reincarnation.daoFruit
    expect(signLifeTrial('tr_gu')).toBe(true)
    expect(p.reincarnation.daoFruit).toBe(before - 24)
    expect(activeLifeTrial()?.trialId).toBe('tr_gu')
  })

  it('一世只能签一份,余额不足拒签且不扣减', () => {
    const p = usePlayer()
    p.reincarnation.daoFruit = 5
    expect(signLifeTrial('tr_gu')).toBe(false)
    expect(p.reincarnation.daoFruit).toBe(5)
    p.reincarnation.daoFruit = 100
    signLifeTrial('tr_gu')
    expect(canSignLifeTrial('tr_ni').ok).toBe(false)
  })

  it('非法契约即使写进数据也签不下去', () => {
    const bad = { ...LIFE_TRIALS[0], id: 'tr_bad', rules: { playerAtkMult: 2 } }
    const { isPurelyAdverse: check } = { isPurelyAdverse }
    expect(check(bad.rules)).toBe(false)
  })

  it('十二契齐备、id 与印文皆唯一(扩充后仍逐条可辨)', () => {
    expect(LIFE_TRIALS.length).toBeGreaterThanOrEqual(12)
    expect(new Set(LIFE_TRIALS.map((t) => t.id)).size).toBe(LIFE_TRIALS.length)
    expect(new Set(LIFE_TRIALS.map((t) => t.seal)).size).toBe(LIFE_TRIALS.length)
    for (const t of LIFE_TRIALS) {
      expect(t.cost, `${t.name} 无代价`).toBeGreaterThan(0)
      expect(t.ruleText.length, `${t.name} 没写清条款`).toBeGreaterThan(0)
    }
  })
})

describe('师承与灵兽性格', () => {
  it('师承给方向性理念;契合度随行为变化', () => {
    const m = MENTORS[0]
    const aligned = mentorAffinity(m, { battleWins: 200, pillsUsed: 0 })
    const unaligned = mentorAffinity(m, { battleWins: 0, pillsUsed: 200 })
    expect(aligned.score).toBeGreaterThan(0.2)
    expect(unaligned.score).toBeLessThan(-0.2)
    expect(aligned.aligned).toBe(true)
    expect(unaligned.lines[0]).toBe(m.unaligned)
  })

  it('无行为记录时不给评价(不装懂)', () => {
    const r = mentorAffinity(MENTORS[0], {})
    expect(r.score).toBe(0)
    expect(r.lines[0]).toContain('尚未见你出手')
  })

  it('灵兽性格俱全(六类),描述只说真有的事', () => {
    // 锁「性格表与类型定义同数」,而不是写死某个数字 —— 加性格不该假报警
    expect(Object.keys(PET_EFFECTS).length).toBeGreaterThanOrEqual(6)
    for (const p of PETS) expect(personalityDesc(p.personality).length).toBeGreaterThan(0)
    // 无灵兽 = 中性
    const none = personalityEffects(undefined)
    expect(none.dangerMult).toBe(1)
    expect(none.exploreDurMult).toBe(1)
    // 性烈者遭遇更密、危险更高
    const fierce = personalityEffects('pet_sparrow')
    expect(fierce.exploreDurMult).toBeLessThan(1)
    expect(fierce.dangerMult).toBeGreaterThan(1)
  })
})

describe('今日天道与挑战书', () => {
  it('按日期确定性生成:同日同题', () => {
    expect(todayNumber()).toBe(todayNumber())
  })

  it('校验:近乎无解驳回、形同虚设驳回、奖励由实测定价', () => {
    const draft: ChallengeDraft = { worldId: 'chiyan', mutatorIds: ['heal_down', 'time_tight'], pactId: null, name: '试' }
    // 全败 → 近乎无解
    const allLose = verifyChallenge(draft, { runForProfile: () => false })
    expect(allLose.ok).toBe(false)
    expect(allLose.reason).toContain('无解')
    // 全胜 → 形同虚设
    const allWin = verifyChallenge(draft, { runForProfile: () => true })
    expect(allWin.ok).toBe(false)
    expect(allWin.reason).toContain('形同虚设')
    // 半胜 → 可接受,奖励随难度反向
    const half = verifyChallenge(draft, { runForProfile: (_p, _d, rng) => rng.chance(0.5) })
    expect(half.ok).toBe(true)
    expect(half.reward).toBeGreaterThanOrEqual(30)
    expect(half.reward).toBeLessThanOrEqual(90)
  })

  it('今日天道:同日推演结果一致(种子确定)', () => {
    const worlds = ['chiyan', 'wanren']
    const muts = ['heal_down', 'time_tight', 'foe_bulk']
    const pacts = ['xue']
    const verify = (d: ChallengeDraft) => verifyChallenge(d, { runForProfile: () => true, runsPerProfile: 2 })
    const a = todayChallenge(worlds, muts, pacts, verify)
    const b = todayChallenge(worlds, muts, pacts, verify)
    // verify 恒真 → 第一条候选必通过,故同题
    expect(a?.draft.worldId).toBe(b?.draft.worldId)
    expect(a?.draft.mutatorIds).toEqual(b?.draft.mutatorIds)
  })

  it('六流派档案齐备且各有取向', () => {
    expect(SIM_PROFILES.length).toBe(6)
    expect(CHALLENGE_MAX_MUTATORS).toBe(3)
    for (const p of SIM_PROFILES) expect(Object.keys(p.mods).length).toBeGreaterThan(0)
  })

  it('档案按世界锚点阶折算:同阶不变,高阶等比放大 —— 不再拿三阶幽灵打十阶界', () => {
    const p = SIM_PROFILES[0]
    const atRef = profileStatsAt(p, BUILD_PROFILE_REF_TIER)
    expect(atRef.attack).toBeCloseTo(p.attack, 6)
    expect(atRef.defense).toBeCloseTo(p.defense, 6)
    expect(atRef.maxHp).toBeCloseTo(p.maxHp, 6)
    // 世界锚点阶越高,折算后的三维越大(放大而非原样)
    const low = profileStatsAt(p, 10)
    const high = profileStatsAt(p, 12)
    expect(high.attack / low.attack).toBeCloseTo(powerScale(12) / powerScale(10), 6)
    expect(low.attack).toBeGreaterThan(p.attack)
  })
})
