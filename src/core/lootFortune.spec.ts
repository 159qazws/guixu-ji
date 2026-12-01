import { describe, expect, it } from 'vitest'
import { createRandom } from '@/utils/random'
import { REGIONS, regionDef } from '@/data/regions'
import { SCRIPTURES, scripturesAtTier } from '@/data/scriptures'
import { GUBAO, gubaoAtTier } from '@/data/gubao'
import { SHENTONG, shentongAtTier } from '@/data/shentai'
import { afterWin } from './loot'

// 福源值(§5.6):只加成「装备掉落」这条闸(普通装备 + 个人 BOSS 红装抬品),
// 不动基础率,不改石/经验/药草/矿石等既有收益。这里守住这两条边界。

const REGION = 'r_qingyun'

function equipDrops(fortunePct: number, n: number, isBoss = false): number {
  const region = regionDef(REGION)!
  let drops = 0
  for (let i = 0; i < n; i++) {
    const l = afterWin(region, createRandom(), { isBoss, fortunePct, cultPerSec: 1, expReq: { m: 1, e: 3 } })
    if (l.equipment) drops++
  }
  return drops
}

describe('福源值 · 只抬装备掉落闸', () => {
  it('普通怪:无福源约 30% 掉装备,福源 0.5 抬到约 80%', () => {
    const n = 4000
    const base = equipDrops(0, n) / n
    const boosted = equipDrops(0.5, n) / n
    expect(base).toBeGreaterThan(0.25)
    expect(base).toBeLessThan(0.36)
    expect(boosted).toBeGreaterThan(base + 0.3)
    expect(boosted).toBeLessThanOrEqual(0.82)
  })

  it('不改基础收益:同一 seed 下石/经验/药草/矿石完全一致', () => {
    const region = regionDef(REGION)!
    const a = afterWin(region, createRandom(123), { fortunePct: 0, cultPerSec: 2, expReq: { m: 1, e: 3 } })
    const b = afterWin(region, createRandom(123), { fortunePct: 0.8, cultPerSec: 2, expReq: { m: 1, e: 3 } })
    expect(b.stone).toEqual(a.stone)
    expect(b.exp).toEqual(a.exp)
    expect(b.herb).toBe(a.herb)
    expect(b.ore).toBe(a.ore)
  })

  it('个人 BOSS:福源值抬高红装品质(再抬一品乘区)', () => {
    const region = regionDef(REGION)!
    const meanRank = (fortunePct: number, n: number) => {
      let sum = 0, count = 0
      for (let i = 0; i < n; i++) {
        const l = afterWin(region, createRandom(), { isBoss: true, fortunePct, cultPerSec: 1, expReq: { m: 1, e: 3 } })
        if (l.equipment) { sum += l.equipment.qualityRank; count++ }
      }
      return sum / count
    }
    expect(meanRank(0.6, 3000)).toBeGreaterThan(meanRank(0, 3000))
  })
})

describe('人物卡 · 战斗顺手拾得', () => {
  const cardRate = (n: number, isBoss: boolean): number => {
    const region = regionDef(REGION)!
    let got = 0
    for (let i = 0; i < n; i++) {
      const l = afterWin(region, createRandom(), { isBoss, cultPerSec: 1, expReq: { m: 1, e: 3 } })
      if (l.cards) got++
    }
    return got / n
  }

  it('普通怪约 1.5%、首领约 12%(量级压得低,主来路仍在客栈与坊市)', () => {
    const mob = cardRate(4000, false)
    expect(mob).toBeGreaterThan(0.006)
    expect(mob).toBeLessThan(0.028)
    const boss = cardRate(2000, true)
    expect(boss).toBeGreaterThan(0.07)
    expect(boss).toBeLessThan(0.18)
  })

  it('首领掉量 1~2 张,普通怪恒 1 张;档位随大境界(此处未传 major → 下品)', () => {
    const region = regionDef(REGION)!
    for (let i = 0; i < 200; i++) {
      const l = afterWin(region, createRandom(), { isBoss: true, cultPerSec: 1, expReq: { m: 1, e: 3 } })
      if (l.cards) {
        expect(l.cards.n).toBeGreaterThanOrEqual(1)
        expect(l.cards.n).toBeLessThanOrEqual(2)
        expect(l.cards.quality).toBe('下品')
      }
    }
  })
})

