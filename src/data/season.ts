// 赛季(赛季通行证)的**数据表** —— 长线运营的内容层之一。
//
// 定位:这是**数据**,不是玩法。赛季怎么算阶、怎么领奖由唯一出口 core/season 消费;
// 服务端 core/season 同源复用。因此这里只登记「哪一季、什么时段、几阶、每阶给什么」。
//
// 纪律:
//   · 奖励附件 id **完全复用**邮件附件白名单(core/mail/attachments),不新造第二套 id;
//   · 高级轨(paid)只在赛季开关开启且玩家购通行证后可领,付费走 mock(见 server/season.mjs);
//   · 赛季经验来源**只认既有动作 id**(server/actions.mjs 白名单),不另立动作名。

import type { MailAttachment } from '@/core/mail/attachments'
import { DAY_MS } from '@/core/daily'
import { QUALITY_MAX_RANK } from '@/data/qualities'

export interface SeasonRewardTier {
  /** 档位(1 起) */
  tier: number
  /** 免费轨奖励 */
  free: MailAttachment[]
  /** 高级轨奖励(需购通行证) */
  paid: MailAttachment[]
}

export interface SeasonDef {
  id: string
  name: string
  /** 赛季开始时刻(ms epoch,含) */
  startAt: number
  /** 赛季结束时刻(ms epoch,不含) */
  endAt: number
  /** 赛季主题一句话 */
  theme: string
  /** 每阶所需经验 */
  expPerTier: number
  /** 最高档位 */
  maxTier: number
  rewards: SeasonRewardTier[]
}

/** 由天数偏移算出一个时刻(相对 2026-10-01 00:00 北京)? 用固定纪元,确定性 */
const SEASON_EPOCH = Date.UTC(2026, 9, 1) // 2026-10-01 00:00 UTC
const SEASON_SPAN_DAYS = 28

/** 每阶免费/高级奖励的构成(按档位递增,阶越高给得越多) */
function buildRewards(maxTier: number): SeasonRewardTier[] {
  const out: SeasonRewardTier[] = []
  for (let tier = 1; tier <= maxTier; tier++) {
    const free: MailAttachment[] = [
      { type: 'currency', id: 'lingshi', n: 2000 * tier },
      { type: 'currency', id: 'xiayi', n: 20 * tier },
    ]
    const paid: MailAttachment[] = [
      { type: 'currency', id: 'mingsheng', n: 10 * tier },
      { type: 'currency', id: 'zhenyuan', n: 50 * tier },
    ]
    // 每 5 阶额外给一件品质阶装备(阶数随赛季档位抬升,封顶 QUALITY_MAX_RANK)
    if (tier % 5 === 0) {
      const rank = Math.min(QUALITY_MAX_RANK, Math.ceil(tier / 5))
      paid.push({ type: 'equip', id: String(rank), n: 1 })
    }
    out.push({ tier, free, paid })
  }
  return out
}

const MAX_TIER = 30

/** 全部赛季(按时间先后)。新增赛季直接往这里追加,注册表随表自动增长。 */
export const SEASONS: SeasonDef[] = [
  {
    id: 's1',
    name: '归墟初启',
    startAt: SEASON_EPOCH,
    endAt: SEASON_EPOCH + SEASON_SPAN_DAYS * DAY_MS,
    theme: '天倾之后,众生同溯此间。',
    expPerTier: 100,
    maxTier: MAX_TIER,
    rewards: buildRewards(MAX_TIER),
  },
  {
    id: 's2',
    name: '余烬重燃',
    startAt: SEASON_EPOCH + SEASON_SPAN_DAYS * DAY_MS,
    endAt: SEASON_EPOCH + 2 * SEASON_SPAN_DAYS * DAY_MS,
    theme: '余烬未冷,道火待人续燃。',
    expPerTier: 120,
    maxTier: MAX_TIER,
    rewards: buildRewards(MAX_TIER),
  },
  {
    id: 's3',
    name: '万道归一',
    startAt: SEASON_EPOCH + 2 * SEASON_SPAN_DAYS * DAY_MS,
    endAt: SEASON_EPOCH + 3 * SEASON_SPAN_DAYS * DAY_MS,
    theme: '万道分流,终须归此一途。',
    expPerTier: 140,
    maxTier: MAX_TIER,
    rewards: buildRewards(MAX_TIER),
  },
  {
    id: 's4',
    name: '星陨长夜',
    startAt: SEASON_EPOCH + 3 * SEASON_SPAN_DAYS * DAY_MS,
    endAt: SEASON_EPOCH + 4 * SEASON_SPAN_DAYS * DAY_MS,
    theme: '长夜星陨,照见各人来路。',
    expPerTier: 160,
    maxTier: MAX_TIER,
    rewards: buildRewards(MAX_TIER),
  },
  {
    id: 's5',
    name: '道启新元',
    startAt: SEASON_EPOCH + 4 * SEASON_SPAN_DAYS * DAY_MS,
    endAt: SEASON_EPOCH + 5 * SEASON_SPAN_DAYS * DAY_MS,
    theme: '旧道已远,新元自此人开。',
    expPerTier: 180,
    maxTier: MAX_TIER,
    rewards: buildRewards(MAX_TIER),
  },
]

/** 按 id 查赛季(未知回 undefined) */
export function seasonById(id: string): SeasonDef | undefined {
  return SEASONS.find((s) => s.id === id)
}

/** 当前时刻所处的赛季(非赛季时段回 null) */
export function currentSeason(now: number): SeasonDef | null {
  for (const s of SEASONS) {
    if (now >= s.startAt && now < s.endAt) return s
  }
  return null
}

/** 赛季玩法离线提示(界面置灰与离线兜底共用同一句) */
export const SEASON_OFFLINE_HINT = '需联网 · 赛季玩法'

/** 赛季经验的**唯一来源表**:动作 id → 经验。key 必须落在 server/actions.mjs 的动作白名单内 */
export const SEASON_EXP_BY_ACTION: Record<string, number> = {
  'player.breakthrough': 40,
  'player.reincarnate': 200,
  'market.buy': 8,
  'market.pawn': 6,
  'inventory.usePill': 4,
  'sect.donate': 12,
  'sect.redeem': 10,
  'boss.fight': 25,
  'worldboss.challenge': 60,
}
