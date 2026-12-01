// 大数:境界曲线到混沌期会冲出 JS 安全整数,所有成长量都走 {m, e} 形式
// value = m * 10^e,与原作同一思路,但这里是独立实现的一版纯函数。
export interface GNum {
  m: number
  e: number
}

const EPS = 1e-12

export function gn(n: number): GNum {
  if (!Number.isFinite(n) || n === 0) return { m: 0, e: 0 }
  const e = Math.floor(Math.log10(Math.abs(n)))
  return { m: n / 10 ** e, e }
}

export function gnValue(g: GNum): number {
  return g.m * 10 ** g.e
}

function norm(m: number, e: number): GNum {
  if (!Number.isFinite(m) || Math.abs(m) < EPS) return { m: 0, e: 0 }
  const d = Math.floor(Math.log10(Math.abs(m)))
  const ne = e + d
  const nm = m / 10 ** d
  // 指数越界钳制:游戏数值到 1e300 量级就是天花板,再高按饱和处理,
  // 避免 Infinity 渗进存档(存档里出现 Infinity 的修复成本远高于饱和的误差)
  if (ne > 300) return { m: Math.sign(nm), e: 300 }
  if (ne < -300) return { m: 0, e: 0 }
  return { m: nm, e: ne }
}

export function gnAdd(a: GNum, b: GNum): GNum {
  if (a.m === 0) return { ...b }
  if (b.m === 0) return { ...a }
  if (a.e === b.e) return norm(a.m + b.m, a.e)
  const [hi, lo] = a.e > b.e ? [a, b] : [b, a]
  return norm(hi.m + lo.m * 10 ** (lo.e - hi.e), hi.e)
}

export function gnSub(a: GNum, b: GNum): GNum {
  return gnAdd(a, { m: -b.m, e: b.e })
}

/** a - b 且钳到 0:扣费专用,防止浮点尾差把余额扣成负数 */
export function gnSubClamp(a: GNum, b: GNum): GNum {
  const r = gnSub(a, b)
  return r.m < 0 ? { m: 0, e: 0 } : r
}

export function gnMulN(a: GNum, k: number): GNum {
  return norm(a.m * k, a.e)
}

export function gnMul(a: GNum, b: GNum): GNum {
  return norm(a.m * b.m, a.e + b.e)
}

/** a / b,除零给 0:比例判定(如剩余血量)专用 */
export function gnRatio(a: GNum, b: GNum): number {
  if (b.m === 0) return 0
  return (a.m / b.m) * 10 ** (a.e - b.e)
}

export function gnCmp(a: GNum, b: GNum): number {
  return a.m === 0 && b.m === 0 ? 0 : a.m * 10 ** a.e - b.m * 10 ** b.e > 0 ? 1 : -1
}

export function gnMin(a: GNum, b: GNum): GNum {
  return gnCmp(a, b) <= 0 ? { ...a } : { ...b }
}

export function gnMax(a: GNum, b: GNum): GNum {
  return gnCmp(a, b) >= 0 ? { ...a } : { ...b }
}

export function gnIsZero(a: GNum): boolean {
  return a.m === 0
}

/** 存档反序列化守卫:字段缺/坏一律回落 0,坏档不许白屏(原作 storeResilience 的教训) */
export function gnParse(v: unknown): GNum {
  if (!v || typeof v !== 'object') return { m: 0, e: 0 }
  const { m, e } = v as { m?: unknown; e?: unknown }
  if (typeof m !== 'number' || !Number.isFinite(m)) return { m: 0, e: 0 }
  if (typeof e !== 'number' || !Number.isFinite(e)) return { m: 0, e: 0 }
  return norm(m, e)
}
