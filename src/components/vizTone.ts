/**
 * 图像化组件共用的语义色映射。
 *
 * 图表只认语义,不认具体色值 —— 六枚 `--gx-*` 令牌是唯一的色源,
 * 新增图表时挑语义即可,不另写一份十六进制。
 */
export type VizTone = 'ink' | 'sunset' | 'breeze' | 'twilight' | 'mute'

export const VIZ_TONE: Record<VizTone, string> = {
  ink: 'var(--gx-ink)',
  sunset: 'var(--gx-sunset)',
  breeze: 'var(--gx-breeze)',
  twilight: 'var(--gx-twilight)',
  mute: 'var(--gx-mute)'
}
