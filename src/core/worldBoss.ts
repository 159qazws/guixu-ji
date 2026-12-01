import type { CombatResult } from '@/types'
import type { GNum } from '@/utils/gnum'
import type { MailAttachment } from '@/core/mail/attachments'
import { createRandom, type RandomService } from '@/utils/random'
import { stoneByTier } from './formulas'
import { dayNumberOf } from './daily'
import { DAOISTS, type DaoistQuality } from '@/data/companions'
import { HUNYUAN_CRYSTAL_ID } from '@/data/sign'
import {
  WORLD_BOSS_DAILY_ATTEMPTS, WORLD_BOSS_FAME, WORLD_BOSS_HP, WORLD_BOSS_KILL_FAME,
  WORLD_BOSS_KILL_XIAYI, WORLD_BOSS_ONLINE_WINDOW_MS, WORLD_BOSS_PARTICIPATION_CARD_MAX,
  WORLD_BOSS_PARTICIPATION_CARDS, WORLD_BOSS_PARTICIPATION_SOUL_QUALITIES, WORLD_BOSS_RANK_REWARDS,
  WORLD_BOSS_SHARE_CAP, WORLD_BOSS_STONE_PER_FULL, WORLD_BOSS_XIAYI,
} from '@/data/bossTypes'

// 世界 BOSS 多人玩法(§12)的**共用纯口径** —— 服务端与客户端读同一份,不各写一套。
//
// 玩法骨架:
//   · 一期 = 一个**自然日**(北京日号,core/daily.dayNumberOf);
//   · 全服一条共享血条,血量总量 = **固定值** WORLD_BOSS_HP(1000 亿真实伤害),不随人数伸缩;
//   · 每人每自然日 WORLD_BOSS_DAILY_ATTEMPTS(1)次,打完为止,北京 0 点重置;
//   · 每次打完按**战斗实际打出的真实伤害**计入全服血条,并据此做全服排名;
//   · 血条清零即全服合力击败,参战者各得一份击杀奖;
//   · 日末(或击杀时)由服务端**懒结算**:前 N 名发专属战利品、参战者发参与奖(均经邮箱)。
//
// 本模块只吃数据、回结论,不碰 store / 网络 / 时钟(now 一律由调用方传入)。

/** 一期周期键(一个自然日一个键,北京 0 点进位) */
export function worldCycleId(now: number): number {
  return dayNumberOf(now)
}

/** 全服共享行(服务端 guixu_world 单行;客户端只读回执里的同形对象) */
export interface WorldBossRow {
  cycleId: number
  bossId: string
  /** 本期开启时刻(首次有人挑战时落) */
  startedAt: number
  /** 最近一次统计到的在线人数 */
  onlineCount: number
  /** 最近一次统计在线人数的时刻(低频重算用) */
  onlineAt: number
  /** 击败时刻;0 = 尚在 */
  defeatedAt: number
  /** 补上最后一击的人(击败后展示) */
  killerName: string
  /** 最后已结算(日末发奖)的日号;0 = 从未结算 */
  settledCycle: number
}

/** 单人伤害行(服务端 guixu_world_hits,主键 `${cycleId}:${userId}`) */
export interface WorldBossHit {
  userId: string
  name: string
  /** 本期累计**真实伤害**(战斗打出的原始伤害之和) */
  damage: number
  /** 本期已用挑战次数 */
  attempts: number
  /** 最近一次挑战时刻 */
  lastAt: number
}

export interface WorldBossEntry {
  rank: number
  userId: string
  name: string
  damage: number
}

export interface WorldBossMe {
  damage: number
  attempts: number
  attemptsLeft: number
  rank: number
}

/** 给界面的一份完整快照(服务端组好回吐;客户端只展示) */
export interface WorldBossView {
  cycleId: number
  /** 全服血条总量(真实伤害) */
  maxHp: number
  /** 剩余血量(真实伤害) */
  hp: number
  /** 剩余血量千分比(0..1000,血条用) */
  hpPermille: number
  /** 参与人数(有伤害记录者) */
  participants: number
  /** 玩家总数里「近窗口活跃」的人数(仅作信息展示) */
  onlineCount: number
  defeated: boolean
  killerName: string
  attemptsPerBoss: number
  top: WorldBossEntry[]
  me: WorldBossMe
}

export interface WorldReward {
  /** 本次伤害折算的个人斩杀占比点数(100 = 打满本人一条命) */
  points: number
  fame: number
  xiayi: number
  stoneN: number
  stone: GNum
}

