// 种子随机:战斗/渡劫/掉落全部经由此处取数 —— 这是「可回放」的根。
// 任何 core 模块都不许直接调 Math.random。
export interface RandomService {
  /** [0,1) 原始数 */
  next(): number
  /** 概率判定 */
  chance(p: number): boolean
  /** [lo,hi) 浮点 */
  float(lo: number, hi: number): number
  /** [lo,hi] 整数 */
  int(lo: number, hi: number): number
  /** 等概率抽一个 */
  pick<T>(arr: readonly T[]): T
  /** 按权重抽一个(权重全 0 时取第一个,不抛错) */
  weighted<T>(arr: readonly T[], weightOf: (item: T) => number): T
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function createRandom(seed?: number): RandomService {
  const r = mulberry32(seed ?? Math.floor(Math.random() * 0xffffffff))
  const chance = (p: number) => r() < p
  return {
    next: r,
    chance,
    float: (lo, hi) => lo + r() * (hi - lo),
    int: (lo, hi) => lo + Math.floor(r() * (hi - lo + 1)),
    pick: (arr) => arr[Math.floor(r() * arr.length)],
    weighted: (arr, weightOf) => {
      let total = 0
      for (const it of arr) total += Math.max(0, weightOf(it))
      if (total <= 0) return arr[0]
      let roll = r() * total
      for (const it of arr) {
        roll -= Math.max(0, weightOf(it))
        if (roll <= 0) return it
      }
      return arr[arr.length - 1]
    }
  }
}
