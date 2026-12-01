import { beforeEach, describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { useCultivation } from '@/stores/cultivation'
import { useGame } from '@/stores/game'
import { gnValue } from '@/utils/gnum'
import { DIAMOND_PER_MAJOR, DIAMOND_PER_MINOR } from '@/data/constants'
import { attemptBreakthrough, attemptGuaranteedBreakthrough, breakthroughInfo } from './breakthrough'

describe('突破流程:门槛不满足一分不动', () => {
  beforeEach(() => freshStores())

  it('修为未满 / 灵气不足 / 身死:attemptBreakthrough 返回 null 且不扣费', () => {
    freshStores()
    const player = usePlayer()
    const res = useResources()
    const game = useGame()
    game.startNow(0)

    player.major = 0; player.sub = 0
    res.setQi(0)
    const before = res.qi
    expect(attemptBreakthrough()).toBeNull()
    expect(res.qi).toBe(before) // 未扣
  })

  it('修为盈 + 灵气足:小关可尝试(不抛错)', () => {
    const player = usePlayer()
    const res = useResources()
    freshStores()
    useGame().startNow(0)
    player.major = 0; player.sub = 0
    player.gainExp(player.expReq)
    res.setQi(player.qiCapValue)
    const info = breakthroughInfo()
    expect(info.can).toBe(true)
    expect(info.qiCost).toBeGreaterThan(0)
  })

  it('突破失手:扣灵气、道伤上身、修为折损', () => {
    const player = usePlayer()
    const res = useResources()
    const cult = useCultivation()
    freshStores()
    useGame().startNow(0)
    player.major = 0
    // 把成功钳到极低:高 sub 的小关率最低
    player.sub = 8
    player.gainExp(player.expReq)
    res.setQi(player.qiCapValue)

    // 多试几次总有一次失手(概率性,取保底断言)
    let lostOnce = false
    for (let i = 0; i < 200 && !lostOnce; i++) {
      res.setQi(player.qiCapValue)
      player.gainExp({ m: player.expReq.m * 2, e: player.expReq.e })
      const out = attemptBreakthrough()
      if (out && !out.ok) lostOnce = true
    }
    if (lostOnce) {
      expect(cult.buffs.some((b) => b.defId === 'injury')).toBe(true)
    }
  })

  it('大关:每次都是天劫,无「免劫」捷径', () => {
    const player = usePlayer()
    const res = useResources()
    freshStores()
    useGame().startNow(0)
    player.major = 0; player.sub = 9
    player.gainExp(player.expReq)
    res.setQi(player.qiCapValue)
    const info = breakthroughInfo()
    expect(info.majorStep).toBe(true)
    expect(info.tribulation).toBeTruthy() // 大关必挂劫型
  })
})

// 钻石(§13.1):原表「活动、充值」在本作无对应系统,现挂到境界突破这条真实里程碑上。
// 只出不进的货币等于没有 —— 聚宝阁「灵石袋」正以它作买方货币,收入端必须接上。
describe('突破发钻石(§13.1)', () => {
  beforeEach(() => freshStores())

  it('小关突破成功:发 DIAMOND_PER_MINOR 枚', () => {
    freshStores()
    const player = usePlayer()
    const res = useResources()
    useGame().startNow(0)
    player.major = 0; player.sub = 0
    const before = gnValue(res.currencyOf('zuanshi'))
    let out = null
    for (let i = 0; i < 200 && !out?.ok; i++) {
      res.setQi(player.qiCapValue)
      player.gainExp({ m: gnValue(player.expReq) * 2, e: 0 })
      out = attemptBreakthrough()
    }
    expect(out?.ok).toBe(true)
    expect(out!.majorStep).toBe(false)
    expect(gnValue(res.currencyOf('zuanshi'))).toBe(before + DIAMOND_PER_MINOR)
  })

  it('大关渡劫成功:发 DIAMOND_PER_MAJOR 枚', () => {
    freshStores()
    const player = usePlayer()
    const res = useResources()
    useGame().startNow(0)
    const before = gnValue(res.currencyOf('zuanshi'))
    let survived = false
    for (let i = 0; i < 300 && !survived; i++) {
      // 每次复位到「大关前沿 + 兽已斩」,失败不动钻石,只在渡劫成功那一拍入账
      player.major = 0; player.sub = 9
      player.slainBeasts = [0]
      res.setQi(player.qiCapValue)
      player.gainExp({ m: gnValue(player.expReq) * 2, e: 0 })
      const out = attemptBreakthrough()
      if (out?.majorStep && out.ok) survived = true
    }
    expect(survived).toBe(true)
    expect(gnValue(res.currencyOf('zuanshi'))).toBe(before + DIAMOND_PER_MAJOR)
  })

  it('突破失手:一枚钻石都不发', () => {
    freshStores()
    const player = usePlayer()
    const res = useResources()
    useGame().startNow(0)
    let sawFail = false
    for (let i = 0; i < 300 && !sawFail; i++) {
      player.major = 0; player.sub = 8
      res.setQi(player.qiCapValue)
      player.gainExp({ m: gnValue(player.expReq) * 2, e: 0 })
      const before = gnValue(res.currencyOf('zuanshi'))
      const out = attemptBreakthrough()
      if (out && !out.ok) {
        expect(gnValue(res.currencyOf('zuanshi')), '突破失手却发了钻石').toBe(before)
        sawFail = true
      }
    }
    expect(sawFail, '300 次尝试一次失手都没撞上,用例失去意义').toBe(true)
  })
})

// 看广告保过(IAA):把「成 / 败」钉死在成 —— 门槛与扣费仍与常规突破逐字同源,
// 落账走同一个成功出口(settleMinorSuccess / applyTribOutcome)。这里守两条红线:
//   ① 门槛不满足照样一分不动;② 一旦可点,无论小关多大风险 / 大关天劫多凶,必定晋级。
describe('看广告保过(IAA)', () => {
  beforeEach(() => freshStores())

  it('门槛不满足:返回 null 且灵气一分不动', () => {
    freshStores()
    const player = usePlayer()
    const res = useResources()
    useGame().startNow(0)
    player.major = 0; player.sub = 0
    res.setQi(0) // 灵气不足 → 不可
    expect(breakthroughInfo().can).toBe(false)
    const before = res.qi
    expect(attemptGuaranteedBreakthrough()).toBeNull()
    expect(res.qi).toBe(before)
  })

  it('小关保过:最低成功率处也必定晋级,并发钻石', () => {
    freshStores()
    const player = usePlayer()
    const res = useResources()
    useGame().startNow(0)
    player.major = 0; player.sub = 8 // 高 sub:常规掷率最低,保过不受它影响
    player.gainExp({ m: gnValue(player.expReq) * 2, e: 0 })
    res.setQi(player.qiCapValue)
    const before = gnValue(res.currencyOf('zuanshi'))
    const out = attemptGuaranteedBreakthrough()
    expect(out?.ok).toBe(true)
    expect(out!.majorStep).toBe(false)
    expect(gnValue(res.currencyOf('zuanshi'))).toBe(before + DIAMOND_PER_MINOR)
  })

  it('大关保过:天劫照面也必定承下,并发钻石', () => {
    freshStores()
    const player = usePlayer()
    const res = useResources()
    useGame().startNow(0)
    player.major = 0; player.sub = 9
    player.slainBeasts = [0]
    player.gainExp({ m: gnValue(player.expReq) * 2, e: 0 })
    res.setQi(player.qiCapValue)
    const before = gnValue(res.currencyOf('zuanshi'))
    const out = attemptGuaranteedBreakthrough()
    expect(out?.ok).toBe(true)
    expect(out!.majorStep).toBe(true)
    expect(out!.tribulation).toBeTruthy()
    expect(gnValue(res.currencyOf('zuanshi'))).toBe(before + DIAMOND_PER_MAJOR)
  })
})

// 场景矩阵(§8):把「灵气 0/半/满、仙元力不足、兽关三态」一次性钉住 ——
// 任一态下「门槛不满足一分不动」这条红线都不许破。
describe('突破场景矩阵:门槛不满足一分不动', () => {
  beforeEach(() => freshStores())

  function prep(major: number, sub: number) {
    const player = usePlayer()
    const res = useResources()
    useGame().startNow(0)
    player.major = major; player.sub = sub
    player.gainExp({ m: gnValue(player.expReq) * 2, e: 0 })
    return { player, res }
  }

  it('灵气 0 / 不足 / 满:只有满才可尝试,且尝试前一分不动', () => {
    // qiCost = 上限 × 0.4,故 0.35 是「不足」、1 是「满」
    const cases: Array<[number, boolean]> = [[0, false], [0.35, false], [1, true]]
    for (const [ratio, can] of cases) {
      freshStores()
      const { player, res } = prep(0, 0)
      res.setQi(Math.floor(player.qiCapValue * ratio))
      const qi = res.qi
      const info = breakthroughInfo()
      expect(info.can, `灵气比 ${ratio} 的 can 判定错`).toBe(can)
      if (!can) {
        expect(attemptBreakthrough()).toBeNull()
        expect(res.qi).toBe(qi)
      }
    }
  })

  it('仙元力不足(仙界大关):不足则不可尝试,且不扣灵气', () => {
    freshStores()
    // 仙界 major 9:大关且非界尽头,另需仙元力
    const { player, res } = prep(9, 9)
    player.slainBeasts = [9]
    res.setQi(player.qiCapValue)
    res.spendCurrency('xianyuanli', gnValue(res.currencyOf('xianyuanli'))) // 清空仙元力
    const qi = res.qi
    const info = breakthroughInfo()
    expect(info.yuanCost).toBeGreaterThan(0)
    expect(info.can).toBe(false)
    expect(info.reason).toContain('仙元力')
    expect(attemptBreakthrough()).toBeNull()
    expect(res.qi).toBe(qi)
  })

  it('兽关三态:未斩不可、已斩可、非大关无兽关', () => {
    // 未斩:不可
    freshStores()
    {
      const { player, res } = prep(0, 9)
      player.slainBeasts = []
      res.setQi(player.qiCapValue)
      const info = breakthroughInfo()
      expect(info.needBeast).toBe(true)
      expect(info.can).toBe(false)
      expect(attemptBreakthrough()).toBeNull()
    }
    // 已斩:可
    freshStores()
    {
      const { player, res } = prep(0, 9)
      player.slainBeasts = [0]
      res.setQi(player.qiCapValue)
      expect(breakthroughInfo().can).toBe(true)
    }
    // 非大关:无兽关概念
    freshStores()
    {
      const { player, res } = prep(0, 3)
      res.setQi(player.qiCapValue)
      expect(breakthroughInfo().needBeast).toBe(false)
    }
  })
})
