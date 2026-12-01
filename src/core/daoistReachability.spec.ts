import { describe, expect, it } from 'vitest'
import {
  CARD_COST_BY_QUALITY, DAOIST_BOND_MAX, DAOIST_BOND_TIERS, DAOIST_DUO_MIN_BOND,
  DAOISTS, LEVEL_COST_BASE, bondPctBonus, levelUpCostOf, marrowPctBonus
} from '@/data/companions'
import { DAOIST_LORE, LOVER_PACT_LORE, loreOfDaoist, pactLoreOf } from '@/data/daoistLore'
import { HERBS, herbDef } from '@/data/herbs'
import { SECTS } from '@/data/sects'
import { COMPANIONS } from '@/data/companions'

// 可达性审计:本轮新加的道侣内容,每一样都得答得出「哪来的、怎么进游戏」。
//
// 铁律摆在这儿 —— 只往数据表里添条目不算内容;得有真产出点,还得玩家点得到。
// 这条 spec 就是那个「漏一个就红」的守门人。

describe('道侣剧情:全表可达', () => {
  it('每位道侣恰有三段,门槛依次 30 / 60 / 90,正文与收束都不空', () => {
    for (const def of DAOISTS) {
      const list = loreOfDaoist(def.id)
      expect(list.length, `${def.name} 缺剧情`).toBe(3)
      expect(list.map((l) => l.index)).toEqual([0, 1, 2])
      expect(list.map((l) => l.needBond), `${def.name} 门槛不成阶梯`).toEqual([30, 60, 90])
      for (const l of list) {
        expect(l.title.length, `${l.id} 无题`).toBeGreaterThan(0)
        expect(l.text.length, `${l.id} 正文太短`).toBeGreaterThan(20)
        expect(l.closing.length, `${l.id} 无收束`).toBeGreaterThan(0)
        expect(l.expSecs, `${l.id} 首读不给修为`).toBeGreaterThan(0)
      }
    }
    // 全表条数 = 道侣数 × 3,不许多也不许少(多出来的那条没人读得到)
    expect(DAOIST_LORE.length).toBe(DAOISTS.length * 3)
    // 剧情归属的都是真道侣,没有悬空 id
    const ids = new Set(DAOISTS.map((d) => d.id))
    for (const l of DAOIST_LORE) expect(ids.has(l.daoist), `${l.id} 指向不存在的道侣`).toBe(true)
  })

  it('三位新道侣都在表里,且各有一段剧情', () => {
    for (const id of ['d_luoshen', 'd_yaoji', 'd_xuannv']) {
      expect(DAOISTS.some((d) => d.id === id), `${id} 未登记`).toBe(true)
      expect(loreOfDaoist(id).length, `${id} 无剧情`).toBe(3)
    }
  })
})

describe('赠礼:材料必须真存在、真拿得到', () => {
  it('每位道侣的偏好药草都在药草表里,且数量说得过去', () => {
    const ids = new Set(HERBS.map((h) => h.id))
    for (const def of DAOISTS) {
      expect(ids.has(def.gift.material), `${def.name} 的赠礼药草 ${def.gift.material} 不存在`).toBe(true)
      expect(def.gift.amount, `${def.name} 的赠礼数量不成话`).toBeGreaterThan(0)
    }
  })

  it('赠礼药草都能自己种出来(灵田/药王谷两条渠道),不是空中楼阁', () => {
    // 药草全表都排在 SEEDS 里,玩家能买种子、能收获,才会落进 inventory.materials。
    const used = [...new Set(DAOISTS.map((d) => d.gift.material))]
    for (const id of used) {
      const def = herbDef(id)
      expect(def, `${id} 查不到`).toBeTruthy()
      expect(def!.seedSource === 'lingtian' || def!.seedSource === 'yaowang', `${id} 无种子渠道`).toBe(true)
      expect(def!.growSeconds, `${id} 生长时间不成话`).toBeGreaterThan(0)
    }
  })
})

