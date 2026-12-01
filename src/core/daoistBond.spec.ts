import { describe, expect, it, beforeEach } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { useInventory } from '@/stores/inventory'
import { useCompanions } from '@/stores/companions'
import { profileFromLegacy } from '@/core/linggenGen'
import { buildPlayerSnap } from '@/core/playerSnap'
import { gn, gnValue } from '@/utils/gnum'
import {
  DAOISTS, DAOIST_BOND_MAX, DAOIST_DUO_SKILL, DUAL_BOND_GAIN, DUAL_COST_BY_QUALITY,
  GIFT_BOND_GAIN, LOVER_PACT_COST, MARROW_PCT_CAP, bondLabelOf, bondPctBonus, bondTierOf,
  daoistDef, daoistDuoOf, daoistTotalPct, levelUpCostOf, marrowPctBonus,
  type DaoistState
} from '@/data/companions'
import { DAOIST_LORE, LOVER_PACT_LORE, loreOfDaoist, pactLoreOf } from '@/data/daoistLore'

// 道侣缘契:双修 / 赠礼 / 三段剧情 / 洗髓生效 / 升阶成本 / 同心合击 / 同游者合籍。
//
// 这一组盯的是「算出来的东西真落盘、真进面板、真进技能池」:
//   ① 缘契阶与加成是纯函数,边界与 NaN 都不许漏;
//   ② 双修与赠礼各自一天一次,跨日恢复,灵石/材料不足时状态一分不动;
//   ③ 剧情必须按顺序、到门槛才开,首读给修为,重复读不再给;
//   ④ 洗髓值真加借力、封顶 10%;升阶真扣灵石、灵石不够只升到付得起的阶;
//   ⑤ 合击只认「两位出战神态 + 缘契都过 60」,且真进 buildPlayerSnap().skills;
//   ⑥ 合籍同修与剧情,转世清零;
//   ⑦ 全部新字段旧档自愈。

const DAY = 24 * 3600 * 1000

function boot() {
  freshStores()
  const player = usePlayer()
  player.initCharacter('试法者', profileFromLegacy('fire'))
  return player
}

/** 激活一位道侣,并把灵石/材料备足 */
function activate(id: string) {
  const comp = useCompanions()
  const def = daoistDef(id)!
  comp.addCards(def.quality, def.activate.card)
  comp.addSoul(id, def.activate.soul)
  const r = comp.activateDaoist(id)
  expect(r.ok, r.reason).toBe(true)
  useResources().addStone(gn(1e9))
  return comp
}

/** 直接改某位道侣的缘契(模拟已经养起来的老档) */
function setBond(comp: ReturnType<typeof useCompanions>, id: string, bond: number, patch: Partial<DaoistState> = {}) {
  comp.daoists = comp.daoists.map((d) => (d.id === id ? { ...d, bond, ...patch } : d))
}

describe('缘契:阶与加成', () => {
  beforeEach(() => freshStores())

  it('阶位边界:0/29/30/59/60/89/90/100', () => {
    expect(bondTierOf(0)).toBe(0)
    expect(bondTierOf(29)).toBe(0)
    expect(bondTierOf(30)).toBe(1)
    expect(bondTierOf(59)).toBe(1)
    expect(bondTierOf(60)).toBe(2)
    expect(bondTierOf(89)).toBe(2)
    expect(bondTierOf(90)).toBe(3)
    expect(bondTierOf(100)).toBe(3)
  })

  it('越界与 NaN 一律夹回,不把 NaN 带进面板', () => {
    expect(bondTierOf(-30)).toBe(0)
    expect(bondTierOf(999)).toBe(3)
    expect(bondTierOf(Number.NaN)).toBe(0)
    expect(bondPctBonus(999)).toBeCloseTo(0.06)
    expect(bondPctBonus(Number.NaN)).toBe(0)
  })

  it('阶名与加成对齐:每阶 +2%', () => {
    expect(bondLabelOf(0)).toBe('初识')
    expect(bondLabelOf(30)).toBe('相知')
    expect(bondLabelOf(60)).toBe('同心')
    expect(bondLabelOf(90)).toBe('生死相随')
    expect(bondPctBonus(0)).toBe(0)
    expect(bondPctBonus(30)).toBeCloseTo(0.02)
    expect(bondPctBonus(60)).toBeCloseTo(0.04)
    expect(bondPctBonus(90)).toBeCloseTo(0.06)
  })
})

