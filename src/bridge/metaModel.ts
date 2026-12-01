import { dayNumberOf } from '@/core/daily'
import { attachmentLabel } from '@/core/mail/attachments'
import { readSeasonView, seasonEnabled } from '@/core/season'
import { seasonBossEnabled } from '@/core/seasonBoss'
import { THEME_BOSS_DAILY, themeBossOfSeason } from '@/data/seasonBoss'
import {
  WORLD_BOSS_DAILY_ATTEMPTS, WORLD_BOSS_HP, WORLD_BOSS_KILL_FAME, WORLD_BOSS_KILL_XIAYI,
  WORLD_BOSS_OFFLINE_HINT, WORLD_BOSS_RANK_REWARD_N
} from '@/data/bossTypes'
import { useSeason } from '@/stores/season'
import { useCloud } from '@/stores/cloud'

/**
 * Phase 3:赛季与世界 BOSS 的只读视图。
 *
 * 两者都是「长线运营的可见性」,Godot 只需要把现状画出来,不需要也不允许在此结算:
 *  · 赛季:百分百复用 `readSeasonView`(它本身只读 store,不落地);
 *  · 世界 BOSS:只暴露「入口是否可见」(需联网 · 多人玩法)与规则常数,
 *    真正的血条/排名来自服务端,Phase 3 不拉取、不轮询;
 *  · **不调用任何 `ensure*`** —— 那些会顺手改日次数并触发落盘,桥必须保持只读。
 */

export const META_VERSION = 1

export interface SeasonRowView {
  tier: number
  /** 免费轨奖励(已由既有 attachmentLabel 格式化成一句) */
  free: string
  /** 高级轨奖励 */
  paid: string
  reached: boolean
  freeClaimed: boolean
  paidClaimed: boolean
  freeClaimable: boolean
  paidClaimable: boolean
}

export interface SeasonBossView {
  id: string
  name: string
  title: string
  threat: string
  icon: string
  minMajor: number
  daily: number
  /** 今日剩余次数;跨日未对齐时按满次显示(只读推算,不写回 store) */
  left: number
  wins: number
  firstClear: boolean
}

export interface SeasonModel {
  v: number
  enabled: boolean
  present: boolean
  seasonId: string
  name: string
  theme: string
  exp: number
  expPerTier: number
  tier: number
  maxTier: number
  expInto: number
  passPurchased: boolean
  rows: SeasonRowView[]
  boss: SeasonBossView | null
}

export interface WorldBossModel {
  v: number
  /** 开云且已登录才可见(与 `cloud.requireOnline` 同源) */
  online: boolean
  visible: boolean
  /** 不可见时给玩家的一句实话;可见时为空 */
  hint: string
  dailyAttempts: number
  sharedMaxHp: number
  rankRewardN: number
  killFame: number
  killXiayi: number
}

export const SEASON_KEYS = [
  'boss', 'enabled', 'exp', 'expInto', 'expPerTier', 'maxTier', 'name', 'passPurchased',
  'present', 'rows', 'seasonId', 'theme', 'tier', 'v'
].sort()

export const SEASON_ROW_KEYS = [
  'free', 'freeClaimable', 'freeClaimed', 'paid', 'paidClaimable', 'paidClaimed', 'reached', 'tier'
].sort()

export const SEASON_BOSS_KEYS = [
  'daily', 'firstClear', 'icon', 'id', 'left', 'minMajor', 'name', 'threat', 'title', 'wins'
].sort()

export const WORLD_BOSS_KEYS = [
  'dailyAttempts', 'hint', 'killFame', 'killXiayi', 'online', 'rankRewardN', 'sharedMaxHp', 'v', 'visible'
].sort()

/** 赛季视图:非赛季时段给稳定空态,不抛错。 */
export function buildSeasonModel(now: number): SeasonModel {
  const enabled = seasonEnabled()
  const view = enabled ? readSeasonView(now) : null
  if (!view) {
    return {
      v: META_VERSION, enabled, present: false, seasonId: '', name: '', theme: '',
      exp: 0, expPerTier: 0, tier: 0, maxTier: 0, expInto: 0, passPurchased: false,
      rows: [], boss: null
    }
  }
  const s = useSeason()
  const def = seasonBossEnabled() ? themeBossOfSeason(view.seasonId) : undefined
  // 只读推算:若 store 的日界不是今天,ensureBoss 会补满;这里只按同一口径显示,不写回。
  const today = dayNumberOf(now)
  const left = s.bossDay === today ? s.bossLeft : THEME_BOSS_DAILY
  return {
    v: META_VERSION,
    enabled,
    present: true,
    seasonId: view.seasonId,
    name: view.name,
    theme: view.theme,
    exp: view.exp,
    expPerTier: view.expPerTier,
    tier: view.tier,
    maxTier: view.maxTier,
    expInto: view.expInto,
    passPurchased: view.passPurchased,
    rows: view.rows.map((r) => ({
      tier: r.tier,
      free: r.free.map(attachmentLabel).join(' · '),
      paid: r.paid.map(attachmentLabel).join(' · '),
      reached: r.reached,
      freeClaimed: r.freeClaimed,
      paidClaimed: r.paidClaimed,
      freeClaimable: r.freeClaimable,
      paidClaimable: r.paidClaimable
    })),
    boss: def
      ? {
          id: def.id,
          name: def.name,
          title: def.title,
          threat: def.threat,
          icon: def.icon,
          minMajor: def.minMajor,
          daily: THEME_BOSS_DAILY,
          left: Math.min(THEME_BOSS_DAILY, Math.max(0, left)),
          wins: s.bossWins,
          firstClear: s.bossFirstClear
        }
      : null
  }
}

/** 世界 BOSS 入口可见性:只读 `requireOnline`,不发任何网络请求。 */
export function buildWorldBossModel(): WorldBossModel {
  const online = !!useCloud().requireOnline
  return {
    v: META_VERSION,
    online,
    visible: online,
    hint: online ? '' : WORLD_BOSS_OFFLINE_HINT,
    dailyAttempts: WORLD_BOSS_DAILY_ATTEMPTS,
    sharedMaxHp: WORLD_BOSS_HP,
    rankRewardN: WORLD_BOSS_RANK_REWARD_N,
    killFame: WORLD_BOSS_KILL_FAME,
    killXiayi: WORLD_BOSS_KILL_XIAYI
  }
}
