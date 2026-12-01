// ============================================================
// 战争迷雾配置口径(唯一一处)。
//
// 迷雾是**纯表现层 + 一份「已探索集合」的持久化**,零数值输出:
//   · 全格覆盖:开启时每一格都盖雾,走过的格子同样被盖住(只隐约透出轮廓);
//   · 「已探索」= 走过的格子 —— 决定该格内容渲不渲染,不决定盖不盖雾;
//   · 无视野半径,看不见没走过的邻格;
//   · 浓度、视觉刷新间隔都可由设置页调整,这里只给默认值。
// 逻辑(已探索并集、两态判定)在 core/fogOfWar —— 这里只放「配置」,便于 spec 直接审计。
// ============================================================

/** 迷雾两态:已探索(内容渲染,仍盖雾) / 未探索(纯雾、内容全隐) */
export type FogState = 'visible' | 'unexplored'

/** 透明度档位(设置页选档;值为「迷雾遮罩」的不透明度 —— 全格通用,未探索再加深一档) */
export const FOG_OPACITY_TIERS: Array<{ label: string; value: number }> = [
  { label: '淡', value: 0.45 },
  { label: '中', value: 0.62 },
  { label: '浓', value: 0.8 }
]
export const FOG_OPACITY_DEFAULT = 1 // 默认「中」档

/** 视觉刷新间隔档位(ms):只影响迷雾过渡/重绘的节奏,不拖慢判定 */
export const FOG_REFRESH_OPTIONS: number[] = [80, 160, 320]
export const FOG_REFRESH_DEFAULT = 160

/** 迷雾基准色(与全站 void/ink 色系对齐,仅作 CSS 变量回退值) */
export const FOG_COLORS = {
  hidden: 'rgb(6 9 16)',
  hiddenOpacity: FOG_OPACITY_TIERS[FOG_OPACITY_DEFAULT].value
} as const

/** 档位下标夹回 [0, 档数-1] */
export function clampOpacityIndex(i: number): number {
  if (!Number.isFinite(i)) return FOG_OPACITY_DEFAULT
  return Math.min(FOG_OPACITY_TIERS.length - 1, Math.max(0, Math.floor(i)))
}

/** 刷新间隔夹到最近的合法档位(非法值回落到默认档) */
export function clampRefreshMs(ms: number): number {
  if (!Number.isFinite(ms)) return FOG_REFRESH_DEFAULT
  return FOG_REFRESH_OPTIONS.includes(ms) ? ms : FOG_REFRESH_DEFAULT
}
