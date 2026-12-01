// 世界 BOSS 全服讨伐的世界层裁定（服务端）。
//
// 与其它 BOSS 的分工：世界 BOSS 的血条 / 伤害榜 / 每日次数是**全服账**，
// 只能落在服务端（guixu_world / guixu_world_hits 两张表），客户端只读回执。
//
// 三条纪律：
//   ① 数值口径**只有一份** —— 血条（固定 1000 亿）/ 真实伤害 / 即时奖折算全走 src/core/worldBoss
//      的纯函数，服务端与客户端读同一份，不各写一套；
//   ② 战斗**不重写** —— 单场造敌与解算直接调 src/core/bossBattle.runWorldBossFight，
//      与客户端同源（服务端那次调用由 actions.mjs 钉死随机与时钟，故可复现）；
//   ③ 玩家档改动只经 byId（createEnv 起的那套 store）—— 本模块另读写**世界表**与**邮箱**，
//      玩家分片的回吐交给 runAction 的统一出口。
//
// 周期口径：一期 = **一个自然日**（core/daily 北京日号）；每人每日 1 次，0 点自然重置。
// 发奖口径：前 N 名发专属战利品、参战者发参与奖，**击杀时或当日结束后**经邮箱投递（懒结算）。
import { randomBytes } from 'node:crypto'
import {
  challengeReward, countOnline, killBonus, participationRewardOf, rankHits, rankRewardOf,
  sharedMaxHp, totalDamage, worldBossView, worldCycleId,
} from '@/core/worldBoss'
import {
  WORLD_BOSS_DAILY_ATTEMPTS, WORLD_BOSS_RANK_REWARD_N, WORLD_BOSS_SETTLE_LOOKBACK_DAYS,
} from '@/data/bossTypes'
import { runWorldBossFight } from '@/core/bossBattle'
import { appendMail, MAILBOX_CAP, newMail, sanitizeMailbox } from '@/core/mail/mailbox'
import { gnValue } from '@/utils/gnum'

/** 全服共享行恒用这一个主键（一期一行，跨期就地翻新） */
export const WORLD_ROW_KEY = 'current'
export const WORLD_BOSS_ID = 'world'

function int0(v) {
  return Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0
}

function emptyRow(cycleId, now) {
  return {
    cycleId,
    bossId: WORLD_BOSS_ID,
    startedAt: now,
    onlineCount: 0,
    onlineAt: now,
    defeatedAt: 0,
    killerName: '',
    killBonusPaid: false,
    settledCycle: 0,
  }
}

/** 单人伤害行夹回合法形状（坏数据自愈；零迁移，表里的旧字段一概不认） */
function sanitizeHit(raw, userId, name) {
  const h = raw && typeof raw === 'object' ? raw : {}
  return {
    userId,
    name: String(h.name ?? '') || name,
    damage: int0(h.damage),
    attempts: int0(h.attempts),
    lastAt: int0(h.lastAt),
  }
}

/** 取本期共享行：没有 / 是上一期的，都就地翻新（一期一行，跨期即重置） */
async function currentRow(store, cycleId, now) {
  const raw = await store.getWorldRow(WORLD_ROW_KEY)
  if (!raw || typeof raw !== 'object' || raw.cycleId !== cycleId) return emptyRow(cycleId, now)
  const base = emptyRow(cycleId, now)
  return {
    ...base,
    startedAt: int0(raw.startedAt) || now,
    onlineCount: int0(raw.onlineCount),
    onlineAt: int0(raw.onlineAt),
    defeatedAt: int0(raw.defeatedAt),
    killerName: String(raw.killerName ?? ''),
    killBonusPaid: raw.killBonusPaid === true,
    settledCycle: int0(raw.settledCycle),
  }
}

/** 投一封信进某玩家邮箱（幂等：同 id 去重；不碰玩家存档行） */
async function deliver(store, userId, { id, title, body, attachments }, now) {
  const box = sanitizeMailbox(await store.getMailbox(userId), now)
  const built = newMail({ title, body, attachments }, { now, id })
  if (built.ok) await store.setMailbox(userId, { mails: appendMail(box, built.mail, MAILBOX_CAP) })
}

