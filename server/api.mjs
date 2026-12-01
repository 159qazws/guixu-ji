// 路由层：**与运行时无关**的一层。
//
// 为什么单独抽出来：同一套接口既要能在本地用 `node server/index.mjs` 起 HTTP 服务
// （测试与联调），又要能原样跑在腾讯云开发 CloudBase 的云函数里（HTTP 访问服务）。
// 两者只是「怎么把一次请求变成 ctx、怎么把结果写回去」不同 —— 参数校验、状态码、
// 错误码、CORS、鉴权这些业务语义只有一份，就在这里。
//
// 契约：
//   入参 ctx = { method, path, query, headers, rawBody }
//     · method  : 'GET' | 'POST' | 'PUT' | 'OPTIONS' | ...
//     · path    : 已含 /api 前缀，如 '/api/save'
//     · query   : URLSearchParams，或 { key: value } 普通对象（都可缺省）
//     · headers : 键名大小写不敏感（本层统一转小写后取值）
//     · rawBody : 请求体原始字符串；无体传 undefined / ''
//   出参 { status, body }
//     · body 为待序列化的普通对象；204 时为 null
//
// store 与 tapService 由调用方注入（本地 = json 存储，云端 = 云数据库存储），
// 二者实现同一份异步接口，见 store.mjs / cloudStore.mjs 顶部说明。
import { loginGuest, loginTapUser, newSessionToken, deriveGuestUserId } from './auth.mjs'
import { decideSavePut, bundleSize, playerNameOf } from './save.mjs'
import { METRICS, PRIMARY_METRIC, clampLimit, mergeScore, rankEntries, rankOf } from './leaderboard.mjs'
import { settleForUser, resolveLastActiveAt, shardLastActiveAt, seedOf, MIN_SETTLE_INTERVAL_SEC, createEnv } from './settle.mjs'
import { runAction } from './actions.mjs'
import { worldSnapshot, WORLD_ROW_KEY } from './worldboss.mjs'
import { seasonSnapshot } from './season.mjs'
import { worldCycleId } from '@/core/worldBoss'
import { calendarView } from '@/core/calendar'
import { normalizeRelease, releaseCheck, validateRelease } from '@/data/release'
import {
  adminTokenMatches, adminUserId, buildAdminRecord, computeStats, hashPassword, isAdminId, isBanned,
  normalizeAdminUsername, playerEntry, playerUsers, recentUsers, searchUsers, setBan,
  validateAdminPassword, verifyPassword,
  ADMIN_CONFIG_ID, ADMIN_MAIL_TEMPLATE_ID, DEFAULT_ADMIN_PASSWORD, DEFAULT_ADMIN_USERNAME,
} from './admin.mjs'
import {
  emptyScore, friendBookView, leaderboardView, listAdmins, mailEntry, mailboxEntries,
  PLAYER_CSV_COLUMNS, removeChannelMessage, reopenWorldRow, revokeMail, richSaveSummary, toCsv,
  worldAdminView,
} from './adminDesk.mjs'
import { ADMIN_AUDIT_ID, AUDIT_CAP, appendAudit, queryAudit } from './audit.mjs'
import {
  applyOps, configView, normalizeConfigMap, sanitizeStoredConfig, saveSummary,
  flagView, normalizeFlagMap, publicFlags, sanitizeStoredFlags,
} from './ops.mjs'
import { DEFAULT_WELCOME_TEMPLATE, normalizeMailTemplate, sanitizeStoredTemplate } from './mailTemplate.mjs'
import { appendMail, claimMail, newMail, sanitizeMailbox, MAILBOX_CAP } from '@/core/mail/mailbox'
import {
  acceptIncoming, addIncoming, addOutgoing, cleanName, confirmFriend, dropOutgoing,
  giftQuotaLeft, isFriend, recordGift, rejectIncoming, removeFriend, sanitizeFriendBook,
  GIFT_AMOUNT_MAX, GIFT_AMOUNT_MIN,
} from '@/core/social/friends'
import {
  appendMessage, CHANNEL_WORLD, cleanChatText, dmPeer, DM_KEEP, isValidDmChannel,
  sanitizeChannel, WORLD_KEEP, worldCooldownLeft,
} from '@/core/social/chat'
import { randomBytes } from 'node:crypto'
import { dayNumberOf } from '@/core/daily'

// 请求体上限（存档过大直接拒绝，避免内存被打爆）。
export const MAX_BODY_BYTES = 8 * 1024 * 1024

export const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Max-Age': '86400',
}

/** 读取并解析 JSON body。返回 { ok, value } / { ok:false, tooLarge? }。 */
function parseBody(raw) {
  if (!raw) return { ok: true, value: {} }
  if (Buffer.byteLength(raw, 'utf8') > MAX_BODY_BYTES) return { ok: false, tooLarge: true }
  try {
    return { ok: true, value: JSON.parse(raw) }
  } catch {
    return { ok: false }
  }
}

/** 统一取值：query 可能是 URLSearchParams，也可能是普通对象。 */
function readQuery(query, name) {
  if (!query) return null
  if (typeof query.get === 'function') return query.get(name)
  const v = query[name]
  return v === undefined || v === null ? null : String(v)
}

/** 统一取值：header 键名大小写不敏感。 */
function readHeader(headers, name) {
  if (!headers) return ''
  const lower = name.toLowerCase()
  for (const k of Object.keys(headers)) {
    if (k.toLowerCase() === lower) return headers[k] ?? ''
  }
  return ''
}

/** 路径里的 userId 段做一次解码；坏编码不抛（回原串，交给后续查找判 404）。 */
function decodePathId(raw) {
  try {
    return decodeURIComponent(raw)
  } catch {
    return raw
  }
}

/** 邮件深拷贝：全服发信时**每人一份独立对象**，避免若干邮箱在内存里共用引用。 */
function cloneMail(mail) {
  return JSON.parse(JSON.stringify(mail))
}

/** 新邮件 id：时间戳保证可读、随机段保证不撞。 */
function newMailId(now) {
  return `m_${Number.isFinite(now) ? now.toString(36) : Date.now().toString(36)}_${randomBytes(6).toString('hex')}`
}

/** 新聊天消息 id：与邮件同法（时间戳可读 + 随机段不撞）。 */
function newMessageId(now) {
  return `c_${Number.isFinite(now) ? now.toString(36) : Date.now().toString(36)}_${randomBytes(5).toString('hex')}`
}

/**
 * 账号的展示名：**优先玩家自定义道号**（随存档上传时记进账号的 `playerName`），
 * 取不到才回落到登录档案昵称（游客按设备号派生、TapTap 用官方昵称）。
 * 取不到就给一个中性占位，绝不让界面出现空白发话人。
 *
 * 为什么不能只看 `profile.name`：TapTap 未设昵称时它就是「TapTap 用户」，
 * 世界频道 / 好友 / 检索 / 赠礼全显示成这个，跟玩家游戏里看到的道号对不上。
 */
function displayNameOf(user) {
  const p = user?.profile ?? {}
  return cleanName(user?.playerName ?? '') || cleanName(p.name ?? p.nickname ?? user?.name ?? '') || '无名散修'
}

