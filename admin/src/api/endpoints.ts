// 后台 `/api/admin/*` 的**唯一封装**：视图层不直接拼路径，
// 否则同一个接口会在三个页面各写一份 query 拼法，改一处漏两处。
import { request } from './client'
import type {
  AdminEntry, AdminStats, AuditView, ChannelResponse, ConfigEntry, FriendBookResponse,
  LeaderboardView, MailboxResponse, MailTemplate, PlayerDetail, PlayerEntry, PlayerListResponse,
  PlayerOps, ReleaseConfig, WorldAdminView,
} from './types'

// ───────────────────────── 响应形状（路由层独有、未进 types.ts 的） ─────────────────────────

export interface LoginResponse {
  adminToken: string
  username: string
  mustChangePassword: boolean
}

export interface PasswordResponse {
  ok: boolean
  username: string
  mustChangePassword: boolean
}

export interface UsersResponse {
  total: number
  entries: PlayerEntry[]
}

/** CSV 导出：路由层统一回 JSON，CSV 文本在 `text` 里，由前端转 Blob 触发下载。 */
export interface ExportResponse {
  filename: string
  count: number
  text: string
}

export interface OpsResponse {
  ok: boolean
  applied: string[]
  savedAt: number
  save: PlayerDetail['save']
}

export interface BanResponse {
  ok: boolean
  banned: boolean
  player: PlayerEntry
}

export interface GrantAllResponse {
  ok: boolean
  granted: number
  skipped: number
}

export interface SendMailResponse {
  ok: boolean
  sent: number
}

export interface RevokeResponse {
  ok: boolean
  removed: number
}

export interface ConfigResponse {
  ok?: boolean
  entries: ConfigEntry[]
}

export interface ReleaseResponse {
  ok?: boolean
  release: ReleaseConfig
}

export interface AdminsResponse {
  entries: AdminEntry[]
}

export interface SimpleOk {
  ok: boolean
}

export interface ReopenResponse {
  ok: boolean
  cycleId: number
  cleared: number
}

// ───────────────────────── 工具 ─────────────────────────

function qs(params: Record<string, string | number | undefined | null>): string {
  const u = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue
    u.set(k, String(v))
  }
  const s = u.toString()
  return s ? `?${s}` : ''
}

/** 路径段编码：玩家 userId 里可能有冒号等字符（admin: 前缀、guest-xxx）。 */
function seg(v: string): string {
  return encodeURIComponent(v)
}

// ───────────────────────── 鉴权 ─────────────────────────

export function adminLogin(input: { username: string; password: string }): Promise<LoginResponse> {
  return request<LoginResponse>('/api/admin/login', { method: 'POST', body: input })
}

/**
 * 改密码。
 * 会话登录者：必须带 oldPassword（服务端会验）；救援通道：改用 username 指定目标、免旧密码。
 */
export function adminPassword(input: {
  newPassword: string
  oldPassword?: string
  username?: string
}): Promise<PasswordResponse> {
  return request<PasswordResponse>('/api/admin/password', { method: 'POST', body: input })
}

// ───────────────────────── 总览 / 玩家 ─────────────────────────

export function adminStats(): Promise<AdminStats> {
  return request<AdminStats>('/api/admin/stats')
}

export function adminRecentUsers(limit = 50): Promise<UsersResponse> {
  return request<UsersResponse>(`/api/admin/users${qs({ limit })}`)
}

export interface PlayerQuery {
  q?: string
  limit?: number
  kind?: string
  banned?: string
  sort?: string
}

export function adminPlayers(params: PlayerQuery = {}): Promise<PlayerListResponse> {
  return request<PlayerListResponse>(`/api/admin/players${qs({ ...params })}`)
}

export function adminExportPlayers(params: PlayerQuery = {}): Promise<ExportResponse> {
  return request<ExportResponse>(`/api/admin/export/players.csv${qs({ ...params })}`)
}

export function adminPlayer(userId: string, opts: { rich?: boolean } = {}): Promise<PlayerDetail> {
  return request<PlayerDetail>(`/api/admin/player/${seg(userId)}${qs({ rich: opts.rich ? 1 : undefined })}`)
}

export function adminPlayerOps(userId: string, ops: PlayerOps): Promise<OpsResponse> {
  return request<OpsResponse>(`/api/admin/player/${seg(userId)}/ops`, { method: 'POST', body: ops })
}

export function adminPlayerBan(userId: string, input: { banned: boolean; reason?: string }): Promise<BanResponse> {
  return request<BanResponse>(`/api/admin/player/${seg(userId)}/ban`, { method: 'POST', body: input })
}

