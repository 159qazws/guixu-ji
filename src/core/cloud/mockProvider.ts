import type { SaveBundle } from '@/utils/save'
import type {
  ActPayload, ActResponse, CalendarResult, ChatResult, ChatSendResult, CloudProfile, CloudProvider, FriendBookResult,
  GuestAuthResult, HealthResult, LeaderboardEntry, LeaderboardMetric, LeaderboardResult, LeaderboardSubmit,
  MailboxResult, MailClaimResult, MeResult, PutSaveResult, SeasonResult, ServerSave, SessionKind, SettleOfflinePayload,
  SettleOfflineResponse, SocialPlayer, TapDeviceStart, TapPollResult, WorldBossResult
} from './types'
import { appendMail, claimMail as claimMailPure, newMail, sanitizeMailbox, type MailItem } from '@/core/mail/mailbox'
import {
  acceptIncoming, addIncoming, addOutgoing, confirmFriend, dropOutgoing, giftQuotaLeft,
  isFriend, recordGift, rejectIncoming, removeFriend as removeFriendPure, sanitizeFriendBook, type FriendBook,
} from '@/core/social/friends'
import {
  appendMessage, CHANNEL_WORLD, cleanChatText, DM_KEEP, dmPeer, isValidDmChannel, sanitizeChannel,
  WORLD_KEEP, worldCooldownLeft, type ChatMessage,
} from '@/core/social/chat'
import { dayNumberOf } from '@/core/daily'
import { worldBossView, worldCycleId } from '@/core/worldBoss'
import { readSeasonView } from '@/core/season'
import { calendarView } from '@/core/calendar'
import { CLIENT_VERSION, DEFAULT_RELEASE, isVersionString, type ReleaseInfo } from '@/data/release'

// 本地 mock 服务端:用 localStorage 模拟服务端行为(账号/云存档/榜单),
// 在未配置 baseUrl 时提供**完全离线**的完整链路,便于本地演示与自动化测试。
//
// 数据落在独立命名空间 guixu-mock-cloud,不落 guixu.* —— 不被导出存档带走、毁档不清账号。

const DB_KEY = 'guixu-mock-cloud'
const TAP_TTL_SEC = 300

interface MockUser {
  userId: string
  deviceId: string
  kind: SessionKind
  profile: CloudProfile
  save: ServerSave | null
  name: string
  scores: Partial<Record<LeaderboardMetric, number>>
  /** 邮箱(与服务端同形);本地可由测试/调试直接往 mock 库里塞信 */
  mails?: MailItem[]
}

interface MockDb {
  users: Record<string, MockUser>
  /** deviceId → userId 映射(保证同设备同账号) */
  deviceIndex: Record<string, string>
  taps: Record<string, { userId: string; createdAt: number }>
  /** 好友簿:userId → FriendBook(与服务端同形) */
  friends: Record<string, FriendBook>
  /** 频道消息:channelId → ChatMessage[](world / dm:甲|乙) */
  channels: Record<string, ChatMessage[]>
}

function emptyDb(): MockDb {
  return { users: {}, deviceIndex: {}, taps: {}, friends: {}, channels: {} }
}

/** djb2:由 deviceId 确定性派生 userId,同输入必得同输出 */
function hash(s: string): string {
  let h = 5381
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0
  return h.toString(36)
}

function userIdOf(deviceId: string): string {
  return `u_${hash(deviceId)}`
}

function readDb(): MockDb {
  try {
    const raw = localStorage.getItem(DB_KEY)
    if (!raw) return emptyDb()
    const parsed = JSON.parse(raw) as MockDb
    if (!parsed || typeof parsed !== 'object') return emptyDb()
    parsed.users ??= {}
    parsed.deviceIndex ??= {}
    parsed.taps ??= {}
    parsed.friends ??= {}
    parsed.channels ??= {}
    return parsed
  } catch {
    return emptyDb()
  }
}