export function createApi({ store, tapService, now, adminToken } = {}) {
  // 时钟在**每次调用时**读取（而非构造时捕获）—— 测试会改写全局 Date.now 来冻结时间，
  // 构造时捕获会拿到旧引用，冻结就失效了。
  const clock = now ?? (() => Date.now())

  /** 取 Bearer 值；没有则 null。 */
  function readBearer(headers) {
    const matched = /^Bearer\s+(.+)$/i.exec(String(readHeader(headers, 'authorization') ?? ''))
    return matched ? matched[1].trim() : null
  }

  /** 从 Bearer token 解析出**玩家**；无效返回 null。 */
  async function authUser(headers) {
    const token = readBearer(headers)
    if (!token) return null
    const userId = await store.userIdByToken(token)
    // 管理员会话不得当玩家 token 用：两套身份的接口边界必须封死。
    if (!userId || isAdminId(userId)) return null
    const user = await store.getUser(userId)
    // 被封账号：手上旧会话也一并失效（登录口另有 403 banned，见各登录路由）
    if (!user || isBanned(user)) return null
    return user
  }

  /** 被封账号的统一回执（登录处用；玩家接口只回 401，不给封禁者额外信息面） */
  function bannedResponse(user) {
    return {
      status: 403,
      body: { error: 'banned', message: String(user?.bannedReason ?? '') || '账号已被封禁' },
    }
  }

  /** 读运行时数值配置（存在 users 表的保留行里；读不到当空表） */
  async function readRuntimeConfig() {
    const row = await store.getUser(ADMIN_CONFIG_ID)
    return sanitizeStoredConfig(row?.config)
  }

  /** 读运行时功能开关（同一保留行的 flags 字段；读不到当空表，全部走默认值） */
  async function readRuntimeFlags() {
    const row = await store.getUser(ADMIN_CONFIG_ID)
    return sanitizeStoredFlags(row?.flags)
  }

  /** 读版本闸配置（同一保留行的 release 字段；读不到走默认，即不拦任何客户端） */
  async function readRelease() {
    const row = await store.getUser(ADMIN_CONFIG_ID)
    return normalizeRelease(row?.release)
  }

  /**
   * 读新玩家补偿模版（存在 users 表的保留行里）。
   * 库里有合法模版就用它，否则回落到 DEFAULT_WELCOME_TEMPLATE —— 保证新注册永远有信可投。
   * isDefault 供后台展示「尚未自定义」。
   */
  async function readMailTemplate() {
    const row = await store.getUser(ADMIN_MAIL_TEMPLATE_ID)
    const saved = sanitizeStoredTemplate(row?.template)
    return { template: saved ?? DEFAULT_WELCOME_TEMPLATE, isDefault: !saved }
  }

  /**
   * 新玩家注册补偿：按补偿模版投递**一封**到其邮箱。
   *
   * **每位新注册玩家各得独立一封**（各自 newMailId 造 id，非共享广播信）。
   * 走独立邮箱，不碰玩家存档（sync.ts 铁律），故不会引起存档冲突弹窗。
   */
  async function deliverWelcomeMail(userId, now) {
    const { template } = await readMailTemplate()
    const built = newMail(template, { now, id: newMailId(now) })
    if (!built.ok) return false
    const cur = sanitizeMailbox(await store.getMailbox(userId), now)
    await store.setMailbox(userId, { mails: appendMail(cur, built.mail, MAILBOX_CAP) })
    return true
  }

  /**
   * 后台按 userId 取**玩家**账号：管理员账号与数值配置保留行一律不可作为操作对象
   * （`admin:` 前缀同时覆盖两者）。取不到回 null，路由层据此回 404。
   */
  async function adminPlayer(userId) {
    if (typeof userId !== 'string' || !userId || isAdminId(userId)) return null
    const user = await store.getUser(userId)
    if (!user || isAdminId(user.userId) || user.kind === 'admin') return null
    return user
  }

  /**
   * 默认管理员：库里还没有 admin 时补一条 admin / 123456（首次登录生效一次）。
   * 只在登录接口里惰性触发，进程内记忆；ADMIN_TOKEN 救援通道不依赖它。
   */
  let seedPromise = null
  function ensureDefaultAdmin() {
    if (!seedPromise) {
      seedPromise = (async () => {
        const userId = adminUserId(DEFAULT_ADMIN_USERNAME)
        if (await store.getUser(userId)) return
        await store.upsertUser(
          await buildAdminRecord(DEFAULT_ADMIN_USERNAME, DEFAULT_ADMIN_PASSWORD, {
            mustChangePassword: true,
            now: clock(),
          }),
        )
      })().catch(() => {
        seedPromise = null // 失败不记忆，下次请求再试
      })
    }
    return seedPromise
  }

  /**
   * 管理员鉴权，两条路：
   *   ① 环境变量 ADMIN_TOKEN —— 救援通道：不进账号体系，永不要求改密，
   *      忘记密码时用它登录后台重置；未配置则此路不通。
   *   ② 管理员账号会话 —— /api/admin/login 换来的 token。
   *
   * 返回 { via, username, mustChangePassword } 或 { denied }。
   * 未通过时一律只有 401，不区分「账号存在但密码错」，避免枚举账号。
   */
  async function adminAuth(headers) {
    const denied = { denied: { status: 401, body: { error: 'unauthorized' } } }
    const bearer = readBearer(headers)
    if (!bearer) return denied
    if (adminToken && adminTokenMatches(bearer, adminToken)) {
      return { via: 'token', username: null, mustChangePassword: false }
    }
    const userId = await store.userIdByToken(bearer)
    if (!userId || !isAdminId(userId)) return denied
    const user = await store.getUser(userId)
    if (!user || user.kind !== 'admin') return denied
    return { via: 'session', username: user.username, mustChangePassword: !!user.mustChangePassword }
  }

  /**
   * 后台门禁。改了密才能看数据 —— 预置默认密码要真安全，
   * 这道闸必须在服务端，光靠页面弹窗等于没锁。
   * 改密接口自己传 allowMustChange，否则「还没改」就永远改不了。
   */
  async function requireAdmin(headers, { allowMustChange = false } = {}) {
    const auth = await adminAuth(headers)
    if (auth.denied) return auth
    if (auth.mustChangePassword && !allowMustChange) {
      return { ...auth, denied: { status: 403, body: { error: 'password_change_required' } } }
    }
    return auth
  }

  /** 校验 body：失败时回一个错误响应，成功回 null。 */
  function bodyError(parsed) {
    if (parsed.ok) return null
    return parsed.tooLarge
      ? { status: 413, body: { error: 'payload_too_large' } }
      : { status: 400, body: { error: 'bad_json' } }
  }

  /**
   * 后台写操作的审计留痕：读保留行 → 追加一条 → 写回（存 guixu_users 保留行，免 migration）。
   * actor 取会话身份；ADMIN_TOKEN 救援通道没有用户名，统一记 'ADMIN_TOKEN'。
   * 审计只该记**写**，且失败不该影响主流程 —— 但也不静默吞：抛出去由外层收成 500。
   */
  async function audit(auth, action, target, summary) {
    const name = String(action ?? '')
    if (!name) return
    const raw = await store.getUser(ADMIN_AUDIT_ID)
    const row = appendAudit(raw, {
      actor: auth?.username || (auth?.via === 'token' ? 'ADMIN_TOKEN' : ''),
      action: name,
      target: String(target ?? ''),
      summary: String(summary ?? ''),
    }, clock())
    await store.upsertUser(row)
  }

  return async function handle(ctx) {
    const method = (ctx?.method ?? 'GET').toUpperCase()
    const path = (ctx?.path ?? '/').replace(/\/+$/, '') || '/'
    const headers = ctx?.headers ?? {}
    const query = ctx?.query ?? null

    // 预检请求：只回 CORS 头。
    if (method === 'OPTIONS') return { status: 204, body: null }

    try {
      // ── 健康检查 ──
      if (path === '/api/health' && method === 'GET') {
        return { status: 200, body: { ok: true, mode: tapService.mode, time: clock() } }
      }

      // ── 游客登录 ──
      if (path === '/api/auth/guest' && method === 'POST') {
        const parsed = parseBody(ctx?.rawBody)
        const bad = bodyError(parsed)
        if (bad) return bad
        const deviceId = parsed.value?.deviceId
        if (typeof deviceId !== 'string' || !deviceId) return { status: 400, body: { error: 'invalid_device_id' } }
        // 封禁拦截：设备号决定 userId，所以这里能直接查到「这台设备是否被封」
        const existing = await store.getUser(deriveGuestUserId(deviceId))
        if (isBanned(existing)) return bannedResponse(existing)
        const session = await loginGuest(store, deviceId, clock())
        // 新注册玩家：按补偿模版自动投递一封（老账号 isNew=false，不会重复领）
        if (session.isNew) await deliverWelcomeMail(session.userId, clock())
        return {
          status: 200,
          body: {
            sessionToken: session.sessionToken,
            userId: session.userId,
            kind: session.kind,
            profile: session.profile,
          },
        }
      }

      // ── 运行时数值配置（公开：客户端启动时拉，按白名单覆盖可调常量）──
      // 只回**被后台覆盖过**的 key；没配过就是空表，客户端全走 constants 默认值。
      // flags 同源：承载功能开关覆盖表（缺省即全部走 spec 默认值）。
      if (path === '/api/config' && method === 'GET') {
        const row = await store.getUser(ADMIN_CONFIG_ID)
        return { status: 200, body: { config: await readRuntimeConfig(), flags: publicFlags(row?.flags) } }
      }

      // ── 客户端版本闸（公开：启动时带 ?client=1.0.0 来问）──
      // 低于最低版本 => force（客户端必须挡住游戏），低于最新 => hint（只提示一次）。
      // 不传 / 非法版本号一律不判 —— 拦不住恶意改包的，客户端闸只做体验兜底。
      if (path === '/api/version' && method === 'GET') {
        const release = await readRelease()
        const client = String(readQuery(query, 'client') ?? '').trim()
        return { status: 200, body: { client, ...release, ...releaseCheck(client, release) } }
      }

      // ── 运营日历（公开：活动池轮换信息，无需 token）──
      // 纯函数派生（core/calendar），确定性；不涉及任何玩家数据。
      if (path === '/api/calendar' && method === 'GET') {
        return { status: 200, body: { ok: true, view: calendarView(clock()) } }
      }

      // ── 赛季快照（需登录）：从服务端存档的 season 分片重建进度，只读不自算 ──
      // 与 /api/worldboss 同一分工：赛季进度是玩家进度，落在存档分片里，服务端经
      // createEnv 重建同一套 store 后读视图；领取 / 购通行证走 POST /api/act。
      if (path === '/api/season' && method === 'GET') {
        const user = await authUser(headers)
        if (!user) return { status: 401, body: { error: 'unauthorized' } }
        const save = await store.getSave(user.userId)
        const shards = save?.bundle?.shards ?? {}
        await createEnv(shards)
        return { status: 200, body: { ok: true, view: seasonSnapshot({ now: clock() }) } }
      }

      // ── TapTap 取设备码 ──
      if (path === '/api/auth/tap/device' && method === 'POST') {
        return { status: 200, body: await tapService.requestDevice() }
      }

      // ── TapTap 轮询 ──
      if (path === '/api/auth/tap/poll' && method === 'GET') {
        const deviceCode = readQuery(query, 'deviceCode')
        if (!deviceCode) return { status: 400, body: { error: 'invalid_device_code' } }
        const result = await tapService.pollDevice(deviceCode)
        if (result.status === 'ok' && result.user) {
          const existing = await store.getUser(result.user.userId)
          if (isBanned(existing)) return bannedResponse(existing)
          const session = await loginTapUser(store, result.user, clock())
          if (session.isNew) await deliverWelcomeMail(session.userId, clock())
          return {
            status: 200,
            body: {
              status: 'ok',
              sessionToken: session.sessionToken,
              userId: session.userId,
              profile: session.profile,
            },
          }
        }
        return { status: 200, body: { status: result.status } }
      }

      // ── TapTap 容器内一键登录 ──
      // 客户端 tap.login 拿到的一次性 code 交 code2Session 换 openid，再签发会话。
      if (path === '/api/auth/tap/mini' && method === 'POST') {
        const parsed = parseBody(ctx?.rawBody)
        const bad = bodyError(parsed)
        if (bad) return bad
        const code = parsed.value?.code
        if (typeof code !== 'string' || !code) return { status: 400, body: { error: 'invalid_code' } }
        const user = await tapService.tapMiniLogin(code)
        // code 无效/过期/未配 secret 一律 null —— 是客户端可预期的失败，判 400 而非 500。
        if (!user) return { status: 400, body: { error: 'invalid_code' } }
        // 封禁拦截：与 guest / tap poll 同形，三个登录口都要挡住
        const existing = await store.getUser(user.userId)
        if (isBanned(existing)) return bannedResponse(existing)
        const session = await loginTapUser(store, user, clock())
        if (session.isNew) await deliverWelcomeMail(session.userId, clock())
        return {
          status: 200,
          body: {
            sessionToken: session.sessionToken,
            userId: session.userId,
            kind: session.kind,
            profile: session.profile,
          },
        }
      }

      // ── 当前用户 ──
      if (path === '/api/me' && method === 'GET') {
        const user = await authUser(headers)
        if (!user) return { status: 401, body: { error: 'unauthorized' } }
        return { status: 200, body: { userId: user.userId, kind: user.kind, profile: user.profile } }
      }

      // ── 云存档写入 ──
      if (path === '/api/save' && method === 'PUT') {
        const user = await authUser(headers)
        if (!user) return { status: 401, body: { error: 'unauthorized' } }
        const parsed = parseBody(ctx?.rawBody)
        const bad = bodyError(parsed)
        if (bad) return bad
        const { bundle, baseStamp } = parsed.value ?? {}
        if (bundle === undefined) return { status: 400, body: { error: 'invalid_save' } }
        // 冲突比的是客户端声明的基准版本 baseStamp（本机最后见到的服务端 savedAt），
        // 不比客户端传的 savedAt —— 客户端时钟偏差不得参与存档版本排序。
        const decision = decideSavePut(await store.getSave(user.userId), baseStamp)
        if (decision.conflict) {
          return { status: 200, body: { conflict: true, serverSavedAt: decision.serverSavedAt } }
        }
        // 写档一律用**服务端时钟**：与 settle / act / 运营改档同一口径，客户端时钟不再污染版本号
        const savedAt = clock()
        await store.setSave(user.userId, { bundle, savedAt })
        // 顺带记下玩家自定义道号：存档是唯一能拿到它的地方，展示名（世界频道 / 好友 /
        // 检索 / 赠礼）要用它。名字没变就不写账号行，热路径上稳态零额外写。
        const playerName = cleanName(playerNameOf(bundle))
        if (playerName && playerName !== user.playerName) {
          await store.upsertUser({ ...user, playerName })
        }
        return { status: 200, body: { savedAt, size: bundleSize(bundle) } }
      }

      // ── 云存档读取 ──
      if (path === '/api/save' && method === 'GET') {
        const user = await authUser(headers)
        if (!user) return { status: 401, body: { error: 'unauthorized' } }
        const save = await store.getSave(user.userId)
        if (!save) return { status: 404, body: { error: 'not_found' } }
        return { status: 200, body: { bundle: save.bundle, savedAt: save.savedAt } }
      }

      // ── 离线结算（服务端权威）──
      if (path === '/api/settle/offline' && method === 'POST') {
        const user = await authUser(headers)
        if (!user) return { status: 401, body: { error: 'unauthorized' } }
        const parsed = parseBody(ctx?.rawBody)
        const bad = bodyError(parsed)
        if (bad) return bad

        const serverNow = clock()
        const { bundle, clientNow } = parsed.value ?? {}
        let save = await store.getSave(user.userId)
        // 服务端无档时，才用请求里的 bundle 落盘（客户端「先上传再结算」）
        if (!save) {
          if (!bundle || typeof bundle !== 'object' || bundle.magic !== 'guixu-save') {
            return { status: 400, body: { error: 'no_save' } }
          }
          save = { bundle, savedAt: serverNow }
          await store.setSave(user.userId, save)
        }
        const shards = save.bundle && typeof save.bundle.shards === 'object' && save.bundle.shards ? save.bundle.shards : {}

        // lastActiveAt 只认服务端记录；clientNow 夹到 ≤ serverNow，且只能缩短窗口
        const lastActiveAt = resolveLastActiveAt({
          serverActive: await store.getActive(user.userId),
          shardLastActiveAt: shardLastActiveAt(shards.game),
          clientNow: Number.isFinite(clientNow) ? clientNow : null,
          serverNow,
        })
        const elapsedSec = Math.max(0, (serverNow - lastActiveAt) / 1000)
        if (elapsedSec < MIN_SETTLE_INTERVAL_SEC) {
          return {
            status: 200,
            body: {
              ok: true, summary: null, writes: null, reason: 'too_soon',
              savedAt: save.savedAt ?? serverNow, serverNow, elapsedSec,
            },
          }
        }

        const seed = seedOf(user.userId, lastActiveAt, serverNow)
        const r = await settleForUser({ shards, now: serverNow, lastActiveAt, seed, apply: true })
        const newBundle = {
          magic: 'guixu-save',
          version: save.bundle?.version || '1.0.0',
          savedAt: serverNow,
          shards: r.shards,
        }
        await store.setSave(user.userId, { bundle: newBundle, savedAt: serverNow })
        await store.setActive(user.userId, serverNow)
        // 结算也是一次「今天来过」——记活跃日只动 activeDays，不动刚写好的 active_at
        await store.markActiveDay(user.userId, dayNumberOf(serverNow))
        return {
          status: 200,
          body: {
            ok: true, summary: r.summary, writes: r.writes,
            savedAt: serverNow, serverNow, elapsedSec,
          },
        }
      }

      // ── 动作裁定（P3·服务端权威）──
      //
      // 客户端只发「意图」(action + params)，不再自己结算突破/转世/坊市/背包/宗门/BOSS。
      // 服务端在**它自己那份权威档**上跑同一批游戏函数，回吐被改动的分片，客户端 $patch 落回。
      //
      // 与 /api/settle/offline 的分工：结算走**离线批量**公式补长窗口，此处走
      // **在线逐拍**公式（core/tick.advanceProduction）把产出推进到当下再跑动作。
      // 二者共用同一个活跃锚点，各消费各的窗口，互不重复计息；都写 active_at。
      if (path === '/api/act' && method === 'POST') {
        const user = await authUser(headers)
        if (!user) return { status: 401, body: { error: 'unauthorized' } }
        const parsed = parseBody(ctx?.rawBody)
        const bad = bodyError(parsed)
        if (bad) return bad
        const action = parsed.value?.action
        if (typeof action !== 'string' || !action) return { status: 400, body: { error: 'invalid_action' } }
        const save = await store.getSave(user.userId)
        if (!save?.bundle) return { status: 400, body: { error: 'no_save', message: '服务端还没有你的存档' } }

        const serverNow = clock()
        const shards = save.bundle.shards ?? {}
        // 距上次活跃的秒数：动作要跑在「推进到当下」的档上（P4），否则回吐的分片
        // 会把客户端这段本地预测的产出一并倒扣。clientNow 不参与 —— 产出推进
        // 只认服务端自己记的锚点，客户端时钟快慢影响不到它。
        const lastActiveAt = resolveLastActiveAt({
          serverActive: await store.getActive(user.userId),
          shardLastActiveAt: shardLastActiveAt(shards.game),
          clientNow: null,
          serverNow,
        })
        const dt = Math.max(0, (serverNow - lastActiveAt) / 1000)
        const seed = seedOf(user.userId, action, serverNow)
        const r = await runAction({
          shards,
          action,
          params: parsed.value?.params ?? {},
          now: serverNow,
          seed,
          dt,
          store,
          userId: user.userId,
          name: displayNameOf(user),
        })
        // 未知动作：是客户端与服务端版本不一致，回 400 让客户端明确知道，而不是静默当成成功
        if (!r.ok && r.reason === 'unknown_action') {
          return { status: 400, body: { error: 'unknown_action', action } }
        }
        if (!r.ok) return { status: 200, body: { ok: false, action, reason: r.reason } }

        const newBundle = {
          magic: 'guixu-save',
          version: save.bundle.version || '1.0.0',
          savedAt: serverNow,
          shards: { ...save.bundle.shards, ...r.shards },
        }
        await store.setSave(user.userId, { bundle: newBundle, savedAt: serverNow })
        // 动作这一趟已把产出**推进到当下**：活跃锚点跟着推到 serverNow ——
        // 这段窗口已被消费，不推会让离线结算把同一段再算一遍（重复计息）。
        await store.setActive(user.userId, serverNow)
        await store.markActiveDay(user.userId, dayNumberOf(serverNow))
        return {
          status: 200,
          body: { ok: true, action, result: r.result, shards: r.shards, feedback: r.feedback, savedAt: serverNow, serverNow, advanced: r.advanced },
        }
      }

      // ── 排行榜提交 ──
      if (path === '/api/leaderboard' && method === 'POST') {
        const user = await authUser(headers)
        if (!user) return { status: 401, body: { error: 'unauthorized' } }
        const parsed = parseBody(ctx?.rawBody)
        const bad = bodyError(parsed)
        if (bad) return bad
        const { towerFloor, power, realmIdx, name } = parsed.value ?? {}
        const merged = mergeScore(await store.getScore(user.userId), {
          towerFloor,
          power,
          realmIdx,
          name: name || user.profile?.name || '',
        })
        await store.setScore(user.userId, merged)
        return { status: 200, body: { ok: true, rank: rankOf(await store.allScores(), PRIMARY_METRIC, user.userId) } }
      }

      // ── 排行榜查询 ──
      if (path === '/api/leaderboard' && method === 'GET') {
        const metric = readQuery(query, 'metric') || 'tower'
        if (!METRICS[metric]) return { status: 400, body: { error: 'invalid_metric' } }
        const limit = clampLimit(readQuery(query, 'limit'))
        return { status: 200, body: { entries: rankEntries(await store.allScores(), metric, limit) } }
      }

      // ── 邮件：拉取邮箱 ──
      // 服务端独立邮箱(不同于玩家存档):运营发的奖励信落在 guixu_mails,玩家侧按需拉取。
      // 只回**当前未过期**的信;已领取的信同样回传(客户端展示「已领取」)。
      if (path === '/api/mail' && method === 'GET') {
        const user = await authUser(headers)
        if (!user) return { status: 401, body: { error: 'unauthorized' } }
        const mails = sanitizeMailbox(await store.getMailbox(user.userId), clock())
        return { status: 200, body: { mails } }
      }

      // ── 邮件：领取(标记) ──
      // ⚠️ 奖励由**客户端**在收到 ok 后发进各 store —— 本接口只做「标记已领取」，
      // 幂等：重复领取回 already=true 且不再改动,客户端据此不再重复发奖。
      if (path === '/api/mail/claim' && method === 'POST') {
        const user = await authUser(headers)
        if (!user) return { status: 401, body: { error: 'unauthorized' } }
        const parsed = parseBody(ctx?.rawBody)
        const bad = bodyError(parsed)
        if (bad) return bad
        const id = String(parsed.value?.id ?? '')
        if (!id) return { status: 400, body: { error: 'invalid_mail_id' } }
        const now = clock()
        const cur = sanitizeMailbox(await store.getMailbox(user.userId), now)
        const r = claimMail(cur, id, now)
        if (!r.ok) return { status: 404, body: { error: 'mail_not_found', message: r.reason } }
        if (!r.already) await store.setMailbox(user.userId, { mails: r.mails })
        return { status: 200, body: { ok: true, already: r.already, mail: r.mail } }
      }

      // ══════════════════════ 社交（好友 / 聊天 / 赠礼）══════════════════════
      //
      // 与邮件的分工：邮件是**运营单向投递**的奖励箱；社交是**玩家之间**的关系与消息。
      // 落库走两张独立表（guixu_friends 主键 user_id / guixu_channels 主键 channel_id），
      // 形状由 src/core/social 的纯模块裁决，本层只做鉴权 + 额度 + 互写两侧关系。
      //
      // 关系是**双向确认**的：甲请求 → 落甲的 outgoing + 乙的 incoming；乙接受 →
      // 两边 friends 各记一条。故「加/接受/拒绝/删」都要写两张行（服务端代写对方那行）。

      // ── 社交：玩家检索（按昵称或账号子串）──
      // 空 q 直接回空表（不做全量倒出）；命中上限 20。全表扫与人规模线性相关，
      // 与 /api/admin/players 同量级；玩家规模再上一档时应改为索引表，见 README。
      if (path === '/api/social/players' && method === 'GET') {
        const user = await authUser(headers)
        if (!user) return { status: 401, body: { error: 'unauthorized' } }
        // 检索词要能命中账号（guest_/tap_ 前缀 + 16 位 hex，约 22 字符），故不套昵称的 16 字上限
        const q = String(readQuery(query, 'q') ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 32).toLowerCase()
        const entries = []
        if (q) {
          const all = playerUsers(await store.allUsers())
          for (const [userId, u] of Object.entries(all)) {
            if (userId === user.userId || isBanned(u)) continue
            const name = displayNameOf(u)
            if (!(userId.toLowerCase().includes(q) || name.toLowerCase().includes(q))) continue
            entries.push({ userId, name })
            if (entries.length >= 20) break
          }
        }
        return { status: 200, body: { entries } }
      }

      // ── 社交：拉取本人好友簿 ──
      if (path === '/api/social/friends' && method === 'GET') {
        const user = await authUser(headers)
        if (!user) return { status: 401, body: { error: 'unauthorized' } }
        const book = sanitizeFriendBook(await store.getFriendBook(user.userId))
        return { status: 200, body: { ok: true, book } }
      }

      // ── 社交：发出好友请求 ──
      if (path === '/api/social/friend/request' && method === 'POST') {
        const user = await authUser(headers)
        if (!user) return { status: 401, body: { error: 'unauthorized' } }
        const parsed = parseBody(ctx?.rawBody)
        const bad = bodyError(parsed)
        if (bad) return bad
        const targetId = String(parsed.value?.userId ?? '')
        const target = await adminPlayer(targetId)
        if (!target || isBanned(target)) return { status: 404, body: { error: 'player_not_found' } }
        const now = clock()
        const cur = sanitizeFriendBook(await store.getFriendBook(user.userId))
        const r = addOutgoing(cur, { userId: targetId, name: displayNameOf(target), since: now }, now)
        if (!r.ok) return { status: 200, body: { ok: false, reason: r.reason, book: cur } }
        await store.setFriendBook(user.userId, r.book)
        // 对方那行：落一条 incoming（对方已加我 / 已是好友 → addIncoming 幂等或不动）
        const theirBook = sanitizeFriendBook(await store.getFriendBook(targetId))
        const inc = addIncoming(theirBook, { userId: user.userId, name: displayNameOf(user), since: now }, now)
        if (inc.ok) await store.setFriendBook(targetId, inc.book)
        return { status: 200, body: { ok: true, book: r.book } }
      }

      // ── 社交：接受好友请求（两边都落成好友）──
      if (path === '/api/social/friend/accept' && method === 'POST') {
        const user = await authUser(headers)
        if (!user) return { status: 401, body: { error: 'unauthorized' } }
        const parsed = parseBody(ctx?.rawBody)
        const bad = bodyError(parsed)
        if (bad) return bad
        const peerId = String(parsed.value?.userId ?? '')
        const now = clock()
        const cur = sanitizeFriendBook(await store.getFriendBook(user.userId))
        const hit = cur.incoming.find((r) => r.userId === peerId)
        if (!hit) return { status: 200, body: { ok: false, reason: '没有这条好友请求', book: cur } }
        const r = acceptIncoming(cur, peerId, hit.name, now)
        if (!r.ok) return { status: 200, body: { ok: false, reason: r.reason, book: cur } }
        await store.setFriendBook(user.userId, r.book)
        // 发起方那行：confirmFriend 把 outgoing 清掉并落成好友（关系才对称）
        const theirBook = sanitizeFriendBook(await store.getFriendBook(peerId))
        const confirmed = confirmFriend(theirBook, { userId: user.userId, name: displayNameOf(user), since: now }, now)
        if (confirmed.ok) await store.setFriendBook(peerId, confirmed.book)
        return { status: 200, body: { ok: true, book: r.book } }
      }

      // ── 社交：拒绝好友请求（摘掉我的 incoming + 对方的 outgoing）──
      if (path === '/api/social/friend/reject' && method === 'POST') {
        const user = await authUser(headers)
        if (!user) return { status: 401, body: { error: 'unauthorized' } }
        const parsed = parseBody(ctx?.rawBody)
        const bad = bodyError(parsed)
        if (bad) return bad
        const peerId = String(parsed.value?.userId ?? '')
        const cur = sanitizeFriendBook(await store.getFriendBook(user.userId))
        const r = rejectIncoming(cur, peerId)
        if (!r.ok) return { status: 200, body: { ok: false, reason: r.reason, book: cur } }
        await store.setFriendBook(user.userId, r.book)
        const theirBook = sanitizeFriendBook(await store.getFriendBook(peerId))
        await store.setFriendBook(peerId, dropOutgoing(theirBook, user.userId))
        return { status: 200, body: { ok: true, book: r.book } }
      }

      // ── 社交：解除好友（两边各自摘掉）──
      if (path === '/api/social/friend/remove' && method === 'POST') {
        const user = await authUser(headers)
        if (!user) return { status: 401, body: { error: 'unauthorized' } }
        const parsed = parseBody(ctx?.rawBody)
        const bad = bodyError(parsed)
        if (bad) return bad
        const peerId = String(parsed.value?.userId ?? '')
        const cur = sanitizeFriendBook(await store.getFriendBook(user.userId))
        const r = removeFriend(cur, peerId)
        if (!r.ok) return { status: 200, body: { ok: false, reason: r.reason, book: cur } }
        await store.setFriendBook(user.userId, r.book)
        const theirBook = sanitizeFriendBook(await store.getFriendBook(peerId))
        const back = removeFriend(theirBook, user.userId)
        if (back.ok) await store.setFriendBook(peerId, back.book)
        return { status: 200, body: { ok: true, book: r.book } }
      }

      // ── 社交：拉取频道消息（world 公开；私聊仅限频道双方）──
      if (path === '/api/social/chat' && method === 'GET') {
        const user = await authUser(headers)
        if (!user) return { status: 401, body: { error: 'unauthorized' } }
        const channel = String(readQuery(query, 'channel') ?? '')
        if (channel !== CHANNEL_WORLD && !isValidDmChannel(channel)) {
          return { status: 400, body: { error: 'invalid_channel' } }
        }
        if (channel !== CHANNEL_WORLD && dmPeer(channel, user.userId) === null) {
          return { status: 403, body: { error: 'forbidden' } }
        }
        const messages = sanitizeChannel(await store.getChannel(channel), clock())
        return { status: 200, body: { channel, messages } }
      }

      // ── 社交：发消息 ──
      // 私聊要求**双方已是好友**（防骚扰）；世界频道按发送者限流（WORLD_COOLDOWN_MS）。
      if (path === '/api/social/chat' && method === 'POST') {
        const user = await authUser(headers)
        if (!user) return { status: 401, body: { error: 'unauthorized' } }
        const parsed = parseBody(ctx?.rawBody)
        const bad = bodyError(parsed)
        if (bad) return bad
        const channel = String(parsed.value?.channel ?? '')
        const text = cleanChatText(parsed.value?.text)
        if (!text) return { status: 400, body: { error: 'empty_message' } }
        const isWorld = channel === CHANNEL_WORLD
        if (!isWorld && !isValidDmChannel(channel)) return { status: 400, body: { error: 'invalid_channel' } }
        if (!isWorld) {
          const peer = dmPeer(channel, user.userId)
          if (!peer) return { status: 403, body: { error: 'forbidden' } }
          const book = sanitizeFriendBook(await store.getFriendBook(user.userId))
          if (!isFriend(book, peer)) return { status: 403, body: { error: 'not_friend' } }
        }
        const now = clock()
        const cur = sanitizeChannel(await store.getChannel(channel), now)
        if (isWorld) {
          const last = cur.find((m) => m.from === user.userId)
          const left = worldCooldownLeft(last ? last.at : null, now)
          if (left > 0) return { status: 200, body: { ok: false, reason: `发言太快，请等 ${Math.ceil(left / 1000)} 秒` } }
        }
        const message = { id: newMessageId(now), from: user.userId, name: displayNameOf(user), text, at: now }
        await store.setChannel(channel, { messages: appendMessage(cur, message, isWorld ? WORLD_KEEP : DM_KEEP) })
        return { status: 200, body: { ok: true, message } }
      }

      // ── 社交：好友赠礼（灵石，经对方邮箱投递）──
      //
      // 走邮件投递而非直接改对方存档：邮件不碰存档行，天然绕开 sync.ts「服务端绝不
      // 自动覆盖玩家档」的铁律，对方登录即可领取。额度（每日上限）落在赠送者的好友簿里。
      // ⚠️ 过渡期灵石仍由客户端扣减（与全局「客户端是产出源头」一致），服务端只做
      // 额度闸 + 投递；等服务端权威化后再把扣减挪到服务端。
      if (path === '/api/social/gift' && method === 'POST') {
        const user = await authUser(headers)
        if (!user) return { status: 401, body: { error: 'unauthorized' } }
        const parsed = parseBody(ctx?.rawBody)
        const bad = bodyError(parsed)
        if (bad) return bad
        const peerId = String(parsed.value?.userId ?? '')
        const amount = Number(parsed.value?.amount)
        if (!Number.isFinite(amount) || amount < GIFT_AMOUNT_MIN) {
          return { status: 400, body: { error: 'invalid_amount' } }
        }
        const n = Math.min(GIFT_AMOUNT_MAX, Math.floor(amount))
        const peer = await adminPlayer(peerId)
        if (!peer || isBanned(peer)) return { status: 404, body: { error: 'player_not_found' } }
        const now = clock()
        const day = dayNumberOf(now)
        const cur = sanitizeFriendBook(await store.getFriendBook(user.userId))
        if (!isFriend(cur, peerId)) return { status: 403, body: { error: 'not_friend' } }
        if (giftQuotaLeft(cur, day) <= 0) return { status: 200, body: { ok: false, reason: '今日赠礼次数已用完', book: cur } }
        const built = newMail({
          title: '好友赠礼',
          body: `道友「${displayNameOf(user)}」赠你灵石 ×${n}，聊表心意。`,
          attachments: [{ type: 'currency', id: 'lingshi', n }],
        }, { now, id: newMailId(now) })
        if (!built.ok) return { status: 400, body: { error: 'invalid_mail', message: built.reason } }
        const theirBox = sanitizeMailbox(await store.getMailbox(peerId), now)
        await store.setMailbox(peerId, { mails: appendMail(theirBox, built.mail, MAILBOX_CAP) })
        const nextBook = recordGift(cur, day)
        await store.setFriendBook(user.userId, nextBook)
        return { status: 200, body: { ok: true, book: nextBook } }
      }

      // ══════════════════════ 世界 BOSS（全服合力讨伐）══════════════════════
      //
      // 与其余 BOSS 的分工：世界 BOSS 血条 / 伤害榜 / 每期次数是**全服账**，
      // 落在 guixu_world(_hits) 两张表。此处只读快照；挑战走 POST /api/act 的
      // 'worldboss.challenge'（同一份服务端权威链路，不另开一条写档通道）。
      // 未登录 / 未开云时客户端本就不发这个请求（入口置灰「需联网 · 多人玩法」）。
      if (path === '/api/worldboss' && method === 'GET') {
        const user = await authUser(headers)
        if (!user) return { status: 401, body: { error: 'unauthorized' } }
        const snap = await worldSnapshot({ store, userId: user.userId, now: clock() })
        return { status: 200, body: { ok: true, view: snap.view } }
      }

      // ── 运营后台：账号登录 ──
      // 换一个管理员会话 token（与玩家 session 同表，但 userId 带 admin: 前缀，
      // 玩家接口认不出它）。用户名不存在与密码错误回同一个 401，防账号枚举。
      if (path === '/api/admin/login' && method === 'POST') {
        await ensureDefaultAdmin()
        const parsed = parseBody(ctx?.rawBody)
        const bad = bodyError(parsed)
        if (bad) return bad
        const fail = { status: 401, body: { error: 'bad_credentials' } }
        const username = normalizeAdminUsername(parsed.value?.username)
        const password = String(parsed.value?.password ?? '')
        if (!username || !password) return fail
        const user = await store.getUser(adminUserId(username))
        if (!user || user.kind !== 'admin') return fail
        if (!(await verifyPassword(password, user.password))) return fail
        const sessionToken = 'adm_' + newSessionToken()
        await store.createSession(sessionToken, user.userId)
        await audit({ via: 'session', username: user.username }, 'admin.login', user.userId, `管理员 ${user.username} 登录`)
        return {
          status: 200,
          body: {
            adminToken: sessionToken,
            username: user.username,
            mustChangePassword: !!user.mustChangePassword,
          },
        }
      }

      // ── 运营后台：改密码 ──
      // 会话登录者只能改自己的，且必须验旧密码；ADMIN_TOKEN 救援通道可指定 username 直接重置
      // （免旧密码 —— 这正是「忘密码」时唯一的出路）。
      if (path === '/api/admin/password' && method === 'POST') {
        const auth = await requireAdmin(headers, { allowMustChange: true })
        if (auth.denied) return auth.denied
        const parsed = parseBody(ctx?.rawBody)
        const bad = bodyError(parsed)
        if (bad) return bad
        const body = parsed.value ?? {}
        const newPassword = String(body.newPassword ?? '')
        const weak = validateAdminPassword(newPassword)
        if (weak) return { status: 400, body: { error: 'weak_password', message: weak } }
        const username =
          auth.via === 'session' ? auth.username : normalizeAdminUsername(body.username ?? DEFAULT_ADMIN_USERNAME)
        if (!username) return { status: 400, body: { error: 'invalid_username' } }
        const user = await store.getUser(adminUserId(username))
        if (!user || user.kind !== 'admin') return { status: 404, body: { error: 'admin_not_found' } }
        if (auth.via === 'session' && !(await verifyPassword(String(body.oldPassword ?? ''), user.password))) {
          return { status: 401, body: { error: 'bad_old_password' } }
        }
        await store.upsertUser({
          ...user,
          password: await hashPassword(newPassword),
          mustChangePassword: false,
          passwordUpdatedAt: clock(),
        })
        await audit(auth, 'admin.password', user.userId, `管理员 ${username} 修改密码`)
        return { status: 200, body: { ok: true, username, mustChangePassword: false } }
      }

      // ── 运营后台：总览统计 ──
      // 注册数 / guest-tap 拆分 / 今日与近 7 日新增 / DAU-WAU-MAU / 有存档人数 / 留存 / 日趋势。
      // 口径全在北京日上，与游戏内签到同一套「日」（见 admin.mjs）。
      if (path === '/api/admin/stats' && method === 'GET') {
        const auth = await requireAdmin(headers)
        if (auth.denied) return auth.denied
        const [users, saveCount] = await Promise.all([store.allUsers(), store.countSaves()])
        // 管理员账号与玩家共用 users 表，统计前先滤掉，免得把自己算进注册数。
        return { status: 200, body: computeStats({ users: playerUsers(users), saveCount, now: clock() }) }
      }

      // ── 运营后台：最近注册 ──
      if (path === '/api/admin/users' && method === 'GET') {
        const auth = await requireAdmin(headers)
        if (auth.denied) return auth.denied
        const limit = clampLimit(readQuery(query, 'limit'))
        const [allUsers, active] = await Promise.all([store.allUsers(), store.allActive()])
        const users = playerUsers(allUsers)
        return { status: 200, body: { total: Object.keys(users).length, entries: recentUsers(users, active, limit) } }
      }

      // ── 运营后台：玩家检索 ──
      // 空 q 等价于「最近注册」；q 命中 userId（不分大小写子串）或昵称。
      // 另可按 kind（guest/tap）/封禁态（1/0）过滤，并按 created/active/name 排序。
      // 列表页不做分页（上限 200）；要全量走 /api/admin/export/players.csv。
      if (path === '/api/admin/players' && method === 'GET') {
        const auth = await requireAdmin(headers)
        if (auth.denied) return auth.denied
        const q = readQuery(query, 'q') ?? ''
        const limit = clampLimit(readQuery(query, 'limit'))
        const kind = readQuery(query, 'kind') ?? ''
        const banned = readQuery(query, 'banned') ?? ''
        const sort = readQuery(query, 'sort') ?? 'created'
        const [allUsers, active] = await Promise.all([store.allUsers(), store.allActive()])
        const users = playerUsers(allUsers)
        return {
          status: 200,
          body: { total: Object.keys(users).length, q, entries: searchUsers(users, active, { q, limit, kind, banned, sort }) },
        }
      }

      // ── 运营后台：玩家列表导出（CSV）──
      // 与列表页同一套筛选口径，但上限放到 200（与 searchUsers 内部上限一致）。
      // 路由层统一回 JSON，故 CSV 文本放在 body.text 里，由后台转 Blob 触发下载。
      if (path === '/api/admin/export/players.csv' && method === 'GET') {
        const auth = await requireAdmin(headers)
        if (auth.denied) return auth.denied
        const [allUsers, active] = await Promise.all([store.allUsers(), store.allActive()])
        const rows = searchUsers(playerUsers(allUsers), active, {
          q: readQuery(query, 'q') ?? '',
          limit: 200,
          kind: readQuery(query, 'kind') ?? '',
          banned: readQuery(query, 'banned') ?? '',
          sort: readQuery(query, 'sort') ?? 'created',
        })
        return { status: 200, body: { filename: 'players.csv', count: rows.length, text: toCsv(rows, PLAYER_CSV_COLUMNS) } }
      }

      // ── 运营后台：玩家改档 / 发奖（单人）──
      // 白名单 ops → 覆盖云存档并把 savedAt 推到当下：玩家端下次同步会看到「云端更新，是否载入」。
      // 服务端绝不自动覆盖玩家本地档（sync.ts 的冲突铁律），这里只改云端那一份。
      if (path.startsWith('/api/admin/player/') && path.endsWith('/ops') && method === 'POST') {
        const auth = await requireAdmin(headers)
        if (auth.denied) return auth.denied
        const userId = decodePathId(path.slice('/api/admin/player/'.length, -'/ops'.length))
        const user = await adminPlayer(userId)
        if (!user) return { status: 404, body: { error: 'player_not_found' } }
        const parsed = parseBody(ctx?.rawBody)
        const bad = bodyError(parsed)
        if (bad) return bad
        const save = await store.getSave(userId)
        // 「改云存档」方案的固有边界：没上传过档的玩家无从投递。
        if (!save?.bundle) return { status: 400, body: { error: 'no_save', message: '该玩家还没有云存档，无法改档' } }
        const r = applyOps(save.bundle, parsed.value ?? {}, clock())
        if (!r.ok) return { status: 400, body: { error: 'invalid_ops', message: r.reason } }
        // 版本号推到**当下**（服务端时钟）：玩家端下次同步才会看到「云端更新，是否载入」。
        // 不能沿用 r.bundle.savedAt —— 那可能是玩家很久前写进 bundle 的客户端时刻，反而更旧。
        const stamp = clock()
        await store.setSave(userId, { bundle: r.bundle, savedAt: stamp })
        await audit(auth, 'player.ops', userId, `改档：${r.applied.join('、')}`)
        return {
          status: 200,
          body: { ok: true, applied: r.applied, savedAt: stamp, save: saveSummary(r.bundle) },
        }
      }

      // ── 运营后台：封禁 / 解封 ──
      // 只落一个标记：authUser 每次请求都查账号，被封即拒（旧 token 形同废纸，无需逐个清）。
      if (path.startsWith('/api/admin/player/') && path.endsWith('/ban') && method === 'POST') {
        const auth = await requireAdmin(headers)
        if (auth.denied) return auth.denied
        const userId = decodePathId(path.slice('/api/admin/player/'.length, -'/ban'.length))
        const user = await adminPlayer(userId)
        if (!user) return { status: 404, body: { error: 'player_not_found' } }
        const parsed = parseBody(ctx?.rawBody)
        const bad = bodyError(parsed)
        if (bad) return bad
        const banned = parsed.value?.banned === true
        const next = setBan(user, { banned, reason: parsed.value?.reason, now: clock() })
        await store.upsertUser(next)
        await audit(auth, 'player.ban', userId, banned ? `封禁：${next.bannedReason}` : '解封')
        return { status: 200, body: { ok: true, banned, player: playerEntry(next) } }
      }

      // ── 运营后台：玩家详情（账号资料 + 云存档摘要）──
      // 带 `?rich=1` 时额外回富化摘要（23 片全解析 + 体量/结构/跨片计数，供详情页 JSON 树查看）。
      if (path.startsWith('/api/admin/player/') && method === 'GET') {
        const auth = await requireAdmin(headers)
        if (auth.denied) return auth.denied
        const userId = decodePathId(path.slice('/api/admin/player/'.length))
        const user = await adminPlayer(userId)
        if (!user) return { status: 404, body: { error: 'player_not_found' } }
        const [active, save] = await Promise.all([store.allActive(), store.getSave(userId)])
        const rich = readQuery(query, 'rich')
        return {
          status: 200,
          body: {
            player: playerEntry(user, active),
            hasSave: !!save,
            save: save ? saveSummary(save.bundle) : null,
            rich: save && rich ? richSaveSummary(save.bundle) : null,
          },
        }
      }

      // ── 运营后台：全服发奖 ──
      // ⚠️ 唯一会遍历整张 saves 表的接口（云库上开销随玩家规模线性增长，见 cloudStore.allSaves）。
      // 与单人改档同一条路：只改云端档并把 savedAt 推到当下，由玩家确认载入。
      if (path === '/api/admin/grant-all' && method === 'POST') {
        const auth = await requireAdmin(headers)
        if (auth.denied) return auth.denied
        const parsed = parseBody(ctx?.rawBody)
        const bad = bodyError(parsed)
        if (bad) return bad
        // 兼容两种体形：{ ops: {...} } 或直接 {...}
        const ops = parsed.value?.ops ?? parsed.value ?? {}
        const now = clock()
        const saves = await store.allSaves()
        let granted = 0
        let skipped = 0
        for (const [userId, save] of Object.entries(saves)) {
          if (isAdminId(userId)) continue
          const r = applyOps(save?.bundle, ops, now)
          if (!r.ok) {
            skipped += 1
            continue
          }
          // 版本号用服务端时钟（不沿用 bundle.savedAt —— 那可能是玩家很久前的客户端时刻）
          await store.setSave(userId, { bundle: r.bundle, savedAt: now })
          granted += 1
        }
        await audit(auth, 'grant.all', 'all', `全服发奖：${JSON.stringify(ops).slice(0, 120)}`)
        return { status: 200, body: { ok: true, granted, skipped } }
      }

      // ── 运营后台：发邮件（全服 / 单人）──
      //
      // 与「全服发奖」的分工：发奖走**改云存档**(要求玩家有档，且要玩家确认载入)；
      // 发邮件走**独立邮箱**(不需要玩家有档，登录即可拉取，奖励由玩家手动领取)。
      // 故发放补偿/奖励优先用邮件 —— 它不碰玩家存档，也就不会引起存档冲突弹窗。
      //
      // body: { all?: true, userId?: string, title, body, attachments?, expiresAt? }
      if (path === '/api/admin/mail' && method === 'POST') {
        const auth = await requireAdmin(headers)
        if (auth.denied) return auth.denied
        const parsed = parseBody(ctx?.rawBody)
        const bad = bodyError(parsed)
        if (bad) return bad
        const payload = parsed.value ?? {}
        const now = clock()
        const built = newMail(payload, { now, id: newMailId(now) })
        if (!built.ok) return { status: 400, body: { error: 'invalid_mail', message: built.reason } }

        // 全服：逐人投递。玩家规模再上一档时应改为「广播表 + 客户端领取」，见 README。
        if (payload.all === true) {
          const users = playerUsers(await store.allUsers())
          let sent = 0
          for (const userId of Object.keys(users)) {
            const cur = sanitizeMailbox(await store.getMailbox(userId), now)
            await store.setMailbox(userId, { mails: appendMail(cur, cloneMail(built.mail), MAILBOX_CAP) })
            sent += 1
          }
          await audit(auth, 'mail.send', 'all', `全服邮件：${built.mail.title}`)
          return { status: 200, body: { ok: true, sent } }
        }

        // 单人
        const userId = typeof payload.userId === 'string' ? payload.userId : ''
        const user = await adminPlayer(userId)
        if (!user) return { status: 404, body: { error: 'player_not_found' } }
        const cur = sanitizeMailbox(await store.getMailbox(userId), now)
        await store.setMailbox(userId, { mails: appendMail(cur, cloneMail(built.mail), MAILBOX_CAP) })
        await audit(auth, 'mail.send', userId, `单人邮件：${built.mail.title}`)
        return { status: 200, body: { ok: true, sent: 1 } }
      }

      // ── 运营后台：数值配置（读）──
      if (path === '/api/admin/config' && method === 'GET') {
        const auth = await requireAdmin(headers)
        if (auth.denied) return auth.denied
        const row = await store.getUser(ADMIN_CONFIG_ID)
        return { status: 200, body: { entries: configView(await readRuntimeConfig()), flags: flagView(row?.flags) } }
      }

      // ── 运营后台：数值配置（写）──
      // **整表替换**：只收白名单 key（值按 spec 夹取）；未给的 key 回落到默认值。
      // flags 可选：给了就整表替换（白名单 + 布尔）；不给则保留旧值（只洗一遍）。
      // 存进 users 表的保留行（ADMIN_CONFIG_ID），公开口 GET /api/config 只回被覆盖的 key。
      if (path === '/api/admin/config' && method === 'POST') {
        const auth = await requireAdmin(headers)
        if (auth.denied) return auth.denied
        const parsed = parseBody(ctx?.rawBody)
        const bad = bodyError(parsed)
        if (bad) return bad
        const { config, rejected } = normalizeConfigMap(parsed.value?.config)
        if (rejected.length) {
          return { status: 400, body: { error: 'invalid_config', message: `未识别的配置项：${rejected.join('、')}` } }
        }
        const existing = await store.getUser(ADMIN_CONFIG_ID)
        const next = { ...(existing ?? {}), userId: ADMIN_CONFIG_ID, config, updatedAt: clock() }
        const flagInput = parsed.value?.flags
        if (flagInput !== undefined) {
          const fr = normalizeFlagMap(flagInput)
          if (fr.rejected.length) {
            return { status: 400, body: { error: 'invalid_flags', message: `未识别的开关项：${fr.rejected.join('、')}` } }
          }
          next.flags = fr.flags
        } else {
          next.flags = sanitizeStoredFlags(existing?.flags)
        }
        await store.upsertUser(next)
        await audit(auth, 'config.write', 'config', `数值配置：${Object.keys(config).join('、') || '清空'}；开关：${Object.keys(next.flags).join('、') || '清空'}`)
        return { status: 200, body: { ok: true, entries: configView(config), flags: flagView(next.flags) } }
      }

      // ── 运营后台：版本闸配置（读）──
      if (path === '/api/admin/release' && method === 'GET') {
        const auth = await requireAdmin(headers)
        if (auth.denied) return auth.denied
        return { status: 200, body: { release: await readRelease() } }
      }

      // ── 运营后台：版本闸配置（写）──
      // 非法版本号 / 非 http(s) 下载地址一律 400，不做静默回落；
      // 存在与数值配置同一保留行（ADMIN_CONFIG_ID）的 release 字段，立即对全服生效。
      if (path === '/api/admin/release' && method === 'POST') {
        const auth = await requireAdmin(headers)
        if (auth.denied) return auth.denied
        const parsed = parseBody(ctx?.rawBody)
        const bad = bodyError(parsed)
        if (bad) return bad
        const checked = validateRelease(parsed.value?.release)
        if (checked.error) {
          return { status: 400, body: { error: 'invalid_release', message: checked.error } }
        }
        const existing = await store.getUser(ADMIN_CONFIG_ID)
        await store.upsertUser({
          ...(existing ?? {}),
          userId: ADMIN_CONFIG_ID,
          release: checked.release,
          updatedAt: clock(),
        })
        await audit(auth, 'release.write', 'release', `版本闸：最低 ${checked.release.minClientVersion} / 最新 ${checked.release.latestClientVersion}`)
        return { status: 200, body: { ok: true, release: checked.release } }
      }

      // ── 运营后台：新玩家补偿模版（读）──
      if (path === '/api/admin/mail-template' && method === 'GET') {
        const auth = await requireAdmin(headers)
        if (auth.denied) return auth.denied
        return { status: 200, body: await readMailTemplate() }
      }

      // ── 运营后台：新玩家补偿模版（写）──
      // **整份替换**：标题 / 正文 / 附件走与后台发信同一套校验（normalizeMailTemplate）。
      // 存进 users 表的保留行（ADMIN_MAIL_TEMPLATE_ID）；此后每个新注册玩家按新模版自动投递。
      if (path === '/api/admin/mail-template' && method === 'POST') {
        const auth = await requireAdmin(headers)
        if (auth.denied) return auth.denied
        const parsed = parseBody(ctx?.rawBody)
        const bad = bodyError(parsed)
        if (bad) return bad
        const r = normalizeMailTemplate(parsed.value?.template ?? parsed.value)
        if (!r.ok) return { status: 400, body: { error: 'invalid_mail_template', message: r.reason } }
        const existing = await store.getUser(ADMIN_MAIL_TEMPLATE_ID)
        await store.upsertUser({ ...(existing ?? {}), userId: ADMIN_MAIL_TEMPLATE_ID, template: r.template, updatedAt: clock() })
        await audit(auth, 'mail_template.write', 'mail_template', `新玩家补偿模版：${r.template.title}`)
        return { status: 200, body: { ok: true, template: r.template, isDefault: false } }
      }

      // ══════════════════════ 后台：管理员账号 ══════════════════════
      //
      // 管理员与玩家共用 guixu_users（admin: 前缀划线），故增删就是普通账号行的增删。
      // 删自己一律拒（否则会把自己锁在门外）；删一个不存在的不算 404 —— 目标状态已达成。

      // ── 管理员列表 ──
      if (path === '/api/admin/admins' && method === 'GET') {
        const auth = await requireAdmin(headers)
        if (auth.denied) return auth.denied
        return { status: 200, body: { entries: listAdmins(await store.allUsers()) } }
      }

      // ── 新增管理员 ──
      if (path === '/api/admin/admins' && method === 'POST') {
        const auth = await requireAdmin(headers)
        if (auth.denied) return auth.denied
        const parsed = parseBody(ctx?.rawBody)
        const bad = bodyError(parsed)
        if (bad) return bad
        const username = normalizeAdminUsername(parsed.value?.username)
        if (!username) return { status: 400, body: { error: 'invalid_username' } }
        const password = String(parsed.value?.password ?? '')
        const weak = validateAdminPassword(password)
        if (weak) return { status: 400, body: { error: 'weak_password', message: weak } }
        const userId = adminUserId(username)
        if (await store.getUser(userId)) return { status: 409, body: { error: 'admin_exists' } }
        await store.upsertUser(await buildAdminRecord(username, password, { now: clock() }))
        await audit(auth, 'admin.create', userId, `新增管理员 ${username}`)
        return { status: 200, body: { ok: true, username } }
      }

      // ── 删除管理员 ──
      if (path === '/api/admin/admins/delete' && method === 'POST') {
        const auth = await requireAdmin(headers)
        if (auth.denied) return auth.denied
        const parsed = parseBody(ctx?.rawBody)
        const bad = bodyError(parsed)
        if (bad) return bad
        const username = normalizeAdminUsername(parsed.value?.username)
        if (!username) return { status: 400, body: { error: 'invalid_username' } }
        if (auth.via === 'session' && auth.username === username) {
          return { status: 400, body: { error: 'cannot_delete_self', message: '不能删除当前登录的管理员' } }
        }
        const userId = adminUserId(username)
        const user = await store.getUser(userId)
        if (!user || user.kind !== 'admin') return { status: 404, body: { error: 'admin_not_found' } }
        await store.deleteUser(userId)
        await audit(auth, 'admin.delete', userId, `删除管理员 ${username}`)
        return { status: 200, body: { ok: true } }
      }

      // ══════════════════════ 后台：排行榜 ══════════════════════

      // ── 三榜总览（塔 / 战力 / 境界）──
      if (path === '/api/admin/leaderboard' && method === 'GET') {
        const auth = await requireAdmin(headers)
        if (auth.denied) return auth.denied
        const limit = clampLimit(readQuery(query, 'limit'))
        return { status: 200, body: leaderboardView(await store.allScores(), rankEntries, METRICS, limit) }
      }

      // ── 清零某玩家成绩（三榜全归 0，保留昵称）──
      if (path === '/api/admin/leaderboard/reset' && method === 'POST') {
        const auth = await requireAdmin(headers)
        if (auth.denied) return auth.denied
        const parsed = parseBody(ctx?.rawBody)
        const bad = bodyError(parsed)
        if (bad) return bad
        const userId = String(parsed.value?.userId ?? '')
        const user = await adminPlayer(userId)
        if (!user) return { status: 404, body: { error: 'player_not_found' } }
        const cur = await store.getScore(userId)
        await store.setScore(userId, { ...emptyScore(), name: cur?.name ?? displayNameOf(user) })
        await audit(auth, 'leaderboard.reset', userId, `清零排行榜成绩 ${displayNameOf(user)}`)
        return { status: 200, body: { ok: true } }
      }

      // ══════════════════════ 后台：世界 BOSS ══════════════════════

      // ── 全服血条 + 本期伤害榜 ──
      if (path === '/api/admin/worldboss' && method === 'GET') {
        const auth = await requireAdmin(headers)
        if (auth.denied) return auth.denied
        return { status: 200, body: worldAdminView(await worldSnapshot({ store, userId: '', now: clock() })) }
      }

      // ── 重开本期（清击败标记 + 清零本期伤害行）──
      if (path === '/api/admin/worldboss/reopen' && method === 'POST') {
        const auth = await requireAdmin(headers)
        if (auth.denied) return auth.denied
        const now = clock()
        const cycleId = worldCycleId(now)
        const row = await store.getWorldRow(WORLD_ROW_KEY)
        await store.setWorldRow(WORLD_ROW_KEY, reopenWorldRow(row, cycleId, now))
        const hits = await store.listWorldHits(cycleId)
        for (const h of hits) {
          if (!h || !h.userId) continue
          await store.setWorldHit(`${cycleId}:${h.userId}`, {
            userId: h.userId, name: String(h.name ?? ''), damage: 0, attempts: 0, lastAt: 0,
          })
        }
        await audit(auth, 'worldboss.reopen', cycleId, `重开本期世界BOSS，清零 ${hits.length} 条伤害`)
        return { status: 200, body: { ok: true, cycleId, cleared: hits.length } }
      }

      // ══════════════════════ 后台：邮件巡查 ══════════════════════

      // ── 查看某玩家邮箱 ──
      if (path === '/api/admin/mail' && method === 'GET') {
        const auth = await requireAdmin(headers)
        if (auth.denied) return auth.denied
        const userId = String(readQuery(query, 'userId') ?? '')
        const user = await adminPlayer(userId)
        if (!user) return { status: 404, body: { error: 'player_not_found' } }
        const entries = mailboxEntries(await store.getMailbox(userId)).map(mailEntry)
        return { status: 200, body: { userId, name: displayNameOf(user), entries } }
      }

      // ── 撤回（删除）一封邮件 ──
      if (path === '/api/admin/mail/revoke' && method === 'POST') {
        const auth = await requireAdmin(headers)
        if (auth.denied) return auth.denied
        const parsed = parseBody(ctx?.rawBody)
        const bad = bodyError(parsed)
        if (bad) return bad
        const userId = String(parsed.value?.userId ?? '')
        const mailId = String(parsed.value?.mailId ?? '')
        const user = await adminPlayer(userId)
        if (!user) return { status: 404, body: { error: 'player_not_found' } }
        const now = clock()
        // sanitizeMailbox 回的是数组（MailItem[]），revokeMail 收邮箱对象 —— 这里包一层。
        const mails = sanitizeMailbox(await store.getMailbox(userId), now)
        const r = revokeMail({ mails }, mailId)
        if (!r.ok) return { status: 404, body: { error: 'mail_not_found' } }
        await store.setMailbox(userId, { mails: r.mails })
        await audit(auth, 'mail.revoke', userId, `撤回邮件 ${mailId}`)
        return { status: 200, body: { ok: true, removed: r.removed } }
      }

      // ══════════════════════ 后台：社交巡查 ══════════════════════

      // ── 查看某玩家好友簿 ──
      if (path === '/api/admin/social/friends' && method === 'GET') {
        const auth = await requireAdmin(headers)
        if (auth.denied) return auth.denied
        const userId = String(readQuery(query, 'userId') ?? '')
        const user = await adminPlayer(userId)
        if (!user) return { status: 404, body: { error: 'player_not_found' } }
        const book = sanitizeFriendBook(await store.getFriendBook(userId))
        return { status: 200, body: { userId, name: displayNameOf(user), book: friendBookView(book) } }
      }

      // ── 查看频道消息（world 公开 / dm:甲|乙 私聊）──
      if (path === '/api/admin/social/chat' && method === 'GET') {
        const auth = await requireAdmin(headers)
        if (auth.denied) return auth.denied
        const channel = String(readQuery(query, 'channel') ?? CHANNEL_WORLD)
        if (channel !== CHANNEL_WORLD && !isValidDmChannel(channel)) {
          return { status: 400, body: { error: 'invalid_channel' } }
        }
        const messages = sanitizeChannel(await store.getChannel(channel), clock())
        return { status: 200, body: { channel, messages } }
      }

      // ── 删除一条违规消息 ──
      if (path === '/api/admin/social/chat/delete' && method === 'POST') {
        const auth = await requireAdmin(headers)
        if (auth.denied) return auth.denied
        const parsed = parseBody(ctx?.rawBody)
        const bad = bodyError(parsed)
        if (bad) return bad
        const channel = String(parsed.value?.channel ?? '')
        const messageId = String(parsed.value?.messageId ?? '')
        if (channel !== CHANNEL_WORLD && !isValidDmChannel(channel)) {
          return { status: 400, body: { error: 'invalid_channel' } }
        }
        const now = clock()
        const cur = sanitizeChannel(await store.getChannel(channel), now)
        const r = removeChannelMessage(cur, messageId)
        if (!r.ok) return { status: 404, body: { error: 'message_not_found' } }
        await store.setChannel(channel, { messages: r.messages })
        await audit(auth, 'chat.delete', channel, `删除消息 ${messageId}`)
        return { status: 200, body: { ok: true, removed: r.removed } }
      }

      // ══════════════════════ 后台：审计日志 ══════════════════════

      // ── 审计查询（按 action / actor 过滤）──
      if (path === '/api/admin/audit' && method === 'GET') {
        const auth = await requireAdmin(headers)
        if (auth.denied) return auth.denied
        const limit = Math.max(1, Math.min(AUDIT_CAP, Number(readQuery(query, 'limit')) || 100))
        const raw = await store.getUser(ADMIN_AUDIT_ID)
        return {
          status: 200,
          body: queryAudit(raw, {
            action: readQuery(query, 'action') ?? '',
            actor: readQuery(query, 'actor') ?? '',
            limit,
          }),
        }
      }

      return { status: 404, body: { error: 'not_found' } }
    } catch (err) {
      return { status: 500, body: { error: 'internal', message: String(err?.message ?? err) } }
    }
  }
}
