// 鉴权：游客账号派生与 TapTap 账号落库。会话 token 由 crypto 随机生成。
import { createHash, randomBytes } from 'node:crypto'
import { dayNumberOf } from '@/core/daily'
import { addActiveDay } from './admin.mjs'

// userId 由 deviceId 确定性派生 —— 同一设备反复登录拿到同一账号。
export function deriveGuestUserId(deviceId) {
  const h = createHash('sha256').update(`guixuji:guest:${String(deviceId)}`).digest('hex')
  return `guest_${h.slice(0, 16)}`
}

// 游客昵称同样由 deviceId 派生，保证展示稳定。
export function deriveGuestName(deviceId) {
  const h = createHash('sha256').update(`guixuji:name:${String(deviceId)}`).digest('hex')
  return `散修·${h.slice(0, 4)}`
}

// 会话 token：48 位十六进制。
export function newSessionToken() {
  return randomBytes(24).toString('hex')
}

// 游客登录：复用既有账号或按派生 id 新建，随后签发新会话。
// store 接口是异步的（本地 json / 云端云库同一契约），故本函数 async。
//
// now 由调用方注入（路由层传自己的时钟）：**登录即算一次活跃**，
// 在这里把北京日并进账号的 activeDays，运营后台的留存/趋势才有数据可算。
export async function loginGuest(store, deviceId, now = Date.now()) {
  const userId = deriveGuestUserId(deviceId)
  const day = dayNumberOf(now)
  let user = await store.getUser(userId)
  let isNew = false
  if (!user) {
    user = {
      userId,
      kind: 'guest',
      profile: { name: deriveGuestName(deviceId) },
      deviceId: String(deviceId),
      createdAt: now,
      activeDays: [day],
    }
    isNew = true
    await store.upsertUser(user)
  } else if (!Array.isArray(user.activeDays) || !user.activeDays.includes(day)) {
    user = { ...user, activeDays: addActiveDay(user.activeDays, day) }
    await store.upsertUser(user)
  }
  const sessionToken = newSessionToken()
  await store.createSession(sessionToken, userId)
  return { sessionToken, userId, kind: user.kind, profile: user.profile, isNew }
}

// TapTap 登录：openid 作为 userId，资料可能更新（改名/换头像）时合并。
// 同样在登录这一笔落活跃日（老账号第一次登录后即补上 activeDays 字段）。
export async function loginTapUser(store, { userId, profile }, now = Date.now()) {
  const day = dayNumberOf(now)
  let user = await store.getUser(userId)
  let isNew = false
  if (!user) {
    user = { userId, kind: 'tap', profile, createdAt: now, activeDays: [day] }
    isNew = true
  } else {
    user = {
      ...user,
      profile: { ...user.profile, ...profile },
      activeDays: Array.isArray(user.activeDays) && user.activeDays.includes(day)
        ? user.activeDays
        : addActiveDay(user.activeDays, day),
    }
  }
  await store.upsertUser(user)
  const sessionToken = newSessionToken()
  await store.createSession(sessionToken, userId)
  return { sessionToken, userId, kind: user.kind, profile: user.profile, isNew }
}
