import { gnValue, type GNum } from './gnum'

// 数值展示:1234 → 1,234;1e4 以上走中文大数单位;小数按量级收敛。
//
// 单位表必须一路铺到「极」:修行类游戏的修为/灵气在后期会涨到 1e60+,
// 旧表止于「垓」(1e20),超出之后 toLocaleString 会把整串数字原样吐出来 ——
// 面板上就是一行横着溢出、把整页顶开的裸数字。表长一点,数字才有尽头。
const CN_UNITS: [number, string][] = [
  [1e64, '极'],
  [1e60, '载'],
  [1e56, '正'],
  [1e52, '涧'],
  [1e48, '沟'],
  [1e44, '穰'],
  [1e40, '秭'],
  [1e36, '垓'],
  [1e32, '京'],
  [1e28, '兆'],
  [1e24, '亿亿'],
  [1e20, '万亿亿'],
  [1e16, '兆'],
  [1e12, '万亿'],
  [1e8, '亿'],
  [1e4, '万']
]

function withCommas(n: number, digits: number): string {
  return n.toLocaleString('zh-CN', { maximumFractionDigits: digits, minimumFractionDigits: 0 })
}

export function fmt(n: number): string {
  if (!Number.isFinite(n)) return '∞'
  const abs = Math.abs(n)
  if (abs < 1e4) {
    if (abs === 0) return '0'
    if (abs < 1) return n.toFixed(abs < 0.01 ? 3 : 2).replace(/0+$/, '').replace(/\.$/, '')
    if (abs < 100) return n.toFixed(abs < 10 ? 2 : 1).replace(/\.?0+$/, '')
    return withCommas(n, 0)
  }
  for (const [base, unit] of CN_UNITS) {
    if (abs >= base) {
      const scaled = n / base
      // 表顶那一档(极)之上再没有中文单位可换。此时必须收住尾数,
      // 否则 1e97 会被读成「1e33 极」并原样打印 34 位数字,横着把整页顶开。
      if (Math.abs(scaled) >= 1e4) return `${scaled.toExponential(2).replace('e+', '×10^')} ${unit}`
      return `${withCommas(scaled, Math.abs(scaled) >= 100 ? 0 : Math.abs(scaled) >= 10 ? 1 : 2)}${unit}`
    }
  }
  return withCommas(n, 0)
}

export function fmtG(g: GNum): string {
  return fmt(gnValue(g))
}

/** 秒数 → 「三炷香 / 一时辰」式的修真文案,再附上精确时长 */
export function fmtDuration(sec: number): string {
  if (sec < 60) return `${Math.round(sec)} 息`
  if (sec < 3600) return `${Math.floor(sec / 60)} 刻`
  const h = Math.floor(sec / 3600)
  if (h < 24) return `${h} 时辰`
  return `${Math.floor(h / 24)} 日${h % 24 ? ` ${h % 24} 时辰` : ''}`
}

/** 百分比读数统一出口:UI 里凡「率」都从这里出,避免有的地方 ×100 有的地方没乘 */
export function pct(p: number, digits = 1): string {
  return `${(p * 100).toFixed(digits).replace(/\.0+$/, '')}%`
}
