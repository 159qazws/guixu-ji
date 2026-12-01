// 结局与一世总结:结局不是隐藏关,是由「这一生/这一局」的状态**派生**出来的收束语。
// 派生函数纯函数、常量集中;总结至多留最近 5 世(旧档没有此字段,sanitize 自愈)。
//
// 文案纪律:短句、动作收束、忌说教 —— 结局是「一生的最后一行」,不是评价。

import { CHAINS } from '@/data/chains'
import { achievementDef } from '@/data/achievements'

/** 一世总结至多留几条:太厚就成了流水账,五世足矣回望 */
export const MAX_LIFE_SUMMARIES = 5

// ---------- 派生结局的门槛常量(意图写在行内,数值不许散落) ----------
/** 「贾仙归墟」:累计收获灵石(全部入账口径,含赏金与坊市倒手) */
export const ENDING_STONE_RICH = 100_000_000
/** 「轮回者」:累计转世次数 —— 五世之后,轮回本身成了道 */
export const ENDING_REBIRTH_SAMSARA = 5
/** 「斩尽关山」:累计诛杀首领数 */
export const ENDING_BOSS_SLAYER = 30
/** 「同行者」:累计同游次数(收队即一程) */
export const ENDING_OUTING_COMPANION = 20

export interface EndingInput {
  /** 累计收获灵石(game.counters.stonesEarned) */
  stonesEarned: number
  /** 累计转世次数(player.reincarnation.count) */
  reincarnations: number
  /** 累计诛杀首领(game.counters.bossKills) */
  bossKills: number
  /** 累计走完的奇缘链(game.counters.chainsDone) */
  chainsDone: number
  /** 是否全部奇缘链都已走完(含断缘推到链尾) */
  allChainsDone: boolean
  /** 灵根是否纯一无杂(单根画像) */
  pureRoot: boolean
  /** 累计同游次数(game.counters.outings) */
  outings: number
}

export interface EndingDef {
  id: string
  name: string
  /** 结局页顶上的那一行大字 */
  seal: string
  /** 收束短句:动作收束,不评价 */
  lines: string[]
}

/** 结局按优先级排列:越高越「重」,deriveEnding 从上往下取第一个命中的 */
export const ENDINGS: EndingDef[] = [
  {
    id: 'e_daozheng', name: '证道', seal: '证道',
    lines: ['万缘走尽,一灵不杂。', '你把每一场缘分都送到了岸,然后回头,把自己的岸也走完了。']
  },
  {
    id: 'e_jiaxian', name: '贾仙归墟', seal: '贾仙',
    lines: ['坊市的货架换了一轮又一轮,石头堆成了山。', '你说钱买不来道,但你数钱的时候,手一直是稳的。']
  },
  {
    id: 'e_zhanjin', name: '斩尽关山', seal: '斩尽',
    lines: ['守关的妖物换了多少代,你的刀口一直是新的。', '最后一关没有首领。你等了很久,把刀收了。']
  },
  {
    id: 'e_lunhui', name: '轮回者', seal: '轮回',
    lines: ['第五次入轮回时,你没有回头。', '孟婆的汤你熟门熟路 —— 自己端,自己喝。']
  },
  {
    id: 'e_tongxing', name: '同行者', seal: '同行',
    lines: ['一个人的路走成了两个人的。', '收队时你替他掸了掸土。往哪儿去不重要,重要的是并排。']
  },
  {
    id: 'e_fanchen', name: '凡尘一梦', seal: '凡尘',
    lines: ['没证道,没成仙,账上也没剩下几个石头。', '你收了功,掸掸土,下山去了。山下的饭很香。']
  }
]

/** 全链走完 = 走完的链数达到链表全长(数据层单点判定,调用方不用自己数 CHAINS) */
export function allChainsDoneOf(chainsDone: number): boolean {
  return chainsDone >= CHAINS.length
}

/** 派生结局:纯函数,按优先级取第一个命中的;谁都不中则落「凡尘一梦」 */
export function deriveEnding(input: EndingInput): EndingDef {
  if (input.allChainsDone && input.pureRoot) return ENDINGS[0]
  if (input.stonesEarned >= ENDING_STONE_RICH) return ENDINGS[1]
  if (input.bossKills >= ENDING_BOSS_SLAYER) return ENDINGS[2]
  if (input.reincarnations >= ENDING_REBIRTH_SAMSARA) return ENDINGS[3]
  if (input.outings >= ENDING_OUTING_COMPANION) return ENDINGS[4]
  return ENDINGS[5]
}

export function endingDef(id: string): EndingDef | undefined {
  return ENDINGS.find((e) => e.id === id)
}

// ---------- 一世总结 ----------

export interface LifeSummary {
  /** 第几世(1 起) */
  life: number
  /** 本世历时(现实日,按 lifeStartedAt 起算) */
  days: number
  /** 寿元止于几岁 */
  ageYears: number
  /** 到达的境界名(如「金丹·圆满」) */
  realmName: string
  /** 本世诛杀首领数 */
  bossKills: number
  /** 本世走完的奇缘链数 */
  chainsDone: number
  /** 本世收获灵石 */
  stonesEarned: number
  /** 本世达成的成就名(展示名,不存 id —— 存档里 id 永远可查) */
  achievements: string[]
  /** 名场面:本世走完的最长链;无则记境界 */
  highlight: string
  endingId: string
  endingName: string
}

const SUMMARY_ACHIEVEMENT_CAP = 8

/**
 * 总结自愈:字段被改坏时裁回合法形状(上限裁到最近 MAX_LIFE_SUMMARIES 条)。
 * 单条不合法(缺 endingId / 字段全非数)整条丢弃;能救的字段就地夹回。
 */
export function sanitizeLifeSummaries(list: unknown): LifeSummary[] {
  if (!Array.isArray(list)) return []
  const rows: LifeSummary[] = []
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue
    const r = raw as Record<string, unknown>
    if (typeof r.endingId !== 'string' || typeof r.realmName !== 'string') continue
    const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0)
    rows.push({
      life: Math.max(1, Math.floor(num(r.life))),
      days: num(r.days),
      ageYears: num(r.ageYears),
      realmName: String(r.realmName).slice(0, 24),
      bossKills: Math.floor(num(r.bossKills)),
      chainsDone: Math.floor(num(r.chainsDone)),
      stonesEarned: num(r.stonesEarned),
      achievements: Array.isArray(r.achievements)
        ? r.achievements
            .filter((n): n is string => typeof n === 'string' && n.length > 0)
            .slice(0, SUMMARY_ACHIEVEMENT_CAP)
        : [],
      highlight: typeof r.highlight === 'string' ? r.highlight.slice(0, 60) : '',
      endingId: r.endingId,
      endingName: typeof r.endingName === 'string' ? r.endingName.slice(0, 16) : ''
    })
  }
  return rows.slice(-MAX_LIFE_SUMMARIES)
}

/** 成就 id → 展示名(总结里存展示名,读取时无需再查表) */
export function achievementNamesOf(ids: string[]): string[] {
  return ids
    .map((id) => achievementDef(id)?.name)
    .filter((n): n is string => !!n)
}