/** 参与奖:参战者人人可得的基础奖励(卡档 + 道侣灵魂) */
export interface WorldBossParticipation {
  /** 人物卡:中/下等随机一档、若干张 */
  cards: { quality: DaoistQuality; n: number }
  /** 道侣灵魂:品质较差(下/中品)的道侣里随机一位 */
  soul: string
}

/**
 * 近窗口内有过服务端活跃记录的玩家数。
 * active 取服务端 allActive()(userId → 最后活跃时刻);未来时刻按坏数据不计。
 */
export function countOnline(active: Record<string, number> | null | undefined, now: number): number {
  let n = 0
  for (const t of Object.values(active ?? {})) {
    if (!Number.isFinite(t)) continue
    if (t > now + 60_000) continue
    if (now - t <= WORLD_BOSS_ONLINE_WINDOW_MS) n += 1
  }
  return n
}

/** 全服血条总量(真实伤害)—— 固定值,任何配置/玩法不得改写 */
export function sharedMaxHp(): number {
  return WORLD_BOSS_HP
}

/** 剩余血量(真实伤害),夹到非负 */
export function sharedHpLeft(maxHp: number, damageDealt: number): number {
  return Math.max(0, maxHp - Math.max(0, damageDealt))
}

/** 剩余血量千分比(0..1000,界面血条用) */
export function hpPermille(maxHp: number, damageDealt: number): number {
  if (!(maxHp > 0)) return 0
  return Math.max(0, Math.min(1000, Math.round((sharedHpLeft(maxHp, damageDealt) / maxHp) * 1000)))
}

/**
 * 一次挑战的个人斩杀占比点数:个人打掉**自身敌影**血条的百分比,100 点 = 打满一条命。
 * 上限 WORLD_BOSS_SHARE_CAP(120 点)—— 斩杀溢出不该无限计价,也防异常数据膨胀。
 *
 * 注:此「点数」**只用于当次出手的即时奖(名声/侠义/灵石)折算**;全服血条与排名一律用真实伤害,
 * 二者不是同一把尺(见 data/bossTypes 顶部注释)。
 */
export function damagePointsOf(personalDamage: number, foeMaxHp: number): number {
  if (!(foeMaxHp > 0) || !(personalDamage > 0)) return 0
  const share = Math.min(WORLD_BOSS_SHARE_CAP, personalDamage / foeMaxHp)
  return Math.round(share * 100)
}

/** 从战报里数出「我方打出的总伤害」:只认 side==='p' 且带 dmg 的出手条目 */
export function playerDamageOf(result: CombatResult): number {
  let sum = 0
  for (const l of result?.log ?? []) {
    if (l?.side === 'p' && typeof l.dmg === 'number' && Number.isFinite(l.dmg)) sum += l.dmg
  }
  return Math.round(sum)
}

/** 一次挑战的即时奖励:名声/侠义/灵石一律按当次斩杀占比折算(打满 = 全额基准),保底 1 */
export function challengeReward(points: number, anchorTier: number): WorldReward {
  const share = Math.max(0, points) / 100
  const fame = Math.max(1, Math.ceil(WORLD_BOSS_FAME * share))
  const xiayi = Math.max(1, Math.ceil(WORLD_BOSS_XIAYI * share))
  const stoneN = Math.max(1, Math.ceil(WORLD_BOSS_STONE_PER_FULL * share))
  return { points, fame, xiayi, stoneN, stone: stoneByTier(anchorTier, stoneN) }
}

/** 全服合力击败时,每位参战者的额外奖(服务端经邮箱投递) */
export function killBonus(): { fame: number; xiayi: number } {
  return { fame: WORLD_BOSS_KILL_FAME, xiayi: WORLD_BOSS_KILL_XIAYI }
}

/**
 * 参与奖:所有当日完成过 1 次有效攻击的玩家可得的基础奖励。
 *
 * 含「中/下等人物卡随机」+「品质较差的道侣灵魂」—— 卡档从固定低档里随机,
 * 灵魂从下/中品道侣里随机抽一位。日末(或击杀时)由服务端经邮箱投递。
 */