describe('典籍 · 只从首领身上得', () => {
  const scriptureRate = (n: number, isBoss: boolean): number => {
    const region = regionDef(REGION)!
    let got = 0
    for (let i = 0; i < n; i++) {
      const l = afterWin(region, createRandom(), { isBoss, cultPerSec: 1, expReq: { m: 1, e: 3 } })
      if (l.scripture) got++
    }
    return got / n
  }

  it('首领约 35% 掉一部典籍,普通怪从不掉', () => {
    expect(scriptureRate(2000, false)).toBe(0)
    const boss = scriptureRate(2000, true)
    expect(boss).toBeGreaterThan(0.28)
    expect(boss).toBeLessThan(0.43)
  })

  it('掉出的典籍必在「该区域阶可拾池」内(出处闸不越界)', () => {
    const region = regionDef(REGION)!
    const pool = new Set(scripturesAtTier(region.tier).map((s) => s.id))
    for (let i = 0; i < 500; i++) {
      const l = afterWin(region, createRandom(), { isBoss: true, cultPerSec: 1, expReq: { m: 1, e: 3 } })
      if (l.scripture) expect(pool.has(l.scripture), `掉出池外典籍 ${l.scripture}`).toBe(true)
    }
  })

  it('全表可达:遍历全部区域,每一部典籍都至少能掉出一次', () => {
    const seen = new Set<string>()
    for (const region of REGIONS) {
      for (let i = 0; i < 1500; i++) {
        const l = afterWin(region, createRandom(), { isBoss: true, cultPerSec: 1, expReq: { m: 1, e: 3 } })
        if (l.scripture) seen.add(l.scripture)
      }
    }
    for (const s of SCRIPTURES) {
      expect(seen.has(s.id), `${s.name} 从任何区域都掉不出来(出处漏接线)`).toBe(true)
    }
  })
})

describe('古宝 · 只从首领身上得', () => {
  // 古宝最低 fromTier=2,故用二阶区域(苍梧林海 tier=1 池为空,掷不出)
  const REGION_G = 'r_snakemount'
  const gubaoRate = (n: number, isBoss: boolean): number => {
    const region = regionDef(REGION_G)!
    let got = 0
    for (let i = 0; i < n; i++) {
      const l = afterWin(region, createRandom(), { isBoss, cultPerSec: 1, expReq: { m: 1, e: 3 } })
      if (l.gubao) got++
    }
    return got / n
  }

  it('首领约 22% 掉一件古宝,普通怪从不掉', () => {
    expect(gubaoRate(2000, false)).toBe(0)
    const boss = gubaoRate(2000, true)
    expect(boss).toBeGreaterThan(0.16)
    expect(boss).toBeLessThan(0.29)
  })

  it('掉出的古宝必在「该区域阶可拾池」内(出处闸不越界)', () => {
    const region = regionDef(REGION_G)!
    const pool = new Set(gubaoAtTier(region.tier).map((g) => g.id))
    for (let i = 0; i < 500; i++) {
      const l = afterWin(region, createRandom(), { isBoss: true, cultPerSec: 1, expReq: { m: 1, e: 3 } })
      if (l.gubao) expect(pool.has(l.gubao), `掉出池外古宝 ${l.gubao}`).toBe(true)
    }
  })

  it('全表可达:遍历全部区域,每一件古宝都至少能掉出一次', () => {
    const seen = new Set<string>()
    for (const region of REGIONS) {
      for (let i = 0; i < 1500; i++) {
        const l = afterWin(region, createRandom(), { isBoss: true, cultPerSec: 1, expReq: { m: 1, e: 3 } })
        if (l.gubao) seen.add(l.gubao)
      }
    }
    for (const g of GUBAO) {
      expect(seen.has(g.id), `${g.name} 从任何区域都掉不出来(出处漏接线)`).toBe(true)
    }
  })
})

describe('神通 · 只从首领身上得', () => {
  // 神通最低 fromTier=2,故用二阶区域(苍梧林海 tier=1 池为空,掷不出)
  const REGION_S = 'r_snakemount'
  const shentongRate = (n: number, isBoss: boolean): number => {
    const region = regionDef(REGION_S)!
    let got = 0
    for (let i = 0; i < n; i++) {
      const l = afterWin(region, createRandom(), { isBoss, cultPerSec: 1, expReq: { m: 1, e: 3 } })
      if (l.shentong) got++
    }
    return got / n
  }

  it('首领约 15% 掉一门神通,普通怪从不掉', () => {
    expect(shentongRate(2000, false)).toBe(0)
    const boss = shentongRate(3000, true)
    expect(boss).toBeGreaterThan(0.10)
    expect(boss).toBeLessThan(0.21)
  })

  it('掉出的神通必在「该区域阶可拾池」内(出处闸不越界)', () => {
    const region = regionDef(REGION_S)!
    const pool = new Set(shentongAtTier(region.tier).map((s) => s.id))
    for (let i = 0; i < 600; i++) {
      const l = afterWin(region, createRandom(), { isBoss: true, cultPerSec: 1, expReq: { m: 1, e: 3 } })
      if (l.shentong) expect(pool.has(l.shentong), `掉出池外神通 ${l.shentong}`).toBe(true)
    }
  })

  it('全表可达:遍历全部区域,每一门神通都至少能掉出一次', () => {
    const seen = new Set<string>()
    for (const region of REGIONS) {
      for (let i = 0; i < 1500; i++) {
        const l = afterWin(region, createRandom(), { isBoss: true, cultPerSec: 1, expReq: { m: 1, e: 3 } })
        if (l.shentong) seen.add(l.shentong)
      }
    }
    for (const s of SHENTONG) {
      expect(seen.has(s.id), `${s.name} 从任何区域都掉不出来(出处漏接线)`).toBe(true)
    }
  })
})
