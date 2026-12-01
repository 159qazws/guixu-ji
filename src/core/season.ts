// 赛季规则的**唯一出口**。
//
// 定位:赛季的“怎么算、能不能领”只在这里算一遍,客户端界面与服务端裁定同源复用。
// · 纯判定(阶/tier/可领)是不碰 store 的纯函数;
// · readSeasonView 只把 store 里的进度**读出来**拼成视图,**不自算**;
// · claim / buyPass 的落地(改 store + 发奖)在服务端裁定链,本模块不自行发奖。

import { flag } from '@/core/featureFlags'
import type { MailAttachment } from '@/core/mail/attachments'
import { currentSeason, seasonById, type SeasonDef, type SeasonRewardTier } from '@/data/season'
import { useSeason } from '@/stores/season'

/** 赛季系统开关(功能开关;内容已铺满,默认开,仅供紧急关停) */
export function seasonEnabled(): boolean {
  return flag('content.season')
}

/** 当前时刻所处的赛季(非赛季时段回 null);经 seasonById 复取一道,确保时钟给出的赛季必在注册表内 */
export function activeSeason(now: number): SeasonDef | null {
  const def = currentSeason(now)
  if (!def) return null
  return seasonById(def.id) ?? def
}

/** 由累计经验算已达档位(封顶 maxTier) */
export function seasonTierOf(exp: number, def: SeasonDef): number {
  if (def.expPerTier <= 0) return 0
  const reached = Math.floor(Math.max(0, exp) / def.expPerTier)
  return Math.max(0, Math.min(def.maxTier, reached))
}

/** 取某一档的奖励定义(无此档回 null) */
export function tierReward(def: SeasonDef, tier: number): SeasonRewardTier | null {
  return def.rewards.find((r) => r.tier === tier) ?? null
}

/** 已达到、且尚未领取的档位列表(免费轨口径;高级轨另按 passPurchased 判) */
export function claimableTiers(exp: number, def: SeasonDef, claimed: number[]): number[] {
  const reached = seasonTierOf(exp, def)
  return def.rewards
    .filter((r) => r.tier <= reached && !claimed.includes(r.tier))
    .map((r) => r.tier)
}

/** 一档的渲染行(含两轨可领/已领状态) */
export interface SeasonTierRow {
  tier: number
  free: MailAttachment[]
  paid: MailAttachment[]
  /** 已达该档 */
  reached: boolean
  freeClaimed: boolean
  paidClaimed: boolean
  /** 免费轨现在可领 */
  freeClaimable: boolean
  /** 高级轨现在可领(需已购通行证) */
  paidClaimable: boolean
}

/** 赛季视图(界面渲染用):只读 store 进度,不自算落地 */
export interface SeasonView {
  seasonId: string
  name: string
  theme: string
  exp: number
  expPerTier: number
  tier: number
  maxTier: number
  /** 当前档内的进度(0..expPerTier-1) */
  expInto: number
  passPurchased: boolean
  rows: SeasonTierRow[]
}

/**
 * 读赛季视图。
 * 进度按**当前赛季 id**对齐:store 里记的是别的赛季(跨季)时按 0 计 ——
 * 赛季一旦换新,旧季的 exp / 已领自然作废(不在服务端存跨季残留)。
 */
export function readSeasonView(now: number): SeasonView | null {
  const def = activeSeason(now)
  if (!def) return null
  const s = useSeason()
  const sameSeason = s.seasonId === def.id
  const exp = sameSeason ? s.exp : 0
  const claimedFree = sameSeason ? s.claimedFree : []
  const claimedPaid = sameSeason ? s.claimedPaid : []
  const tier = seasonTierOf(exp, def)
  const passPurchased = sameSeason && s.passPurchased
  const rows: SeasonTierRow[] = def.rewards.map((r) => {
    const reached = r.tier <= tier
    const freeClaimed = claimedFree.includes(r.tier)
    const paidClaimed = claimedPaid.includes(r.tier)
    return {
      tier: r.tier,
      free: r.free,
      paid: r.paid,
      reached,
      freeClaimed,
      paidClaimed,
      freeClaimable: reached && !freeClaimed && r.free.length > 0,
      paidClaimable: reached && passPurchased && !paidClaimed && r.paid.length > 0,
    }
  })
  return {
    seasonId: def.id,
    name: def.name,
    theme: def.theme,
    exp,
    expPerTier: def.expPerTier,
    tier,
    maxTier: def.maxTier,
    expInto: exp - tier * def.expPerTier,
    passPurchased,
    rows,
  }
}
