import type { CombatResult } from '@/types'
import { createRandom, type RandomService } from '@/utils/random'
import { gnValue } from '@/utils/gnum'
import { flag } from './featureFlags'
import { currentSeason, type SeasonDef } from '@/data/season'
import { bossAnchorTier } from '@/data/bossFoes'
import { currencyDef } from '@/data/tables/currencies'
import {
  THEME_BOSS_DAILY, themeBossOfSeason, themeBossShape, themeShopById, themeShopOfSeason,
  type SeasonBossDef, type SeasonShopItem,
} from '@/data/seasonBoss'
import { celestialFoeCaliber, worldFoeSnap } from './gauntlet'
import { resolveCombat } from './combat'
import { buildPlayerSnap } from './playerSnap'
import { newMail } from './mail/mailbox'
import { attachmentLabel, type MailAttachment } from './mail/attachments'
import { useSeason } from '@/stores/season'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { useMail } from '@/stores/mail'

// 赛季主题讨伐 + 赛季兑换铺的**唯一出口**。
//
// 三条纪律(与 core/bossBattle / core/season 一致):
//   ① 造敌与解算全程复用既有管线(celestialFoeCaliber → worldFoeSnap → resolveCombat),
//      与塔 / 秘境 / BOSS 同一出口,不另造战斗;
//   ② 时间账与次数账只读 stores/season 的真值,本模块只做编排;
//   ③ 发奖一律走「邮件投递 + 玩家点领取」,与赛季档位领奖同一出口 ——
//      不在这里直接改资源,也就不存在第二条发奖路径。
//
// 离线可用:整条链路都在本地(造敌 / 解算 / 记账 / 投递本地信),不请求云端。

/** 开关:赛季主题讨伐是否开放(紧急关停用) */
export function seasonBossEnabled(): boolean {
  return flag('content.season') && flag('content.seasonBoss')
}

/** 门禁:此刻能不能讨伐,以及**为什么不能**(理由必须可操作) */
export function themeBossGate(now: number = Date.now()): { ok: boolean; reason: string } {
  if (!flag('content.season')) return { ok: false, reason: '赛季系统未开' }
  if (!flag('content.seasonBoss')) return { ok: false, reason: '主题讨伐暂未开放' }
  const def = currentSeason(now)
  if (!def) return { ok: false, reason: '眼下非赛季' }
  const boss = themeBossOfSeason(def.id)
  if (!boss) return { ok: false, reason: '本赛季暂无主题讨伐' }
  if (usePlayer().major < boss.minMajor) {
    return { ok: false, reason: `需大境界 ${boss.minMajor} 上方可讨伐` }
  }
  if (useSeason().ensureBoss(now) <= 0) {
    return { ok: false, reason: `今日讨伐次数已尽(每日 ${THEME_BOSS_DAILY} 次,0 点重置)` }
  }
  return { ok: true, reason: '' }
}

export interface ThemeBossFeedback {
  at: number
  bossId: string
  foeName: string
  win: boolean
  /** 是否本赛季首通(首通另有一份一次性奖励) */
  first: boolean
  result: CombatResult
  /** 战后所得 / 所失的一句话小结 */
  lootText: string
  /** 胜利时投递的邮件 id(战败为空) */
  mailId?: string
}

export interface ThemeBossFightResult {
  ok: boolean
  reason: string
  feedback?: ThemeBossFeedback
}

/** 把战利品投递进本地邮箱(与赛季档位领奖同一出口) */
function deliver(
  id: string, title: string, body: string, attachments: MailAttachment[], now: number
): boolean {
  const built = newMail({ title, body, attachments }, { now, id })
  if (!built.ok) return false
  useMail().pushLocalMail(built.mail)
  return true
}

/**
 * 讨伐本赛季主题 BOSS。
 * 门禁不过直接回原因;门禁过了先扣次数,再造敌 → 解算 → 胜则投递战利品。
 * rng 由调用方注入(默认真随机),便于测试复现。
 */