function writeDb(db: MockDb): void {
  try {
    localStorage.setItem(DB_KEY, JSON.stringify(db))
  } catch {
    // 写不进去只影响 mock 的持久性,不抛错
  }
}

function parseToken(token: string): { kind: SessionKind; userId: string } | null {
  const parts = token.split('.')
  if (parts[0] !== 'mock' || (parts[1] !== 'guest' && parts[1] !== 'tap')) return null
  const userId = parts.slice(2).join('.')
  if (!userId) return null
  return { kind: parts[1], userId }
}

function requireUser(db: MockDb, token: string): MockUser {
  const parsed = parseToken(token)
  const u = parsed ? db.users[parsed.userId] : undefined
  if (!u) throw new Error('会话已失效')
  return u
}

function newProfile(now: number): CloudProfile {
  return { nickname: `散修${hash(String(now)).slice(0, 4)}`, avatar: '', createdAt: now }
}

/**
 * 创建本地 mock provider。
 * @param clock 注入时钟(测试可用);默认 Date.now
 */
export function createMockProvider(clock: () => number = Date.now): CloudProvider {
  function guestLogin(deviceId: string): Promise<GuestAuthResult> {
    const db = readDb()
    const userId = userIdOf(deviceId)
    let u = db.users[userId]
    if (!u) {
      u = {
        userId, deviceId, kind: 'guest', profile: newProfile(clock()),
        save: null, name: '无名散修', scores: {}
      }
      db.users[userId] = u
      db.deviceIndex[deviceId] = userId
      writeDb(db)
    }
    return Promise.resolve({
      sessionToken: `mock.guest.${userId}`,
      userId,
      kind: u.kind,
      profile: u.profile
    })
  }

  function tapDeviceStart(): Promise<TapDeviceStart> {
    const db = readDb()
    const deviceCode = hash(`${clock()}-${Object.keys(db.taps).length}`)
    db.taps[deviceCode] = { userId: '', createdAt: clock() }
    writeDb(db)
    return Promise.resolve({
      deviceCode,
      qrcodeUrl: `https://www.taptap.cn/device?code=${deviceCode}`,
      interval: 3,
      expiresIn: TAP_TTL_SEC
    })
  }

  function tapDevicePoll(deviceCode: string): Promise<TapPollResult> {
    const db = readDb()
    const flow = db.taps[deviceCode]
    if (!flow) return Promise.resolve({ status: 'expired' })
    if (clock() - flow.createdAt > TAP_TTL_SEC * 1000) {
      delete db.taps[deviceCode]
      writeDb(db)
      return Promise.resolve({ status: 'expired' })
    }
    // 本地演示:立即授权成功(TapTap 真机由服务端在轮询时切换为 ok)
    const userId = `tap_${hash(deviceCode)}`
    let u = db.users[userId]
    if (!u) {
      u = {
        userId, deviceId: deviceCode, kind: 'tap', profile: newProfile(clock()),
        save: null, name: '无名散修', scores: {}
      }
      db.users[userId] = u
    }
    delete db.taps[deviceCode]
    writeDb(db)
    return Promise.resolve({
      status: 'ok',
      sessionToken: `mock.tap.${userId}`,
      userId,
      profile: u.profile
    })
  }

  /**
   * 小游戏一键登录的本地模拟:同一个 code 必得同一个账号(与 userIdOf 同一手法),
   * 便于本地把「进游戏静默登录 → 上传/下载存档」整条链路跑通,且零网络。
   * 真机上 code 由服务端 code2Session 换成 openid,这里不模拟那一步的失败分支。
   */
  function tapMiniLogin(code: string): Promise<GuestAuthResult> {
    const db = readDb()
    const userId = `tapmini_${hash(code)}`
    let u = db.users[userId]
    if (!u) {
      u = {
        userId, deviceId: `mini-${hash(code)}`, kind: 'tap', profile: newProfile(clock()),
        save: null, name: '无名散修', scores: {}
      }
      db.users[userId] = u
      writeDb(db)
    }
    return Promise.resolve({
      sessionToken: `mock.tap.${userId}`,
      userId,
      kind: 'tap',
      profile: u.profile
    })
  }

  function me(token: string): Promise<MeResult> {
    const db = readDb()
    const u = requireUser(db, token)
    return Promise.resolve({ userId: u.userId, kind: u.kind, profile: u.profile })
  }

  function putSave(token: string, body: { bundle: SaveBundle; savedAt: number; baseStamp?: number }): Promise<PutSaveResult> {
    const db = readDb()
    const u = requireUser(db, token)
    // 冲突语义:比的是「客户端声明的基准版本」,不是客户端本地时钟 ——
    // 客户端时钟偏差不该让存档版本排序错乱。
    if (u.save && Number.isFinite(body.baseStamp) && u.save.savedAt > body.baseStamp!) {
      return Promise.resolve({ conflict: true, serverSavedAt: u.save.savedAt })
    }
    // 版本号一律用服务端时钟写档(与 settle/act 同口径)
    const savedAt = clock()
    u.save = { bundle: deepClone(body.bundle), savedAt }
    writeDb(db)
    return Promise.resolve({ savedAt, size: JSON.stringify(body.bundle).length })
  }

  function getSave(token: string): Promise<ServerSave | null> {
    const db = readDb()
    const u = requireUser(db, token)
    return Promise.resolve(u.save ? { bundle: deepClone(u.save.bundle), savedAt: u.save.savedAt } : null)
  }

  function postLeaderboard(token: string, body: LeaderboardSubmit): Promise<{ ok: boolean; rank?: number }> {
    const db = readDb()
    const u = requireUser(db, token)
    u.name = typeof body.name === 'string' && body.name ? body.name : u.name
    u.scores = {
      tower: Number.isFinite(body.towerFloor) ? body.towerFloor : 0,
      power: Number.isFinite(body.power) ? body.power : 0,
      realm: Number.isFinite(body.realmIdx) ? body.realmIdx : 0
    }
    writeDb(db)
    return Promise.resolve({ ok: true })
  }

  function getLeaderboard(metric: LeaderboardMetric, limit: number): Promise<LeaderboardResult> {
    const db = readDb()
    // 每条另带战力与境界实值(与 http 服务端同形):榜行内附注用,避免第二次请求
    const entries: LeaderboardEntry[] = Object.values(db.users)
      .map((u) => ({
        rank: 0, userId: u.userId, name: u.name, value: u.scores[metric] ?? 0,
        power: u.scores.power ?? 0, realmIdx: u.scores.realm ?? 0
      }))
      .sort((a, b) => b.value - a.value || (a.userId < b.userId ? -1 : 1))
      .slice(0, Math.max(1, Math.floor(limit)))
      .map((e, i) => ({ ...e, rank: i + 1 }))
    return Promise.resolve({ entries })
  }

  function health(): Promise<HealthResult> {
    return Promise.resolve({ ok: true, mode: 'mock', time: clock() })
  }

  /**
   * 数值配置:本地 mock 没有运营后台,永远回空表 —— 即客户端全走 constants 默认值,
   * 与「后台从未改过数值」时的真实服务端行为一致。
   */
  function getConfig(): Promise<{ config: Record<string, number> }> {
    return Promise.resolve({ config: {} })
  }

  /**
   * 版本闸:本地 mock 没有运营后台,永远回「本机即最新」——
   * 与「后台从未改过版本」时的真实服务端行为一致,版本闸不挡单机玩法。
   */
  function getVersion(client: string): Promise<ReleaseInfo> {
    const c = typeof client === 'string' && isVersionString(client) ? client.trim() : CLIENT_VERSION
    return Promise.resolve({
      ...DEFAULT_RELEASE,
      minClientVersion: c,
      latestClientVersion: c,
      client: c,
      force: false,
      hint: false
    })
  }

  /**
   * 邮箱:走与真实服务端**同一份纯逻辑**(sanitizeMailbox / claimMail),
   * 本地默认无信(mock 没有运营后台),但结构完整 —— 塞一封进 mock 库即可跑通领取链路。
   */
  function getMailbox(token: string): Promise<MailboxResult> {
    const db = readDb()
    const u = requireUser(db, token)
    return Promise.resolve({ mails: sanitizeMailbox(u.mails, clock()) })
  }

  function claimMail(token: string, id: string): Promise<MailClaimResult> {
    const db = readDb()
    const u = requireUser(db, token)
    const cur = sanitizeMailbox(u.mails, clock())
    const r = claimMailPure(cur, id, clock())
    if (!r.ok) throw new Error(r.reason)
    if (!r.already) {
      u.mails = r.mails
      writeDb(db)
    }
    return Promise.resolve({ ok: true, already: r.already, mail: r.mail })
  }

  // ---------- 社交(与真实服务端同一份纯逻辑) ----------
  //
  // 本地 mock 只有本机账号,故世界频道只会有自己发的消息、检索只命中 mock 库里的账号、
  // 加好友也只能加 mock 库里存在的账号 —— 但判定与落库形状与真机逐位一致,
  // 便于本地把整条 UI 链路跑通(且零网络)。

  function displayName(u: MockUser): string {
    return String(u.name || '无名散修').slice(0, 16)
  }

  function bookOf(db: MockDb, userId: string): FriendBook {
    return sanitizeFriendBook(db.friends[userId])
  }

  function getFriends(token: string): Promise<FriendBookResult> {
    const db = readDb()
    const me = requireUser(db, token)
    return Promise.resolve({ ok: true, book: bookOf(db, me.userId) })
  }

  function searchPlayers(token: string, q: string): Promise<{ entries: SocialPlayer[] }> {
    const db = readDb()
    const me = requireUser(db, token)
    const needle = String(q ?? '').trim().toLowerCase().slice(0, 32)
    const entries: SocialPlayer[] = []
    if (needle) {
      for (const user of Object.values(db.users)) {
        if (user.userId === me.userId) continue
        const name = displayName(user)
        if (!(user.userId.toLowerCase().includes(needle) || name.toLowerCase().includes(needle))) continue
        entries.push({ userId: user.userId, name })
        if (entries.length >= 20) break
      }
    }
    return Promise.resolve({ entries })
  }

  function requestFriend(token: string, userId: string): Promise<FriendBookResult> {
    const db = readDb()
    const me = requireUser(db, token)
    const cur = bookOf(db, me.userId)
    const target = db.users[userId]
    if (!target) return Promise.resolve({ ok: false, book: cur, reason: '目标账号不存在' })
    const now = clock()
    const r = addOutgoing(cur, { userId, name: displayName(target), since: now }, now)
    if (!r.ok) return Promise.resolve({ ok: false, book: cur, reason: r.reason })
    db.friends[me.userId] = r.book
    const inc = addIncoming(bookOf(db, userId), { userId: me.userId, name: displayName(me), since: now }, now)
    if (inc.ok) db.friends[userId] = inc.book
    writeDb(db)
    return Promise.resolve({ ok: true, book: r.book })
  }

  function acceptFriend(token: string, userId: string): Promise<FriendBookResult> {
    const db = readDb()
    const me = requireUser(db, token)
    const cur = bookOf(db, me.userId)
    const hit = cur.incoming.find((r) => r.userId === userId)
    if (!hit) return Promise.resolve({ ok: false, book: cur, reason: '没有这条好友请求' })
    const now = clock()
    const r = acceptIncoming(cur, userId, hit.name, now)
    if (!r.ok) return Promise.resolve({ ok: false, book: cur, reason: r.reason })
    db.friends[me.userId] = r.book
    const confirmed = confirmFriend(bookOf(db, userId), { userId: me.userId, name: displayName(me), since: now }, now)
    if (confirmed.ok) db.friends[userId] = confirmed.book
    writeDb(db)
    return Promise.resolve({ ok: true, book: r.book })
  }

  function rejectFriend(token: string, userId: string): Promise<FriendBookResult> {
    const db = readDb()
    const me = requireUser(db, token)
    const cur = bookOf(db, me.userId)
    const r = rejectIncoming(cur, userId)
    if (!r.ok) return Promise.resolve({ ok: false, book: cur, reason: r.reason })
    db.friends[me.userId] = r.book
    db.friends[userId] = dropOutgoing(bookOf(db, userId), me.userId)
    writeDb(db)
    return Promise.resolve({ ok: true, book: r.book })
  }

  function removeFriend(token: string, userId: string): Promise<FriendBookResult> {
    const db = readDb()
    const me = requireUser(db, token)
    const cur = bookOf(db, me.userId)
    const r = removeFriendPure(cur, userId)
    if (!r.ok) return Promise.resolve({ ok: false, book: cur, reason: r.reason })
    db.friends[me.userId] = r.book
    const back = removeFriendPure(bookOf(db, userId), me.userId)
    if (back.ok) db.friends[userId] = back.book
    writeDb(db)
    return Promise.resolve({ ok: true, book: r.book })
  }

  function getChat(token: string, channel: string): Promise<ChatResult> {
    const db = readDb()
    const me = requireUser(db, token)
    if (channel !== CHANNEL_WORLD) {
      if (!isValidDmChannel(channel)) throw new Error('invalid_channel')
      if (dmPeer(channel, me.userId) === null) throw new Error('forbidden')
    }
    return Promise.resolve({ channel, messages: sanitizeChannel({ messages: db.channels[channel] }, clock()) })
  }

  function sendChat(token: string, channel: string, text: string): Promise<ChatSendResult> {
    const db = readDb()
    const me = requireUser(db, token)
    const clean = cleanChatText(text)
    if (!clean) throw new Error('empty_message')
    const isWorld = channel === CHANNEL_WORLD
    if (!isWorld) {
      if (!isValidDmChannel(channel)) throw new Error('invalid_channel')
      const peer = dmPeer(channel, me.userId)
      if (!peer) throw new Error('forbidden')
      if (!isFriend(bookOf(db, me.userId), peer)) throw new Error('not_friend')
    }
    const now = clock()
    const cur = sanitizeChannel({ messages: db.channels[channel] }, now)
    if (isWorld) {
      const last = cur.find((m) => m.from === me.userId)
      const left = worldCooldownLeft(last ? last.at : null, now)
      if (left > 0) return Promise.resolve({ ok: false, reason: `发言太快，请等 ${Math.ceil(left / 1000)} 秒` })
    }
    const message: ChatMessage = {
      id: `cm_${now.toString(36)}_${hash(`${me.userId}:${now}:${cur.length}`)}`,
      from: me.userId, name: displayName(me), text: clean, at: now,
    }
    db.channels[channel] = appendMessage(cur, message, isWorld ? WORLD_KEEP : DM_KEEP)
    writeDb(db)
    return Promise.resolve({ ok: true, message })
  }

  function gift(token: string, userId: string, amount: number): Promise<FriendBookResult> {
    const db = readDb()
    const me = requireUser(db, token)
    const cur = bookOf(db, me.userId)
    const peer = db.users[userId]
    if (!peer) return Promise.resolve({ ok: false, book: cur, reason: '目标账号不存在' })
    if (!isFriend(cur, userId)) return Promise.resolve({ ok: false, book: cur, reason: '对方不是你的好友' })
    const now = clock()
    const day = dayNumberOf(now)
    if (giftQuotaLeft(cur, day) <= 0) return Promise.resolve({ ok: false, book: cur, reason: '今日赠礼次数已用完' })
    const n = Math.max(1, Math.floor(amount))
    const built = newMail(
      {
        title: '好友赠礼',
        body: `道友「${displayName(me)}」赠你灵石 ×${n}，聊表心意。`,
        attachments: [{ type: 'currency', id: 'lingshi', n }],
      },
      { now, id: `mg_${now.toString(36)}_${hash(`${me.userId}:${now}`)}` },
    )
    if (!built.ok) return Promise.resolve({ ok: false, book: cur, reason: built.reason })
    peer.mails = appendMail(sanitizeMailbox(peer.mails, now), built.mail)
    const nextBook = recordGift(cur, day)
    db.friends[me.userId] = nextBook
    writeDb(db)
    return Promise.resolve({ ok: true, book: nextBook })
  }

  /**
   * 本地 mock 的服务端结算:直接调本地纯结算函数(同一台机器、同一份商店),
   * 给出与服务端同形状的回执 —— 离线演示链路因此完整,且不产生任何网络请求。
   * 纪律:mock 只回吐结果,不写回 store(写回由调用方按 cloud.settleOffline 统一处理)。
   */
  async function settleOffline(token: string, _body: SettleOfflinePayload): Promise<SettleOfflineResponse> {
    requireUser(readDb(), token)
    const { buildOfflineInput } = await import('@/core/offline')
    const { settleOfflinePure } = await import('@/core/settle/offline')
    const now = clock()
    const input = buildOfflineInput(now)
    const r = settleOfflinePure(input)
    return {
      ok: true,
      summary: r.summary,
      writes: r.writes,
      savedAt: now,
      serverNow: now,
      elapsedSec: Math.max(0, (now - input.lastActiveAt) / 1000)
    }
  }

  /**
   * 动作裁定:mock 没有独立的服务端进程,无法替玩家裁定动作 —— 如实回报 unsupported,
   * 由调用方退回本地实现(这正是「单机语义」)。mock 模式下不存在服务端权威,
   * 本地即权威;真机走 httpProvider 时才轮到服务端裁定。
   */
  function act(_token: string, body: ActPayload): Promise<ActResponse> {
    return Promise.resolve({ ok: false, action: body.action, reason: 'unsupported', unsupported: true })
  }

  /**
   * 世界 BOSS:mock 没有独立的服务端进程,给一份「只有自己在场」的本地快照
   * (血条 = 固定 1000 亿、无伤害榜),让界面在本地演示时也能成形。
   * 真正的讨伐需要服务端的世界账,故挑战仍走 act → unsupported,由调用方退回本地。
   */
  function getWorldBoss(token: string): Promise<WorldBossResult> {
    const me = requireUser(readDb(), token)
    const view = worldBossView({
      cycleId: worldCycleId(clock()),
      hits: [],
      onlineCount: 1,
      userId: me.userId,
    })
    return Promise.resolve({ ok: true, view })
  }

  /**
   * 赛季快照:mock 没有独立的服务端进程,直接读**本地赛季 store** 的同一份视图
   * (readSeasonView),让界面在本地演示时也能成形。领取 / 购通行证仍走 act → unsupported。
   */
  function getSeason(token: string): Promise<SeasonResult> {
    requireUser(readDb(), token)
    return Promise.resolve({ ok: true, view: readSeasonView(clock()) })
  }

  /** 运营日历:纯函数派生(与真实服务端同一份 core/calendar),零网络。 */
  function getCalendar(): Promise<CalendarResult> {
    return Promise.resolve({ ok: true, view: calendarView(clock()) })
  }

  return {
    health, guestLogin, tapDeviceStart, tapDevicePoll, tapMiniLogin, me, putSave, getSave,
    postLeaderboard, getLeaderboard, settleOffline, getConfig, getVersion, getMailbox, claimMail, act,
    getFriends, searchPlayers, requestFriend, acceptFriend, rejectFriend, removeFriend,
    getChat, sendChat, gift, getWorldBoss, getSeason, getCalendar
  }
}

function deepClone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T
}