export function participationRewardOf(rng: RandomService = createRandom()): WorldBossParticipation {
  const quality = rng.pick(WORLD_BOSS_PARTICIPATION_CARDS)
  const n = rng.int(1, WORLD_BOSS_PARTICIPATION_CARD_MAX)
  const pool = DAOISTS.filter((d) => WORLD_BOSS_PARTICIPATION_SOUL_QUALITIES.includes(d.quality))
  const soul = (pool.length ? rng.pick(pool) : rng.pick(DAOISTS)).id
  return { cards: { quality, n }, soul }
}

/**
 * 排名奖:伤害排名第 rank 名的专属战利品(道器/神品装备 + 混元天晶 + 名声)。
 * 越界名次回空 —— 不凭空发奖。装备在领取时按玩家当前阶现生成(见 stores/mail.grantAttachments)。
 */
export function rankRewardOf(rank: number): MailAttachment[] {
  const def = WORLD_BOSS_RANK_REWARDS.find((r) => r.rank === rank)
  if (!def) return []
  return [
    { type: 'equip', id: String(def.equipRank), n: 1 },
    { type: 'material', id: HUNYUAN_CRYSTAL_ID, n: def.crystal },
    { type: 'currency', id: 'mingsheng', n: def.fame },
  ]
}

/** 本期总伤害 = 各人伤害之和 */
export function totalDamage(hits: readonly WorldBossHit[] | null | undefined): number {
  let sum = 0
  for (const h of hits ?? []) {
    if (h && Number.isFinite(h.damage)) sum += Math.max(0, h.damage)
  }
  return Math.round(sum)
}

/** 伤害榜:按伤害降序(并列同名次;同分先到者在前),取前 limit 名 */
export function rankHits(hits: readonly WorldBossHit[] | null | undefined, limit = 10): WorldBossEntry[] {
  const sorted = [...(hits ?? [])]
    .filter((h) => h && typeof h.userId === 'string' && Number.isFinite(h.damage))
    .sort((a, b) => (b.damage - a.damage) || (a.lastAt - b.lastAt) || (a.userId < b.userId ? -1 : 1))
  const out: WorldBossEntry[] = []
  let rank = 0
  let prev = Number.NaN
  for (let i = 0; i < sorted.length; i++) {
    const h = sorted[i]
    if (h.damage !== prev) { rank = i + 1; prev = h.damage }
    if (out.length < limit) out.push({ rank, userId: h.userId, name: h.name, damage: Math.max(0, h.damage) })
  }
  return out
}

/** 某人在伤害榜上的名次(没上榜/零伤回 0) */
export function rankOf(hits: readonly WorldBossHit[] | null | undefined, userId: string): number {
  const sorted = [...(hits ?? [])]
    .filter((h) => h && typeof h.userId === 'string' && Number.isFinite(h.damage))
    .sort((a, b) => (b.damage - a.damage) || (a.lastAt - b.lastAt) || (a.userId < b.userId ? -1 : 1))
  const idx = sorted.findIndex((h) => h.userId === userId)
  return idx < 0 ? 0 : idx + 1
}

/**
 * 组装给界面的快照。血条总量为**固定值**(WORLD_BOSS_HP),血量 = 总量 − 累计真实伤害。
 * onlineCount 仅作信息展示,不再影响血条。
 */
export function worldBossView(input: {
  cycleId: number
  hits: readonly WorldBossHit[]
  onlineCount: number
  userId: string
  defeatedAt?: number
  killerName?: string
  topLimit?: number
}): WorldBossView {
  const hits = input.hits ?? []
  const damageDealt = totalDamage(hits)
  const maxHp = sharedMaxHp()
  const me = hits.find((h) => h.userId === input.userId)
  return {
    cycleId: input.cycleId,
    maxHp,
    hp: sharedHpLeft(maxHp, damageDealt),
    hpPermille: hpPermille(maxHp, damageDealt),
    participants: hits.filter((h) => (h?.damage ?? 0) > 0).length,
    onlineCount: Math.max(0, Math.floor(input.onlineCount) || 0),
    defeated: (input.defeatedAt ?? 0) > 0,
    killerName: input.killerName ?? '',
    attemptsPerBoss: WORLD_BOSS_DAILY_ATTEMPTS,
    top: rankHits(hits, input.topLimit ?? 10),
    me: {
      damage: Math.max(0, me?.damage ?? 0),
      attempts: Math.max(0, me?.attempts ?? 0),
      attemptsLeft: Math.max(0, WORLD_BOSS_DAILY_ATTEMPTS - Math.max(0, me?.attempts ?? 0)),
      rank: rankOf(hits, input.userId),
    },
  }
}
