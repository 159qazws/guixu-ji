// 好友:好友簿对象与纯逻辑(校验 / 归一 / 加删 / 请求应答 / 赠礼额度)。
//
// 与 core/mail/mailbox.ts 同一纪律:**纯模块**,不 import 任何 store / Vue ——
// 客户端(渲染与操作)与服务端(落库前校验、改关系时再判一次)共用同一份判定,
// 避免「服务端存得进、客户端读不出」这类漂移。
//
// 持久化形状刻意简单:每个玩家 → 一个 FriendBook 对象,整包进 jsonb(主键 user_id)。
// 只有「本人那一行」归本人写;请求落对方那行的 incoming,由服务端代写。
//
// 关系是**双向确认**的:甲请求 → 落在乙的 incoming(甲的 outgoing);乙接受 →
// 两边各自 friends 里各记一条。单向 add 不给用 —— 防骚扰,也免得出现「他是我好友、
// 我不是他好友」的半截关系。

/** 好友数上限(单向计数;甲乙各记各的) */
export const FRIEND_CAP = 50
/** 待处理请求(收/发)各自的上限,满了不再接新请求 */
export const FRIEND_REQUEST_CAP = 30
/** 昵称展示长度上限 */
export const FRIEND_NAME_MAX = 16
/** 每日赠礼次数上限(按服务端北京日算) */
export const GIFT_DAILY_LIMIT = 10
/** 单次赠礼数量下限 */
export const GIFT_AMOUNT_MIN = 1
/** 单次赠礼数量上限(灵石走 GNum 口径,但单次仍设一道闸,防手滑/脚本刷) */
export const GIFT_AMOUNT_MAX = 1_000_000

export interface FriendEntry {
  userId: string
  name: string
  /** 结为好友的时刻 */
  since: number
}

export interface FriendRequest {
  userId: string
  name: string
  /** 请求发出的时刻 */
  at: number
}

export interface FriendBook {
  friends: FriendEntry[]
  incoming: FriendRequest[]
  outgoing: FriendRequest[]
  /** 赠礼额度落在「哪一天」(北京日序号,见 core/daily.dayNumberOf) */
  giftDay: number
  /** 该日已赠次数 */
  giftCount: number
}

export function emptyFriendBook(): FriendBook {
  return { friends: [], incoming: [], outgoing: [], giftDay: 0, giftCount: 0 }
}

function isObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}

function ts(v: unknown, fallback: number): number {
  return Number.isFinite(v) ? Math.trunc(v as number) : fallback
}

export function cleanName(raw: unknown): string {
  return String(raw ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, FRIEND_NAME_MAX)
}

/** 单条好友归一:没有可辨认的 userId 就丢 */
function sanitizeFriend(raw: unknown): FriendEntry | null {
  if (!isObject(raw)) return null
  const userId = typeof raw.userId === 'string' ? raw.userId : ''
  if (!userId) return null
  return { userId, name: cleanName(raw.name), since: ts(raw.since, 0) }
}

/** 单条请求归一:同上 */
function sanitizeRequest(raw: unknown): FriendRequest | null {
  if (!isObject(raw)) return null
  const userId = typeof raw.userId === 'string' ? raw.userId : ''
  if (!userId) return null
  return { userId, name: cleanName(raw.name), at: ts(raw.at, 0) }
}

/** 去重(同 userId 只留一条,后见者覆盖)+ 裁剪到上限 */
function dedupe<T extends { userId: string }>(list: T[], cap: number): T[] {
  const seen = new Set<string>()
  const out: T[] = []
  for (const item of list) {
    if (seen.has(item.userId)) continue
    seen.add(item.userId)
    out.push(item)
    if (out.length >= cap) break
  }
  return out
}

/**
 * 坏档自愈:逐项归一 + 去重 + 裁剪。
 * 同一人既在 friends 又在 incoming/outgoing 时,**以 friends 为准**(清掉请求残留)。
 */
export function sanitizeFriendBook(raw: unknown): FriendBook {
  const o = isObject(raw) ? raw : {}
  const friends = dedupe(
    (Array.isArray(o.friends) ? o.friends : []).map(sanitizeFriend).filter((x): x is FriendEntry => !!x),
    FRIEND_CAP,
  )
  const isFriendId = new Set(friends.map((f) => f.userId))
  const pickup = (v: unknown): FriendRequest[] =>
    dedupe(
      (Array.isArray(v) ? v : [])
        .map(sanitizeRequest)
        .filter((x): x is FriendRequest => !!x && !isFriendId.has(x.userId)),
      FRIEND_REQUEST_CAP,
    )
  return {
    friends,
    incoming: pickup(o.incoming),
    outgoing: pickup(o.outgoing),
    giftDay: ts(o.giftDay, 0),
    giftCount: Math.max(0, ts(o.giftCount, 0)),
  }
}

export function isFriend(book: FriendBook, userId: string): boolean {
  return book.friends.some((f) => f.userId === userId)
}

/** 已发出的请求里是否已有此人 */
export function hasOutgoing(book: FriendBook, userId: string): boolean {
  return book.outgoing.some((r) => r.userId === userId)
}

/** 待我处理的请求里是否已有此人 */
export function hasIncoming(book: FriendBook, userId: string): boolean {
  return book.incoming.some((r) => r.userId === userId)
}

type Result = { ok: true; book: FriendBook } | { ok: false; reason: string }

/**
 * 甲发出好友请求:往甲的 outgoing 里记一条。
 * 命中/上限/重复一律给中文原因(接口层原样回给玩家,不吞)。
 */