describe('洗髓:不再是死数值', () => {
  it('每点 +0.25%,封顶 +10%', () => {
    expect(marrowPctBonus(0)).toBe(0)
    expect(marrowPctBonus(1)).toBeCloseTo(0.0025)
    expect(marrowPctBonus(20)).toBeCloseTo(0.05)
    expect(marrowPctBonus(40)).toBeCloseTo(MARROW_PCT_CAP)
    expect(marrowPctBonus(9999)).toBeCloseTo(MARROW_PCT_CAP)
    expect(marrowPctBonus(Number.NaN)).toBe(0)
  })

  it('总加成同时含神通 / 洗练 / 缘契 / 洗髓,且只有这一个出口', () => {
    boot()
    const comp = activate('d_jingwei')
    const def = daoistDef('d_jingwei')!
    setBond(comp, 'd_jingwei', 60, { marrow: 40, refine: 0.1 })
    const st = comp.daoistStateOf('d_jingwei')!
    const withoutNewParts = daoistTotalPct(def, { ...st, bond: 0, marrow: 0 })
    expect(daoistTotalPct(def, st) - withoutNewParts)
      .toBeCloseTo(bondPctBonus(60) + marrowPctBonus(40))
    // 面板借力确实读到了这个出口
    expect(Object.keys(comp.daoistMods()).length).toBeGreaterThan(0)
  })
})

describe('双修:每日一次,给修为与缘契', () => {
  beforeEach(() => boot())

  it('成功:扣灵石、加缘契、修为上涨', () => {
    const comp = activate('d_jingwei')
    const res = useResources()
    const stoneBefore = gnValue(res.spiritStone)
    const expBefore = gnValue(usePlayer().exp)

    const r = comp.dualCultivate('d_jingwei')
    expect(r.ok).toBe(true)
    expect(r.bondGain).toBe(DUAL_BOND_GAIN)
    expect(gnValue(res.spiritStone)).toBeCloseTo(stoneBefore - DUAL_COST_BY_QUALITY['中品'], 0)
    expect(gnValue(usePlayer().exp)).toBeGreaterThan(expBefore)
    expect(comp.daoistStateOf('d_jingwei')!.bond).toBe(DUAL_BOND_GAIN)
    expect(comp.dualUsedToday('d_jingwei')).toBe(true)
  })

  it('同日第二次拒绝;跨日恢复', () => {
    const comp = activate('d_jingwei')
    const now = Date.now()
    expect(comp.dualCultivate('d_jingwei', now).ok).toBe(true)
    const again = comp.dualCultivate('d_jingwei', now + 1000)
    expect(again.ok).toBe(false)
    expect(again.reason).toContain('今日已双修')
    expect(comp.daoistStateOf('d_jingwei')!.bond).toBe(DUAL_BOND_GAIN)

    const next = comp.dualCultivate('d_jingwei', now + DAY)
    expect(next.ok).toBe(true)
    expect(comp.daoistStateOf('d_jingwei')!.bond).toBe(DUAL_BOND_GAIN * 2)
  })

  it('灵石不足:拒绝且一分不动', () => {
    const comp = activate('d_jingwei')
    const res = useResources()
    res.spiritStone = gn(0)
    const r = comp.dualCultivate('d_jingwei')
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('灵石不足')
    expect(comp.daoistStateOf('d_jingwei')!.bond).toBe(0)
    expect(comp.dualUsedToday('d_jingwei')).toBe(false)
  })

  it('缘契封顶 100', () => {
    const comp = activate('d_jingwei')
    setBond(comp, 'd_jingwei', DAOIST_BOND_MAX - 3)
    comp.dualCultivate('d_jingwei', Date.now())
    expect(comp.daoistStateOf('d_jingwei')!.bond).toBe(DAOIST_BOND_MAX)
  })

  it('未激活的道侣不能双修', () => {
    const comp = useCompanions()
    expect(comp.dualCultivate('d_nuwa').ok).toBe(false)
  })
})

