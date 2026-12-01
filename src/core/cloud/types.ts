import type { SaveBundle } from '@/utils/save'
import type { CombatResult, OfflineSummary } from '@/types'
import type { OfflineWrites } from '@/core/settle/offline'
import type { MailItem } from '@/core/mail/mailbox'
import type { FriendBook } from '@/core/social/friends'
import type { ChatMessage } from '@/core/social/chat'
import type { WorldBossView } from '@/core/worldBoss'
import type { SeasonView } from '@/core/season'
import type { CalendarView } from '@/core/calendar'
import type { ReleaseInfo } from '@/data/release'

// 客户端云同步层:服务端 API 契约的类型镜像(字段名严格按契约,不改写)。
//
// 设计纪律:
//   · 这一层只做「整体上传/下载现有 SaveBundle」,不碰任何玩法数值;
//   · provider 可插拔 —— mock 完全离线,http 走真实 fetch;
//   · 默认关闭:关闭时 store 不会调用本层任何方法,故零网络请求。

/** 账号类型:游客(设备号) / TapTap(设备码扫码 或 容器内一键登录,都是同一个 TapTap 账号体系) */
export type SessionKind = 'guest' | 'tap'

/** 服务端返回的轻量资料 */
export interface CloudProfile {
  nickname: string
  avatar: string
  createdAt: number
}

/** 本地持久化的会话 */
export interface Session {
  token: string
  userId: string
  kind: SessionKind
  profile: CloudProfile
}

export interface HealthResult {
  ok: boolean
  mode: string
  time: number
}

export interface GuestAuthResult {
  sessionToken: string
  userId: string
  kind: SessionKind
  profile: CloudProfile
}

export interface TapDeviceStart {
  deviceCode: string
  qrcodeUrl: string
  /** 建议轮询间隔(秒) */
  interval: number
  /** 有效期(秒) */
  expiresIn: number
}

export type TapPollStatus = 'pending' | 'slow_down' | 'expired' | 'ok'

export interface TapPollResult {
  status: TapPollStatus
  sessionToken?: string
  userId?: string
  profile?: CloudProfile
}

export interface MeResult {
  userId: string
  kind: SessionKind
  profile: CloudProfile
}

/** PUT /api/save 的两种回执:成功({savedAt,size})或冲突({conflict,serverSavedAt}) */
export interface PutSaveResult {
  savedAt?: number
  size?: number
  conflict?: boolean
  serverSavedAt?: number
}

/** GET /api/save 的载荷 */
export interface ServerSave {
  bundle: SaveBundle
  savedAt: number
}

export type LeaderboardMetric = 'tower' | 'power' | 'realm'

export interface LeaderboardEntry {
  rank: number
  userId: string
  name: string
  value: number
  /** 该玩家的战力实值(与榜别无关,榜行内附注用;旧版本服务端缺省为 0) */
  power: number
  /** 该玩家的境界序号实值(同上;前端用 realmLabelOf 还原成境界名) */
  realmIdx: number
}

export interface LeaderboardSubmit {
  towerFloor: number
  power: number
  realmIdx: number
  name: string
}

export interface LeaderboardResult {
  entries: LeaderboardEntry[]
}

/** POST /api/settle/offline 的请求体:bundle 可选(先上传最新存档再结算) */
export interface SettleOfflinePayload {
  bundle?: SaveBundle
  clientNow?: number
}

/**
 * POST /api/settle/offline 的回执。
 * writes 为服务端裁定的状态增量/终值,由客户端走既有写回路径落回各 store;
 * summary 供展示;reason='too_soon' 表示最小结算间隔内,本次无产出。
 */
export interface SettleOfflineResponse {
  ok: boolean
  summary: OfflineSummary | null
  writes: OfflineWrites | null
  reason?: string
  savedAt?: number
  serverNow?: number
  elapsedSec?: number
}

/**
 * 可插拔云服务提供方。
 * 所有方法都返回 Promise;实现方(mock/http)自行处理离线与错误语义。
 * getSave 用 null 表达 404(not_found),避免实现方各自抛不同形状的错误。
 */