/** 组装给界面的一份快照（只读，不落盘 —— 血条为固定值，在线人数仅作展示） */
export async function worldSnapshot({ store, userId, now, rng }) {
  await settleWorldCycles(store, now, rng)
  const cycleId = worldCycleId(now)
  const row = await currentRow(store, cycleId, now)
  const hits = await store.listWorldHits(cycleId)
  const onlineCount = countOnline(await store.allActive(), now)
  return {
    cycleId,
    row,
    hits,
    onlineCount,
    view: worldBossView({
      cycleId,
      hits,
      onlineCount,
      userId,
      defeatedAt: row.defeatedAt,
      killerName: row.killerName,
    }),
  }
}

/** 击败时给每位参战者投一封击杀奖（服务端邮箱；不碰玩家存档） */
async function payKillBonus(store, hits, now) {
  const bonus = killBonus()
  for (const h of hits) {
    if (!h || !(h.damage > 0)) continue
    await deliver(store, h.userId, {
      id: `wbkill_${now.toString(36)}_${h.userId}`,
      title: '魔神来袭 · 合力讨伐',
      body: `全服合力击破降临魔神！道友此番出力 ${h.damage} 点，特此嘉奖。`,
      attachments: [
        { type: 'currency', id: 'mingsheng', n: bonus.fame },
        { type: 'currency', id: 'xiayi', n: bonus.xiayi },
      ],
    }, now)
  }
}

/**
 * 结算一个已结束的自然日：给该日参战者投参与奖、给前 N 名投排名奖。
 * 邮件 id 含日号，天然幂等 —— 重复结算不会重发（appendMail 同 id 去重）。
 */
async function settleCycleRewards(store, cycleId, hits, now, rng) {
  const participants = (hits ?? []).filter((h) => h && h.damage > 0)
  if (!participants.length) return
  for (const h of participants) {
    const part = participationRewardOf(rng)
    await deliver(store, h.userId, {
      id: `wbpart_${cycleId}_${h.userId}`,
      title: '魔神来袭 · 参与奖',
      body: `今日讨伐魔神有功，奉上参与奖：${part.cards.quality}人物卡 ×${part.cards.n}、道侣之魂 ×1。`,
      attachments: [
        { type: 'card', id: part.cards.quality, n: part.cards.n },
        { type: 'soul', id: part.soul, n: 1 },
      ],
    }, now)
  }
  const top = rankHits(hits, WORLD_BOSS_RANK_REWARD_N)
  for (const e of top) {
    const attachments = rankRewardOf(e.rank)
    if (!attachments.length) continue
    await deliver(store, e.userId, {
      id: `wbrank_${cycleId}_${e.userId}`,
      title: `魔神来袭 · 伤害榜第 ${e.rank} 名`,
      body: `全服伤害榜位列第 ${e.rank} 名，专属战利品已至，请查收。`,
      attachments,
    }, now)
  }
}

/**
 * 懒结算：把「已结束但尚未结算」的自然日逐个结算发奖，并把共享行的 settledCycle 推进到昨日。
 * 回溯上限 WORLD_BOSS_SETTLE_LOOKBACK_DAYS 天，更早的作废（免得长停服后无界循环）。
 * 由 worldSnapshot / challengeWorldBoss 入口调用；无定时任务。
 */
export async function settleWorldCycles(store, now, rng) {
  const cur = worldCycleId(now)
  const raw = await store.getWorldRow(WORLD_ROW_KEY)
  const settled = int0(raw && typeof raw === 'object' ? raw.settledCycle : 0)
  const to = cur - 1
  if (to >= 1) {
    const start = Math.max(settled + 1, 1, to - (WORLD_BOSS_SETTLE_LOOKBACK_DAYS - 1))
    for (let c = start; c <= to; c++) {
      const hits = await store.listWorldHits(c)
      if (hits && hits.length) await settleCycleRewards(store, c, hits, now, rng)
    }
  }
  if (to < 1) return
  const nextSettled = Math.max(settled, to)
  const row = raw && typeof raw === 'object' && raw.cycleId === cur
    ? { ...raw, settledCycle: nextSettled }
    : { ...emptyRow(cur, now), settledCycle: nextSettled }
  await store.setWorldRow(WORLD_ROW_KEY, row)
}

