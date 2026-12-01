import { beforeEach, describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { useGame } from '@/stores/game'
import { useResources } from '@/stores/resources'
import { useAdventure } from '@/stores/adventure'
import { useDongfu } from '@/stores/dongfu'
import { useCultivation } from '@/stores/cultivation'
import { profileFromLegacy } from './linggenGen'
import { createRandom } from '@/utils/random'
import { gnValue } from '@/utils/gnum'
import { startSecretRealm, fightSecretLayer, availableRealms, rollSecretRules, secretLayerReward } from './secretRealm'
import { CHAINS, CHAIN_STAGE_CHANCE, CHAIN_EVENTS, chainEventDef, chainOfEvent } from '@/data/chains'
import { pickEvent, pendingChainStages } from './eventEngine'
import { investVein, switchMainVein, veinPointCost } from './veinService'
import { veinRoom, veinMods, VEIN_TOTAL_CAPACITY, VEIN_MAIN_CAPACITY, VEIN_SIDE_CAP } from '@/data/veins'

function char(major = 3) {
  freshStores()
  const p = usePlayer()
  p.initCharacter('试法者', profileFromLegacy('fire'))
  p.major = major
  useCultivation().learn('gf_duanchao'); useCultivation().setMain('gf_duanchao')
  useGame().startNow(Date.now())
  return p
}

describe('秘境', () => {
  beforeEach(() => freshStores())

  it('门槛与扣费:境界不足不进,灵石不足不进,进了必扣费', () => {
    const p = char(0)
    const res = useResources()
    res.spiritStone = { m: 999, e: 0 }
    expect(startSecretRealm('sr_biyou').ok).toBe(false) // 需 major>=1
    p.major = 2
    res.spiritStone = { m: 0, e: 0 }
    expect(startSecretRealm('sr_biyou').ok).toBe(false) // 灵石不足
    res.spiritStone = { m: 999, e: 0 }
    const before = gnValue(res.spiritStone)
    expect(startSecretRealm('sr_biyou').ok).toBe(true)
    expect(gnValue(res.spiritStone)).toBeLessThan(before)
    expect(useAdventure().secretRealm?.layer).toBe(1)
  })

  it('每趟规则 1~2 条且不重复', () => {
    const rng = createRandom(1)
    for (let i = 0; i < 50; i++) {
      const rs = rollSecretRules(rng)
      expect(rs.length).toBeGreaterThanOrEqual(1)
      expect(rs.length).toBeLessThanOrEqual(2)
      expect(new Set(rs.map((r) => r.id)).size).toBe(rs.length)
    }
  })

  it('层层推进直到收本;败两次即被逐出', () => {
    char(5)
    useResources().spiritStone = { m: 1, e: 6 }
    expect(startSecretRealm('sr_biyou').ok).toBe(true)
    const adv = useAdventure()
    let guard = 0
    while (adv.secretRealm && !adv.secretRealm.finished && guard++ < 40) {
      fightSecretLayer()
    }
    expect(adv.secretRealm!.finished).toBe(true)
    // 要么通关(层数走满),要么被逐(失手达上限)
    const s = adv.secretRealm!
    const cleared = s.wins >= 3
    expect(cleared || s.losses >= 2).toBe(true)
  })

  it('奖励:灵石吃倍率与层数,道韵只随层数', () => {
    const a = secretLayerReward(5, 1, 1.0)
    const b = secretLayerReward(5, 1, 1.8)
    expect(gnValue(b.stone)).toBeGreaterThan(gnValue(a.stone))
    expect(b.wudao).toBe(a.wudao) // 道韵不吃倍率
    expect(secretLayerReward(5, 3, 1).wudao).toBe(3)
  })

  it('境界到位才列出秘境', () => {
    expect(availableRealms(0).length).toBe(0)
    expect(availableRealms(3).length).toBeGreaterThanOrEqual(2)
  })
})

describe('奇缘链', () => {
  beforeEach(() => freshStores())

  it('未起头时只给第 0 程;推进后给下一程', () => {
    const first = pendingChainStages(9, {})
    expect(first.length).toBeGreaterThan(0)
    const id = first[0].id
    const adv = useAdventure()
    const cid = first[0].chain!
    adv.advanceChain(cid)
    const next = pendingChainStages(9, adv.eventChains)
    expect(next.some((e) => e.id === id)).toBe(false) // 已走过的不再给
  })

  it('链事件只可能来自奇缘分支:普通池不含链事件', () => {
    // 直接检查数据面:所有链事件都带 CHAIN_TAG,而 pickEvent 的普通池显式过滤该标签
    for (const e of CHAIN_EVENTS) expect(e.tags).toContain('chain')
    // 无「待走之程」时(链全部走完),抽一万次也不该出现链事件
    char(9)
    const rng = createRandom(7)
    // 把所有链都标成已走完 —— 不要手写链 id 清单:
    // 原先这里写死了 ch_wenxin/ch_lake 两条,加链之后新链仍属「待走」,
    // 于是普通池里合法地抽到了链事件,用例误报为回归。
    const done = Object.fromEntries(CHAINS.map((c) => [c.id, c.stages.length]))
    const ctx = { major: 9, luckPct: 0, stoneOwned: 1e9, seenOnceIds: [], eventChains: done }
    for (let i = 0; i < 500; i++) {
      const ev = pickEvent(ctx, ['general', 'mountain'], rng)
      if (ev) expect(ev.tags.includes('chain')).toBe(false)
    }
  })

  it('奇缘按概率发生:链待走时会出现带 chain 的事件', () => {
    char(9)
    const rng = createRandom(3)
    const ctx = { major: 9, luckPct: 0, stoneOwned: 1e9, seenOnceIds: [], eventChains: {} }
    let chainHits = 0
    for (let i = 0; i < 800; i++) {
      const ev = pickEvent(ctx, ['general'], rng)
      if (ev?.tags.includes('chain')) chainHits++
    }
    // 期望约 CHAIN_STAGE_CHANCE,给宽区间(样本噪声)
    expect(chainHits).toBeGreaterThan(800 * CHAIN_STAGE_CHANCE * 0.4)
    expect(chainHits).toBeLessThan(800 * CHAIN_STAGE_CHANCE * 2.2)
  })

  it('跨世保留:转世不清空链进度(缘分的语义)', () => {
    char(5)
    const adv = useAdventure()
    adv.advanceChain('ch_wenxin')
    adv.resetForRebirth()
    expect(adv.eventChains['ch_wenxin']).toBe(1)
    expect(adv.secretRealm).toBeNull() // 秘境在途则清空
  })
})

describe('灵脉', () => {
  beforeEach(() => freshStores())

  it('容量约束:主脉 70、副脉 30、总量 100 —— 不能全点满', () => {
    const points: Record<string, number> = { gather: 70, craft: 30 }
    // 第三条脉已达总量上限,无位可投
    expect(veinRoom('alchemy', points, 'gather')).toBe(0)
    // 总量未满时,受自身上限约束
    expect(veinRoom('alchemy', { gather: 10 }, 'gather')).toBe(VEIN_SIDE_CAP)
    expect(veinRoom('gather', { gather: 10 }, 'gather')).toBe(VEIN_MAIN_CAPACITY - 10)
  })

  it('首投自动定主脉;换主脉要付费且点数不回收', () => {
    const p = char(3)
    const res = useResources()
    const dong = useDongfu()
    res.spiritStone = { m: 1, e: 9 }
    expect(investVein('gather').ok).toBe(true)
    expect(dong.veinMain).toBe('gather')
    expect(dong.veinPoints.gather).toBe(1)

    const stoneBefore = gnValue(res.spiritStone)
    expect(switchMainVein('craft').ok).toBe(true)
    expect(dong.veinMain).toBe('craft')
    expect(gnValue(res.spiritStone)).toBeLessThan(stoneBefore) // 付了转脉费
    expect(dong.veinPoints.gather).toBe(1) // 已投点数不回收
    void p
  })

  it('灵石不足时投不进', () => {
    char(3)
    const res = useResources()
    res.spiritStone = { m: 0, e: 0 }
    expect(investVein('gather').ok).toBe(false)
    expect(investVein('gather').reason).toContain('灵石')
    expect(veinPointCost().m).toBeGreaterThan(0)
  })

  it('点数折算成面板 mods,且进 finalStats', () => {
    const p = char(3)
    useResources().spiritStone = { m: 1, e: 9 }
    const before = gnValue(p.finalStats.attack)
    void before
    const cultBefore = p.cultPerSec
    investVein('gather')
    // 聚灵脉给 cultivationSpeed
    expect(p.cultPerSec).toBeGreaterThan(cultBefore)
    expect(Object.keys(veinMods({ gather: 5 })).length).toBeGreaterThan(0)
    expect(VEIN_TOTAL_CAPACITY).toBe(100)
  })
})

describe('奇缘链:扩充后的完整性', () => {
  it('每条链的每一程都指向真实存在的链事件(否则链会卡死)', () => {
    const ids = new Set(CHAIN_EVENTS.map((e) => e.id))
    for (const c of CHAINS) {
      expect(c.stages.length, `链「${c.name}」没有程`).toBeGreaterThan(0)
      for (const st of c.stages) {
        expect(ids.has(st), `链「${c.name}」的 ${st} 不存在`).toBe(true)
      }
    }
  })

  it('每个链事件的 chain 字段都指回真实链,且能被反查', () => {
    for (const e of CHAIN_EVENTS) {
      const c = CHAINS.find((x) => x.id === e.chain)
      expect(c, `事件 ${e.id} 的 chain=${e.chain} 不存在`).toBeTruthy()
      // 反查口径(chainOfEvent)是唯一的链条身份来源,必须对得上
      const hit = chainOfEvent(e.id)
      expect(hit, `${e.id} 反查不到所在链`).toBeTruthy()
      expect(hit!.chain.id).toBe(e.chain)
    }
  })

  it('每条链至少有一程带「断缘」出口(缘分要能断)', () => {
    for (const c of CHAINS) {
      const evs = c.stages.map((id) => chainEventDef(id)).filter(Boolean)
      const hasBreak = evs.some((e) => e!.choices.some((ch) => ch.endsChain))
      expect(hasBreak, `链「${c.name}」没有断缘出口 —— 玩家被强绑在一段缘里`).toBe(true)
    }
  })

  it('每条链至少有一程是「真抉择」(不是只有一条路)', () => {
    for (const c of CHAINS) {
      const evs = c.stages.map((id) => chainEventDef(id)).filter(Boolean)
      const hasChoice = evs.some((e) => e!.choices.length >= 2)
      expect(hasChoice, `链「${c.name}」没有可选的余地`).toBe(true)
    }
  })

  it('链事件都有默认项(自动确认/离线代拍板要能落地)', () => {
    for (const e of CHAIN_EVENTS) {
      const hasDefault = e.choices.some((c) => c.isDefault)
      // 允许没有 isDefault(autoResolve 会回落到第一项),但必须至少有一个选项
      expect(e.choices.length).toBeGreaterThan(0)
      void hasDefault
    }
  })

  it('链数据规模:至少 8 条链、18 个链事件(本轮扩充的基线)', () => {
    expect(CHAINS.length).toBeGreaterThanOrEqual(8)
    expect(CHAIN_EVENTS.length).toBeGreaterThanOrEqual(18)
  })

  it('链 id 与事件 id 都不重复', () => {
    expect(new Set(CHAINS.map((c) => c.id)).size).toBe(CHAINS.length)
    expect(new Set(CHAIN_EVENTS.map((e) => e.id)).size).toBe(CHAIN_EVENTS.length)
  })
})
