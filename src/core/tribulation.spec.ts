import { describe, expect, it } from 'vitest'
import { gn } from '@/utils/gnum'
import { createRandom } from '@/utils/random'
import type { FinalStats } from './statsCalc'
import { buildTribulationPanel, traceTribulation, tribulationEstimate, tribulationKind } from './tribulation'
import { TRIB_RESIST_CAP } from '@/data/constants'
import { NO_RELIEF } from '@/data/linggen'
import { PILLS } from '@/data/pills'
import { buffDef } from '@/data/buffs'

function panelOf(mods: Record<string, number>, defMult = 1, hpMult = 1): FinalStats {
  return {
    attack: gn(100), defense: gn(7 * defMult), maxHp: gn(150 * hpMult), speed: 10,
    mods: mods as never, breakdown: []
  }
}

describe('渡劫推演', () => {
  it('劫型由境界固定导出:预览说什么劫,结算就是什么劫', () => {
    for (let m = 0; m < 12; m++) {
      expect(tribulationKind(m)).toBe(tribulationKind(m))
    }
    expect(tribulationKind(3).id).toBe(tribulationKind(3).id)
  })

  it('减免封顶 0.8,堆再多也留一分天意', () => {
    const p = buildTribulationPanel(panelOf({ tribulationResist: 5 }), NO_RELIEF, 5)
    expect(p.resist).toBeCloseTo(TRIB_RESIST_CAP, 10)
  })

  it('三维折算有上限:防/血堆成山也只换 18%/35%', () => {
    const p = buildTribulationPanel(panelOf({}, 1000, 1000), NO_RELIEF, 0)
    expect(p.resist).toBeLessThanOrEqual(0.18 + 0.001)
    expect(p.pool).toBeLessThanOrEqual(1 + 0.35 + 0.001)
  })

  it('同面板同 seed:推演逐波一致(预估与结算同一入口)', () => {
    const panel = buildTribulationPanel(panelOf({ tribulationResist: 0.1 }, 2, 2), NO_RELIEF, 4)
    const a = traceTribulation(panel, 4, createRandom(777))
    const b = traceTribulation(panel, 4, createRandom(777))
    expect(a.lines).toEqual(b.lines)
    expect(a.survived).toBe(b.survived)
  })

  it('逆潮之劫禁疗:回生再高也无用', () => {
    const withHeal = { ...buildTribulationPanel(panelOf({ tribulationHeal: 0.9 }, 1, 1), NO_RELIEF, 1), regenFrac: 0.08 }
    // backflow 对应境界由劫型公式导出
    const backflowMajor = [0, 1, 2, 3, 4, 5, 6, 7, 8].find((m) => tribulationKind(m).noHeal) ?? 1
    const noHeal = traceTribulation(withHeal, backflowMajor, createRandom(1))
    const noHealNoRegen = traceTribulation({ ...withHeal, regenFrac: 0 }, backflowMajor, createRandom(1))
    expect(noHeal.lines).toEqual(noHealNoRegen.lines)
  })

  it('池子越厚,静态预估越高:与结算同向', () => {
    const weak = buildTribulationPanel(panelOf({ tribulationResist: 0 }, 1, 1), NO_RELIEF, 3)
    const strong = buildTribulationPanel(panelOf({ tribulationResist: 0.4 }, 3, 3), NO_RELIEF, 3)
    expect(tribulationEstimate(strong, 3)).toBeGreaterThan(tribulationEstimate(weak, 3))
  })

  it('减伤化劫:无灵根加成也走基础通道,且面板看得见', () => {
    const p = buildTribulationPanel(panelOf({ damageReduction: 0.5 }), NO_RELIEF, 0)
    expect(p.resist).toBeGreaterThan(0)
    expect(p.parts.join('|')).toContain('化劫')
  })

  it('减伤化劫:灵根带加成时取更高者,收益更大', () => {
    const base = buildTribulationPanel(panelOf({ damageReduction: 0.5 }), NO_RELIEF, 0)
    const rooted = buildTribulationPanel(
      panelOf({ damageReduction: 0.5 }), { ...NO_RELIEF, reductionToResist: 0.45 }, 0)
    expect(rooted.resist).toBeGreaterThan(base.resist)
    expect(rooted.parts.join('|')).toContain('灵根增算')
  })
})

