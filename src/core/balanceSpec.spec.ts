import { describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { useInventory } from '@/stores/inventory'
import { profileFromLegacy } from './linggenGen'
import { generateEquipment, GEAR_SHARE, gearRebaseRatio } from './equipGen'
import { buildPlayerSnap } from './playerSnap'
import { makeEnemySnap, resolveCombat } from './combat'
import { dangerFactor } from './exploration'
import { createRandom } from '@/utils/random'
import { regionDef } from '@/data/regions'
import { enemyDef } from '@/data/enemies'
import { SLOTS } from '@/data/slots'
import { majorCombatFactor } from './formulas'
import { COMBAT_MAJOR_GROWTH, LATE_COMBAT_GROWTH, DAO_FRUIT_COMBAT_CAP } from '@/data/constants'

/**
 * 难度曲线守卫(上界侧)。
 *
 * 与 `winrate.spec.ts` 分工:
 *   · winrate.spec 守**下界** —— 「不许有打不过的墙」(小怪≥90%、首领≥60%)。
 *   · 本文件守**上界与体感** —— 把「战力碾压、关卡无挑战」变成红灯:
 *     秒杀(中位回合过低)、无损(首领对局满血)、挑战随阶塌陷、数值指数膨胀。
 *
 * 探针一律读真实 `resolveCombat / makeEnemySnap / dangerFactor`,绝不自己抄一份系数 ——
 * 抄的那份会与线上漂移,测出来的绿灯就是假的。
 */

function equipped(major: number, tier: number, rank = 3) {
  freshStores()
  const p = usePlayer()
  p.initCharacter('x', profileFromLegacy('fire'))
  p.major = major; p.sub = 9
  const inv = useInventory(); inv.unlocked = true
  let i = 0
  for (const s of SLOTS) {
    const it = generateEquipment(tier, createRandom(11 + i * 17), rank, 1_000_000 + i)
    inv.items.push(it); inv.equipped[s.id] = it.uid; i++
  }
  return p
}

const REGION_IDS = [
  'r_qingyun', 'r_snakemount', 'r_ashfield', 'r_moonlake', 'r_shadowvale', 'r_bloodcity',
  'r_voidrift', 'r_dharma', 'r_xianmen', 'r_galaxy', 'r_daochasm', 'r_guixu',
  'r_zhuixu', 'r_chaosheng', 'r_weiming',
  // 余波章六区:同档(tier12 区 / tier11 敌),danger 升到 4~5,一并纳入曲线守卫
  'r_tiebei', 'r_xingpu', 'r_zhaoyin', 'r_mingjing', 'r_kongbai', 'r_dongtou'
]

interface Sample { winRate: number; medianRounds: number; avgHp: number }

/** 真跑 N 场取样:胜率 / 中位回合 / 平均残血比例 */
function sample(ps: ReturnType<typeof buildPlayerSnap>, enemyId: string, danger: number, N = 24): Sample {
  const rounds: number[] = []
  let win = 0, hp = 0
  for (let k = 0; k < N; k++) {
    const r = resolveCombat(ps, makeEnemySnap(enemyDef(enemyId), danger), createRandom(9000 + k))
    if (r.win) win++
    rounds.push(r.rounds); hp += r.playerHpPct
  }
  rounds.sort((a, b) => a - b)
  return { winRate: win / N, medianRounds: rounds[Math.floor(N / 2)], avgHp: hp / N }
}

describe('难度曲线 · 上界与体感约束', () => {
  it('末段不是秒杀:全阶小怪中位回合 ≥3、首领中位回合 ≥5', () => {
    for (const id of REGION_IDS) {
      const region = regionDef(id)!
      const p = equipped(region.minMajor, region.tier)
      const ps = buildPlayerSnap()
      const danger = dangerFactor(region)
      // 点名池里的每一种都要测:后补的杂兵若只写在 enemies[1],原先这条守卫根本看不见。
      for (const mobId of region.enemies) {
        const mob = sample(ps, mobId, danger)
        expect(mob.medianRounds, `${region.name} 小怪 ${mobId} 中位 ${mob.medianRounds} 回合 —— 1~2 回合秒杀`)
          .toBeGreaterThanOrEqual(3)
      }
      const boss = sample(ps, region.boss, danger)
      expect(boss.medianRounds, `${region.name} 首领中位 ${boss.medianRounds} 回合 —— 首领被秒,关卡无挑战`)
        .toBeGreaterThanOrEqual(5)
      void p
    }
  }, 60_000)

  it('末段有代价:后期(tier≥6)首领对局要真掉血,不给满血碾压', () => {
    // 低阶(tier≤4)首领的攻击力本就穿不透同期玩家的防御,那是有意的「新手护城河」,
    // 不属本守卫辖域 —— 「末段有代价」管的是后期。故只扫 tier≥6 的区间。
    const late: number[] = []
    for (const id of REGION_IDS) {
      const region = regionDef(id)!
      if (region.tier < 6) continue
      const p = equipped(region.minMajor, region.tier)
      const ps = buildPlayerSnap()
      const boss = sample(ps, region.boss, dangerFactor(region))
      expect(boss.avgHp, `${region.name}(tier${region.tier}) 首领对局平均残血 ${boss.avgHp.toFixed(2)} —— 满血碾压,毫无风险`)
        .toBeLessThanOrEqual(0.98)
      late.push(boss.avgHp)
      void p
    }
    // 单区不碾压还不够:后期整体也必须是一路硬仗(不是靠某一个硬区撑门面)
    const avg = late.reduce((a, b) => a + b, 0) / late.length
    expect(avg, `后期首领平均残血 ${avg.toFixed(3)} —— 后期整体偏软,挑战塌陷`)
      .toBeLessThanOrEqual(0.9)
  }, 60_000)

  it('挑战不随阶塌陷:小怪胜率全阶极差 ≤0.10(不出现「后期白给」)', () => {
    const rates: number[] = []
    for (const id of REGION_IDS) {
      const region = regionDef(id)!
      equipped(region.minMajor, region.tier)
      const ps = buildPlayerSnap()
      for (const mobId of region.enemies) rates.push(sample(ps, mobId, dangerFactor(region), 16).winRate)
    }
    const spread = Math.max(...rates) - Math.min(...rates)
    expect(spread, `小怪胜率极差 ${spread.toFixed(3)}(各阶 ${rates.map((r) => (r * 100).toFixed(0)).join('/')})—— 挑战随阶塌陷`)
      .toBeLessThanOrEqual(0.10)
  }, 60_000)
})

describe('数值膨胀守卫(常量侧)', () => {
  it('终局基础倍率被收敛:major0→11 的战斗因子有界(温和收敛,非指数爆表)', () => {
    const terminal = majorCombatFactor(11)
    // 旧曲线 3.6^9×4.4^2 ≈ 1.97e6;新曲线 3.0^9×2.25^2 ≈ 9.96e4。
    expect(terminal, `终局战斗因子 ${terminal.toExponential(2)} —— 后期指数膨胀回归`).toBeLessThan(1.5e5)
    expect(terminal, '终局倍率被压得过狠,后期成长感丢失').toBeGreaterThan(5e4)
  })

  it('仙界不比人间陡:LATE_COMBAT_GROWTH < COMBAT_MAJOR_GROWTH', () => {
    expect(LATE_COMBAT_GROWTH).toBeLessThan(COMBAT_MAJOR_GROWTH)
  })

  it('装备不再架空境界:单槽份额被钉在标定态,且不含隐藏 ×3', () => {
    // 单槽有效份额 = GEAR_SHARE(无额外 ×3);历史漂到 0.45×3=1.35,装备 flats 曾在 8 槽下
    // 累到 4~6 倍基准,是「战力碾压」的核心溢出面。这里把上界钉死,防止再次漂移。
    expect(GEAR_SHARE).toBeLessThanOrEqual(0.35)
    expect(GEAR_SHARE).toBeGreaterThanOrEqual(0.2)
  })

  it('道果 on-top 乘区有上界:不再随转世无限复利', () => {
    expect(DAO_FRUIT_COMBAT_CAP).toBeGreaterThan(0)
    expect(DAO_FRUIT_COMBAT_CAP).toBeLessThanOrEqual(2.0)
  })
})

describe('装备存档自愈(零迁移)', () => {
  it('无 tier 的老装备经 sanitize 后,flats 归一到当前曲线(±1 取整)', () => {
    freshStores()
    const inv = useInventory()
    inv.unlocked = true
    for (let tier = 1; tier <= 12; tier++) {
      const fresh = generateEquipment(tier, createRandom(500 + tier), 3, 7_000_000 + tier)
      const ratio = gearRebaseRatio(tier, fresh.templateId, fresh.qualityRank)
      // 造一件「旧曲线绝对值、无 tier」的老装备:oldFlats = newFlats / ratio
      const legacy = {
        ...fresh,
        attack: Math.round(fresh.attack / ratio),
        defense: Math.round(fresh.defense / ratio),
        maxHp: Math.round(fresh.maxHp / ratio)
      }
      delete (legacy as { tier?: number }).tier
      inv.items = [legacy]
      inv.sanitize()
      const healed = inv.items[0]
      expect(healed.tier, `tier${tier} 反演失败`).toBe(tier)
      // 三字段都应回到新曲线基准(容差 1,来自两轮取整)
      expect(Math.abs(healed.attack - fresh.attack), `tier${tier} 攻击未归一`).toBeLessThanOrEqual(1)
      expect(Math.abs(healed.defense - fresh.defense), `tier${tier} 防御未归一`).toBeLessThanOrEqual(1)
      expect(Math.abs(healed.maxHp - fresh.maxHp), `tier${tier} 气血未归一`).toBeLessThanOrEqual(2)
    }
  })

  it('已带 tier 的新装备再跑 sanitize 幂等(不被二次缩放)', () => {
    freshStores()
    const inv = useInventory()
    inv.unlocked = true
    const it = generateEquipment(8, createRandom(1), 4, 8_000_001)
    inv.items = [it]
    inv.sanitize()
    const once = inv.items[0]
    inv.items = [once]
    inv.sanitize()
    const twice = inv.items[0]
    expect(twice.attack).toBe(once.attack)
    expect(twice.defense).toBe(once.defense)
    expect(twice.maxHp).toBe(once.maxHp)
  })
})
