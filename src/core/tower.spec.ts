import { beforeEach, describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import { freshStores } from '@/utils/test-setup'
import { createRandom } from '@/utils/random'
import { gnValue } from '@/utils/gnum'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { useInventory } from '@/stores/inventory'
import { useAdventure } from '@/stores/adventure'
import { useGame } from '@/stores/game'
import { useTower } from '@/stores/tower'
import { profileFromLegacy } from './linggenGen'
import { buildPlayerSnap } from './playerSnap'
import { celestialFoeCaliber, runGauntlet, worldFoeSnap } from './gauntlet'
import { stoneByTier } from './formulas'
import { generateEquipment } from './equipGen'
import {
  TOWER_FIRST_STONE_N, TOWER_FIGHT_SECS, TOWER_BALANCE_WIN, TOWER_GUARDIAN_EVERY,
  TOWER_REPEAT_RATIO, TOWER_TIER_AHEAD, TOWER_TIER_CAP,
  isGuardianFloor, towerAnchorTier, towerCheckpoint, towerDayKey, towerEscalation,
  towerFloor, towerFloorShape, towerRepeatRatio
} from '@/data/tower'
import { STONE_TIER_GROWTH } from '@/data/constants'
import { flushSaveWrites } from '@/utils/storage'
import {
  beginTowerRun, fightTowerFloor, isFirstClear, retreatTowerRun, towerFoeSnap
} from './tower'

function char(major = 0) {
  freshStores()
  const p = usePlayer()
  p.initCharacter('试塔者', profileFromLegacy('fire'))
  p.major = major
  useGame().startNow(Date.now())
  return p
}

/** 按实战同一管线预判某层某种子下的胜负 */
function winAt(floor: number, seed: number): boolean {
  const player = usePlayer()
  const def = towerFloor(player.major, floor)
  const { ref, judgement } = celestialFoeCaliber(player.major, player.finalStats.mods, def.tier)
  const foe = worldFoeSnap(def.shape, ref, def.escalation, judgement)
  return !!runGauntlet(buildPlayerSnap(), [foe], undefined, 1, createRandom(seed)).rows[0]?.result?.win
}
function findWinSeed(floor: number, maxSeed = 200): number {
  for (let s = 1; s <= maxSeed; s++) if (winAt(floor, s)) return s
  return 0
}

/** 神装满身:塔层胜利路径需要一个打得动的玩家(装备走正常 acquire/equip 通道) */
function gearUp() {
  const inv = useInventory()
  for (let i = 0; i < 12; i++) {
    const it = generateEquipment(1, createRandom(100 + i), 9)
    inv.acquire(it)
    inv.equip(it.uid)
  }
}

describe('镇虚塔 · 敌人派生(数据纯函数)', () => {
  beforeEach(() => char())

  it('锚定阶 = 当前境界 + 层数偏移,偏移每 10 层 +1、硬顶 +1 阶、天花板 12', () => {
    expect(towerAnchorTier(0, 1)).toBe(1)
    expect(towerAnchorTier(0, 10)).toBe(1)
    expect(towerAnchorTier(0, 11)).toBe(2)
    expect(towerAnchorTier(0, 21)).toBe(2) // 硬顶:只许高出一阶
    expect(towerAnchorTier(0, 500)).toBe(2)
    expect(towerAnchorTier(5, 1)).toBe(6)
    expect(towerAnchorTier(5, 11)).toBe(7)
    expect(towerAnchorTier(5, 99)).toBe(7)
    expect(towerAnchorTier(11, 1)).toBe(TOWER_TIER_CAP)
    expect(towerAnchorTier(11, 99)).toBe(TOWER_TIER_CAP)
    // 锚点随境界上移:塔的奖励不脱离境界
    expect(towerAnchorTier(8, 1)).toBeGreaterThan(towerAnchorTier(0, 1))
  })

  it('守将间隔:每逢 10 的整数层一名,其余层为普通影级', () => {
    for (let f = 1; f <= 200; f++) {
      expect(isGuardianFloor(f)).toBe(f % TOWER_GUARDIAN_EVERY === 0)
    }
  })

  it('三维平滑成长:段内逐层递增、守将为段顶;同位跨段严格增强;守将逐座更强', () => {
    const num = (g: { m: number; e: number }) => gnValue(g)
    const val = (f: number) => {
      const s = towerFoeSnap(f)
      return { atk: num(s.attack), def: num(s.defense), hp: num(s.maxHp) }
    }
    // 每个十年段:段首到守将,同层三维逐层递增(守将是段顶峰值)
    for (let band = 0; band < 5; band++) {
      for (let i = 1; i <= 9; i++) {
        const a = val(band * 10 + i)
        const b = val(band * 10 + i + 1)
        expect(b.hp).toBeGreaterThan(a.hp)
        expect(b.atk).toBeGreaterThan(a.atk)
        expect(b.def).toBeGreaterThanOrEqual(a.def)
      }
    }
    // 同层位跨段(f → f+10):锚点不降且 escalation 更高,严格增强
    for (let f = 1; f <= 40; f++) {
      const a = val(f)
      const b = val(f + 10)
      expect(b.hp).toBeGreaterThan(a.hp)
      expect(b.atk).toBeGreaterThan(a.atk)
      expect(b.def).toBeGreaterThan(a.def)
    }
    // 守将逐座更强
    for (let k = 1; k < 8; k++) {
      expect(val(10 * (k + 1)).hp).toBeGreaterThan(val(10 * k).hp)
    }
    for (let f = 2; f <= 100; f++) expect(towerEscalation(f)).toBeGreaterThan(towerEscalation(f - 1))
  })

  it('守将强度取首领曲线:第 10 层守将气血显著厚于邻近普通层', () => {
    const hp = (f: number) => {
      const d = towerFloor(0, f)
      return d.shape.hpR * d.escalation
    }
    expect(hp(10)).toBeGreaterThan(hp(9) * 1.6)
    expect(towerFloorShape(10).skills.length).toBeGreaterThanOrEqual(2)
  })

  it('层数无限:大层号也能派生(不依赖手写敌人表)', () => {
    const d = towerFloor(0, 9999)
    expect(d.floor).toBe(9999)
    expect(d.shape.name.length).toBeGreaterThan(0)
    expect(Number.isFinite(d.escalation)).toBe(true)
  })
})

describe('镇虚塔 · 首通/重复判定与发奖', () => {
  beforeEach(() => char())

  it('首通判定只认 floor > topFloor(前缀闭合真值)', () => {
    expect(isFirstClear(1, 0)).toBe(true)
    expect(isFirstClear(10, 9)).toBe(true)
    expect(isFirstClear(10, 10)).toBe(false)
    expect(isFirstClear(3, 10)).toBe(false)
  })

  it('markFirstClear 幂等且单调:不重复记、低层不倒灌、recent 去重裁剪', () => {
    const t = useTower()
    expect(t.markFirstClear(5)).toBe(true)
    expect(t.topFloor).toBe(5)
    expect(t.markFirstClear(5)).toBe(false)
    expect(t.markFirstClear(3)).toBe(false)
    expect(t.markFirstClear(1)).toBe(false)
    expect(t.topFloor).toBe(5)
    expect(t.clearedRecent.filter((f) => f === 5)).toEqual([5])
    t.markFirstClear(8)
    expect(t.clearedRecent[0]).toBe(8)
  })

  it('重复比例:首场 ≤ 首通 20%,随后快速单调衰减并最终归零', () => {
    expect(towerRepeatRatio(0)).toBe(TOWER_REPEAT_RATIO)
    expect(towerRepeatRatio(0)).toBeLessThanOrEqual(0.2)
    for (let k = 1; k < 8; k++) expect(towerRepeatRatio(k)).toBeLessThan(towerRepeatRatio(k - 1))
    expect(towerRepeatRatio(50)).toBe(0)
  })

  it('noteRepeat 跨自然日自动清零', () => {
    const t = useTower()
    const d0 = towerDayKey(new Date('2026-10-05T01:00:00Z').getTime())
    expect(t.noteRepeat(d0 * 86_400_000)).toBe(0)
    expect(t.noteRepeat(d0 * 86_400_000 + 3600_000)).toBe(1)
    expect(t.repeatCount).toBe(2)
    expect(t.noteRepeat((d0 + 1) * 86_400_000)).toBe(0)
    expect(t.repeatCount).toBe(1)
    expect(t.repeatDay).toBe(d0 + 1)
  })

  it('checkpoint = topFloor 下方不超过 9 层的整十层;从头则为 0', () => {
    expect(towerCheckpoint(0)).toBe(0)
    expect(towerCheckpoint(1)).toBe(0)
    expect(towerCheckpoint(9)).toBe(0)
    expect(towerCheckpoint(10)).toBe(10)
    expect(towerCheckpoint(19)).toBe(10)
    expect(towerCheckpoint(20)).toBe(20)
    expect(towerCheckpoint(25)).toBe(20)
    expect(towerCheckpoint(30)).toBe(30)
    expect(towerCheckpoint(39)).toBe(30)
    expect(towerCheckpoint(100)).toBe(100)
  })

  it('实战:首通发灵石(幂等),重复层 ≤20% 且再衰减;topFloor 不被重复层抬高', () => {
    const t = useTower()
    const res = useResources()
    const winSeed = findWinSeed(1)
    expect(winSeed, '第 1 层应存在可胜的种子').toBeGreaterThan(0)

    expect(beginTowerRun().ok).toBe(true)
    expect(t.currentFloor).toBe(1)

    // 首通第 1 层
    const before1 = gnValue(res.spiritStone)
    const fb1 = fightTowerFloor(createRandom(winSeed))!
    expect(fb1.win).toBe(true)
    expect(fb1.firstClear).toBe(true)
    expect(t.topFloor).toBe(1)
    expect(t.currentFloor).toBe(2)
    const firstStone = gnValue(stoneByTier(1, TOWER_FIRST_STONE_N))
    expect(gnValue(res.spiritStone) - before1).toBeCloseTo(firstStone, 6)

    // 深层必败(层数无限,escalation 把敌影推到不可逾)→ 退回 checkpoint,无罚
    t.setFloor(500)
    const before2 = gnValue(res.spiritStone)
    const player = usePlayer()
    player.winStreak = 7
    const fbLose = fightTowerFloor(createRandom(1))!
    expect(fbLose.win).toBe(false)
    expect(fbLose.retreatedTo).toBe(1)
    expect(t.currentFloor).toBe(1)
    expect(t.topFloor).toBe(1)
    expect(gnValue(res.spiritStone)).toBeCloseTo(before2, 6) // 败不扣灵石
    expect(player.winStreak).toBe(7) // 败不清连胜

    // 再破第 1 层 = 重复层(第 1 场):≤ 首通 20%
    const before3 = gnValue(res.spiritStone)
    const fb2 = fightTowerFloor(createRandom(winSeed))!
    expect(fb2.win).toBe(true)
    expect(fb2.firstClear).toBe(false)
    const rep1 = gnValue(res.spiritStone) - before3
    expect(rep1).toBeGreaterThan(0)
    expect(rep1).toBeLessThanOrEqual(firstStone * 0.2 + 1e-9)
    expect(t.repeatCount).toBe(1)
    expect(t.topFloor).toBe(1)

    // 再退再打 = 重复层(第 2 场):在第 1 场基础上继续衰减
    t.setFloor(500)
    fightTowerFloor(createRandom(1))
    const before4 = gnValue(res.spiritStone)
    const fb3 = fightTowerFloor(createRandom(winSeed))!
    const rep2 = gnValue(res.spiritStone) - before4
    expect(fb3.firstClear).toBe(false)
    expect(rep2).toBeLessThan(rep1)
  })

  it('守将首通加发装备(品阶随层),重复守将不再发装备', () => {
    gearUp()
    const t = useTower()
    const inv = useInventory()
    beginTowerRun()
    t.setFloor(10)
    const winSeed = findWinSeed(10, 300)
    expect(winSeed, '满装玩家应能打过第 10 层守将').toBeGreaterThan(0)

    const itemsBefore = inv.items.length
    const fb = fightTowerFloor(createRandom(winSeed))!
    expect(fb.win).toBe(true)
    expect(fb.guardian).toBe(true)
    expect(fb.firstClear).toBe(true)
    expect(fb.equipGained).toBe(true)
    expect(inv.items.length).toBe(itemsBefore + 1)
    expect(t.topFloor).toBe(10)

    // 败回 checkpoint(守将层本身)再打:重复守将,不发装备
    t.setFloor(500)
    fightTowerFloor(createRandom(1))
    expect(t.currentFloor).toBe(10)
    const itemsBefore2 = inv.items.length
    const fb2 = fightTowerFloor(createRandom(winSeed))!
    expect(fb2.firstClear).toBe(false)
    expect(fb2.guardian).toBe(true)
    expect(fb2.equipGained).toBe(false)
    expect(inv.items.length).toBe(itemsBefore2)
  })

  it('checkpoint 跳层不补发首通:从 checkpoint 重打过的层只算重复,topFloor 不动', () => {
    gearUp()
    const t = useTower()
    t.markFirstClear(15)
    beginTowerRun()
    expect(t.currentFloor).toBe(10) // 15 下方不超过 9 层的整十层
    const winSeed = findWinSeed(10, 300)
    expect(winSeed).toBeGreaterThan(0)
    const fb = fightTowerFloor(createRandom(winSeed))!
    expect(fb.win).toBe(true)
    expect(fb.firstClear).toBe(false) // 第 10 层早已首通,跳层不补
    expect(t.topFloor).toBe(15)
  })

  it('历练在途时拒登塔;收塔零代价', () => {
    const adv = useAdventure()
    adv.startSession(adv.unlocked[0], Date.now())
    expect(beginTowerRun()).toMatchObject({ ok: false })
    adv.endSession(Date.now())
    expect(beginTowerRun().ok).toBe(true)
    retreatTowerRun()
    expect(useTower().currentFloor).toBe(0)
  })
})

describe('镇虚塔 · 持久化与坏档自愈', () => {
  it('坏字段逐项夹回:topFloor/recent/计数自愈,recent 不许声称超过 topFloor', () => {
    freshStores()
    localStorage.setItem('guixu.tower', JSON.stringify({
      topFloor: '坏',
      clearedRecent: [3, 'x', -1, 3, 99.5, 7],
      repeatDay: 'y',
      repeatCount: -4
    }))
    const t = useTower()
    expect(t.topFloor).toBe(0)
    expect(t.clearedRecent).toEqual([]) // 全部非法或高于 topFloor
    expect(t.repeatDay).toBe(0)
    expect(t.repeatCount).toBe(0)
  })

  it('合法档保留且去重裁剪;坏 JSON 不崩店', () => {
    freshStores()
    localStorage.setItem('guixu.tower', JSON.stringify({
      topFloor: 12, clearedRecent: [12, 11, 11, 1], repeatDay: 20000, repeatCount: 3
    }))
    let t = useTower()
    expect(t.topFloor).toBe(12)
    expect(t.clearedRecent).toEqual([12, 11, 1])
    expect(t.repeatCount).toBe(3)

    freshStores()
    localStorage.setItem('guixu.tower', '{不是JSON')
    t = useTower()
    expect(t.topFloor).toBe(0)
    expect(Array.isArray(t.clearedRecent)).toBe(true)
  })

  it('会话态不落盘:重开页面从 checkpoint 起,首通战绩仍在', async () => {
    freshStores()
    const t = useTower()
    t.markFirstClear(33)
    t.setFloor(34)
    t.setFeedback(null)
    await nextTick() // $subscribe 默认 flush:'pre',微任务后才把写推进队列
    flushSaveWrites()
    // 重新 hydrate(模新店/刷新):只有 pick 的四个字段回来
    const raw = localStorage.getItem('guixu.tower')!
    expect(raw).toContain('topFloor')
    expect(raw).toContain('33')
    expect(raw).not.toContain('currentFloor')
    freshStores()
    localStorage.setItem('guixu.tower', raw)
    const t2 = useTower()
    expect(t2.topFloor).toBe(33)
    expect(t2.currentFloor).toBe(0)
    expect(towerCheckpoint(t2.topFloor)).toBe(30)
  })

  it('镇虚塔是永恒之塔:本店没有 resetForRebirth,转世清世名单不挂它', () => {
    freshStores()
    const t = useTower()
    t.markFirstClear(41)
    expect('resetForRebirth' in t).toBe(false)
  })
})

describe('镇虚塔 · 收益平衡(同 balanceAudit.spec.ts 口径)', () => {
  // 同阶历练每时:20s/遇 → 180 场 × n=3/胜 × 胜率 0.9 = 486 n(balanceAudit 同式)。
  // 挂机不产灵石;塔收益以玩家本阶 stoneByTier(…,1) 为 1 n 归一。
  const BASELINE_N_PER_HOUR = (3600 / TOWER_FIGHT_SECS) * 3 * TOWER_BALANCE_WIN
  const CAP_N_PER_HOUR = BASELINE_N_PER_HOUR * 1.5

  /** 从第 1 层爬到打不过为止(墙在 W):首通总 n(本阶归一),含止步的一场败战耗时 */
  function climbRateNEq(W: number, major = 0): number {
    let total = 0
    for (let f = 1; f <= W; f++) {
      total += TOWER_FIRST_STONE_N * STONE_TIER_GROWTH ** (towerAnchorTier(major, f) - (major + 1))
    }
    const hours = ((W + 1) * TOWER_FIGHT_SECS) / 3600
    return total / hours
  }

  it('首通冲刺:任意墙高的期望灵石/时 ≤ 同阶挂机+历练的 1.5 倍', () => {
    const walls = [1, 2, 5, 9, 10, 11, 20, 30, 50, 100, 200, 500, 2000]
    for (const major of [0, 4, 8, 10]) {
      for (const W of walls) {
        const rate = climbRateNEq(W, major)
        expect(rate, `major${major} 墙${W}: ${rate.toFixed(1)} n/h 超过 1.5 倍线 ${CAP_N_PER_HOUR}`)
          .toBeLessThanOrEqual(CAP_N_PER_HOUR + 1e-9)
      }
    }
  })

  it('极限上界:塔内最高锚定阶(本阶+1)的边际首通速率仍在 1.5 倍线内', () => {
    const marginal = TOWER_FIRST_STONE_N * STONE_TIER_GROWTH ** TOWER_TIER_AHEAD * (3600 / TOWER_FIGHT_SECS)
    expect(marginal).toBeLessThanOrEqual(CAP_N_PER_HOUR)
  })

  it('重复刷层:最肥的首场重复速率也低于同阶历练本身;当日无限刷总和有硬上界', () => {
    // 已清层取保守胜率 0.9,取最高锚定阶(本阶+1)
    const repeatFirstHour =
      TOWER_FIRST_STONE_N * STONE_TIER_GROWTH ** TOWER_TIER_AHEAD *
      TOWER_REPEAT_RATIO * TOWER_BALANCE_WIN * (3600 / TOWER_FIGHT_SECS)
    expect(repeatFirstHour).toBeLessThan(BASELINE_N_PER_HOUR)
    // 当日重复序列 0.15 × 0.6^k 的无穷和(最高阶):2×1.9×0.15/0.4 = 1.425 n
    const dailySum =
      TOWER_FIRST_STONE_N * STONE_TIER_GROWTH ** TOWER_TIER_AHEAD *
      TOWER_REPEAT_RATIO / (1 - 0.6)
    expect(dailySum).toBeLessThan(3)
  })
})