// 渡劫护体 / 渡劫生机 曾「有读无源」:面板取用、数据无出处,两行恒为 0。
// 现由「渡劫丹」补上,这组守住「玩家真拿得到、拿到真进面板」这条链。
describe('渡劫:护体/生机的来源真的通到面板', () => {
  it('渡劫丹给出的 buff 真带这两个渡劫键', () => {
    const pill = PILLS.find((p) => p.id === 'p_dujie')
    expect(pill, '渡劫丹未登记').toBeTruthy()
    expect(pill!.kind).toBe('buff')
    const buff = buffDef(pill!.buffId ?? '')
    expect(buff, `渡劫丹引用的 buff ${pill!.buffId} 未注册`).toBeTruthy()
    expect(buff!.mods.tribulationShield ?? 0).toBeGreaterThan(0)
    expect(buff!.mods.tribulationHeal ?? 0).toBeGreaterThan(0)
  })

  it('服下渡劫丹(等价于 buffMods 入面板)后,池与按波回血都抬升', () => {
    const buff = buffDef('tribguard')!
    const withBuff = buildTribulationPanel(panelOf(buff.mods as Record<string, number>), NO_RELIEF, 3)
    const without = buildTribulationPanel(panelOf({}), NO_RELIEF, 3)
    expect(withBuff.pool).toBeGreaterThan(without.pool)
    expect(withBuff.regenFrac).toBeGreaterThan(without.regenFrac)
    expect(withBuff.parts.join('|')).toContain('渡劫护体')
  })
})

// ---------- 劫中抉择(standing order)----------
// 姿态在「气血池首次跌破 0 的当波」兑现一次。这里守住四条纪律:
// 不传 = 逐字旧行为;回池真兑现;弃劫只改失败形态不改承劫率;兑现不消耗 rng。
const BARE = { resist: 0, pool: 1, regenFrac: 0, parts: [] }
/** major=9 时 12 道、池 1.0 且无回复 —— 必死在第 3 道前后 */
const DOOM_MAJOR = 9

describe('劫中抉择:致命当波兑现', () => {
  it('不传 decision:与旧口径逐字一致(回归红线)', () => {
    const a = traceTribulation(BARE, DOOM_MAJOR, createRandom(777))
    expect(a.yielded).toBe(false)
    expect(a.decisionFired).toBe(false)
    expect(a.survived).toBe(false)
    expect(a.lines.some((l) => l.includes('姿态'))).toBe(false)
  })

  it('焚符/封韵付得起:同 seed 下真的兑现并回池', () => {
    for (const restore of [0.55, 0.35]) {
      const dead = traceTribulation(BARE, DOOM_MAJOR, createRandom(42))
      const saved = traceTribulation(BARE, DOOM_MAJOR, createRandom(42), {
        id: restore > 0.5 ? 'burn_charm' : 'seal_wudao', restore, affordable: true
      })
      expect(saved.decisionFired, `restore=${restore} 未兑现`).toBe(true)
      expect(saved.lines.some((l) => l.includes('抢回一口气'))).toBe(true)
      // 兑现即多撑至少一道(回池的实质效果)
      expect(saved.trace.length).toBeGreaterThan(dead.trace.length)
    }
  })

  it('付不起(restore=0):照常道消,并说明姿态未兑现', () => {
    const t = traceTribulation(BARE, DOOM_MAJOR, createRandom(42), {
      id: 'burn_charm', restore: 0, affordable: false
    })
    expect(t.survived).toBe(false)
    expect(t.decisionFired).toBe(false)
    expect(t.lines.some((l) => l.includes('未能兑现'))).toBe(true)
  })

  it('兑现不消耗 rng:波序列与无抉择时逐波对齐', () => {
    const plain = traceTribulation(BARE, DOOM_MAJOR, createRandom(7))
    const withDec = traceTribulation(BARE, DOOM_MAJOR, createRandom(7), {
      id: 'seal_wudao', restore: 0.35, affordable: true
    })
    // 兑现前的每一道读数完全相同(伤害由同一 rng 序列驱动)
    const n = Math.min(plain.trace.length, withDec.trace.length)
    for (let i = 0; i < n; i++) {
      expect(withDec.trace[i].frac).toBeCloseTo(plain.trace[i].frac, 12)
    }
  })

  it('弃劫:必败但报幕是收势,不是道消', () => {
    const t = traceTribulation(BARE, DOOM_MAJOR, createRandom(3), {
      id: 'yield', restore: 0, affordable: true
    })
    expect(t.survived).toBe(false)
    expect(t.yielded).toBe(true)
    expect(t.decisionFired).toBe(false)
    expect(t.lines.some((l) => l.includes('弃劫'))).toBe(true)
    expect(t.lines.some((l) => l.includes('道消'))).toBe(false)
  })

  it('同源:回池让静态预估严格上升;弃劫不改预估', () => {
    // 取「临界撑不完」的面板:深亏会被 0.02 地板钳住,测不出改善,
    // 反而会把「回池无意义」的错误结论当成红线
    const panel = { resist: 0.3, pool: 1.1, regenFrac: 0.04, parts: [] }
    const base = tribulationEstimate(panel, 3)
    const burn = tribulationEstimate(panel, 3, { id: 'burn_charm', restore: 0.55, affordable: true })
    expect(burn).toBeGreaterThan(base)
    const yieldEst = tribulationEstimate(panel, 3, { id: 'yield', restore: 0, affordable: true })
    expect(yieldEst).toBeCloseTo(base, 12)
    // 付不起 = 与不传同值
    const broke = tribulationEstimate(panel, 3, { id: 'burn_charm', restore: 0, affordable: false })
    expect(broke).toBeCloseTo(base, 12)
  })
})
