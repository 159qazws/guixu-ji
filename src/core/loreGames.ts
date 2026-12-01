import { createRandom } from '@/utils/random'
import { stoneByTier } from './formulas'
import { type GNum } from '@/utils/gnum'
import { FORTUNES, type FortuneDef, type FortuneLevel, type PaperEntry } from '@/data/loreGames'

// 文会三雅的出题与折算内核(灯谜 / 对句 / 求签)。
//
// 出卷口径与「新科试炼」(data/quiz)同源:按**北京日号**作种子确定性抽题 ——
// 同日必得同一份题,跨日重抽;选项逐一乱序,判定只认选项 key(位置,不是身份),
// 背「永远选第一个」作不了弊。同一天抽到的题与乱序结果整卷恒定,可中途退出续做。
//
// 折算只走既有三把尺:灵石 stoneByTier(唯一成长尺)+ 道韵 + 文采值;
// **不给任何属性** —— 文事不转战力,这是这套东西的底线(与同游者情谊同条)。
// 求签更只是观运与风味:小额道韵/阅历,签不掌命,不改任何数值。

/** 每日卷子的题数(灯谜与对句各一份) */
export const PAPER_PER_DAY = 3

const OPTION_KEYS = ['A', 'B', 'C', 'D'] as const

export interface PaperOption {
  /** 展示位 key(随当日乱序分配),判定只认它 */
  key: string
  text: string
}

export interface PaperItem {
  id: string
  prompt: string
  options: PaperOption[]
  /** 正解选项的 key(与展示位无关) */
  answer: string
}

/** 取当日前 count 题(题号 = 池下标);同日必得同一序列 */
export function dailyPaperOrder(poolLen: number, day: number, salt: number, count = PAPER_PER_DAY): number[] {
  const rng = createRandom(Math.floor(day) * 7919 + salt)
  const pool = Array.from({ length: poolLen }, (_, i) => i)
  const out: number[] = []
  const n = Math.min(count, pool.length)
  for (let k = 0; k < n; k++) {
    out.push(pool.splice(Math.floor(rng.next() * pool.length), 1)[0])
  }
  return out
}

/** 单题成卷:题号与展示位共同决定选项乱序,正解 key 随乱序结果走 */
export function paperItem(entry: PaperEntry, day: number, index: number, position: number, salt: number): PaperItem {
  const raw = [entry.answer, ...entry.distractors]
  const rng = createRandom(Math.floor(day) * 101 + index * 733 + position * 17 + salt)
  const idx = [0, 1, 2, 3]
  for (let i = idx.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1))
    ;[idx[i], idx[j]] = [idx[j], idx[i]]
  }
  const options = idx.map((rawIdx, displayPos) => ({ key: OPTION_KEYS[displayPos], text: raw[rawIdx] }))
  return { id: entry.id, prompt: entry.prompt, options, answer: OPTION_KEYS[idx.indexOf(0)] }
}

/** 判定:只认选项 key 与正解 key 是否相同(不认展示位) */
export function isPaperCorrect(item: PaperItem, key: string): boolean {
  return item.answer === key
}

// —— 奖赏:灵石走唯一成长尺;道韵是「参悟」的小添头;文采值是「文事」的正果 ——

export const PAPER_STONE_N_PER_HIT = 2
export const PAPER_WUDAO_PER_HIT = 1
export const PAPER_WENCAI_PER_HIT = 15
export const PAPER_ALL_STONE_N = 6
export const PAPER_ALL_WUDAO = 3

export interface PaperReward {
  stone: GNum
  wudao: number
  wencai: number
  perfect: boolean
}

/** 按答对题数结算(整份卷只在答完末题时由 store 调用一次) */
export function paperReward(hits: number, total: number, tier: number): PaperReward {
  const t = Math.min(12, Math.max(1, Math.floor(tier)))
  const h = Math.max(0, Math.min(total, Math.floor(hits)))
  const perfect = total > 0 && h >= total
  const stoneN = h * PAPER_STONE_N_PER_HIT + (perfect ? PAPER_ALL_STONE_N : 0)
  return {
    stone: stoneByTier(t, stoneN),
    wudao: h * PAPER_WUDAO_PER_HIT + (perfect ? PAPER_ALL_WUDAO : 0),
    wencai: h * PAPER_WENCAI_PER_HIT,
    perfect
  }
}

// —— 求签:一日一签,按日号确定性抽;纯观运风味,只给小额道韵/阅历 ——

/** 今日抽中哪一签(池下标);同日必得同一签 */
export function dailyFortuneIndex(day: number, poolLen = FORTUNES.length): number {
  if (poolLen <= 0) return -1
  const rng = createRandom(Math.floor(day) * 4373 + 0x2f1a)
  return Math.floor(rng.next() * poolLen)
}

/** 某日整签(下标越界给 undefined,调用方兜底) */
export function fortuneOf(day: number, poolLen = FORTUNES.length): FortuneDef | undefined {
  const i = dailyFortuneIndex(day, poolLen)
  return i < 0 ? undefined : FORTUNES[i]
}

/** 吉凶档对应的道韵小添头:凶签反给多一点(逆境亦是一课) */
export const FORTUNE_WUDAO: Record<FortuneLevel, number> = {
  '上上': 3, '上': 2, '中': 2, '下': 3, '下下': 4
}

/** 求签一次的道韵(以日号定,不随签面随机浮动第二遍 —— 所见即所得) */
export function fortuneReward(level: FortuneLevel): number {
  const n = FORTUNE_WUDAO[level]
  return Number.isFinite(n) ? n : 2
}
