// 后台 API 客户端：服务端地址解析 + 会话（token）管理 + 唯一请求出口。
//
// 三条纪律（与旧版 admin/index.html 一致，只是搬进了模块）：
//   · token 只放 Authorization 头，绝不拼进 URL（避免落进访问日志 / 浏览器历史）；
//   · 「记住登录」才写 localStorage，不勾则刷新即忘；
//   · 请求失败的提示里要带出**完整地址** —— 浏览器只回一句「Failed to fetch」，
//     不打出 URL，跨域被拦 / 混合内容 / 地址填错根本分不出来。
import { reactive } from 'vue'

/**
 * 线上 API 基址 —— 云函数 guixu-api 的网关域名。
 *
 * 为什么需要这个默认值：后台常被托管在**静态托管域名**上，而静态托管配了
 * 「404 → index.html」，那个域名下的 `/api/*` 不会 404，只会**返回 index.html
 * （200 / text/html）** —— 也就是说「留空 = 同源」在线上是条死路：请求发得出去，
 * 拿回来的是网页而不是 JSON。故留空且不是本地开发时，回退到这个线上 API。
 * （本地 localhost / 127.0.0.1 仍保持「同源」，方便与 npm run server 联调。）
 */
export const DEFAULT_API_BASE = 'https://qd13-d3gwliybs538d7c1e-1311776961.ap-shanghai.app.tcloudbase.com'

const LS_BASE = 'guixu.admin.base'
const LS_SESSION = 'guixu.admin.session'

export type AuthMode = 'password' | 'token'

export interface SessionState {
  token: string
  username: string
  mode: AuthMode
  /** 首次登录未改密：为真时只放行改密页（服务端同样拦截，这里只是提前引导）。 */
  mustChangePassword: boolean
  /** 勾了「记住登录」才把会话写进 localStorage。 */
  remember: boolean
}

export const session = reactive<SessionState>({
  token: '',
  username: '',
  mode: 'password',
  mustChangePassword: false,
  remember: true,
})

/** 服务端地址（用户可改；空串 = 自动：本地同源 / 线上回退网关）。 */
export const apiBase = reactive({ value: readBase() })

function readBase(): string {
  try {
    return localStorage.getItem(LS_BASE) ?? ''
  } catch {
    return ''
  }
}

export function setApiBase(raw: string): void {
  apiBase.value = String(raw ?? '')
  try {
    localStorage.setItem(LS_BASE, apiBase.value)
  } catch {
    /* 隐私模式：存不下就算了 */
  }
}

/** 规范化：去尾斜杠 + 去尾 /api（前端统一自己拼 /api）。 */
export function origin(): string {
  return apiBase.value.trim().replace(/\/+$/, '').replace(/\/api$/, '')
}

/**
 * 把常见填写错误挡在 fetch 之前 —— fetch 遇到非法 URL 只回一句
 * 「Failed to parse URL」，看不出究竟是占位符没换、少了协议，还是留空跑到 file://。
 */
