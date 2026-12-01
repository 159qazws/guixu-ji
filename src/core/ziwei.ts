// 紫微安星:按灵根与轮回归属定「命星」,一世不移。
//
// 这套数据(STARS 十四主星的 mods、PALACES 十二宫)早就写全了,
// 界面上也写着「数值刻意低于卦」—— 但**没有任何引擎消费它**:
// 星命页只是把 14 星 12 宫列出来给人看,数值一分没进面板。
// 「能看不能用」比没有更伤信任,所以这里把它接上。
//
// 设计上刻意与卦分开:
//   · 卦是一次性的(丢悟道点、赌一签、时限到点自散);
//   · 命星是**一世恒定的底色**,由灵根与轮回决定,不花任何资源、也不能重掷。
// 数值压得比卦低(单维 2~3%,卦是 4~6%),符合数据里那句「数值刻意低于卦」。

import { STARS, type StarDef } from '@/data/ziwei'
import type { StatMods } from '@/types'
import type { SpiritRoot } from '@/types'

/**
 * 定命星。
 *
 * 判据:灵根元素（主根）+ 轮回次数 + 道号（若有）。
 * 刻意做成**纯函数且确定性** —— 同一世、同一灵根、同一轮回次数永远得同一颗星:
 * 「命星」不该因为刷新页面而变,否则它就不叫命了。
 *
 * 取模 14 覆盖全部主星；不同灵根偏移不同,让「换个灵根起手」真的换一种底色。
 */
export function lifeStarFor(
  roots: readonly SpiritRoot[] | undefined,
  reincarnationCount: number,
  daoName: string
): StarDef {
  const el = roots?.[0]?.element ?? 'wood'
  // 元素的字符码 + 轮回次数 + 道号字数:三者混合,避免只由灵根决定
  let h = 0
  for (const ch of el) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  h = (h + reincarnationCount * 7) >>> 0
  h = (h + daoName.length * 13) >>> 0
  return STARS[h % STARS.length]
}

/** 命星的常驻加成(直接并入面板) */
export function lifeStarMods(
  roots: readonly SpiritRoot[] | undefined,
  reincarnationCount: number,
  daoName: string
): StatMods {
  return { ...(lifeStarFor(roots, reincarnationCount, daoName).mods as StatMods) }
}

/** 命星所在之宫:按轮回次数定,一世不移 —— 十二宫轮转 */
export function lifePalaceIndex(reincarnationCount: number): number {
  return ((reincarnationCount % 12) + 12) % 12
}
