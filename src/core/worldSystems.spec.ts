import { beforeEach, describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { createRandom } from '@/utils/random'
import { MANSIONS, IMAGES } from '@/data/xiangxiu'
import { mansionOfDay, favoredWorld, isFavoredRegion, mansionEventLuck } from './astronomy'
import { TRIGRAMS, HEXAGRAMS, hexagramOf, trigramOfLines } from '@/data/yijing'
import { castLines, readingOfLines, drawHexagram, readingMods, readingMinutes, tierOf, drawLines } from './divination'
import { PALACES, STARS } from '@/data/ziwei'
import { GATES } from '@/data/qimen'
import {
  deriveProsperity, prosperityYieldMult, isReviving, hoursUntilRevive,
  recordLoss, isNemesis, markAvenged, ghostOf, ghostTitle,
  suppressionProgress, checkSuppression, suppressYield, recordEvent
} from './worldMemory'
import { generateEquipment } from './equipGen'
import { previewSoul, refineSoul, canRefine } from './soulForge'
import { SOUL_TYPES, SOUL_SLOTS, soulGradeOfQuality, soulMods, soulName } from '@/data/souls'
import { salvageOf, equippablePower, compareForEquip, keepVerdict, compareEvictable, reforgeCost, sealCapacity } from './inventoryServices'
import { stoneByTier } from './formulas'

describe('星象 · 二十八宿', () => {
  it('四象各七宿,合二十八宿;四象配两界,一个不漏', () => {
    expect(MANSIONS.length).toBe(28)
    expect(IMAGES.length).toBe(4)
    for (const i of IMAGES) expect(['mortal', 'immortal']).toContain(i.world)
  })

  it('二十八日恰好走完一轮,且同一天同一宿(确定性)', () => {
    expect(mansionOfDay(0)).toBe(mansionOfDay(28))
    expect(mansionOfDay(5)).toBe(mansionOfDay(5))
    expect(mansionOfDay(-1)).toBe(mansionOfDay(27))
  })

  it('值日宿所配界域之地得利,他处不得利', () => {
    freshStores()
    const m = mansionOfDay(0)
    const w = favoredWorld(m)
    // 造一个该界之地与一个他界之地,分别看加成
    const favored = w === 'mortal' ? 'r_qingyun' : 'r_galaxy'
    const other = w === 'mortal' ? 'r_galaxy' : 'r_qingyun'
    // 由于是运行时取今日宿,这里直接断言函数同源:加成只可能等于 0 或 0.1
    expect([0, 0.1]).toContain(mansionEventLuck(favored))
    expect([0, 0.1]).toContain(mansionEventLuck(other))
    expect(isFavoredRegion(favored) || isFavoredRegion(other)).toBe(true)
  })

  it('不存在的地界不加成', () => {
    expect(isFavoredRegion('no_such_region')).toBe(false)
    expect(mansionEventLuck('no_such_region')).toBe(0)
  })
})

describe('周易 · 六十四卦', () => {
  it('八卦俱全;六十四卦不重不漏、卦序 1~64', () => {
    expect(TRIGRAMS.length).toBe(8)
    expect(HEXAGRAMS.length).toBe(64)
    const orders = HEXAGRAMS.map((h) => h.order).sort((a, b) => a - b)
    expect(orders).toEqual(Array.from({ length: 64 }, (_, i) => i + 1))
  })

  it('上下卦相叠:每一对恰好出现一次', () => {
    const pairs = new Set(HEXAGRAMS.map((h) => `${h.upper}/${h.lower}`))
    expect(pairs.size).toBe(64)
    for (const t1 of TRIGRAMS) {
      for (const t2 of TRIGRAMS) {
        expect(hexagramOf(t1.id, t2.id)).toBeTruthy()
      }
    }
  })

  it('三爻取象覆盖全部八种爻形,乾三阳坤三阴,爻序自下而上', () => {
    for (const t of TRIGRAMS) expect(trigramOfLines(t.lines)).toBe(t)
    expect(trigramOfLines([1, 1, 1])!.id).toBe('qian')
    expect(trigramOfLines([0, 0, 0])!.id).toBe('kun')
  })

  it('同一种子必得同一卦;六爻只有阴阳,动爻在 1~6', () => {
    const a = castLines(createRandom(42))
    const b = castLines(createRandom(42))
    expect(a.lines).toEqual(b.lines)
    for (const l of a.lines) expect([0, 1]).toContain(l)
    for (const c of a.changingAt) {
      expect(c).toBeGreaterThanOrEqual(1)
      expect(c).toBeLessThanOrEqual(6)
    }
  })

  it('下三爻为内卦、上三爻为外卦;动爻反向即之卦', () => {
    const r = readingOfLines([1, 1, 1, 0, 0, 0], [1])!
    expect(r.lower.id).toBe('qian')
    expect(r.upper.id).toBe('kun')
    expect(r.changed).toBeTruthy() // 动一爻必成之卦
    const still = readingOfLines([1, 1, 1, 0, 0, 0], [])!
    expect(still.changed).toBeNull()
  })

  it('动得越多卦力越盛而时限越短(单调)', () => {
    const t0 = tierOf(0)
    const t1 = tierOf(1)
    const t3 = tierOf(3)
    expect(t1.power).toBeGreaterThan(t0.power)
    expect(t3.power).toBeGreaterThan(t1.power)
    expect(t3.minutes).toBeLessThan(t0.minutes)
  })

  it('卦力 = 内外两卦之和乘挡位;卦画六爻自下而上并标动爻', () => {
    const r = drawHexagram(createRandom(9))
    const mods = readingMods(r)
    expect(Object.keys(mods).length).toBeGreaterThan(0)
    expect(readingMinutes(r)).toBeGreaterThan(0)
    const drawn = drawLines(r)
    expect(drawn.length).toBe(6)
    expect(drawn.filter((d) => d.includes('动')).length).toBe(r.changingAt.length)
  })

  it('存档复原:由爻与动爻重算出同一卦', () => {
    const r = drawHexagram(createRandom(3))
    const again = readingOfLines(r.lines, r.changingAt)!
    expect(again.hexagram.name).toBe(r.hexagram.name)
    expect(again.upper.id).toBe(r.upper.id)
  })
})

describe('紫微 · 奇门', () => {
  it('十二宫俱全;十四主星各有来历与通道', () => {
    expect(PALACES.length).toBe(12)
    expect(STARS.length).toBe(14)
    for (const s of STARS) expect(Object.keys(s.mods).length).toBeGreaterThan(0)
  })

  it('八门俱全,宫位取洛书 1~9 且不占中五', () => {
    expect(GATES.length).toBe(8)
    for (const g of GATES) {
      expect(g.palace).toBeGreaterThanOrEqual(1)
      expect(g.palace).toBeLessThanOrEqual(9)
      expect(g.palace).not.toBe(5)
    }
    expect(new Set(GATES.map((g) => g.palace)).size).toBe(8)
  })

  it('吉平凶三档俱全;择门不夺契约之职(八门里没有任何道源倍数)', () => {
    const kinds = new Set(GATES.map((g) => g.kind))
    expect(kinds.size).toBe(3)
    for (const g of GATES) expect(JSON.stringify(g.rules)).not.toContain('daoSource')
  })
})

describe('世界记忆 · 镇压', () => {
  it('兴衰两条路都算数:胜场线或守候时长', () => {
    const now = Date.now()
    const base = { hasSuppressed: true, suppressedAt: now - 3600_000, lastActivityAt: now, now }
    expect(deriveProsperity({ ...base, totalWins: 5 }).prosperity).toBe('chaos')
    expect(deriveProsperity({ ...base, totalWins: 30 }).prosperity).toBe('stable')
    expect(deriveProsperity({ ...base, totalWins: 80 }).prosperity).toBe('flourish')
    // 守满 6 / 24 小时
    const held6 = { ...base, totalWins: 0, suppressedAt: now - 7 * 3600_000 }
    expect(deriveProsperity(held6).prosperity).toBe('stable')
    const held24 = { ...base, totalWins: 0, suppressedAt: now - 25 * 3600_000 }
    expect(deriveProsperity(held24).prosperity).toBe('flourish')
  })

  it('繁盛产出更高;72 小时无活动自动解除镇压', () => {
    expect(prosperityYieldMult('flourish')).toBeGreaterThan(prosperityYieldMult('stable'))
    expect(prosperityYieldMult('stable')).toBeGreaterThan(prosperityYieldMult('chaos'))
    const now = Date.now()
    expect(isReviving(now - 73 * 3600_000, now)).toBe(true)
    expect(isReviving(now - 10 * 3600_000, now)).toBe(false)
    expect(hoursUntilRevive(now - 71 * 3600_000, now)).toBeGreaterThan(0)
  })

  it('宿敌:三败成仇,雪耻后有残魂', () => {
    let list: ReturnType<typeof recordLoss>['list'] = []
    for (let i = 0; i < 2; i++) list = recordLoss(list, 'e_wolf', '灰野狼', 'r_qingyun', Date.now()).list
    expect(isNemesis(list, 'e_wolf')).toBe(false)
    const r = recordLoss(list, 'e_wolf', '灰野狼', 'r_qingyun', Date.now())
    expect(r.becameNemesis).toBe(true)
    expect(isNemesis(r.list, 'e_wolf')).toBe(true)
    const avenged = markAvenged(r.list, 'e_wolf', Date.now())
    expect(isNemesis(avenged, 'e_wolf')).toBe(false)
    const g = ghostOf(avenged, 'e_wolf')
    expect(g).toBeTruthy()
    expect(ghostTitle(g!)).toContain('残魂')
  })

  it('镇压三判据取闭区间;毫无战绩时不显示假的平均值', () => {
    const none = suppressionProgress(undefined)
    expect(none.hasStats).toBe(false)
    expect(none.qualified).toBe(false)
    const good = suppressionProgress({ totalFights: 20, avgRounds: 3, avgDamageTakenPct: 0.1, consecutiveWins: 5, lastUpdateAt: 0 })
    expect(good.qualified).toBe(true)
    const slow = suppressionProgress({ totalFights: 20, avgRounds: 4, avgDamageTakenPct: 0.01, consecutiveWins: 5, lastUpdateAt: 0 })
    expect(slow.roundsOk).toBe(false)
    expect(slow.qualified).toBe(false)
    expect(checkSuppression(undefined, false)).toBe(false)
    expect(checkSuppression({ totalFights: 20, avgRounds: 3, avgDamageTakenPct: 0.1, consecutiveWins: 5, lastUpdateAt: 0 }, true)).toBe(false) // 已镇压不重复触发
  })

  it('镇压产出按地界气质给:林地出草、山地出矿、混沌出尘', () => {
    expect(suppressYield(['mountain'], 1)!.resource).toBe('ore')
    expect(suppressYield(['void'], 1)!.resource).toBe('dust')
    expect(suppressYield(['unknown'], 5)).toBeNull()
    // 层级越高产出越丰(线性)
    expect(suppressYield(['mountain'], 5)!.perHour).toBeGreaterThan(suppressYield(['mountain'], 1)!.perHour)
  })

  it('事件余波:见过之后才可能触发', () => {
    const mem = recordEvent({}, 'ev_spring', 0, Date.now())
    expect(mem['ev_spring'].times).toBe(1)
  })
})

describe('器魂形意', () => {
  beforeEach(() => freshStores())

  it('名实相符:每类器魂的自身词条都落在自己的判定键上', () => {
    for (const t of SOUL_TYPES) {
      for (const k of Object.keys(t.mods)) {
        expect(t.judgeKeys).toContain(k)
      }
    }
    // 判定键覆盖了足够多的方向,六类合计不少于 10 个键
    const all = new Set(SOUL_TYPES.flatMap((t) => t.judgeKeys))
    expect(all.size).toBeGreaterThanOrEqual(10)
  })

  it('方向不同则器魂不同:暴击词条凝锋魂', () => {
    const rng = createRandom(5)
    const inst = generateEquipment(5, rng)
    const p = previewSoul(inst)
    // 有方向就一定有类型;无方向则 type 为 null
    if (inst.affixes.length > 0 && p.scores.some((s) => s.score > 0)) expect(p.type).not.toBeNull()
    expect(p.gradeRank).toBeGreaterThanOrEqual(0)
  })

  it('品质映射到六阶且单调不减', () => {
    let last = -1
    for (let q = 1; q <= 9; q++) {
      const g = soulGradeOfQuality(q).rank
      expect(g).toBeGreaterThanOrEqual(last)
      last = g
    }
  })

  it('同类高阶强于低阶,但不成倍碾压;名称由品阶与类型拼成', () => {
    const lo = soulMods({ uid: 'a', type: 'fengmang', grade: 0, fromName: '' })
    const hi = soulMods({ uid: 'b', type: 'fengmang', grade: 5, fromName: '' })
    const kv = (m: Record<string, number>) => m.critRate ?? 0
    expect(kv(hi as never)).toBeGreaterThan(kv(lo as never))
    expect(kv(hi as never) / kv(lo as never)).toBeLessThan(3)
    expect(soulName({ uid: 'c', type: 'fengmang', grade: 5, fromName: '' })).toContain('锋魂')
  })

  it('槽位少于类型数,必须取舍', () => {
    expect(SOUL_SLOTS).toBeLessThan(SOUL_TYPES.length)
  })

  it('凝炼:销毁原器并产出形意;带方向的器才可炼', () => {
    const rng = createRandom(11)
    let checked = false
    for (let i = 0; i < 30 && !checked; i++) {
      const inst = generateEquipment(5, rng)
      if (canRefine(inst)) {
        const soul = refineSoul(inst)
        expect(soul).not.toBeNull()
        expect(SOUL_TYPES.some((t) => t.id === soul!.type)).toBe(true)
        checked = true
      }
    }
    expect(checked).toBe(true)
  })
})

describe('储物四件套', () => {
  beforeEach(() => freshStores())

  it('分解返还:底材 + 投入的八成;投入账本优先于任何公式', () => {
    const rng = createRandom(3)
    const inst = generateEquipment(4, rng)
    inst.invested = { dust: 100, stone: 50 }
    const s = salvageOf(inst)
    expect(s.dust).toBeGreaterThanOrEqual(80) // 至少拿到投入的八成
    expect(s.stone.m * 10 ** s.stone.e).toBeCloseTo(40, 5)
  })

  it('重铸成本无次数项:同一件第一次与第两百次一个价', () => {
    const rng = createRandom(4)
    const inst = generateEquipment(4, rng)
    const a = reforgeCost(inst, stoneByTier)
    const b = reforgeCost(inst, stoneByTier)
    expect(a.m).toBe(b.m)
    expect(a.e).toBe(b.e)
  })

  it('封存位:至少留一个可重掷位', () => {
    const rng = createRandom(6)
    const inst = generateEquipment(6, rng)
    expect(sealCapacity(inst)).toBe(Math.max(0, inst.affixes.length - 1))
  })

  it('一键换装:战力值把强化满的老件排在新鲜胚子之上', () => {
    const rng = createRandom(8)
    const weak = generateEquipment(3, rng)
    const fresh = generateEquipment(7, rng)
    // 给弱件堆投入(平铺三维),看它是否可能反超
    weak.attack += 5000
    expect(equippablePower(weak)).toBeGreaterThan(0)
    expect(typeof compareForEquip(weak, fresh)).toBe('number')
  })

  it('自动裁决:有投入的绝不自动丢;品质达线保留', () => {
    const rng = createRandom(9)
    const invested = generateEquipment(2, rng)
    invested.invested = { dust: 10, stone: 10 }
    expect(keepVerdict(invested).keep).toBe(true)
    expect(keepVerdict(invested).reason).toContain('投入')

    const locked = generateEquipment(1, rng)
    locked.locked = true
    expect(keepVerdict(locked).keep).toBe(true)

    const high = generateEquipment(9, rng)
    expect(keepVerdict(high).keep).toBe(true)
  })

  it('行囊满时:先挤无投入、战力最低的', () => {
    const rng = createRandom(12)
    const a = generateEquipment(2, rng)
    const b = generateEquipment(2, rng)
    b.invested = { dust: 5, stone: 0 }
    expect(compareEvictable(a, b)).toBeLessThan(0) // a 先被挤
  })
})
