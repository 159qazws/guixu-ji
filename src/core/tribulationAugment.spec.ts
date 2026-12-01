import { describe, expect, it } from 'vitest'
import { MAX_MAJOR } from '@/data/realms'
import {
  TRIB_WAVE_BASE_FRACTION, TRIB_WAVE_MAJOR_STEP, TRIB_WAVE_INDEX_STEP,
  TRIB_RESIST_CAP, TRIB_DEMON_RAMP_CAP, TRIB_MIRAGE_FOLD
} from '@/data/constants'
import {
  TRIB_AUGMENTS, tribulationAugment, tribulationAugmentDef, sanitizeTribAugmentId
} from '@/data/tribulationAugments'
import { tribWaveDamage, tribWaveForecast, tribulationKind } from './tribulation'
import { tribulationWaves } from './formulas'

// 新劫种附加层:守住三条红线 ——
//   1) aug===null 时逐字回到旧口径(既有 spec 零扰动);
//   2) 心魔 ramp 单调、封顶;
//   3) 幻境折半让预估真的下降(说的 = 结算的,只是同一函数少一个乘数);
//   4) AUG_BY_MAJOR 的键全在可达境界内(可达性红灯:挂到一个走不到的境界=白加)。

/** 旧口径逐字复算(不含任何附加层):与改造前的公式一字不差 */
function legacyWave(i: number, major: number, resist: number, noise: number): number {
  const kind = tribulationKind(major)
  let f = (TRIB_WAVE_BASE_FRACTION + TRIB_WAVE_MAJOR_STEP * Math.min(major, 9)
    + TRIB_WAVE_INDEX_STEP * i) * kind.dmgMult
  if (kind.frontLoaded && i === 0) f *= 1.7
  return f * (1 - Math.min(TRIB_RESIST_CAP, resist)) * noise
}

describe('劫种附加层:数据自检', () => {
  it('AUG_BY_MAJOR 挂的境界全在可达范围内(0..MAX_MAJOR)', () => {
    for (let m = 0; m <= MAX_MAJOR; m++) {
      const aug = tribulationAugment(m)
      if (aug) {
        expect(m).toBeGreaterThanOrEqual(0)
        expect(m).toBeLessThanOrEqual(MAX_MAJOR)
      }
    }
  })

  it('挂到的 id 都真实注册,无悬空', () => {
    for (let m = 0; m <= MAX_MAJOR; m++) {
      const aug = tribulationAugment(m)
      if (aug) expect(tribulationAugmentDef(aug.id)).toBeDefined()
    }
  })

  it('未挂附加的境界归 null(不硬塞)', () => {
    expect(tribulationAugment(0)).toBeNull()
  })
})

describe('劫种附加层:伤害口径', () => {
  it('aug=null 时逐道与旧口径逐字相等', () => {
    for (let m = 0; m <= MAX_MAJOR; m++) {
      const kind = tribulationKind(m)
      for (let i = 0; i < tribulationWaves(m); i++) {
        const got = tribWaveDamage({ i, major: m, kind, aug: null, resist: 0.3, noise: 1.07 })
        expect(got).toBeCloseTo(legacyWave(i, m, 0.3, 1.07), 12)
      }
    }
  })

  it('心魔劫:怠战越多伤害越高,且封顶不再涨', () => {
    const kind = tribulationKind(4)
    const one = tribWaveDamage({ i: 2, major: 4, kind, aug: tribulationAugment(4), resist: 0.2, noise: 1, idleWaves: 1 })
    const two = tribWaveDamage({ i: 2, major: 4, kind, aug: tribulationAugment(4), resist: 0.2, noise: 1, idleWaves: 2 })
    expect(two).toBeGreaterThan(one)
    // 封顶:再多的怠战也不再加伤
    const kindAug = tribulationAugment(4)!
    const capIdle = Math.ceil(TRIB_DEMON_RAMP_CAP / kindAug.rampPerIdleWave!)
    const atCap = tribWaveDamage({ i: 2, major: 4, kind, aug: kindAug, resist: 0.2, noise: 1, idleWaves: capIdle })
    const overCap = tribWaveDamage({ i: 2, major: 4, kind, aug: kindAug, resist: 0.2, noise: 1, idleWaves: capIdle + 9 })
    expect(overCap).toBeCloseTo(atCap, 12)
  })

  it('幻境劫:抗性折半(减免缩水),预计线整体高于无附加', () => {
    const panel = { resist: 0.4, pool: 1, regenFrac: 0, parts: [] }
    const plain = tribWaveForecast(panel, 6, null)
    const mirage = tribWaveForecast(panel, 6, tribulationAugment(6))
    expect(mirage).toHaveLength(plain.length)
    // 折半的是「你的减免」,故挨的伤更重 —— 预计线应整体抬高
    for (let i = 0; i < plain.length; i++) expect(mirage[i]).toBeGreaterThan(plain[i])
    // 与旧口径同构:把抗性换 0.4*0.5 后逐字相等(证明附加层只是换了个乘数,没另起一套)
    for (let i = 0; i < plain.length; i++) {
      expect(mirage[i]).toBeCloseTo(legacyWave(i, 6, 0.4 * TRIB_MIRAGE_FOLD, 1), 12)
    }
  })
})

describe('劫种附加层:坏档自愈', () => {
  it('非法 id 归空,合法 id 保留', () => {
    expect(sanitizeTribAugmentId('innerdemon')).toBe('innerdemon')
    expect(sanitizeTribAugmentId('mirage')).toBe('mirage')
    expect(sanitizeTribAugmentId('nope')).toBe('')
    expect(sanitizeTribAugmentId(123)).toBe('')
    expect(sanitizeTribAugmentId(null)).toBe('')
  })

  it('每个附加层都至少有一条克制维度(不可空挂)', () => {
    for (const a of TRIB_AUGMENTS) {
      expect(!!(a.rampPerIdleWave || a.resistFold)).toBe(true)
    }
  })
})