/**
 * 挑战一次世界 BOSS（服务端权威）。
 *
 * 次序：懒结算（先给昨日发奖）→ 门禁（今日次数未尽 / 未被击败）→ 打一场（runWorldBossFight）→
 * 按个人斩杀占比发即时奖（名声 / 侠义 / 灵石）→ 累加本期真实伤害 → 达固定血条即判全服击败并
 * 投击杀奖 + 当日结算（参与奖 / 排名奖）。
 *
 * @param {object} o
 * @param {import('@/utils/random').RandomService} [o.rng] 可注入随机（服务端由 actions.mjs 钉死；测试可传入确定序列）
 * @returns {Promise<{ ok:boolean, reason?:string, ... }>} ok=false 时 reason 为可展示原因
 */
export async function challengeWorldBoss({ store, byId, userId, name, now, rng }) {
  await settleWorldCycles(store, now, rng)
  const cycleId = worldCycleId(now)
  const row = await currentRow(store, cycleId, now)
  if (row.defeatedAt > 0) return { ok: false, reason: '今日魔神已被全服击败，待明日再来' }

  const hits = await store.listWorldHits(cycleId)
  const hitKey = `${cycleId}:${userId}`
  const me = sanitizeHit(hits.find((h) => h && h.userId === userId), userId, name)
  if (me.attempts >= WORLD_BOSS_DAILY_ATTEMPTS) {
    return { ok: false, reason: `今日 ${WORLD_BOSS_DAILY_ATTEMPTS} 次挑战已尽，待 0 点重置` }
  }

  const fight = runWorldBossFight(rng)
  if (!fight) return { ok: false, reason: '魔神身段缺失，此番作罢' }

  // 按当次斩杀占比发即时奖（纯口径在 core/worldBoss.challengeReward 的同一条曲线）
  const reward = challengeRewardOf(fight.points, fight.anchorTier)
  const res = byId.resources()
  res.addCurrency('mingsheng', reward.fame)
  res.addCurrency('xiayi', reward.xiayi)
  res.addStone(reward.stone)
  if (fight.win) byId.game().track('worldBossKills')

  const nextHit = {
    userId,
    name,
    damage: me.damage + fight.damage,
    attempts: me.attempts + 1,
    lastAt: now,
  }
  const nextHits = hits.filter((h) => !(h && h.userId === userId)).concat(nextHit)
  const onlineCount = countOnline(await store.allActive(), now)
  const defeated = totalDamage(nextHits) >= sharedMaxHp()

  const nextRow = {
    ...row,
    cycleId,
    startedAt: row.startedAt || now,
    onlineCount,
    onlineAt: now,
    defeatedAt: defeated ? now : 0,
    killerName: defeated ? name : row.killerName,
    killBonusPaid: row.killBonusPaid || defeated,
  }
  await store.setWorldHit(hitKey, nextHit)
  await store.setWorldRow(WORLD_ROW_KEY, nextRow)
  if (defeated && !row.killBonusPaid) {
    await payKillBonus(store, nextHits, now)
    await settleCycleRewards(store, cycleId, nextHits, now, rng)
    // 标记本期已结算，免得日末再跑一遍（邮件 id 亦幂等，双保险）
    await store.setWorldRow(WORLD_ROW_KEY, { ...nextRow, settledCycle: Math.max(int0(nextRow.settledCycle), cycleId) })
  }

  return {
    ok: true,
    win: fight.win,
    foeName: fight.foeName,
    points: fight.points,
    damage: fight.damage,
    reward: {
      fame: reward.fame,
      xiayi: reward.xiayi,
      stone: reward.stoneValue,
    },
    attempts: nextHit.attempts,
    attemptsLeft: Math.max(0, WORLD_BOSS_DAILY_ATTEMPTS - nextHit.attempts),
    defeated,
    view: worldBossView({
      cycleId,
      hits: nextHits,
      onlineCount,
      userId,
      defeatedAt: nextRow.defeatedAt,
      killerName: nextRow.killerName,
    }),
    result: fight.result,
  }
}

/** 即时奖折算（与 core/worldBoss.challengeReward 同口径；此处补一个可序列化的灵石数值） */
function challengeRewardOf(points, anchorTier) {
  const r = challengeReward(points, anchorTier)
  return { ...r, stoneValue: Math.round(gnValue(r.stone)) }
}