export function addOutgoing(book: FriendBook, target: FriendEntry, now: number): Result {
  if (!target.userId) return { ok: false, reason: '目标账号不存在' }
  if (isFriend(book, target.userId)) return { ok: false, reason: '你们已是好友' }
  if (hasOutgoing(book, target.userId)) return { ok: false, reason: '已发出过请求,等对方回应' }
  // 对方先前请求过我 —— 这种情况应直接「接受」,不该再发一条
  if (hasIncoming(book, target.userId)) return { ok: false, reason: '对方已请求加你,直接接受即可' }
  if (book.outgoing.length >= FRIEND_REQUEST_CAP) return { ok: false, reason: '发出的请求太多了' }
  if (book.friends.length >= FRIEND_CAP) return { ok: false, reason: `好友已达上限(${FRIEND_CAP})` }
  return {
    ok: true,
    book: { ...book, outgoing: [...book.outgoing, { userId: target.userId, name: target.name, at: now }] },
  }
}

/** 乙收到甲的请求:往乙的 incoming 里记一条(去重) */
export function addIncoming(book: FriendBook, from: FriendEntry, now: number): Result {
  if (!from.userId) return { ok: false, reason: '目标账号不存在' }
  if (isFriend(book, from.userId)) return { ok: false, reason: '你们已是好友' }
  if (hasIncoming(book, from.userId)) return { ok: true, book } // 已在收件箱,重复请求视为成功不回滚
  if (book.incoming.length >= FRIEND_REQUEST_CAP) return { ok: false, reason: '收件箱已满' }
  return { ok: true, book: { ...book, incoming: [...book.incoming, { userId: from.userId, name: from.name, at: now }] } }
}

/** 从收件箱里摘掉某人(拒绝 / 已接受后清理共用) */
function dropIncoming(book: FriendBook, userId: string): FriendBook {
  return { ...book, incoming: book.incoming.filter((r) => r.userId !== userId) }
}

/**
 * 接受好友:把某人从 incoming 挪进 friends。
 * 找不到该请求即视为失败(客户端与服务端状态不同步时不该悄悄造出一条关系)。
 */
export function acceptIncoming(book: FriendBook, userId: string, name: string, now: number): Result {
  if (isFriend(book, userId)) return { ok: true, book: dropIncoming(book, userId) }
  const hit = book.incoming.find((r) => r.userId === userId)
  if (!hit) return { ok: false, reason: '没有这条好友请求' }
  if (book.friends.length >= FRIEND_CAP) return { ok: false, reason: `好友已达上限(${FRIEND_CAP})` }
  return {
    ok: true,
    book: dropIncoming(
      { ...book, friends: [...book.friends, { userId, name: cleanName(name) || hit.name, since: now }] },
      userId,
    ),
  }
}

/** 拒绝请求:只从收件箱摘掉 */
export function rejectIncoming(book: FriendBook, userId: string): Result {
  if (!hasIncoming(book, userId)) return { ok: false, reason: '没有这条好友请求' }
  return { ok: true, book: dropIncoming(book, userId) }
}

/** 解除好友:双方各自从 friends 摘掉(对方那行由服务端代写) */
export function removeFriend(book: FriendBook, userId: string): Result {
  if (!isFriend(book, userId)) return { ok: false, reason: '对方不是你的好友' }
  return { ok: true, book: { ...book, friends: book.friends.filter((f) => f.userId !== userId) } }
}

/** 把一条发出的请求从 outgoing 摘掉(对方接受/拒绝后清理) */
export function dropOutgoing(book: FriendBook, userId: string): FriendBook {
  return { ...book, outgoing: book.outgoing.filter((r) => r.userId !== userId) }
}

/**
 * 对方接受后,在**本侧**落成好友。
 *
 * 为什么单列一个函数(而不是复用 acceptIncoming):请求发起方手里是 outgoing、不是
 * incoming,acceptIncoming 找不到该请求会判失败。这条路由服务端代写对方那行时用:
 * 接受方由 acceptIncoming 落账,发起方由本函数落账 —— 两边都成好友,关系才对称。
 */
export function confirmFriend(book: FriendBook, peer: FriendEntry, now: number): Result {
  if (!peer.userId) return { ok: false, reason: '目标账号不存在' }
  const cleaned = dropOutgoing(book, peer.userId)
  if (isFriend(cleaned, peer.userId)) return { ok: true, book: cleaned } // 已是好友:只清请求残留
  if (cleaned.friends.length >= FRIEND_CAP) return { ok: false, reason: `好友已达上限(${FRIEND_CAP})` }
  return {
    ok: true,
    book: { ...cleaned, friends: [...cleaned.friends, { userId: peer.userId, name: cleanName(peer.name), since: now }] },
  }
}

/**
 * 赠礼额度:按北京日重置。返回该日剩余可赠次数。
 * day 由调用方用 core/daily.dayNumberOf 算好传进来(本模块保持纯)。
 */
export function giftQuotaLeft(book: FriendBook, day: number): number {
  if (book.giftDay !== day) return GIFT_DAILY_LIMIT
  return Math.max(0, GIFT_DAILY_LIMIT - book.giftCount)
}

/** 记一次赠礼:跨日先重置再计数 */
export function recordGift(book: FriendBook, day: number): FriendBook {
  const n = book.giftDay === day ? book.giftCount + 1 : 1
  return { ...book, giftDay: day, giftCount: n }
}