describe('赠礼:每日一次,投其所好', () => {
  beforeEach(() => boot())

  it('成功:扣材料、缘契 +6', () => {
    const comp = activate('d_jingwei')
    const def = daoistDef('d_jingwei')!
    const inv = useInventory()
    inv.addMaterial(def.gift.material, def.gift.amount + 5)

    const r = comp.giftDaoist('d_jingwei')
    expect(r.ok).toBe(true)
    expect(r.bondGain).toBe(GIFT_BOND_GAIN)
    expect(inv.materialCount(def.gift.material)).toBe(5)
    expect(comp.daoistStateOf('d_jingwei')!.bond).toBe(GIFT_BOND_GAIN)
  })

  it('同日第二次拒绝;材料不足拒绝且不扣', () => {
    const comp = activate('d_jingwei')
    const def = daoistDef('d_jingwei')!
    const inv = useInventory()
    const now = Date.now()
    inv.addMaterial(def.gift.material, def.gift.amount)
    expect(comp.giftDaoist('d_jingwei', now).ok).toBe(true)
    expect(comp.giftDaoist('d_jingwei', now + 1000).reason).toContain('今日已赠礼')

    const next = comp.giftDaoist('d_jingwei', now + DAY)
    expect(next.ok).toBe(false)
    expect(next.reason).toContain('不足')
    expect(inv.materialCount(def.gift.material)).toBe(0)
    expect(comp.daoistStateOf('d_jingwei')!.bond).toBe(GIFT_BOND_GAIN)
  })
})

describe('道侣专属剧情:门槛 / 顺序 / 首读给修为', () => {
  beforeEach(() => boot())

  it('缘契未到不可读', () => {
    const comp = activate('d_jingwei')
    const r = comp.markDaoistLoreSeen('d_jingwei', 0)
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('缘契未至')
  })

  it('必须按顺序读;读完 loreSeen 递增;重复读不给修为', () => {
    const comp = activate('d_jingwei')
    setBond(comp, 'd_jingwei', 90)

    expect(comp.markDaoistLoreSeen('d_jingwei', 1).reason).toContain('需先读前一节')
    expect(comp.markDaoistLoreSeen('d_jingwei', 0).ok).toBe(true)
    expect(comp.daoistStateOf('d_jingwei')!.loreSeen).toBe(1)

    const expAfterFirst = gnValue(usePlayer().exp)
    expect(comp.markDaoistLoreSeen('d_jingwei', 0).reason).toContain('已读')
    expect(gnValue(usePlayer().exp), '重复读不该再给修为').toBe(expAfterFirst)

    expect(comp.markDaoistLoreSeen('d_jingwei', 1).ok).toBe(true)
    expect(comp.markDaoistLoreSeen('d_jingwei', 2).ok).toBe(true)
    expect(comp.daoistStateOf('d_jingwei')!.loreSeen).toBe(3)
    expect(comp.nextDaoistLore('d_jingwei')).toBeNull()
  })

  it('下一段剧情只在缘契到门槛时浮现', () => {
    const comp = activate('d_jingwei')
    setBond(comp, 'd_jingwei', 30)
    expect(comp.nextDaoistLore('d_jingwei')?.index).toBe(0)
    comp.markDaoistLoreSeen('d_jingwei', 0)
    expect(comp.nextDaoistLore('d_jingwei'), '未到 60 不该冒出第二段').toBeNull()
  })
})

describe('神通升阶:不再免费连点', () => {
  beforeEach(() => boot())

  it('每阶都要灵石,18 阶总价可算', () => {
    const def = daoistDef('d_nuwa')!
    expect(levelUpCostOf(def, 0)).toBe(600)
    expect(levelUpCostOf(def, 17)).toBe(600 * 18)
    let total = 0
    for (let lv = 0; lv < 18; lv++) total += levelUpCostOf(def, lv)
    expect(total).toBe(600 * 171)
    expect(levelUpCostOf(def, 18), '顶阶不再报价').toBe(0)
  })

  it('灵石不够只升到付得起的阶', () => {
    const comp = activate('d_jingwei')
    const res = useResources()
    const oneLevel = levelUpCostOf(daoistDef('d_jingwei')!, 1)
    res.spiritStone = gn(oneLevel)
    const r = comp.levelUpDaoist('d_jingwei', 3)
    expect(r.ok).toBe(true)
    expect(r.level).toBe(2)
    expect(r.spent).toBe(oneLevel)
    expect(gnValue(res.spiritStone)).toBe(0)
  })

  it('一分灵石都没有时拒绝且不动', () => {
    const comp = activate('d_jingwei')
    useResources().spiritStone = gn(0)
    const r = comp.levelUpDaoist('d_jingwei', 1)
    expect(r.ok).toBe(false)
    expect(comp.daoistStateOf('d_jingwei')!.level).toBe(1)
  })

  it('顶阶拒绝', () => {
    const comp = activate('d_jingwei')
    comp.levelUpDaoist('d_jingwei', 18)
    expect(comp.daoistStateOf('d_jingwei')!.level).toBe(18)
    expect(comp.levelUpDaoist('d_jingwei', 1).reason).toContain('已至顶阶')
  })
})

