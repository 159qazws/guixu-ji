// 邮箱:邮件对象与纯逻辑(校验 / 归一 / 追加裁剪 / 领取标记)。
//
// 与 attachments.ts 同一纪律:**纯模块**,不 import 任何 store / Vue ——
// 客户端(渲染与领取)与服务端(后台发文、玩家拉取)共用同一份判定,
// 避免「服务端存得进、客户端读不出」这类漂移。
//
// 邮件的持久化形状刻意简单:玩家 → 一个 { mails: MailItem[] } 对象,整包进 jsonb。
// 邮件是**服务端单向投递**的实体,与玩家存档(guixu_saves)分表存放,
// 因此投递邮件不会碰玩家存档行,也就绕开了 sync.ts「服务端绝不自动覆盖玩家档」的铁律。

import {
  MAIL_ATTACH_MAX_KINDS, sanitizeAttachments, validateAttachments,
  type MailAttachment,
} from './attachments'

/** 邮件标题上限 */
export const MAIL_TITLE_MAX = 40
/** 正文上限 */
export const MAIL_BODY_MAX = 600
/** 单玩家邮箱最多保留多少封(超出按「先丢已领取的旧信」裁剪) */
export const MAILBOX_CAP = 100

export interface MailItem {
  id: string
  title: string
  body: string
  attachments: MailAttachment[]
  createdAt: number
  /** 过期时刻;null = 不过期 */
  expiresAt: number | null
  /** 是否已领取(服务端记一份供运营查看;客户端另存本地领取记录) */
  claimed: boolean
  claimedAt: number | null
}

function isObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}

function nowOf(v: unknown, fallback: number): number {
  return Number.isFinite(v) ? Math.trunc(v as number) : fallback
}

/** 邮件是否已过期(expiresAt 为 null 即永不过期) */
export function isExpired(mail: Pick<MailItem, 'expiresAt'>, now: number): boolean {
  return typeof mail.expiresAt === 'number' && Number.isFinite(mail.expiresAt) && mail.expiresAt <= now
}

/**
 * 造一封新邮件(后台发文用)。`id` 由调用方注入 —— 本模块保持纯函数,
 * 不在里面取随机数(否则单测无法钉住输出)。
 */
export function newMail(
  raw: unknown,
  { now, id }: { now: number; id: string },
): { ok: true; mail: MailItem } | { ok: false; reason: string } {
  const o = isObject(raw) ? raw : {}
  const title = String(o.title ?? '').trim().slice(0, MAIL_TITLE_MAX)
  if (!title) return { ok: false, reason: '邮件标题不能为空' }
  const body = String(o.body ?? '').trim().slice(0, MAIL_BODY_MAX)
  const att = validateAttachments(o.attachments)
  if (!att.ok) return { ok: false, reason: att.reason }
  const expiresAt = Number.isFinite(o.expiresAt) ? Math.trunc(o.expiresAt as number) : null
  return {
    ok: true,
    mail: {
      id,
      title,
      body,
      attachments: att.list,
      createdAt: nowOf(now, Date.now()),
      expiresAt,
      claimed: false,
      claimedAt: null,
    },
  }
}

/** 单封邮件归一:没有可辨认的 id 就回 null(整封丢弃);其余字段逐项兜底自愈 */
export function sanitizeMailItem(raw: unknown, now: number): MailItem | null {
  if (!isObject(raw)) return null
  const id = typeof raw.id === 'string' ? raw.id : ''
  if (!id) return null
  const createdAt = nowOf(raw.createdAt, now)
  const expiresAt = Number.isFinite(raw.expiresAt) ? Math.trunc(raw.expiresAt as number) : null
  const claimed = raw.claimed === true
  return {
    id,
    title: String(raw.title ?? '').trim().slice(0, MAIL_TITLE_MAX) || '（无标题）',
    body: String(raw.body ?? '').slice(0, MAIL_BODY_MAX),
    // 附件按白名单重洗:坏附件丢掉,不让整封信读不出
    attachments: sanitizeAttachments(raw.attachments).slice(0, MAIL_ATTACH_MAX_KINDS),
    createdAt,
    expiresAt,
    claimed,
    claimedAt: claimed ? nowOf(raw.claimedAt, createdAt) : null,
  }
}

/** 邮箱快照 → MailItem[]:逐封归一 + 丢过期 + 去重 + 裁剪,顺序保持「新在前」 */
export function sanitizeMailbox(raw: unknown, now: number): MailItem[] {
  const list = Array.isArray(raw) ? raw : isObject(raw) && Array.isArray(raw.mails) ? raw.mails : []
  const seen = new Set<string>()
  const out: MailItem[] = []
  for (const item of list) {
    const m = sanitizeMailItem(item, now)
    if (!m || seen.has(m.id) || isExpired(m, now)) continue
    seen.add(m.id)
    out.push(m)
  }
  out.sort((a, b) => b.createdAt - a.createdAt)
  return trim(out, MAILBOX_CAP)
}

/** 超出容量时:先从最旧的一端丢**已领取**的,仍超才按最旧截断(新信永远留住) */
function trim(list: MailItem[], cap: number): MailItem[] {
  if (list.length <= cap) return list
  const kept = [...list]
  for (let i = kept.length - 1; i >= 0 && kept.length > cap; i--) {
    if (kept[i].claimed) kept.splice(i, 1)
  }
  return kept.slice(0, cap)
}

/** 把一封新邮件并进邮箱(去重、置顶、裁剪),返回新数组 */
export function appendMail(mails: MailItem[], mail: MailItem, cap = MAILBOX_CAP): MailItem[] {
  const rest = mails.filter((m) => m.id !== mail.id)
  return trim([mail, ...rest], cap)
}

/**
 * 合并两份邮箱(如服务端信 + 本地信):按 id 去重、新在前、按容量裁剪。
 * 两份各自已归一,这里只做去重与排序 —— 本地信(运营补偿等)与云端信同屏展示靠它。
 */
export function mergeMailboxes(a: MailItem[], b: MailItem[], cap = MAILBOX_CAP): MailItem[] {
  const seen = new Set<string>()
  const out: MailItem[] = []
  for (const m of [...a, ...b]) {
    if (seen.has(m.id)) continue
    seen.add(m.id)
    out.push(m)
  }
  out.sort((x, y) => y.createdAt - x.createdAt)
  return trim(out, cap)
}

/**
 * 标记领取。**幂等**:重复领取回 `already: true` 且不改动,客户端据此不再发奖。
 * 找不到(不存在/已过期被清)回 ok:false。
 */
export function claimMail(
  mails: MailItem[],
  id: string,
  now: number,
): { ok: true; already: boolean; mail: MailItem; mails: MailItem[] } | { ok: false; reason: string } {
  const idx = mails.findIndex((m) => m.id === id)
  if (idx < 0) return { ok: false, reason: '邮件不存在或已过期' }
  const cur = mails[idx]
  if (cur.claimed) return { ok: true, already: true, mail: cur, mails }
  const mail: MailItem = { ...cur, claimed: true, claimedAt: nowOf(now, Date.now()) }
  const next = mails.map((m, i) => (i === idx ? mail : m))
  return { ok: true, already: false, mail, mails: next }
}

/** 未读(未领取且未过期)数量 —— 邮件按钮红点口径 */
export function unreadMailCount(mails: MailItem[], now: number): number {
  let n = 0
  for (const m of mails) if (!m.claimed && !isExpired(m, now)) n += 1
  return n
}
