import { beforeEach, describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { useGame } from '@/stores/game'
import { useAdventure } from '@/stores/adventure'
import { TITLES, bestTitleId, isTitleUnlocked, titleDef, titleReqText, unlockedTitles } from '@/data/titles'
import { MAINLINE_REGIONS } from '@/data/regions'
import { gnValue } from '@/utils/gnum'

describe('称号扩展维度', () => {
  const base = { counters: {}, major: 0, cleared: 0 }

  it('新维度真的生效:道源 / 灵脉 / 门人 / 器魂 / 秘境 各自可解锁', () => {
    expect(unlockedTitles({ ...base, daoSource: 300 }).some((t) => t.id === 't_daoyuan')).toBe(true)
    expect(unlockedTitles({ ...base, veinPoints: 50 }).some((t) => t.id === 't_shoumo')).toBe(true)
    expect(unlockedTitles({ ...base, disciples: 4 }).some((t) => t.id === 't_danzong')).toBe(true)
    expect(unlockedTitles({ ...base, souls: 3 }).some((t) => t.id === 't_lianshi')).toBe(true)
    expect(unlockedTitles({ ...base, secretClears: 5 }).some((t) => t.id === 't_lidu')).toBe(true)
    expect(unlockedTitles({ ...base, landmarkRegions: 21 }).some((t) => t.id === 't_landmark_all')).toBe(true)
  })

  it('维度未提供时按 0 处理,不会误判为已解锁', () => {
    expect(unlockedTitles(base).length).toBe(0)
    expect(unlockedTitles({ ...base, daoSource: 299 }).some((t) => t.id === 't_daoyuan')).toBe(false)
    expect(unlockedTitles({ ...base, landmarkRegions: 20 }).some((t) => t.id === 't_landmark_all')).toBe(false)
  })

  it('称号总数已扩充,且每档都有条目', () => {
    expect(TITLES.length).toBeGreaterThanOrEqual(30)
    for (const g of [1, 2, 3, 4]) {
      expect(TITLES.filter((t) => t.grade === g).length).toBeGreaterThanOrEqual(3)
    }
  })

  it('推荐佩戴:优先更高档位', () => {
    // 同时解锁一档与四档 → 应推四档
    const ctx = { ...base, counters: { battleWins: 1, reincarnations: 1 } }
    const id = bestTitleId(ctx)
    expect(titleDef(id)!.grade).toBe(4)
  })

  it('进度文案覆盖新维度', () => {
    const t = titleDef('t_daoyuan')!
    const txt = titleReqText(t, { ...base, daoSource: 120 })
    expect(txt).toContain('120')
    expect(txt).toContain('300')
    const lm = titleDef('t_landmark_all')!
    expect(titleReqText(lm, { ...base, landmarkRegions: 20 })).toBe('地脉全录 20/21')
  })

  it('地脉全录称号无属性词条,只作身份', () => {
    expect(titleDef('t_landmark_all')!.mods).toEqual({})
  })
})

describe('称号系统', () => {
  beforeEach(() => freshStores())

  it('未达标不解锁,达标即解锁(计数/通关/境界三种条件)', () => {
    expect(isTitleUnlocked(titleDef('t_newcomer')!, { counters: {}, major: 0, cleared: 0 })).toBe(false)
    expect(isTitleUnlocked(titleDef('t_newcomer')!, { counters: { battleWins: 1 }, major: 0, cleared: 0 })).toBe(true)
    expect(isTitleUnlocked(titleDef('t_voyager')!, { counters: {}, major: 0, cleared: 3 })).toBe(true)
    expect(isTitleUnlocked(titleDef('t_adept')!, { counters: {}, major: 8, cleared: 0 })).toBe(true)
    // 空 req 永不解锁
    expect(isTitleUnlocked({ id: 'x', name: '', desc: '', mods: {}, req: {}, grade: 1 }, { counters: { battleWins: 9 }, major: 9, cleared: 9 })).toBe(false)
  })

  it('bestTitleId 取已解锁里品阶最高的(表序即品阶)', () => {
    const ctx = { counters: { battleWins: 5, bossKills: 2 }, major: 0, cleared: 4 }
    const list = unlockedTitles(ctx)
    expect(list.length).toBeGreaterThanOrEqual(3) // newcomer/beastslayer/voyager
    expect(bestTitleId(ctx)).toBe(list[list.length - 1].id)
  })

  it('佩戴只能选已解锁;卸下后不进面板', () => {
    const player = usePlayer()
    useGame().track('battleWins', 3) // 解锁初出茅庐(攻 +2%)
    expect(player.setTitle('t_adept')).toBe(false) // 未解锁
    expect(player.setTitle('t_newcomer')).toBe(true)
    expect(player.activeTitle?.id).toBe('t_newcomer')
    player.setTitle('')
    expect(player.activeTitle).toBeUndefined()
  })

  it('已佩戴称号的属性进入唯一面板真值,卸下即回退', () => {
    const player = usePlayer()
    useGame().track('battleWins', 3)
    const before = gnValue(player.finalStats.attack)
    player.setTitle('t_newcomer') // attackPct +0.02
    const after = gnValue(player.finalStats.attack)
    expect(after).toBeGreaterThan(before)
    player.setTitle('')
    expect(gnValue(player.finalStats.attack)).toBeCloseTo(before, 6)
  })

  it('autoEquipTitle:无佩戴时自动戴上最高品阶;已佩戴则不抢', () => {
    const player = usePlayer()
    useGame().track('bossKills', 1) // 斩妖客
    useAdventure().cleared.push('a', 'b', 'c') // 踏山河(更高)
    player.autoEquipTitle()
    expect(player.activeTitle?.id).toBe('t_voyager') // 表序里最高的已解锁
    player.setTitle('t_beastslayer') // 手动戴较低的
    player.autoEquipTitle()
    expect(player.activeTitle?.id).toBe('t_beastslayer') // 已佩戴不自动改
  })

  it('地脉全录只数主线 21 处:支线不计,满 21 才可佩戴', () => {
    const adv = useAdventure()
    const player = usePlayer()
    adv.cleared = ['r_side_frost']
    expect(player.titleCtx.landmarkRegions).toBe(0)
    expect(player.setTitle('t_landmark_all')).toBe(false)

    adv.cleared = MAINLINE_REGIONS.slice(0, 20).map((r) => r.id)
    expect(player.titleCtx.landmarkRegions).toBe(20)
    expect(player.setTitle('t_landmark_all')).toBe(false)

    adv.cleared = MAINLINE_REGIONS.map((r) => r.id)
    expect(player.titleCtx.landmarkRegions).toBe(21)
    expect(player.setTitle('t_landmark_all')).toBe(true)
    expect(player.activeTitle?.name).toBe('地脉全录')
  })
})