describe('同心合击:两位出战神态 + 缘契同心', () => {
  beforeEach(() => boot())

  it('纯函数:数量 / 形态 / 缘契三关都过才成型', () => {
    const base = (id: string, patch: Partial<DaoistState> = {}): DaoistState => ({
      id, active: true, mode: 'warrior', level: 1, refine: 0, marrow: 0, stars: 0,
      rebornCount: 0, ascended: false, bond: 60, loreSeen: 0, dualDay: 0, giftDay: 0, ...patch
    })
    expect(daoistDuoOf([base('d_xishi')]), '一位不成合击').toBeNull()
    expect(daoistDuoOf([base('d_xishi'), base('d_nuwa', { mode: 'goddess' })]), '女神不出战').toBeNull()
    expect(daoistDuoOf([base('d_xishi'), base('d_nuwa', { bond: 59 })]), '缘契不到').toBeNull()
    expect(daoistDuoOf([base('d_xishi'), base('d_nuwa')])).toEqual(DAOIST_DUO_SKILL)
  })

  it('合击真进主角技能池', () => {
    const comp = useCompanions()
    comp.addCards('极品', 240)
    comp.addSoul('d_xishi', 1)
    comp.addSoul('d_nuwa', 1)
    comp.activateDaoist('d_xishi')
    comp.activateDaoist('d_nuwa')
    comp.setDaoistMode('d_xishi', 'warrior')
    comp.setDaoistMode('d_nuwa', 'warrior')
    comp.deployCompanion('d_xishi', true)
    comp.deployCompanion('d_nuwa', true)
    setBond(comp, 'd_xishi', 60)
    setBond(comp, 'd_nuwa', 60)

    expect(comp.deployedSkills.map((s) => s.name)).toContain(DAOIST_DUO_SKILL.name)
    expect(buildPlayerSnap().skills.map((s) => s.name)).toContain(DAOIST_DUO_SKILL.name)
  })
})

describe('同游者合籍:同修 / 三段剧情 / 转世清零', () => {
  beforeEach(() => boot())

  function bondLover() {
    const comp = useCompanions()
    // 直接摆一位情谊到位的老档状态(交谈路径另有专测)
    comp.seen = [{ id: 'c_huli', metAt: Date.now(), affinity: 100, active: true, sharedOutings: 0, lastTalkAt: 0 }]
    expect(comp.bondLover('c_huli').ok).toBe(true)
    useResources().addStone(gn(1e6))
    return comp
  }

  it('未结契不能同修', () => {
    expect(useCompanions().sameCultivateWithLover().ok).toBe(false)
  })

  it('同修:扣灵石、给修为、累计次数;同日第二次拒绝', () => {
    const comp = bondLover()
    const res = useResources()
    const before = gnValue(res.spiritStone)
    const now = Date.now()
    const r = comp.sameCultivateWithLover(now)
    expect(r.ok).toBe(true)
    expect(gnValue(res.spiritStone)).toBeCloseTo(before - LOVER_PACT_COST, 0)
    expect(comp.pactDays).toBe(1)
    expect(comp.pactUsedToday(now)).toBe(true)
    expect(comp.sameCultivateWithLover(now + 1000).reason).toContain('今日已同修')
  })

  it('同修 1 / 3 / 7 次分别解锁三段剧情,顺序读、首读给修为', () => {
    const comp = bondLover()
    const now = Date.now()
    comp.sameCultivateWithLover(now)
    expect(comp.pactLoreUnlocked(0)).toBe(true)
    expect(comp.pactLoreUnlocked(1)).toBe(false)

    expect(comp.markPactLoreSeen(0).ok).toBe(true)
    expect(comp.pactLoreSeen).toBe(1)
    expect(comp.markPactLoreSeen(1).reason).toContain('同修未至')

    comp.sameCultivateWithLover(now + DAY)
    comp.sameCultivateWithLover(now + 2 * DAY)
    expect(comp.pactLoreUnlocked(1)).toBe(true)
    expect(comp.markPactLoreSeen(1).ok).toBe(true)
    for (let i = 0; i < 4; i++) comp.sameCultivateWithLover(now + (3 + i) * DAY)
    expect(comp.pactDays).toBe(7)
    expect(comp.markPactLoreSeen(2).ok).toBe(true)
    expect(comp.pactLoreSeen).toBe(3)
  })

  it('转世:合籍清零,名册缘契与剧情保留', () => {
    const comp = bondLover()
    comp.addCards(daoistDef('d_jingwei')!.quality, daoistDef('d_jingwei')!.activate.card)
    comp.addSoul('d_jingwei', 1)
    expect(comp.activateDaoist('d_jingwei').ok).toBe(true)
    comp.sameCultivateWithLover()
    comp.markPactLoreSeen(0)
    setBond(comp, 'd_jingwei', 60, { loreSeen: 1 })

    comp.resetForRebirth()

    expect(comp.pactDays).toBe(0)
    expect(comp.pactLoreSeen).toBe(0)
    expect(comp.pactUsedToday()).toBe(false)
    expect(comp.loverId).toBe('')
    expect(comp.daoistStateOf('d_jingwei')!.bond, '缘契跨世保留').toBe(60)
    expect(comp.daoistStateOf('d_jingwei')!.loreSeen).toBe(1)
    expect(comp.daoistStateOf('d_jingwei')!.dualDay).toBe(0)
  })
})

