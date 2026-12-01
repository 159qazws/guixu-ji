/**
 * 全站配图的唯一取图口。
 *
 * 图片按「类别/文件名即 id」收编(与 daoistArt 同一套约定),缺图一律返回 null,
 * 由调用方回退到文字首字或 emoji —— 新增内容忘了配图时,界面降级而不是留白。
 *
 * 守卫见 art.spec.ts:每个数据表里的条目都必须能取到图。
 */
const modules = import.meta.glob(
  ['../assets/ai/*.webp', '../assets/ai/**/*.webp'],
  { eager: true, import: 'default' }
) as Record<string, string>

/** key = 「类别/文件名」;根目录的图(如 player.webp)key 就是文件名 */
const BY_KEY: Record<string, string> = {}
for (const [path, url] of Object.entries(modules)) {
  const m = /assets\/ai\/(?:([^/]+)\/)?([^/]+)\.webp$/.exec(path)
  if (!m) continue
  BY_KEY[m[1] ? `${m[1]}/${m[2]}` : m[2]] = url
}

export type ArtKind =
  | 'daoist' | 'enemy' | 'bossfoe' | 'peakbeast' | 'pet' | 'companion' | 'mentor' | 'region'

/** 取图;缺图返回 null,调用方自行回退到文字/emoji */
export function artOf(kind: ArtKind, id: string): string | null {
  return BY_KEY[`${kind}/${id}`] ?? null
}

/** 主角立绘(全局唯一,无 id) */
export const PLAYER_ART: string | null = BY_KEY.player ?? null