export function adminGrantAll(ops: PlayerOps): Promise<GrantAllResponse> {
  return request<GrantAllResponse>('/api/admin/grant-all', { method: 'POST', body: { ops } })
}

// ───────────────────────── 邮件 ─────────────────────────

export interface MailPayload {
  all?: boolean
  userId?: string
  title: string
  body: string
  attachments?: { type: string; id: string; n: number }[]
  expiresAt?: number | null
}

export function adminSendMail(payload: MailPayload): Promise<SendMailResponse> {
  return request<SendMailResponse>('/api/admin/mail', { method: 'POST', body: payload })
}

export function adminPlayerMailbox(userId: string): Promise<MailboxResponse> {
  return request<MailboxResponse>(`/api/admin/mail${qs({ userId })}`)
}

export function adminRevokeMail(input: { userId: string; mailId: string }): Promise<RevokeResponse> {
  return request<RevokeResponse>('/api/admin/mail/revoke', { method: 'POST', body: input })
}

// ───────────────────────── 新玩家补偿模版 ─────────────────────────

export interface MailTemplateResponse {
  ok?: boolean
  template: MailTemplate
  /** true = 尚未自定义，当前生效的是服务端默认模版 */
  isDefault?: boolean
}

export function adminGetMailTemplate(): Promise<MailTemplateResponse> {
  return request<MailTemplateResponse>('/api/admin/mail-template')
}

export function adminSaveMailTemplate(template: MailTemplate): Promise<MailTemplateResponse> {
  return request<MailTemplateResponse>('/api/admin/mail-template', { method: 'POST', body: { template } })
}

// ───────────────────────── 排行榜 / 世界 BOSS ─────────────────────────

export function adminLeaderboard(limit = 50): Promise<LeaderboardView> {
  return request<LeaderboardView>(`/api/admin/leaderboard${qs({ limit })}`)
}

export function adminResetScore(userId: string): Promise<SimpleOk> {
  return request<SimpleOk>('/api/admin/leaderboard/reset', { method: 'POST', body: { userId } })
}

export function adminWorldBoss(): Promise<WorldAdminView> {
  return request<WorldAdminView>('/api/admin/worldboss')
}

export function adminReopenWorldBoss(): Promise<ReopenResponse> {
  return request<ReopenResponse>('/api/admin/worldboss/reopen', { method: 'POST', body: {} })
}

// ───────────────────────── 社交巡查 ─────────────────────────

export function adminFriends(userId: string): Promise<FriendBookResponse> {
  return request<FriendBookResponse>(`/api/admin/social/friends${qs({ userId })}`)
}

export function adminChat(channel = 'world'): Promise<ChannelResponse> {
  return request<ChannelResponse>(`/api/admin/social/chat${qs({ channel })}`)
}

export function adminDeleteMessage(input: { channel: string; messageId: string }): Promise<RevokeResponse> {
  return request<RevokeResponse>('/api/admin/social/chat/delete', { method: 'POST', body: input })
}

// ───────────────────────── 管理员 / 审计 / 配置 ─────────────────────────

export function adminListAdmins(): Promise<AdminsResponse> {
  return request<AdminsResponse>('/api/admin/admins')
}

export function adminCreateAdmin(input: { username: string; password: string }): Promise<SimpleOk & { username: string }> {
  return request<SimpleOk & { username: string }>('/api/admin/admins', { method: 'POST', body: input })
}

export function adminDeleteAdmin(username: string): Promise<SimpleOk> {
  return request<SimpleOk>('/api/admin/admins/delete', { method: 'POST', body: { username } })
}

export function adminAudit(params: { action?: string; actor?: string; limit?: number } = {}): Promise<AuditView> {
  return request<AuditView>(`/api/admin/audit${qs({ ...params })}`)
}

export function adminGetConfig(): Promise<ConfigResponse> {
  return request<ConfigResponse>('/api/admin/config')
}

export function adminSaveConfig(config: Record<string, number>): Promise<ConfigResponse> {
  return request<ConfigResponse>('/api/admin/config', { method: 'POST', body: { config } })
}

export function adminGetRelease(): Promise<ReleaseResponse> {
  return request<ReleaseResponse>('/api/admin/release')
}

export function adminSaveRelease(release: ReleaseConfig): Promise<ReleaseResponse> {
  return request<ReleaseResponse>('/api/admin/release', { method: 'POST', body: { release } })
}