describe('sanitize:新字段旧档自愈', () => {
  beforeEach(() => boot())

  it('旧档缺字段 → 全部归 0', () => {
    const comp = useCompanions()
    const raw = comp as unknown as Record<string, unknown>
    raw.daoists = [{ id: 'd_nuwa', active: true, mode: 'goddess', level: 1, refine: 0, marrow: 0, rebornCount: 0, ascended: false }]
    raw.pactDay = undefined
    raw.pactDays = undefined
    raw.pactLoreSeen = undefined
    comp.sanitize()

    const st = comp.daoistStateOf('d_nuwa')!
    expect(st.bond).toBe(0)
    expect(st.loreSeen).toBe(0)
    expect(st.dualDay).toBe(0)
    expect(st.giftDay).toBe(0)
    expect(comp.pactDay).toBe(0)
    expect(comp.pactDays).toBe(0)
    expect(comp.pactLoreSeen).toBe(0)
  })

  it('越界与 NaN 一律夹回', () => {
    const comp = useCompanions()
    const raw = comp as unknown as Record<string, unknown>
    raw.daoists = [{
      id: 'd_nuwa', active: true, mode: 'goddess', level: 1, refine: 0, marrow: 0, rebornCount: 0,
      ascended: false, bond: 999, loreSeen: -5, dualDay: Number.NaN, giftDay: -3
    }]
    raw.pactDays = -1
    raw.pactLoreSeen = 99
    comp.sanitize()

    const st = comp.daoistStateOf('d_nuwa')!
    expect(st.bond).toBe(DAOIST_BOND_MAX)
    expect(st.loreSeen).toBe(0)
    expect(st.dualDay).toBe(0)
    expect(st.giftDay).toBe(0)
    expect(comp.pactDays).toBe(0)
    expect(comp.pactLoreSeen).toBe(3)
  })
})

describe('剧情表与道侣表对齐', () => {
  it('13 位道侣各 3 段,门槛 30/60/90,索引连续', () => {
    for (const def of DAOISTS) {
      const list = loreOfDaoist(def.id)
      expect(list.length, `${def.name} 剧情段数`).toBe(3)
      expect(list.map((l) => l.index)).toEqual([0, 1, 2])
      expect(list.map((l) => l.needBond)).toEqual([30, 60, 90])
    }
    expect(DAOIST_LORE.length).toBe(DAOISTS.length * 3)
  })

  it('每位道侣都有赠礼偏好,且都是真材料', () => {
    for (const def of DAOISTS) {
      expect(def.gift.amount).toBeGreaterThan(0)
      expect(def.gift.material).toBeTruthy()
    }
  })

  it('两位同游者各 3 段合籍剧情,门槛 1/3/7', () => {
    for (const id of ['c_huli', 'c_shuiying']) {
      const list = pactLoreOf(id)
      expect(list.map((l) => l.index)).toEqual([0, 1, 2])
      expect(list.map((l) => l.needPactDays)).toEqual([1, 3, 7])
    }
    expect(LOVER_PACT_LORE.length).toBe(6)
  })
})
