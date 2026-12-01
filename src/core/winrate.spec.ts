import { describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { useInventory } from '@/stores/inventory'
import { profileFromLegacy } from './linggenGen'
import { generateEquipment } from './equipGen'
import { buildPlayerSnap } from './playerSnap'
import { makeEnemySnap, resolveCombat, sampleWinRate } from './combat'
import { dangerFactor } from './exploration'
import { createRandom } from '@/utils/random'
import { gn } from '@/utils/gnum'
import { regionDef } from '@/data/regions'
import { enemyDef } from '@/data/enemies'
import { SLOTS } from '@/data/slots'
import { ACTION_COST, MAX_ROUNDS } from '@/data/tables/battleConst'
import { BOSSES } from '@/data/tables/bosses'

/**
 * 可打性回归:各阶「满装玩家」对同阶小怪/首领的胜率。
 *
 * 为什么要有这条:装备强度这件事,靠读数值算比值是看不出来的。
 * 上一轮把 GEAR_SHARE 设成 0.22 时,所有比值看着都合理,
 * 实测却是「tier 6 首领 0%」—— 一条悬崖,不是一条曲线。
 * 只有真跑战斗才看得见。所以这项测的是**实测胜率**,不是公式。
 *
 * 门槛刻意宽松:小怪必须稳过(≥90%),首领允许是硬仗(≥60%)。
 * 这不是「保证玩家必胜」的测试,是「不该出现打不过的墙」的测试 ——
 * 危险度该是梯度,不是开关。
 */

function equipped(major: number, tier: number, rank = 3) {
  freshStores()
  const p = usePlayer()
  p.initCharacter('x', profileFromLegacy('fire'))
  p.major = major; p.sub = 9
  const inv = useInventory(); inv.unlocked = true
  let i = 0
  for (const s of SLOTS) {
    const it = generateEquipment(tier, createRandom(11 + i * 17), rank)
    inv.items.push(it); inv.equipped[s.id] = it.uid; i++
  }
  return p
}

const REGION_IDS = [
  'r_qingyun', 'r_snakemount', 'r_ashfield', 'r_moonlake', 'r_shadowvale', 'r_bloodcity',
  'r_voidrift', 'r_dharma', 'r_xianmen', 'r_galaxy', 'r_daochasm', 'r_guixu',
  // 2026-10 扩充:归墟余域三区,同档(tier12 区 / tier11 敌 / danger4)也要实测,不能只靠读数
  'r_zhuixu', 'r_chaosheng', 'r_weiming',
  // 余波章六区:仍是 tier12 区 / tier11 敌,但 danger 更高(4~5),必须同档实测
  'r_tiebei', 'r_xingpu', 'r_zhaoyin', 'r_mingjing', 'r_kongbai', 'r_dongtou'
]

describe('各阶可打性', () => {
  it('满装玩家在任何一阶都不该撞上「打不过」的墙', () => {
    for (const id of REGION_IDS) {
      const region = regionDef(id)
      expect(region, `区域 ${id} 不存在`).toBeTruthy()
      if (!region) continue
      const p = equipped(region.minMajor, region.tier)
      const ps = buildPlayerSnap()
      // 探针必须读真实系数,不能自己抄一份 —— 抄的那份会与线上漂移,
      // 于是「测出来打不过」可能只是探针的问题,不是游戏的问题。
      const danger = dangerFactor(region)
      // 逐个点名小怪实测:只测 enemies[0] 会漏掉后补进来的杂兵(2026-11 六、七章新增了四种),
      // 而它们在遭遇池里与首位同等出场,没被测到就是「写了没人管」。
      for (const mobId of region.enemies) {
        const mobRate = sampleWinRate(ps, makeEnemySnap(enemyDef(mobId), danger), createRandom(5), 12)
        expect(mobRate, `tier ${region.tier} ${region.name} 小怪 ${mobId} 胜率 ${(mobRate * 100).toFixed(0)}% —— 满装还打不过小怪,装备跟不上`)
          .toBeGreaterThanOrEqual(0.9)
      }
      const bossRate = sampleWinRate(ps, makeEnemySnap(enemyDef(region.boss), danger), createRandom(9), 12)
      expect(bossRate, `tier ${region.tier} ${region.name} 首领胜率 ${(bossRate * 100).toFixed(0)}% —— 首领可以是硬仗,但不该是墙`)
        .toBeGreaterThanOrEqual(0.6)
      void p
    }
  }, 30_000)

  it('危险度是梯度而非开关(同装下 danger 高一级,胜率该降但不该归零)', () => {
    const p = equipped(9, 10)
    const ps = buildPlayerSnap()
    const boss = enemyDef(regionDef('r_galaxy')!.boss)
    const low = sampleWinRate(ps, makeEnemySnap(boss, 1.0), createRandom(3), 12)
    const high = sampleWinRate(ps, makeEnemySnap(boss, 1.25), createRandom(3), 12)
    expect(low).toBeGreaterThanOrEqual(high)
    // 高一档危险度不该直接把胜率打到 0 —— dangerFactor 系数曾被设成 0.12,
    // dangerMult 1.4 时胜率直接 0%,那等于把区域做成了一道门。
    expect(high, '危险度 1.25 倍就把胜率压到 0,说明系数过陡').toBeGreaterThan(0)
    void p
  }, 30_000)
})

/**
 * 战斗四公式(规格书 §3.1/§3.2/§2.2)落到既有 combat.resolveCombat 之后,
 * 「技巧 > 数值」必须是可复现的硬不变量:
 *   ① 正确配装(速度抢先手 + 真元 ≥10000 + 控制链)的低战力队伍,
 *      能无伤击败高战力但速度低/抗性不足的 BOSS;
 *   ② 纯堆战力但真元 <10000 的队伍技能断档,再高的攻击也留不住命;
 *   ③ 控制能力值 ≤ 抗性时控制完全无效,只掉血。
 * 这些断言锚定的是规格书灵魂,不是某一版数值 —— 换装换境也不该翻。
 */
describe('战斗四公式 · 技巧 > 数值(§3)', () => {
  const boss = BOSSES.find((b) => b.id === 'sancaitongzi')!

  /** 控制链:能力值恰好越过散财童子抗性(§3.3 模板),高频发动以保证每回合都续控 */
  const charmChain = {
    name: '彩虹', mult: 0.2, rate: 1_000_000,
    controlType: '魅惑' as const, controlValue: boss.resist.魅惑 + 1, controlRounds: 1
  }
  /** 低战力队伍:攻击平庸,但抢先手、真元按 §3.1 给足 */
  const team = (yuan: number) => ({
    name: '低战力队', attack: gn(400), defense: gn(0), maxHp: gn(4000), speed: 60,
    mods: {}, skills: [{ ...charmChain }], yuan
  })
  /** 高战力 BOSS:一击必杀,但速度低、魅惑抗性刚好被越过 —— 数值碾压也挡不住控制链 */
  const tyrant = {
    name: '高战力 BOSS', attack: gn(999_999), defense: gn(0), maxHp: gn(600), speed: boss.speed,
    mods: {}, skills: [], resists: { 魅惑: boss.resist.魅惑 }
  }

  it('抢先手 + 真元达标 + 控制链 → 低战力无伤通关高战力 BOSS', () => {
    const r = resolveCombat(team(60_000), tyrant, createRandom(20261005), { maxRounds: MAX_ROUNDS })
    expect(r.win, '控制链没生效,BOSS 反打致死').toBe(true)
    expect(r.playerHpPct, '魅惑链控应做到无伤').toBe(1)
    expect(r.firstMove.playerFirst).toBe(true)
    expect(r.log.some((l) => l.text.includes('控制生效'))).toBe(true)
    expect(r.log.some((l) => l.text.includes('跳过本回合行动'))).toBe(true)
  })

  it('真元 <10000 → 技能断档,无法 25 回合内取胜(§3.1)', () => {
    // 打不死的试金石:真元断档后无法续控,高战力 BOSS 反手即杀 —— 不是「输出不够」,是「技能没了」
    const tanky = { ...tyrant, maxHp: gn(1e9) }
    const r = resolveCombat(team(ACTION_COST * 4), tanky, createRandom(20261005), { maxRounds: MAX_ROUNDS })
    expect(r.log.some((l) => l.text.includes('真元不足'))).toBe(true)
    expect(r.win, '真元不足却仍然赢了,说明技能没有真正消耗真元').toBe(false)
    expect(r.playerHpPct).toBeLessThan(1)
  })

  it('控制能力值 ≤ 目标抗性 → 控制无效,只造成伤害(§3.2)', () => {
    const me = { ...team(60_000), skills: [{ ...charmChain, controlValue: boss.resist.魅惑 }] }
    const r = resolveCombat(me, tyrant, createRandom(7), { maxRounds: MAX_ROUNDS })
    expect(r.log.some((l) => l.text.includes('抗性不足'))).toBe(true)
    expect(r.log.some((l) => l.text.includes('控制生效'))).toBe(false)
    expect(r.playerHpPct, '控不住就该挨打').toBeLessThan(1)
  })

  it('同速时玩家先手(§3.1)', () => {
    const tie = { ...tyrant, speed: 60, attack: gn(0), maxHp: gn(1e9) }
    const r = resolveCombat(team(60_000), tie, createRandom(1), { maxRounds: MAX_ROUNDS })
    expect(r.firstMove.playerFirst).toBe(true)
  })
})