export interface CloudProvider {
  health(): Promise<HealthResult>
  guestLogin(deviceId: string): Promise<GuestAuthResult>
  tapDeviceStart(): Promise<TapDeviceStart>
  tapDevicePoll(deviceCode: string): Promise<TapPollResult>
  /**
   * 小游戏容器内一键登录:把客户端 tap.login 拿到的一次性 code 交服务端
   * auth.code2Session 换 openid,再签发会话(code 只能用一次,5 分钟过期)。
   * 回执与 guestLogin 同形,kind 为 'tap'。
   */
  tapMiniLogin(code: string): Promise<GuestAuthResult>
  me(token: string): Promise<MeResult>
  /**
   * 上传云存档。
   *
   * `savedAt` 只是客户端本地时刻(已不参与服务端版本排序,服务端写档一律用自己的时钟);
   * `baseStamp` 是本机最后一次见到的**服务端版本号**,服务端据此判冲突:
   * 服务端现存档比它新 ⇒ 期间被人动过 ⇒ 拒收。省略即强制覆盖(玩家明确要求时用)。
   */
  putSave(token: string, body: { bundle: SaveBundle; savedAt: number; baseStamp?: number }): Promise<PutSaveResult>
  getSave(token: string): Promise<ServerSave | null>
  postLeaderboard(token: string, body: LeaderboardSubmit): Promise<{ ok: boolean; rank?: number }>
  getLeaderboard(metric: LeaderboardMetric, limit: number): Promise<LeaderboardResult>
  settleOffline(token: string, body: SettleOfflinePayload): Promise<SettleOfflineResponse>
  /**
   * 运行时数值配置(公开口,无需 token):后台可调的倍率/次数白名单,
   * 只回**被运营覆盖过**的 key;空表即全部走 constants 默认值。
   * 可选的 flags 字段承载功能开关覆盖表(缺省即全部走默认值)。
   */
  getConfig(): Promise<{ config: Record<string, number>; flags?: Record<string, boolean> }>
  /** 版本闸(公开口,无需 token):自报本机版本 → 服务端判定 force/hint */
  getVersion(client: string): Promise<ReleaseInfo>
  /** 拉取本人邮箱(服务端独立邮箱,与存档分表)。 */
  getMailbox(token: string): Promise<MailboxResult>
  /** 标记某封邮件已领取(幂等);奖励由客户端在成功后发进各 store。 */
  claimMail(token: string, id: string): Promise<MailClaimResult>
  /**
   * 服务端裁定一个玩家动作(P3):只发「意图」,拿回被改动的分片。
   * unsupported 由实现方在服务端不认识该动作时给出,调用方据此退回本地实现。
   */
  act(token: string, body: ActPayload): Promise<ActResponse>
  /** 社交:拉取本人好友簿(服务端权威;客户端只缓存展示) */
  getFriends(token: string): Promise<FriendBookResult>
  /** 社交:检索玩家(空 q 回空表;命中上限由服务端定) */
  searchPlayers(token: string, q: string): Promise<{ entries: SocialPlayer[] }>
  /** 社交:发出好友请求(服务端同时落对方 incoming) */
  requestFriend(token: string, userId: string): Promise<FriendBookResult>
  /** 社交:接受好友请求(服务端同时落对方 friends) */
  acceptFriend(token: string, userId: string): Promise<FriendBookResult>
  /** 社交:拒绝好友请求 */
  rejectFriend(token: string, userId: string): Promise<FriendBookResult>
  /** 社交:解除好友(服务端同时摘对方那行) */
  removeFriend(token: string, userId: string): Promise<FriendBookResult>
  /** 社交:拉取频道消息(channel = 'world' 或 dmChannelId(甲,乙)) */
  getChat(token: string, channel: string): Promise<ChatResult>
  /** 社交:发消息。ok=false 时 reason 为可展示原因(如世界频道限流) */
  sendChat(token: string, channel: string, text: string): Promise<ChatSendResult>
  /** 社交:好友赠礼(灵石,服务端经对方邮箱投递) */
  gift(token: string, userId: string, amount: number): Promise<FriendBookResult>
  /** 世界 BOSS(全服合力讨伐):拉取本期快照 —— 血条 / 在线数 / 伤害榜 / 我的剩余次数。
   *  挑战不在此列:走 act('worldboss.challenge')(同一份服务端权威链路)。 */
  getWorldBoss(token: string): Promise<WorldBossResult>
  /** 赛季(长线运营):拉取本人当前赛季快照。领取 / 购通行证走 act('season.claim' / 'season.buyPass')。 */
  getSeason(token: string): Promise<SeasonResult>
  /** 运营日历(公开口):活动池轮换信息,无需 token。 */
  getCalendar(): Promise<CalendarResult>
}