export function fightThemeBoss(
  rng: RandomService = createRandom(), now: number = Date.now()
): ThemeBossFightResult {
  const gate = themeBossGate(now)
  if (!gate.ok) return { ok: false, reason: gate.reason }
  const season = currentSeason(now)
  const boss = season ? themeBossOfSeason(season.id) : undefined
  if (!season || !boss) return { ok: false, reason: '本赛季暂无主题讨伐' }

  const s = useSeason()
  if (!s.consumeBossAttempt(now)) return { ok: false, reason: '今日讨伐次数已尽' }

  const player = usePlayer()
  const tier = bossAnchorTier(player.major)
  const { ref, judgement } = celestialFoeCaliber(player.major, player.finalStats.mods, tier)
  const foe = worldFoeSnap(themeBossShape(boss), ref, 1, judgement)
  const result = resolveCombat(buildPlayerSnap(), foe, rng)

  if (!result.win) {
    return {
      ok: true,
      reason: '',
      feedback: {
        at: Date.now(), bossId: boss.id, foeName: boss.name, win: false, first: false,
        result, lootText: '败退 —— 此番无获,次数已记'
      }
    }
  }

  // 首通判定必须在记账之前取,记账之后 bossFirstClear 已被立起
  const first = !s.bossFirstClear
  s.settleBossWin(first)
  const got: MailAttachment[] = first ? [...boss.winReward, ...boss.firstReward] : [...boss.winReward]
  const mailId = `theme_${boss.id}_w${s.bossWins}`
  const tail = first ? ' 首通另赠一份,已在信中。' : ''
  deliver(
    mailId,
    `赛季讨伐 · ${boss.name}`,
    `道友于「${season.name}」胜${boss.name},战利品谨奉于此,请点领取入袋。${tail}`,
    got,
    now
  )

  return {
    ok: true,
    reason: '',
    feedback: {
      at: Date.now(), bossId: boss.id, foeName: boss.name, win: true, first,
      result, lootText: got.map(attachmentLabel).join(' · '), mailId
    }
  }
}

// ---------- 兑换铺 ----------

export interface ThemeShopRow {
  def: SeasonShopItem
  /** 本赛季已兑次数 */
  bought: number
  /** 余额够不够 */
  affordable: boolean
  /** 本赛季已兑尽 */
  soldOut: boolean
}

export interface ThemeBossView {
  season: SeasonDef
  boss: SeasonBossDef
  gate: { ok: boolean; reason: string }
  /** 今日剩余次数 */
  left: number
  /** 每日次数上限 */
  daily: number
  /** 本赛季击杀数 */
  wins: number
  /** 本赛季是否已首通 */
  firstClear: boolean
  shop: ThemeShopRow[]
  /** 侠义余额(界面展示) */
  purse: number
}

/**
 * 面板渲染的**唯一数据入口**:门禁 / 次数 / 战绩 / 货架一次拼好。
 * 非赛季或开关关闭回 null(入口整块不渲染)。
 */
export function readThemeBossView(now: number = Date.now()): ThemeBossView | null {
  if (!seasonBossEnabled()) return null
  const season = currentSeason(now)
  if (!season) return null
  const boss = themeBossOfSeason(season.id)
  if (!boss) return null

  const s = useSeason()
  const res = useResources()
  const left = s.ensureBoss(now)
  const purse = Math.floor(gnValue(res.currencyOf('xiayi')))
  const shop: ThemeShopRow[] = themeShopOfSeason(season.id).map((def) => {
    const bought = s.shopBought[def.id] ?? 0
    const soldOut = bought >= def.limit
    const affordable = !soldOut && gnValue(res.currencyOf(def.cost.currency)) >= def.cost.n
    return { def, bought, affordable, soldOut }
  })

  return {
    season, boss, gate: themeBossGate(now),
    left, daily: THEME_BOSS_DAILY, wins: s.bossWins, firstClear: s.bossFirstClear,
    shop, purse
  }
}

export interface ThemeShopBuyResult {
  ok: boolean
  reason: string
  /** 换到手的东西(一句话一条) */
  got?: string[]
}

/**
 * 兑换一件赛季货品:校验赛季与限购 → 扣货币(不足一分不动)→ 投递 → 记账。
 * 顺序刻意如此:先扣款再投递,任何一步失败都不会「没花钱却拿到货」。
 */
export function exchangeThemeBossItem(id: string, now: number = Date.now()): ThemeShopBuyResult {
  if (!seasonBossEnabled()) return { ok: false, reason: '赛季系统未开' }
  const season = currentSeason(now)
  if (!season) return { ok: false, reason: '眼下非赛季' }
  const item = themeShopById(id)
  if (!item || item.seasonId !== season.id) return { ok: false, reason: '此货不在本赛季货架' }

  const s = useSeason()
  const bought = s.shopBought[id] ?? 0
  if (bought >= item.limit) return { ok: false, reason: '本赛季已兑换尽' }

  const res = useResources()
  const curName = currencyDef(item.cost.currency)?.name ?? item.cost.currency
  if (gnValue(res.currencyOf(item.cost.currency)) < item.cost.n) {
    return { ok: false, reason: `${curName}不足` }
  }
  if (!res.spendCurrency(item.cost.currency, item.cost.n)) {
    return { ok: false, reason: `${curName}不足` }
  }

  s.recordShopBuy(id)
  deliver(
    `theme_shop_${id}_${bought + 1}`,
    `赛季兑换 · ${item.label}`,
    `道友以 ${curName} ×${item.cost.n} 易得${item.label},谨奉于此,请点领取入袋。`,
    item.grant,
    now
  )
  return { ok: true, reason: '', got: item.grant.map(attachmentLabel) }
}
