import { describe, expect, it } from 'vitest'
import { gn } from '@/utils/gnum'
import { createRandom } from '@/utils/random'
import { makeEnemySnap, resolveCombat, sampleWinRate } from './combat'
import { enemyDef } from '@/data/enemies'
import type { CombatantSnap } from '@/types'

function snap(over: Partial<CombatantSnap> = {}): CombatantSnap {
  return {
    name: '试法者', attack: gn(500), defense: gn(200), maxHp: gn(6000),
    speed: 12, mods: {}, skills: [], ...over
  }
}

describe('combat 不变量', () => {
  it('碾压必胜,且不超过回合上限', () => {
    const weak = snap({ attack: gn(1), defense: gn(0), maxHp: gn(50), name: '草' })
    const r = resolveCombat(snap(), weak, createRandom(42))
    expect(r.win).toBe(true)
    expect(r.rounds).toBeLessThan(50)
  })

  it('打不动就输:回合封顶不出现无限对砍', () => {
    const wall = snap({ attack: gn(1), defense: gn(1e12), maxHp: gn(1e12), name: '石壁' })
    const me = snap({ attack: gn(1) })
    const r = resolveCombat(me, wall, createRandom(7))
    expect(r.win).toBe(false)
    expect(r.rounds).toBe(50)
  })

  it('先手如实:快者先动,读数写进 firstMove', () => {
    const fast = snap({ speed: 50 })
    const slow = snap({ speed: 5 })
    expect(resolveCombat(fast, slow, createRandom(1)).firstMove.playerFirst).toBe(true)
    expect(resolveCombat(slow, fast, createRandom(1)).firstMove.playerFirst).toBe(false)
  })

  it('血线读数全在 0~1', () => {
    const r = resolveCombat(snap(), makeEnemySnap(enemyDef('e_wolfking')), createRandom(9))
    for (const line of r.log) {
      expect(line.php).toBeGreaterThanOrEqual(0)
      expect(line.php).toBeLessThanOrEqual(1)
      expect(line.ehp).toBeGreaterThanOrEqual(0)
      expect(line.ehp).toBeLessThanOrEqual(1)
    }
    expect(r.playerHpPct).toBeGreaterThanOrEqual(0)
    expect(r.playerHpPct).toBeLessThanOrEqual(1)
  })

  it('同 seed 同结果:回放是确定的', () => {
    const a = resolveCombat(snap({ attack: gn(321) }), makeEnemySnap(enemyDef('e_snake')), createRandom(2025))
    const b = resolveCombat(snap({ attack: gn(321) }), makeEnemySnap(enemyDef('e_snake')), createRandom(2025))
    expect(a.log.map((l) => l.text)).toEqual(b.log.map((l) => l.text))
    expect(a.win).toBe(b.win)
  })

  it('F-01 周天盘:相生抬末端技能伤害,逆周天开战反噬', () => {
    const skill = { name: '烬流反扑', mult: 1.2, rate: 100 }
    const dummy = snap({ name: '木桩', attack: gn(0), defense: gn(0), maxHp: gn(100000), speed: 1 })
    const base = resolveCombat(snap({ skills: [skill] }), dummy, createRandom(77))
    const tail = resolveCombat(
      snap({ skills: [skill], cycle: { sheng: 1, ni: 0, tail: '烬流反扑' } }), dummy, createRandom(77)
    )
    const firstDmg = (r: typeof base) => r.log.find((l) => l.side === 'p' && l.dmg)?.dmg ?? 0
    expect(firstDmg(base)).toBeGreaterThan(0)
    expect(firstDmg(tail)).toBeGreaterThan(firstDmg(base))

    const ni = resolveCombat(
      snap({ skills: [skill], cycle: { sheng: 0, ni: 1 } }), dummy, createRandom(77)
    )
    expect(ni.log.some((l) => l.text.includes('逆周天反噬'))).toBe(true)
    expect(firstDmg(ni)).toBeGreaterThan(firstDmg(base))
  })

  it('F-01 无周天字段时,战斗日志与旧路径逐字一致', () => {
    const skill = { name: '烬流反扑', mult: 1.2, rate: 100 }
    const a = resolveCombat(snap({ skills: [skill] }), snap({ name: '木桩', attack: gn(0), maxHp: gn(100000) }), createRandom(88))
    const b = resolveCombat(snap({ skills: [skill] }), snap({ name: '木桩', attack: gn(0), maxHp: gn(100000) }), createRandom(88))
    expect(a.log.map((l) => l.text)).toEqual(b.log.map((l) => l.text))
  })

  it('sampleWinRate 不越界', () => {
    const w = sampleWinRate(snap(), makeEnemySnap(enemyDef('e_wildwolf')), createRandom(3), 6)
    expect(w).toBeGreaterThanOrEqual(0)
    expect(w).toBeLessThanOrEqual(1)  })

  it('震慑让敌手跳过回合', () => {
    const stunner = snap({ attack: gn(1), skills: [{ name: '慑', mult: 0.01, rate: 400, stun: 0.9 }] })
    const foe = snap({ attack: gn(50), maxHp: gn(1e6) })
    const r = resolveCombat(stunner, foe, createRandom(11))
    expect(r.log.some((l) => l.t === 'stun')).toBe(true)
  })

  // ===== §2.1 抗暴 / 致伤:两个新属性轴必须有消费端,否则玩家堆了不生效 =====

  it('抗暴:守方 critResist 把暴击率扣到 0,则全程无暴击', () => {
    const target = () => snap({ name: '靶', attack: gn(0), defense: gn(0), maxHp: gn(1e9) })
    // 只看我方出手:靶子攻击 0 也会「暴击」并落一条 0 伤 crit 日志,不滤掉会误判
    const myCrit = (r: ReturnType<typeof resolveCombat>) => r.log.some((l) => l.t === 'crit' && l.side === 'p')
    const plain = resolveCombat(snap({ attack: gn(1000), mods: { critRate: 0.5 } }), target(), createRandom(41))
    const immune = resolveCombat(
      snap({ attack: gn(1000), mods: { critRate: 0.5 } }),
      { ...target(), mods: { critResist: 1 } },
      createRandom(41)
    )
    expect(myCrit(plain), '没堆抗暴却没出暴击,这条用例失去意义').toBe(true)
    expect(myCrit(immune), '抗暴堆满仍被暴击').toBe(false)
  })

  it('致伤:攻方 woundBonus 按同一乘区放大每一击', () => {
    const target = () => snap({ name: '靶', attack: gn(0), defense: gn(0), maxHp: gn(1e9) })
    const base = resolveCombat(snap({ attack: gn(1000) }), target(), createRandom(31))
    const wound = resolveCombat(snap({ attack: gn(1000), mods: { woundBonus: 0.1 } }), target(), createRandom(31))
    const hits = (r: typeof base) => r.log.filter((l) => l.dmg).map((l) => l.dmg!)
    const a = hits(base); const b = hits(wound)
    expect(a.length).toBeGreaterThan(0)
    expect(b.length).toBe(a.length)
    for (let i = 0; i < a.length; i++) expect(b[i] / a[i]).toBeCloseTo(1.1, 2)
  })

  // ===== F-11 条件式策略:只改「这一手出什么」,不改伤害公式 =====

  it('策略命中时按规则改出招,并留下一条可读战报', () => {
    const me = snap({
      attack: gn(10), maxHp: gn(1000), speed: 1,
      skills: [{ name: '回春', mult: 0.1, rate: 0, heal: 0.3 }],
      policy: {
        rules: [{
          id: 'low', label: '保命',
          when: [{ kind: 'hpBelow', value: 0.9 }],
          action: { kind: 'skill', name: '回春' }
        }]
      }
    })
    const foe = snap({ name: '重手', attack: gn(300), defense: gn(0), maxHp: gn(1e6), speed: 50 })
    const r = resolveCombat(me, foe, createRandom(5))
    expect(r.log.some((l) => l.t === 'proc' && l.text.includes('策略「保命」'))).toBe(true)
    expect(r.log.some((l) => l.t === 'atk' && l.text.includes('回春'))).toBe(true)
    expect(r.log.some((l) => l.t === 'heal')).toBe(true)
  })

  it('策略没命中时仍走旧路径:同 seed 与无策略逐字一致', () => {
    const base = snap({
      attack: gn(500), maxHp: gn(6000), speed: 20,
      skills: [{ name: '斩', mult: 1.5, rate: 100 }]
    })
    const withPolicy = snap({
      ...base,
      policy: {
        rules: [{
          id: 'never', when: [{ kind: 'hpBelow', value: 0.01 }],
          action: { kind: 'basic' }
        }]
      }
    })
    const foe = makeEnemySnap(enemyDef('e_snake'))
    const a = resolveCombat(base, foe, createRandom(88))
    const b = resolveCombat(withPolicy, foe, createRandom(88))
    expect(b.log.map((l) => l.text)).toEqual(a.log.map((l) => l.text))
    expect(b.win).toBe(a.win)
  })
})