/** GET /api/season 的载荷 */
export interface SeasonResult {
  ok: boolean
  view: SeasonView | null
}

/** GET /api/calendar 的载荷 */
export interface CalendarResult {
  ok: boolean
  view: CalendarView
}

/** GET /api/worldboss 的载荷 */
export interface WorldBossResult {
  ok: boolean
  view: WorldBossView
}

/**
 * 一次世界 BOSS 挑战的回执(服务端权威)。
 *
 * ok=false 是**业务性**拒绝(今日次数已尽 / 今日已被击败),reason 可直接展示;
 * ok=true 时 result 为战斗回放(搬去独立战斗页播),view 为落地后的最新快照。
 *
 * 注:排名奖(前 N 名专属战利品)与参与奖(中/下人物卡 + 道侣灵魂)不再随本回执即时给出,
 * 一律在**击杀时或当日结束后**由服务端经邮箱投递(见 server/worldboss.mjs 懒结算)。
 */
export interface WorldBossChallengeResult {
  ok: boolean
  reason?: string
  win?: boolean
  foeName?: string
  /** 本次个人斩杀占比点数(100 点 = 打满本人一条命);仅用于即时奖折算,不再是全服血条口径 */
  points?: number
  /** 本次打出的**真实伤害**(计入全服固定血条与伤害榜) */
  damage?: number
  /** 本次即时奖励(名声 / 侠义 / 灵石,已直接入袋) */
  reward?: {
    fame: number
    xiayi: number
    stone: number
  }
  attempts?: number
  attemptsLeft?: number
  defeated?: boolean
  view?: WorldBossView
  result?: CombatResult
}

/** 社交:检索到的玩家 */
export interface SocialPlayer {
  userId: string
  name: string
}

/**
 * 社交:好友操作的统一回执。
 * `book` 恒为**服务端的最新好友簿**(失败时也回,便于客户端对齐);`ok=false` 时 `reason` 给中文原因。
 */
export interface FriendBookResult {
  ok: boolean
  book: FriendBook
  reason?: string
}

/** GET /api/social/chat 的载荷 */
export interface ChatResult {
  channel: string
  messages: ChatMessage[]
}

/** POST /api/social/chat 的回执 */
export interface ChatSendResult {
  ok: boolean
  message?: ChatMessage
  reason?: string
}

/** GET /api/mail 的载荷 */
export interface MailboxResult {
  mails: MailItem[]
}

/** POST /api/mail/claim 的回执:already=true 表示此前已领取过(客户端据此不重复发奖) */
export interface MailClaimResult {
  ok: boolean
  already: boolean
  mail: MailItem
}

/** 服务端跑动作时产生的一次性 UI 反馈(服务端那边 ui 会话态,回传由客户端原样呈现) */
export interface ActFeedback {
  toasts: Array<{ text: string; tone: 'info' | 'good' | 'bad' }>
  breakthrough: unknown | null
  battleReplay: unknown | null
  reincarnation: unknown | null
  deathDialog: boolean
  settlement: unknown | null
}

/** POST /api/act 的请求体:只发意图,不发状态 */
export interface ActPayload {
  action: string
  params?: Record<string, unknown>
}

/**
 * POST /api/act 的回执。
 * ok=true 时:result 是动作在原地的返回值(供界面用),shards 是被服务端改动过的分片,
 * 客户端 $patch 落回即完成「服务端裁定」。unsupported=true 表示服务端不认识这个动作
 * (客户端比服务端新),调用方据此退回本地实现 —— 过渡期专用。
 */
export type ActResponse =
  | {
      ok: true
      action: string
      result: unknown
      shards: Record<string, string>
      feedback: ActFeedback | null
      savedAt: number
      serverNow: number
    }
  | { ok: false; action: string; reason: string; unsupported?: boolean }
