import { describe, expect, it } from 'vitest'
import { createRandom } from '@/utils/random'
import { gnValue } from '@/utils/gnum'
import { ARTIFACTS, artifactsAtTier } from '@/data/artifacts'
import { DAY_MS, TZ_OFFSET_MS } from './daily'
import { stoneByTier } from './formulas'
import {
  DIVINE_STONE_N, DIVINE_TIER_CAP, DIVINE_WEIGHT_BY_QUALITY,
  ESSENCE_COST_BY_QUALITY,
  canFreeDraw, canRedeemArtifact, divinePool, divinePrice, divineTierOf,
  drawArtifact, essenceCostOf, essenceForDuplicate, qualityShare
} from './divine'

/**
 * 八卦摊纯函数:权重分布、池随境界解锁、UTC 免费日、价格与精华保底。
 * 不碰 store —— 账本动作在 stores/divine.spec.ts 锁。
 */

describe('卦池:与首领掉落同源,随境界解锁', () => {
  it('divinePool 就是 artifactsAtTier:一阶两品、随阶铺货、十二阶收齐 18 件', () => {
    expect(divinePool(1).map((a) => a.id)).toEqual(artifactsAtTier(1).map((a) => a.id))
    expect(divinePool(1)).toHaveLength(2)
    expect(divinePool(1).every((a) => a.quality === 1)).toBe(true)
    expect(divinePool(3).filter((a) => a.quality === 2).length).toBe(3)
    expect(divinePool(DIVINE_TIER_CAP)).toHaveLength(ARTIFACTS.length)
    // 池里每件都是真法宝,且没有越阶货
    for (const a of divinePool(7)) expect(a.fromTier).toBeLessThanOrEqual(7)
  })

  it('divineTierOf:阶 = 大境界 + 1,封顶 12,坏入参不炸', () => {
    expect(divineTierOf(0)).toBe(1)
    expect(divineTierOf(1)).toBe(2)
    expect(divineTierOf(11)).toBe(12)
    expect(divineTierOf(999)).toBe(12)
    expect(divineTierOf(-5)).toBe(1)
  })
})

describe('权重:质量分布锁死', () => {
  it('满池理论占比:q5 档 ≈1.93%、单件 0.39%(紫物稀有,保底是 q5 主渠道)', () => {
    const pool = divinePool(12)
    expect(pool).toHaveLength(18)
    expect(qualityShare(pool, 5)).toBeCloseTo(10 / 519, 6)
    expect(qualityShare(pool, 1)).toBeCloseTo(200 / 519, 6)
    expect(qualityShare(pool, 4)).toBeCloseTo(60 / 519, 6)
    // 占比随品质单调下降
    for (let q = 1; q < 5; q++) {
      expect(qualityShare(pool, q)).toBeGreaterThan(qualityShare(pool, q + 1))
    }
    // 权重表本身:越高品越低
    for (let q = 1; q < 5; q++) {
      expect(DIVINE_WEIGHT_BY_QUALITY[q]).toBeGreaterThan(DIVINE_WEIGHT_BY_QUALITY[q + 1])
    }
  })

  it('大样本(20 万卦)实测:q5 占比落在 0.5%~2%,五档实测与理论值吻合', () => {
    const pool = divinePool(12)
    const rng = createRandom(20261005)
    const N = 200_000
    const cnt: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }
    for (let i = 0; i < N; i++) {
      const a = drawArtifact(pool, rng)
      expect(a).toBeDefined()
      cnt[a!.quality]++
    }
    for (let q = 1; q <= 5; q++) {
      expect(cnt[q] / N).toBeCloseTo(qualityShare(pool, q), 1) // ±0.03 够松,不 flake
    }
    const q5p = cnt[5] / N
    expect(q5p).toBeGreaterThan(0.005)
    expect(q5p).toBeLessThan(0.02)
  })

  it('抽取走 RandomService:同种子同序列、结果必在池中;空池返回 undefined', () => {
    const pool = divinePool(8)
    const roll = (seed: number) => {
      const rng = createRandom(seed)
      return Array.from({ length: 50 }, () => drawArtifact(pool, rng)!.id)
    }
    const seq1 = roll(42)
    expect(seq1).toEqual(roll(42)) // 同种子逐卦复现 —— 可回放纪律
    expect(roll(43)).not.toEqual(seq1)
    // 50 卦里至少出现两种结果(权重表确实在起作用,不是死抽一件)
    expect(new Set(seq1).size).toBeGreaterThan(1)
    for (const id of seq1) expect(pool.some((a) => a.id === id)).toBe(true)
    expect(drawArtifact([], createRandom(1))).toBeUndefined()
  })
})

describe('卦资与免费日', () => {
  it('单卦价 = stoneByTier(阶, 40):一阶 48 石,逐阶 ×1.9', () => {
    expect(gnValue(divinePrice(1))).toBeCloseTo(gnValue(stoneByTier(1, DIVINE_STONE_N)))
    expect(gnValue(divinePrice(1))).toBeCloseTo(48)
    expect(gnValue(divinePrice(2))).toBeCloseTo(48 * 1.9)
    expect(gnValue(divinePrice(12))).toBeGreaterThan(gnValue(divinePrice(2)))
  })

  it('免费判定按北京日幂等:同日第二卦收费,跨过北京 0 点重开', () => {
    const DAY = 20000 // 远离 1970,避开「0 = 从未」
    const T0 = DAY * DAY_MS - TZ_OFFSET_MS
    // 从未卜过:任意时刻皆可免费
    expect(canFreeDraw(0, T0)).toBe(true)
    expect(canFreeDraw(0, T0 + DAY_MS - 1)).toBe(true)
    // 当日已用:23:59:59.999 仍不免费
    expect(canFreeDraw(DAY, T0)).toBe(false)
    expect(canFreeDraw(DAY, T0 + DAY_MS - 1)).toBe(false)
    // 跨过北京 0 点即重开
    expect(canFreeDraw(DAY, T0 + DAY_MS)).toBe(true)
    expect(canFreeDraw(DAY, T0 + DAY_MS + 3600_000)).toBe(true)
    // 旧日编号(关了几天再上)也按新一天算
    expect(canFreeDraw(DAY - 3, T0 + DAY_MS)).toBe(true)
  })
})

describe('精华:折精、兑价与资格', () => {
  it('重复折精 5/10/20/40/80,非法品质不发精华', () => {
    expect([1, 2, 3, 4, 5].map(essenceForDuplicate)).toEqual([5, 10, 20, 40, 80])
    expect(essenceForDuplicate(9)).toBe(0)
  })

  it('兑价表随品质单调抬升,q5 四千;非法品质抛错而非静默放行', () => {
    for (let q = 1; q < 5; q++) {
      expect(ESSENCE_COST_BY_QUALITY[q]).toBeLessThan(ESSENCE_COST_BY_QUALITY[q + 1])
    }
    expect(essenceCostOf(5)).toBe(4000)
    expect(() => essenceCostOf(0)).toThrow()
  })

  it('兑换资格:真实存在且 fromTier 已到;undefined 与越阶一律拒', () => {
    const zhenhai = ARTIFACTS.find((a) => a.id === 'af_zhenhai')! // fromTier 10,q5
    expect(zhenhai.fromTier).toBe(10)
    expect(canRedeemArtifact(zhenhai, 10)).toBe(true)
    expect(canRedeemArtifact(zhenhai, 9)).toBe(false)
    expect(canRedeemArtifact(undefined, 12)).toBe(false)
    // 一阶池中两件 q1 永远可兑
    expect(canRedeemArtifact(divinePool(1)[0], 1)).toBe(true)
  })
})
