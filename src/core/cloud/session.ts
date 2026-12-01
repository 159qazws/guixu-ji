import type { CloudProfile, Session, SessionKind } from './types'

// 会话与设备号持久化。两条铁律:
//   1) 会话(含 bearer token)存**独立命名空间**,不落 guixu.* —— 否则会被
//      buildExportPayload 打包进「导出存档」文件里,token 随文件外泄;
//      也避免 wipeAll(毁档)顺手注销账号(毁的是档,不是账号)。
//   2) 读出来的一律当坏值处理:字段类型不对就整体作废,绝不让半个会话进内存。

const SESSION_KEY = 'guixu-cloud-session'
const DEVICE_KEY = 'guixu-cloud-device'

export function emptyProfile(): CloudProfile {
  return { nickname: '', avatar: '', createdAt: 0 }
}

/** 会话自愈:缺 token/userId/kind 或类型不对 → 返回 null(视为未登录) */
export function sanitizeSession(raw: unknown): Session | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const o = raw as Record<string, unknown>
  const token = typeof o.token === 'string' ? o.token : ''
  const userId = typeof o.userId === 'string' ? o.userId : ''
  const kind: SessionKind | null = o.kind === 'guest' ? 'guest' : o.kind === 'tap' ? 'tap' : null
  if (!token || !userId || !kind) return null
  return { token, userId, kind, profile: sanitizeProfile(o.profile) }
}

export function sanitizeProfile(raw: unknown): CloudProfile {
  const o = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {}
  return {
    nickname: typeof o.nickname === 'string' ? o.nickname : '',
    avatar: typeof o.avatar === 'string' ? o.avatar : '',
    createdAt: typeof o.createdAt === 'number' && Number.isFinite(o.createdAt) ? o.createdAt : 0
  }
}

export function loadSession(): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    if (!raw) return null
    return sanitizeSession(JSON.parse(raw))
  } catch {
    return null
  }
}

export function saveSession(session: Session | null): void {
  try {
    if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session))
    else localStorage.removeItem(SESSION_KEY)
  } catch {
    // 隐私模式/配额满:会话写不进去,不崩 —— 本次会话仍在内存里可用
  }
}

/** 确定性设备号:首次生成后持久化,此后每次读到同一个值 */
export function getDeviceId(): string {
  try {
    const cur = localStorage.getItem(DEVICE_KEY)
    if (typeof cur === 'string' && cur.length >= 8) return cur
    const id = newDeviceId()
    localStorage.setItem(DEVICE_KEY, id)
    return id
  } catch {
    return newDeviceId()
  }
}

function newDeviceId(): string {
  // 设备号不参与任何战斗/掉落回放,无需可复现;仍走项目统一的随机出口
  const rand = Math.random().toString(36).slice(2, 10)
  return `dev-${Date.now().toString(36)}-${rand}`
}
