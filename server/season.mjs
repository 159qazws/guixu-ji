// 赛季的服务端裁定（P1 运营系统）。
//
// 与其余动作同一条纪律：**规则只有一份** —— 本模块不重写任何赛季公式，而是复用
// 客户端 core/season 的同一批函数（activeSeason / seasonTierOf / tierReward / readSeasonView）。
//   · 领取：校验档位已达且未领 → 记已领（改 season 分片）→ 经**服务端邮箱**投递奖励；
//   · 购通行证：mock 付费（校验任意非空凭据即通过），真机接入前不接真实支付；
//   · 快照：readSeasonView 只读进度拼视图（GET /api/season）。
//
// 为什么奖励走服务端邮箱而不是改存档分片 mail：服务端邮箱是独立表（与云端信同一份），
// 存档分片 mail 装的是**客户端本地信**，服务端回写只会把它冲掉（同 worldboss 的分工）。

import { appendMail, MAILBOX_CAP, newMail, sanitizeMailbox } from '@/core/mail/mailbox'
import { activeSeason, readSeasonView, seasonTierOf, tierReward } from '@/core/season'

/** 经服务端邮箱投递一封奖励信（幂等：mail id 含赛季 + 档位 + 轨，重复裁定不重发） */
async function deliver(store, userId, { id, title, body, attachments }, now) {
  const box = sanitizeMailbox(await store.getMailbox(userId), now)
  const built = newMail({ title, body, attachments }, { now, id })
  if (built.ok) await store.setMailbox(userId, { mails: appendMail(box, built.mail, MAILBOX_CAP) })
}

/** 赛季快照（GET /api/season 与服务端通用）：只读进度，不自算 */
export function seasonSnapshot({ now }) {
  return readSeasonView(now)
}

/**
 * 领取一档赛季奖励。
 * @returns {Promise<{ok:boolean, reason?:string, tier?:number, track?:string}>}
 */
export async function claimSeason({ store, byId, userId, params, now }) {
  const def = activeSeason(now)
  if (!def) return { ok: false, reason: '眼下非赛季' }
  const s = byId.season()
  s.align(now)
  const tier = Math.floor(Number(params?.tier ?? 0))
  const track = params?.track === 'paid' ? 'paid' : 'free'
  const row = tierReward(def, tier)
  if (!row) return { ok: false, reason: '无此档位' }
  const reached = seasonTierOf(s.exp, def)
  if (tier < 1 || tier > reached) return { ok: false, reason: '尚未到达该档' }
  if (track === 'paid' && !s.passPurchased) return { ok: false, reason: '需先购通行证' }
  const claimed = track === 'paid' ? s.claimedPaid : s.claimedFree
  if (claimed.includes(tier)) return { ok: false, reason: '该档已领取' }
  const list = track === 'paid' ? row.paid : row.free
  if (list.length > 0) {
    await deliver(store, userId, {
      id: `season_${def.id}_${track}_${tier}`,
      title: `赛季奖励 · ${def.name} 第 ${tier} 档`,
      body: `道友于「${def.name}」第 ${tier} 档所得，谨奉于此，请点领取入袋。`,
      attachments: list,
    }, now)
  }
  if (track === 'paid') s.claimedPaid = [...s.claimedPaid, tier]
  else s.claimedFree = [...s.claimedFree, tier]
  return { ok: true, reason: '', tier, track }
}

/**
 * 领取一项战令任务。
 * 达成判定与经验折算与客户端**同源**:服务端不重写公式,而是重建同一份 season store,
 * 直接调它的 claimTask(内部走 ensureTasks / taskProgressOf / accrue),
 * 经验仍由 SEASON_EXP_BY_ACTION 唯一映射折算 —— 不存在第二套发经验路径。
 * @returns {{ok:boolean, reason:string, gain:number}}
 */
export function claimSeasonTask({ byId, params, now }) {
  const def = activeSeason(now)
  if (!def) return { ok: false, reason: '眼下非赛季', gain: 0 }
  return byId.season().claimTask(String(params?.id ?? ''), now)
}

/**
 * 购高级通行证（mock 付费）。
 * 真机接入（TapTap / 自有通道）前：只校验「凭据非空即通过」；接入后替换此处为
 * 服务端验签（订单号 / 票据），结算仍走本动作改 season 分片。
 */
export async function buySeasonPass({ byId, params, now }) {
  const def = activeSeason(now)
  if (!def) return { ok: false, reason: '眼下非赛季' }
  const receipt = String(params?.receipt ?? '').trim()
  if (!receipt) return { ok: false, reason: '支付凭据缺失' }
  const s = byId.season()
  s.align(now)
  if (s.passPurchased) return { ok: true, reason: '已购通行证' }
  s.passPurchased = true
  return { ok: true, reason: '' }
}