export function resolvedOrigin(): string {
  const base = origin()
  if (/[<>]/.test(base)) throw new Error('地址里还有 <envId> 占位符，请替换成真实环境域名')
  if (base && !/^https?:\/\//i.test(base)) throw new Error('地址要以 http:// 或 https:// 开头')
  if (base) return base
  if (location.protocol === 'file:') {
    throw new Error(`请填写服务端地址（当前是本地文件打开，留空无法同源）。线上地址：${DEFAULT_API_BASE}`)
  }
  const host = location.hostname
  if (host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '::1') return ''
  return DEFAULT_API_BASE
}

/** 错误码 → 中文文案（服务端给了 message 时以 message 为准）。 */
const ERR_TEXT: Record<string, string> = {
  bad_credentials: '账号或密码不正确',
  unauthorized: '未登录或登录已失效',
  password_change_required: '需要先修改密码',
  bad_old_password: '旧密码不正确',
  weak_password: '新密码不符合要求',
  invalid_username: '账号名不合法',
  admin_exists: '该管理员账号已存在',
  admin_not_found: '管理员账号不存在',
  cannot_delete_self: '不能删除当前登录的管理员',
  player_not_found: '找不到该玩家',
  no_save: '该玩家还没有云存档，无法改档',
  invalid_ops: '改档内容不合法',
  invalid_config: '数值配置不合法',
  invalid_mail: '邮件内容不合法',
  invalid_mail_id: '邮件 id 不合法',
  mail_not_found: '邮件不存在或已过期',
  message_not_found: '消息不存在或已过期',
  invalid_channel: '频道不合法',
  banned: '账号已被封禁',
  not_found: '接口不存在：请确认服务端地址与部署',
  payload_too_large: '请求体过大',
  bad_json: '请求体不是合法 JSON',
  internal: '服务端内部错误',
}

export class ApiError extends Error {
  code: string
  status: number

  constructor(message: string, code: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.status = status
  }
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'OPTIONS'
  body?: unknown
  signal?: AbortSignal
}

/** 所有请求的唯一出口：拼地址、带头、映射错误码。 */
export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  // 地址校验放在 try 之外：校验失败的提示要原样透出，不能被下面的「连不上」盖掉。
  const url = resolvedOrigin() + path
  const headers: Record<string, string> = {}
  if (session.token) headers.Authorization = `Bearer ${session.token}`
  if (options.body !== undefined) headers['Content-Type'] = 'application/json'

  let res: Response
  try {
    res = await fetch(url, {
      method: options.method ?? 'GET',
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: options.signal,
    })
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err)
    throw new ApiError(
      `连不上服务端 ${url}（${detail}）；请检查「服务端地址」，线上应为 ${DEFAULT_API_BASE}`,
      'network',
      0,
    )
  }

  let body: unknown = null
  try {
    body = await res.json()
  } catch {
    /* 空体 / 非 JSON */
  }
  if (!res.ok) {
    const obj = (body ?? {}) as { error?: string; message?: string }
    const code = obj.error ?? ''
    throw new ApiError(obj.message || ERR_TEXT[code] || `请求失败（${res.status}）`, code, res.status)
  }
  return body as T
}

// ───────────────────────── 会话生命周期 ─────────────────────────

function persist(): void {
  try {
    if (!session.remember) {
      localStorage.removeItem(LS_SESSION)
      return
    }
    localStorage.setItem(
      LS_SESSION,
      JSON.stringify({ token: session.token, username: session.username, mode: session.mode }),
    )
  } catch {
    /* 隐私模式 */
  }
}

export function setSession(input: {
  token: string
  username: string
  mode: AuthMode
  mustChangePassword?: boolean
  remember?: boolean
}): void {
  session.token = input.token
  session.username = input.username
  session.mode = input.mode
  session.mustChangePassword = !!input.mustChangePassword
  if (input.remember !== undefined) session.remember = input.remember
  persist()
}

/** 刷新页面后恢复会话；有可用 token 回 true。 */
export function restoreSession(): boolean {
  try {
    const raw = JSON.parse(localStorage.getItem(LS_SESSION) ?? 'null') as
      | { token?: unknown; username?: unknown; mode?: unknown }
      | null
    if (raw && typeof raw.token === 'string' && raw.token) {
      session.token = raw.token
      session.username = typeof raw.username === 'string' ? raw.username : ''
      session.mode = raw.mode === 'token' ? 'token' : 'password'
      session.remember = true
      return true
    }
  } catch {
    /* 坏数据当未登录 */
  }
  return false
}

export function clearSession(): void {
  session.token = ''
  session.username = ''
  session.mode = 'password'
  session.mustChangePassword = false
  try {
    localStorage.removeItem(LS_SESSION)
  } catch {
    /* 隐私模式 */
  }
}
