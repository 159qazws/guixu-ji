// 排行榜（纯函数，便于单测）。
//
// 三条榜分开存：爬塔层数 / 战力 / 境界。同一 userId 在每个维度只保留最好成绩，
// 因此 scores 里每个用户只存一条 { name, towerFloor, power, realmIdx } 记录，
// 各字段独立取最大。

export const METRICS = {
  tower: 'towerFloor',
  power: 'power',
  realm: 'realmIdx',
}

// 单条榜默认展示条数。
export const DEFAULT_LIMIT = 50
// 单条榜最大展示条数（防大 limit 拖垮响应）。
export const MAX_LIMIT = 200

// POST 排行榜返回的 rank 取主榜（爬塔）。
export const PRIMARY_METRIC = 'tower'

function pickMax(prevValue, nextValue) {
  const a = Number.isFinite(prevValue) ? prevValue : null
  const b = Number.isFinite(nextValue) ? nextValue : null
  if (a === null) return b ?? 0
  if (b === null) return a
  return Math.max(a, b)
}

// 合并成绩：各维度取大，昵称以最新提交为准（缺省则沿用旧值）。
export function mergeScore(prev, incoming) {
  const base = prev ?? {}
  return {
    name: incoming.name || base.name || '',
    towerFloor: pickMax(base.towerFloor, incoming.towerFloor),
    power: pickMax(base.power, incoming.power),
    realmIdx: pickMax(base.realmIdx, incoming.realmIdx),
  }
}

export function clampLimit(raw, fallback = DEFAULT_LIMIT) {
  const n = Number.parseInt(raw, 10)
  if (!Number.isFinite(n) || n <= 0) return fallback
  return Math.min(n, MAX_LIMIT)
}

// 生成榜单：value 降序，rank 从 1 起；同分按 userId 稳定排序。
//
// 每条除本榜的 value 外，**另带该玩家的战力与境界两份实值**（power / realmIdx）——
// 三榜共用同一条记录，故取哪一榜都能把「这人在战力/境界上是什么水平」一并摊开，
// 不必再发第二次请求（见前端 LeaderboardView 的行内附注）。
export function rankEntries(scores, metric, limit = DEFAULT_LIMIT) {
  const field = METRICS[metric]
  if (!field) return null
  const num = (v) => (Number.isFinite(v) ? v : 0)
  const rows = Object.entries(scores).map(([userId, s]) => ({
    userId,
    name: s?.name ?? '',
    value: num(s?.[field]),
    power: num(s?.power),
    realmIdx: num(s?.realmIdx),
  }))
  rows.sort((a, b) => b.value - a.value || (a.userId < b.userId ? -1 : a.userId > b.userId ? 1 : 0))
  const capped = Math.max(0, Math.min(limit, rows.length))
  return rows.slice(0, capped).map((row, i) => ({ rank: i + 1, ...row }))
}

// 某个用户在指定榜上的名次（用于提交后回执）。
export function rankOf(scores, metric, userId) {
  const entries = rankEntries(scores, metric, Number.POSITIVE_INFINITY)
  const hit = entries?.find((e) => e.userId === userId)
  return hit ? hit.rank : null
}