describe('灵魂产出:每位道侣都买得到/拿得到', () => {
  it('四位可兑换道侣的灵魂在宗门贡献表里有条目', () => {
    const soulTargets = new Set<string>()
    for (const s of SECTS) for (const r of s.rewards) if (r.kind === 'soul') soulTargets.add(r.target)
    for (const id of ['d_luoshen', 'd_yaoji', 'd_xuannv']) {
      expect(soulTargets.has(id), `${id} 的灵魂无兑换渠道`).toBe(true)
    }
  })

  it('兑换条目的 cost 是正数,指向真道侣', () => {
    const ids = new Set(DAOISTS.map((d) => d.id))
    for (const s of SECTS) {
      for (const r of s.rewards) {
        if (r.kind !== 'soul') continue
        expect(ids.has(r.target), `${r.id} 指向不存在的道侣`).toBe(true)
        expect(r.cost, `${r.id} 报价不成话`).toBeGreaterThan(0)
      }
    }
  })

  it('激活用的人物卡档位与品级对齐', () => {
    for (const def of DAOISTS) {
      expect(def.activate.card, `${def.name} 卡数对不上品级`).toBe(CARD_COST_BY_QUALITY[def.quality])
      expect(def.activate.soul).toBeGreaterThan(0)
    }
  })
})

describe('同游者合籍:全表可达', () => {
  it('两位同游者各三段,门槛 1 / 3 / 7', () => {
    const loverIds = COMPANIONS.filter((c) => c.bond === 'lover').map((c) => c.id)
    for (const c of COMPANIONS) {
      const list = pactLoreOf(c.id)
      if (!list.length) continue
      expect(list.map((l) => l.index)).toEqual([0, 1, 2])
      expect(list.map((l) => l.needPactDays)).toEqual([1, 3, 7])
      for (const l of list) {
        expect(l.text.length).toBeGreaterThan(20)
        expect(l.expSecs).toBeGreaterThan(0)
      }
    }
    expect(LOVER_PACT_LORE.length).toBe(6)
    // 合籍剧情只挂在真同游者身上
    for (const l of LOVER_PACT_LORE) {
      expect(loverIds, `${l.id} 挂在非道侣身上`).toContain(l.lover)
    }
  })
})

describe('数值口径:缘契 / 洗髓 / 升阶', () => {
  it('缘契阶门槛从 0 起,到不了 100 封顶以外的地方', () => {
    expect(DAOIST_BOND_TIERS[0]).toBe(0)
    expect(DAOIST_BOND_TIERS[DAOIST_BOND_TIERS.length - 1]).toBeLessThanOrEqual(DAOIST_BOND_MAX)
    // 加成单调,封顶 6%(三阶 ×2%)
    let prev = 0
    for (let b = 0; b <= DAOIST_BOND_MAX; b += 5) {
      const v = bondPctBonus(b)
      expect(v).toBeGreaterThanOrEqual(prev)
      expect(v).toBeLessThanOrEqual(0.06)
      prev = v
    }
    expect(bondPctBonus(DAOIST_BOND_MAX)).toBeCloseTo(0.06)
  })

  it('洗髓加成单调封顶 10%', () => {
    let prev = 0
    for (let m = 0; m <= 200; m += 4) {
      const v = marrowPctBonus(m)
      expect(v).toBeGreaterThanOrEqual(prev)
      expect(v).toBeLessThanOrEqual(0.10)
      prev = v
    }
  })

  it('升阶价随阶数单调抬升,顶阶不再报价', () => {
    for (const def of DAOISTS) {
      expect(LEVEL_COST_BASE[def.quality]).toBeGreaterThan(0)
      for (let lv = 0; lv < 17; lv++) {
        expect(levelUpCostOf(def, lv + 1)).toBeGreaterThan(levelUpCostOf(def, lv))
      }
      expect(levelUpCostOf(def, 18)).toBe(0)
    }
  })

  it('合击门槛落在缘契阶上,不是凭空一个数', () => {
    expect(DAOIST_DUO_MIN_BOND).toBe(60)
    expect(bondPctBonus(DAOIST_DUO_MIN_BOND)).toBeCloseTo(0.04)
  })
})
