import type { FogState } from '@/data/fog'

// ============================================================
// 战争迷雾·纯函数层。
//
// 口径:迷雾**全格覆盖** —— 开启时每一格都盖一层雾,走过的格子同样被盖住。
// 「已探索集合」只决定该格内容渲不渲染(走过的才隐约透出轮廓),不决定盖不盖雾。
// 没有视野半径:看不见没走过的邻格,只能一步步走过去点亮。
// 纯表现层:不碰任何移动/战斗/事件判定。
// ============================================================

export type { FogState }

/** 两态判定:已探索(内容渲染,仍盖雾) / 未探索(纯雾、内容全隐) */
export function fogStateOf(idx: number, explored: ReadonlySet<number>): FogState {
  return explored.has(idx) ? 'visible' : 'unexplored'
}

/**
 * 已探索并集:并入「所在格」,去重、升序返回。
 * 幂等 —— 同样的入参再算一次结果不变(sanitize 与移动共用同一口径)。
 */
export function nextExplored(prev: readonly number[], pos: number): number[] {
  const s = new Set<number>()
  for (const v of prev) if (Number.isInteger(v) && v >= 0) s.add(v)
  s.add(pos)
  return [...s].sort((a, b) => a - b)
}
