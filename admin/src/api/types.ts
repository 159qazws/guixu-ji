// 后台各接口的响应形状 —— 与 server/api.mjs 的路由逐条对齐。
//
// 为什么不从 server 直接 import 类型：admin 是**独立工程**（自带 tsconfig / vite 配置），
// 不去引主站或服务端的路径别名；这份类型是前后端之间那份「契约」的后台侧副本。
// 但字段名一律照抄服务端实际返回值（含 admin.mjs / adminDesk.mjs 的整形函数），
// 改动服务端响应时这里要同步 —— 这是本文件存在的唯一代价，换来构建彻底隔离。

/** GNum：值 = m × 10^e（游戏内大数的统一表示） */
export interface GNum {
  m: number
  e: number
}

// ───────────────────────── 总览 ─────────────────────────

export interface Retention {
  cohort: number
  kept: number
  /** 分母为 0 时为 null（观察期未满的人不进分母） */
  rate: number | null
}

export interface SeriesPoint {
  day: number
  newUsers: number
  active: number
}

export interface AdminStats {
  now: number
  today: number
  total: number
  byKind: { guest: number; tap: number }
  newToday: number
  newLast7d: number
  dau: number
  wau: number
  mau: number
  withSave: number
  retention: { d1: Retention; d7: Retention }
  series: SeriesPoint[]
}

// ───────────────────────── 玩家 ─────────────────────────

export interface PlayerEntry {
  userId: string
  kind: 'guest' | 'tap'
  name: string
  createdAt: number | null
  activeAt: number | null
  activeDays: number
  banned: boolean
  bannedReason: string
}

export interface PlayerListResponse {
  total: number
  q: string
  entries: PlayerEntry[]
}

export interface SaveSummary {
  version: string | null
  savedAt: number | null
  spiritStone: GNum | null
  fame: GNum | null
  major: number | null
  sub: number | null
  items: number | null
  pills: Record<string, number> | null
  materials: Record<string, number> | null
  gems: Record<string, number> | null
}

export interface ShardDigest {
  name: string
  bytes: number
  ok: boolean
  topKeys: number
  type: 'array' | 'bad' | 'object'
}

export interface RichSave {
  version: string | null
  savedAt: number | null
  name: string
  major: number | null
  sub: number | null
  stone: GNum | null
  fame: GNum | null
  wallet: Record<string, number>
  counts: {
    items: number
    pills: number
    materials: number
    gems: number
    pets: number
    daoists: number
    squad: number
  }
  digest: ShardDigest[]
  /** 每片解析后的原对象（前端折叠展示 JSON） */
  shards: Record<string, unknown>
}

export interface PlayerDetail {
  player: PlayerEntry
  hasSave: boolean
  save: SaveSummary | null
  rich: RichSave | null
}

/** 白名单改档 / 发奖的 ops 形状（与 server/ops.mjs 对齐） */
export interface PlayerOps {
  stone?: number
  addStone?: number
  major?: number
  sub?: number
  give?: {
    currencies?: Record<string, number>
    pills?: Record<string, number>
    materials?: Record<string, number>
    gems?: Record<string, number>
  }
}

// ───────────────────────── 邮件 ─────────────────────────

export type AttachType = 'currency' | 'pill' | 'material' | 'gem'

export interface MailAttachment {
  type: AttachType
  id: string
  n: number
}

export interface MailRow {
  id: string
  title: string
  body: string
  createdAt: number
  claimed: boolean
  expiresAt: number | null
  attachments: MailAttachment[]
}

export interface MailboxResponse {
  userId: string
  name: string
  entries: MailRow[]
}

/** 新玩家补偿模版（服务端保留行 / 注册自动投递用；字段与 server/mailTemplate.mjs 对齐） */
export interface MailTemplate {
  title: string
  body: string
  attachments: MailAttachment[]
}

// ───────────────────────── 排行榜 ─────────────────────────

export interface LeaderRow {
  rank: number
  userId: string
  name: string
  value: number
}

export interface LeaderboardView {
  total: number
  tower: LeaderRow[]
  power: LeaderRow[]
  realm: LeaderRow[]
  metrics: Record<string, string>
}

// ───────────────────────── 世界 BOSS ─────────────────────────

export interface WorldRow {
  cycleId: number
  bossId: string
  startedAt: number
  onlineCount: number
  onlineAt: number
  defeatedAt: number
  killerName: string
  killBonusPaid: boolean
  /** 最后已结算（日末发奖）的日号；0 = 从未结算 */
  settledCycle: number
}

export interface WorldBossEntry {
  rank: number
  userId: string
  name: string
  damage: number
}

export interface WorldBossView {
  cycleId: number
  maxHp: number
  hp: number
  hpPermille: number
  participants: number
  onlineCount: number
  defeated: boolean
  killerName: string
  attemptsPerBoss: number
  top: WorldBossEntry[]
  me: { damage: number; attempts: number; attemptsLeft: number; rank: number }
}

export interface WorldBossHit {
  userId: string
  name: string
  damage: number
  attempts: number
  lastAt: number
}

export interface WorldAdminView {
  cycleId: number
  row: WorldRow | null
  onlineCount: number
  view: WorldBossView | null
  participants: number
  hits: WorldBossHit[]
}

// ───────────────────────── 社交 ─────────────────────────

export interface FriendRef {
  userId: string
  name: string
  at: number
}

export interface FriendBookView {
  friends: FriendRef[]
  incoming: FriendRef[]
  outgoing: FriendRef[]
  giftDay: number
  giftCount: number
}

export interface FriendBookResponse {
  userId: string
  name: string
  book: FriendBookView
}

export interface ChatMessage {
  id: string
  from: string
  name: string
  text: string
  at: number
}

export interface ChannelResponse {
  channel: string
  messages: ChatMessage[]
}

// ───────────────────────── 管理员 / 审计 / 配置 ─────────────────────────

export interface AdminEntry {
  username: string
  createdAt: number | null
  passwordUpdatedAt: number | null
  mustChangePassword: boolean
}

export interface AuditEntry {
  id: string
  at: number
  actor: string
  action: string
  target: string
  summary: string
}

export interface AuditView {
  total: number
  entries: AuditEntry[]
}

export interface ConfigEntry {
  key: string
  label: string
  desc: string
  def: number
  min: number
  max: number
  step: number
  value: number
  overridden: boolean
}

/** 版本闸配置（服务端保留行的 release 字段，客户端启动时按此判定） */
export interface ReleaseConfig {
  /** 最低可用版本：低于它强制更新，且无法进入游戏 */
  minClientVersion: string
  /** 最新版本：低于它只提示一次 */
  latestClientVersion: string
  /** 更新说明（可选） */
  note: string
  /** 下载/商店地址（可选；H5 留空即只提供「重新进入」） */
  url: string
}
