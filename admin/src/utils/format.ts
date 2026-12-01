// 后台通用格式化。
//
// 时间一律按**北京时间**显示：后台看到的「今天」必须与游戏内签到/世界 BOSS 的
// 「今天」是同一天（见 src/core/daily 的固定 UTC+8 口径），所以不走设备本地时区。
const TZ_OFFSET_MS = 8 * 3_600_000
const DAY_MS = 86_400_000

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

function valid(v: unknown): boolean {
  return v !== null && v !== undefined && Number.isFinite(Number(v)) && Number(v) !== 0
}

/** 毫秒时间戳 → `YYYY-MM-DD HH:mm:ss`（北京）；空/0 回 "—"。 */
export function fmtTime(ms?: number | null): string {
  if (!valid(ms)) return '—'
  const d = new Date(Number(ms) + TZ_OFFSET_MS)
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`
}

/** 毫秒时间戳 → `YYYY-MM-DD`（北京）。 */
export function fmtDate(ms?: number | null): string {
  if (!valid(ms)) return '—'
  const d = new Date(Number(ms) + TZ_OFFSET_MS)
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
}

/** 趋势图横轴：北京日编号 → `MM-DD`。 */
export function fmtDayLabel(day: number): string {
  if (!Number.isFinite(Number(day))) return '—'
  const d = new Date(Number(day) * DAY_MS)
  return `${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
}

/** 千分位整数；null/NaN 回 "—"。 */
export function fmtNum(n?: number | null): string {
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return '—'
  return Number(n).toLocaleString('zh-CN')
}

/** GNum（v = m×10^e）→ `1.23×10^45`；0 回 "0"。 */
export function fmtGNum(g?: { m: number; e: number } | null): string {
  if (!g || !Number.isFinite(g.m) || !Number.isFinite(g.e)) return '—'
  if (g.m === 0) return '0'
  return `${g.m.toFixed(2)}×10^${g.e}`
}

/** 比率（0~1）→ `12.3%`；分母为 0（null）回 "—"。 */
export function fmtPct(rate?: number | null): string {
  if (rate === null || rate === undefined || !Number.isFinite(Number(rate))) return '—'
  return `${(Number(rate) * 100).toFixed(1)}%`
}

/** 任意错误对象 → 可展示文案（ApiError 的 message 已带完整地址）。 */
export function errText(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}

/** `datetime-local` 输入值 → 毫秒（空则 null）。 */
export function parseLocalDateTime(v: string): number | null {
  if (!v) return null
  const ms = new Date(v).getTime()
  return Number.isFinite(ms) ? ms : null
}
