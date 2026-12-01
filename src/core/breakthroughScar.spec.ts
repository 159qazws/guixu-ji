import { beforeEach, describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { useGame } from '@/stores/game'
import { gnValue } from '@/utils/gnum'
import { BT_FAIL_EXP_LOSS, BT_MINOR_LOSS_FLOOR, BT_MINOR_LOSS_STEP, BT_SCAR_POOL_CAP, BT_SCAR_POOL_STEP } from '@/data/constants'
import { breakthroughMinorLossPct, breakthroughScarBonus } from './formulas'
import { buildTribulationPanel, tribulationEstimate, tribulationKind } from './tribulation'
import { tribulationRelief } from './linggenAffinity'
import { profileFromLegacy } from './linggenGen'
import { attemptBreakthrough, breakthroughInfo } from './breakthrough'
import { TITLES, isTitleUnlocked } from '@/data/titles'
import { ACHIEVEMENTS } from '@/data/achievements'
import { useMeta } from '@/stores/meta'

// 劫痕:大关渡劫连败的累积补偿。大关不掷率,故保底不挂在「率」上,
// 而是折进渡劫面板的气血池 —— 面板是预估与结算的唯一同源,挂这里不破 single-source。
// 这条用例守住:①纯函数线性+封顶;②真的进面板(池深与预估都涨);③真的接进流程
// (大关败+1、成清零);④坏档自愈。

describe('劫痕:纯函数', () => {
  it('随劫痕数线性增,每档 BT_SCAR_POOL_STEP', () => {
    expect(breakthroughScarBonus(0)).toBe(0)
    expect(breakthroughScarBonus(1)).toBeCloseTo(BT_SCAR_POOL_STEP, 6)
    expect(breakthroughScarBonus(3)).toBeCloseTo(BT_SCAR_POOL_STEP * 3, 6)
  })

  it('封顶不超 BT_SCAR_POOL_CAP', () => {
    expect(breakthroughScarBonus(99)).toBeCloseTo(BT_SCAR_POOL_CAP, 6)
    expect(breakthroughScarBonus(1_000_000)).toBeCloseTo(BT_SCAR_POOL_CAP, 6)
  })

  it('坏值夹到 0(负数/小数不产生负加成)', () => {
    expect(breakthroughScarBonus(-5)).toBe(0)
    expect(breakthroughScarBonus(2.9)).toBeCloseTo(BT_SCAR_POOL_STEP * 2, 6)
  })
})

describe('劫痕:真的进渡劫面板', () => {
  beforeEach(() => freshStores())

  function panelWith(scarPool: number) {
    const player = usePlayer()
    player.major = 5
    const kind = tribulationKind(5)
    const relief = tribulationRelief([], kind.id)
    return buildTribulationPanel(player.finalStats, relief, 5, scarPool)
  }

  it('劫痕把劫初气血池撑厚,且面板写明来路', () => {
    const base = panelWith(0)
    const boosted = panelWith(BT_SCAR_POOL_CAP)
    expect(boosted.pool).toBeGreaterThan(base.pool)
    expect(boosted.parts.some((p) => p.includes('劫痕'))).toBe(true)
    expect(base.parts.some((p) => p.includes('劫痕'))).toBe(false)
  })

  it('预估承劫率随劫痕上升(面板=结算唯一同源)', () => {
    const base = panelWith(0)
    const boosted = panelWith(BT_SCAR_POOL_CAP)
    expect(tribulationEstimate(boosted, 5)).toBeGreaterThanOrEqual(tribulationEstimate(base, 5))
  })
})

describe('劫痕:接进突破流程', () => {
  beforeEach(() => freshStores())

  // 高境界裸渡几乎必败(major≥2 裸渡预估 ≈ 0.02),便于撞见「大关失手」
  function majorReady(major = 5) {
    const player = usePlayer()
    const res = useResources()
    useGame().startNow(0)
    player.major = major; player.sub = 9
    player.slainBeasts = [major]
    player.btFailStreak = 0
    player.btMajorScar = 0
    player.gainExp({ m: gnValue(player.expReq) * 2, e: 0 })
    res.setQi(player.qiCapValue)
    res.wudao = 0
    return { player, res }
  }

  it('大关失手后劫痕++,且下次预估承劫率不降', () => {
    const { player, res } = majorReady()
    const before = breakthroughInfo().tribulation!.estimate
    let failed = false
    for (let i = 0; i < 200 && !failed; i++) {
      player.major = 5; player.sub = 9
      res.setQi(player.qiCapValue)
      res.wudao = 0
      player.gainExp({ m: gnValue(player.expReq) * 2, e: 0 })
      const prev = player.btMajorScar
      const out = attemptBreakthrough()
      if (out && !out.ok) {
        expect(player.btMajorScar).toBe(prev + 1)
        failed = true
      }
    }
    expect(failed, '200 次都没撞上大关失手,用例失去意义').toBe(true)
    expect(breakthroughInfo().tribulation!.estimate).toBeGreaterThanOrEqual(before)
  })

  it('大关成功后劫痕清零', () => {
    const { player, res } = majorReady(0) // 低境界大关预估 ≈ 0.98,便于撞见成功
    player.btMajorScar = 5 // 先垫高
    let ok = false
    for (let i = 0; i < 800 && !ok; i++) {
      player.major = 0; player.sub = 9
      res.setQi(player.qiCapValue)
      res.wudao = 0
      player.gainExp({ m: gnValue(player.expReq) * 2, e: 0 })
      const out = attemptBreakthrough()
      if (out?.ok) ok = true
    }
    expect(ok).toBe(true)
    expect(player.btMajorScar).toBe(0)
  })

  it('info.scar.bonus 与纯函数同源(面板预告=实际加项)', () => {
    const { player } = majorReady()
    player.btMajorScar = 3
    const info = breakthroughInfo()
    expect(info.scar.count).toBe(3)
    expect(info.scar.bonus).toBeCloseTo(breakthroughScarBonus(3), 6)
  })

  it('转世清空劫痕', () => {
    const { player } = majorReady()
    player.btMajorScar = 4
    player.rebirth(profileFromLegacy('wood'))
    expect(player.btMajorScar).toBe(0)
  })

  it('坏档自愈:负数/非数归零,超大值被钳住', () => {
    const { player } = majorReady()
    player.btMajorScar = -7 as number
    player.sanitize()
    expect(player.btMajorScar).toBe(0)
    player.btMajorScar = 1e9 as number
    player.sanitize()
    expect(player.btMajorScar).toBeLessThanOrEqual(99)
  })
})

// 小关「越败越耐受」:连败除了抬下次赢面,还逐档压低本次折损 ——
// 与大关劫痕同一骨架(累积 → 封顶 → 成功清零 → 面板可见)。
describe('小关越败越耐受:折损递减', () => {
  it('随连败递减,到 BT_MINOR_LOSS_FLOOR 封底', () => {
    expect(breakthroughMinorLossPct(0)).toBeCloseTo(BT_FAIL_EXP_LOSS, 6)
    expect(breakthroughMinorLossPct(1)).toBeCloseTo(BT_FAIL_EXP_LOSS - BT_MINOR_LOSS_STEP, 6)
    expect(breakthroughMinorLossPct(99)).toBeCloseTo(BT_MINOR_LOSS_FLOOR, 6)
    expect(breakthroughMinorLossPct(-3)).toBeCloseTo(BT_FAIL_EXP_LOSS, 6)
  })

  beforeEach(() => freshStores())

  it('面板预告的折损随连败变小(面板=结算唯一同源)', () => {
    const player = usePlayer()
    player.major = 0; player.sub = 0 // 小关
    player.btFailStreak = 0
    expect(breakthroughInfo().failure.expLossPct).toBeCloseTo(BT_FAIL_EXP_LOSS, 6)
    player.btFailStreak = 2
    expect(breakthroughInfo().failure.expLossPct).toBeCloseTo(breakthroughMinorLossPct(2), 6)
    // 大关不吃这条递减:仍是硬失败原值
    player.major = 5; player.sub = 9
    player.slainBeasts = [5]
    expect(breakthroughInfo().failure.expLossPct).toBeCloseTo(BT_FAIL_EXP_LOSS, 6)
  })

  it('连败读数随数上升且有封顶', () => {
    const player = usePlayer()
    player.major = 0; player.sub = 0
    player.btFailStreak = 2
    const s = breakthroughInfo().streak
    expect(s?.count).toBe(2)
    expect(s?.bonus).toBeGreaterThan(0)
  })
})

// 连击:小关/大关连续成功累加,任一次失败即断连(与连败保底一正一反)。
describe('破境连击', () => {
  beforeEach(() => freshStores())

  it('小关连赢累加,一次大关失手即断连', () => {
    const player = usePlayer()
    const res = useResources()
    useGame().startNow(0)
    player.major = 0; player.sub = 0
    player.btWinStreak = 0
    // 小关成率 ~0.95,连赢三次即可(败会把连击清零,故直接盯 btWinStreak)
    for (let i = 0; i < 2000 && player.btWinStreak < 3; i++) {
      player.sub = 0
      player.gainExp({ m: gnValue(player.expReq) * 2, e: 0 })
      res.setQi(player.qiCapValue)
      attemptBreakthrough()
    }
    expect(player.btWinStreak).toBe(3)
    // 一次大关失手(高境界裸渡几乎必败)→ 断连
    player.major = 5; player.sub = 9; player.slainBeasts = [5]
    player.btMajorScar = 0
    let failed = false
    for (let i = 0; i < 300 && !failed; i++) {
      player.major = 5; player.sub = 9
      res.setQi(player.qiCapValue)
      res.wudao = 0
      player.gainExp({ m: gnValue(player.expReq) * 2, e: 0 })
      const out = attemptBreakthrough()
      if (out && !out.ok) failed = true
    }
    expect(failed).toBe(true)
    expect(player.btWinStreak).toBe(0)
  })

  it('转世 / 坏档自愈都会收拾连击计数', () => {
    const player = usePlayer()
    player.btWinStreak = 4
    player.rebirth(profileFromLegacy('fire'))
    expect(player.btWinStreak).toBe(0)
    player.btWinStreak = -2 as number
    player.sanitize()
    expect(player.btWinStreak).toBe(0)
  })
})

// 破境里程碑:新增称号/成就必须真的可达(门槛不超游戏上限),且能从 ctx 解锁。
describe('破境里程碑数据可达', () => {
  it('新增境界称号门槛在可达范围内,且能解锁', () => {
    const ids = ['t_huashen', 't_lianxu', 't_heti', 't_dacheng', 't_jinxian']
    for (const id of ids) {
      const t = TITLES.find((x) => x.id === id)
      expect(t, id).toBeTruthy()
      expect(t!.req.major!).toBeLessThanOrEqual(11)
      expect(isTitleUnlocked(t!, { counters: {}, major: t!.req.major!, cleared: 0 })).toBe(true)
    }
  })

  it('新增破境成就挂在真有出处的计数上,目标可达', () => {
    for (const id of ['ch_bt_5', 'ch_bt_10']) {
      const a = ACHIEVEMENTS.find((x) => x.id === id)
      expect(a, id).toBeTruthy()
      expect(a!.counter).toBe('realms_advanced') // 大关成功时 track,有真实出处
      expect(a!.target).toBeLessThanOrEqual(11) // 全旅程最多 11 次大关
    }
  })
})

// 破境长线纪录(连渡/断连):生涯最高跨世只增不减,本世读数随转世清零;
// 展示侧走修行簿唯一出口(useMeta().view),与 player 读数同源。
describe('破境长线纪录:连渡 / 断连', () => {
  beforeEach(() => freshStores())

  function minorReady(res: ReturnType<typeof useResources>) {
    const player = usePlayer()
    player.sub = 0
    res.setQi(player.qiCapValue)
    player.gainExp({ m: gnValue(player.expReq) * 2, e: 0 })
    return player
  }

  it('小关连渡的同时刷新生涯最高连渡', () => {
    const player = usePlayer()
    const res = useResources()
    useGame().startNow(0)
    player.major = 0; player.sub = 0
    player.btWinStreak = 0; player.btBestWinStreak = 0
    for (let i = 0; i < 2000 && player.btWinStreak < 3; i++) {
      minorReady(res)
      attemptBreakthrough()
    }
    expect(player.btWinStreak).toBe(3)
    expect(player.btBestWinStreak).toBe(3)
  })

  it('失败续写生涯最长连败,且不改写最高连渡(只增不减)', () => {
    const player = usePlayer()
    const res = useResources()
    useGame().startNow(0)
    // 先立一段连渡纪录
    player.major = 0; player.sub = 0
    player.btWinStreak = 0; player.btBestWinStreak = 0
    for (let i = 0; i < 2000 && player.btWinStreak < 2; i++) {
      minorReady(res)
      attemptBreakthrough()
    }
    const bestWin = player.btBestWinStreak
    expect(bestWin).toBe(2)
    // 大关失手若干次 → 最长连败随之抬高,而最高连渡纹丝不动
    player.major = 5; player.sub = 9; player.slainBeasts = [5]
    let fails = 0
    for (let i = 0; i < 400 && fails < 2; i++) {
      player.major = 5; player.sub = 9
      res.setQi(player.qiCapValue); res.wudao = 0
      player.gainExp({ m: gnValue(player.expReq) * 2, e: 0 })
      const out = attemptBreakthrough()
      if (out && !out.ok) fails++
    }
    expect(fails).toBe(2)
    expect(player.btBestFailStreak).toBeGreaterThanOrEqual(2)
    expect(player.btBestWinStreak).toBe(bestWin)
  })

  it('转世后本世读数清零,生涯纪录保留', () => {
    const player = usePlayer()
    player.btWinStreak = 5; player.btBestWinStreak = 7
    player.btFailStreak = 3; player.btBestFailStreak = 4
    player.rebirth(profileFromLegacy('wood'))
    expect(player.btWinStreak).toBe(0)
    expect(player.btFailStreak).toBe(0)
    expect(player.btBestWinStreak).toBe(7) // 跨世刻痕不清
    expect(player.btBestFailStreak).toBe(4)
  })

  it('坏档自愈:纪录不低于本世当前值,负数归零', () => {
    const player = usePlayer()
    player.btWinStreak = 6
    player.btBestWinStreak = -9 as number // 今高于昔 → 抬到本世当前值
    player.sanitize()
    expect(player.btBestWinStreak).toBe(6)
  })

  it('修行簿视图(useMeta)读到同一份纪录读数(展示与玩家同源)', () => {
    const player = usePlayer()
    const meta = useMeta()
    player.btWinStreak = 2; player.btBestWinStreak = 8
    player.btFailStreak = 1; player.btBestFailStreak = 5
    player.tribEpitaph = '险渡·天劫'
    expect(meta.view.records).toEqual({ curWin: 2, bestWin: 8, curFail: 1, bestFail: 5, epitaph: '险渡·天劫' })
  })
})

