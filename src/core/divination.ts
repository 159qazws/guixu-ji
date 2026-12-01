import type { StatMods } from '@/types'
import type { RandomService } from '@/utils/random'
import { createRandom } from '@/utils/random'
import { HEXAGRAMS, TRIGRAMS, hexagramOf, trigramOfLines, type HexagramDef, type TrigramDef, type TrigramId } from '@/data/yijing'
import { mergeModsDetailed } from './statsCalc'

// 问卦:三钱法取六爻,下三爻为内卦(己身)、上三爻为外卦(境遇)。
// **效果不逐卦手写,由上下卦推出** —— 手写 64 套数值必然与卦义打架,且没人能同时校对 64 条。
// 动爻越多,卦力越盛而时限越短:事变在即,力最大,也最易错过。

export const DIVINATION_COST = 2 // 悟道点

export interface ChangingTier { min: number; power: number; minutes: number; note: string }

export const CHANGING_TIERS: ChangingTier[] = [
  { min: 0, power: 1, minutes: 45, note: '六爻不动,卦静而力缓 —— 照此行事,可久。' },
  { min: 1, power: 1.25, minutes: 30, note: '一二爻动,事有转机 —— 力稍盛,时机稍急。' },
  { min: 3, power: 1.5, minutes: 15, note: '三爻以上皆动,事变在即 —— 卦力最盛,也最易错过。' }
]

export interface HexagramReading {
  hexagram: HexagramDef
  upper: TrigramDef
  lower: TrigramDef
  changed: HexagramDef | null
  changing: number
  lines: number[]
  changingAt: number[]
}

/** 三钱法:每爻掷三枚,背数为 3 或 0 者为动爻;背 >= 2 为阳 */
export function castLines(rng: RandomService = createRandom()): { lines: number[]; changingAt: number[] } {
  const lines: number[] = []
  const changingAt: number[] = []
  for (let i = 0; i < 6; i++) {
    let backs = 0
    for (let c = 0; c < 3; c++) if (rng.chance(0.5)) backs++
    const old = backs === 3 || backs === 0
    lines.push(backs >= 2 ? 1 : 0)
    if (old) changingAt.push(i + 1)
  }
  return { lines, changingAt }
}

/** 由六爻与动爻读出卦象;动爻反向即成「之卦」 */
export function readingOfLines(lines: number[], changingAt: number[]): HexagramReading | null {
  if (lines.length !== 6) return null
  const lower = trigramOfLines([lines[0], lines[1], lines[2]] as [number, number, number])
  const upper = trigramOfLines([lines[3], lines[4], lines[5]] as [number, number, number])
  if (!lower || !upper) return null
  const hexagram = hexagramOf(upper.id, lower.id)
  if (!hexagram) return null

  let changed: HexagramDef | null = null
  if (changingAt.length) {
    const flipped = lines.map((l, i) => (changingAt.includes(i + 1) ? (l === 1 ? 0 : 1) : l))
    const u2 = trigramOfLines([flipped[3], flipped[4], flipped[5]] as [number, number, number])
    const l2 = trigramOfLines([flipped[0], flipped[1], flipped[2]] as [number, number, number])
    if (u2 && l2) changed = hexagramOf(u2.id, l2.id) ?? null
  }
  return { hexagram, upper, lower, changed, changing: changingAt.length, lines, changingAt }
}

export function drawHexagram(rng: RandomService = createRandom()): HexagramReading {
  // 爻与动爻必须同源:一次 castLines 同时给出两者
  const { lines, changingAt } = castLines(rng)
  const out = readingOfLines(lines, changingAt)
  if (!out) throw new Error('摇卦失败:六爻未成卦')
  return out
}

export function tierOf(changing: number): ChangingTier {
  let t = CHANGING_TIERS[0]
  for (const cur of CHANGING_TIERS) if (changing >= cur.min) t = cur
  return t
}

/** 一卦之力 = 下卦(己身)+ 上卦(境遇),按动爻数换挡 */
export function readingMods(r: HexagramReading): StatMods {
  const power = tierOf(r.changing).power
  const { mods } = mergeModsDetailed([
    { name: '内卦', mods: r.lower.mods },
    { name: '外卦', mods: r.upper.mods }
  ])
  const out: Record<string, number> = {}
  for (const [k, v] of Object.entries(mods)) out[k] = (v as number) * power
  return out as StatMods
}

export function readingMinutes(r: HexagramReading): number {
  return tierOf(r.changing).minutes
}

/** 白话解卦:内外、动爻、时限都说清 */
export function readingCounsel(r: HexagramReading): string[] {
  const t = tierOf(r.changing)
  const lines = [
    `内卦${r.lower.name}(${r.lower.image}·${r.lower.nature}):己身之状 —— 宜${r.lower.good},忌${r.lower.bad}`,
    `外卦${r.upper.name}(${r.upper.image}·${r.upper.nature}):境遇之象 —— 宜${r.upper.good},忌${r.upper.bad}`,
    `${r.hexagram.name}卦:${r.hexagram.gist}`,
    t.note
  ]
  if (r.changed) lines.push(`之卦${r.changed.name}:${r.changed.gist}`)
  else lines.push('六爻皆静,事态平稳,照旧而行。')
  return lines
}

export interface DivinationState {
  hexagram: string
  upper: TrigramId
  lower: TrigramId
  changed: string | null
  changing: number
  changingAt: number[]
  lines: number[]
  castAt: number
  expiresAt: number
}

/** 存档复原:由爻与动爻重算出同一卦(不存冗余的卦象) */
export function readingFromState(s: DivinationState): HexagramReading | null {
  return readingOfLines(s.lines, s.changingAt)
}

/** 卦画:六爻自下而上,动爻另标 */
export function drawLines(r: HexagramReading): string[] {
  return r.lines.map((l, i) => {
    const bar = l === 1 ? '▬▬▬' : '▬ ▬'
    return r.changingAt.includes(i + 1) ? `${bar} ○ 动` : bar
  })
}

export { HEXAGRAMS, TRIGRAMS }
