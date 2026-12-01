// 运营后台的纯逻辑：管理员口令校验 + 注册/活跃/留存统计。
//
// 为什么单独一个纯模块：
//   · api.mjs 是「与运行时无关的路由层」，业务判定应当可被单测直接钉住 ——
//     统计口径（哪天算「今日新增」、留存的分母是谁）最容易悄悄算错，
//     所以把它们做成**只吃快照、只回结论**的纯函数，见 admin.test.mjs。
//   · 「日」的口径与游戏内**同一份**：复用 src/core/daily 的 dayNumberOf（北京时间），
//     不在这里另造一套时区 —— 否则后台看到的「今日」与玩家领签到的「今日」会差一天。
//
// 统计口径（全部以北京日为准）：
//   · 注册数      = guixu_users 全量；按 kind 拆 guest / tap；新增按 createdAt 落日。
//   · 活跃 DAU/WAU/MAU = 账号逐日活跃记录（user.activeDays）里，今天 / 近 7 日 / 近 30 日内
//                       至少活跃过一天的人数（登录与结算各记一笔，见 auth.mjs / api.mjs）。
//                       为什么不用 guixu_active 的「最后活跃时刻」：它只回答「最后回来过是什么
//                       时候」，答不了「某天来了没有」；且下面趋势本就按逐日记录统计，同一份
//                       回执里 DAU 与趋势末点必须自洽（否则今天登录的人会在趋势里算活跃、
//                       却在 DAU 里消失）。登录即算活跃，也才符合「今天来玩过」的直觉。
//   · 真在玩      = guixu_saves 的行数（有云存档 = 真进过游戏、跑过落盘）。
//   · 留存        = 注册日为 D 的人里，第 D+1 / D+7 天**当天**活跃过的比例。
//                   「最后活跃时刻」只能算出「后来回来过没有」，会把注册三个月后回来玩一天
//                   的人也算成次日留存 —— 数字虚高且不随时间衰减，没有监控价值。故同样以
//                   逐日活跃记录（user.activeDays）为准。
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { dayNumberOf } from '@/core/daily'

const scryptAsync = promisify(scrypt)

/** 每人保留多少个活跃日（够算 D7 留存与近两周趋势即可；避免用户行无限膨胀）。 */
export const ACTIVE_DAYS_KEEP = 120

/** 趋势图默认天数。 */
export const DEFAULT_SERIES_DAYS = 14

/**
 * 把一天并进活跃日集合：去重、升序、只留最近 ACTIVE_DAYS_KEEP 天。
 * 纯函数，返回新数组（不改入参）—— store 与统计两处共用同一口径。
 */
export function addActiveDay(days, day) {
  const set = new Set()
  for (const d of Array.isArray(days) ? days : []) {
    if (Number.isFinite(d)) set.add(Math.trunc(d))
  }
  if (Number.isFinite(day)) set.add(Math.trunc(day))
  const sorted = [...set].sort((a, b) => a - b)
  return sorted.slice(-ACTIVE_DAYS_KEEP)
}

/**
 * 管理员口令比对：定长时用 timingSafeEqual，避免按字符比较泄漏前缀。
 * 未配置口令（expected 为空）一律不通过。
 */
export function adminTokenMatches(provided, expected) {
  if (!expected) return false
  const a = Buffer.from(String(provided ?? ''), 'utf8')
  const b = Buffer.from(String(expected), 'utf8')
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}

// ───────────────────────── 管理员账号 ─────────────────────────
//
// 管理员与玩家是两套身份，因此账号直接落在同一张 guixu_users 里，
// 用 userId 前缀 `admin:` 划开：
//   · 不动表结构 —— 省掉一次线上 migration；
//   · 玩家侧一律认不出（api.mjs 的 authUser 挡掉 admin: 前缀）；
//   · 统计侧一律不计入（api.mjs 用 playerUsers 先滤掉）。

/** 管理员 userId 前缀。同时也是「这条 userId 属于管理员」的判据。 */
export const ADMIN_PREFIX = 'admin:'

/** 预置默认账号：开箱即可登录，但首次登录强制改密。 */
export const DEFAULT_ADMIN_USERNAME = 'admin'
export const DEFAULT_ADMIN_PASSWORD = '123456'

/**
 * 运行时数值配置的存放位置：`guixu_users` 里一条**保留行**。
 *
 * 为什么塞进 users 表而不是新建一张 config 表：
 *   · 与管理员账号同一套「不动表结构」的做法 —— 免 migration、免在控制台补建表；
 *   · id 里带一个空格，而 normalizeAdminUsername 明确禁掉空白，
 *     所以**任何合法管理员用户名都构造不出这个 id**，不可能被冒充或覆盖；
 *   · 前缀是 `admin:`，playerUsers() 会把它滤掉，统计与玩家列表都看不见它。
 */
export const ADMIN_CONFIG_ID = 'admin: __runtime_config__'

/**
 * 新玩家补偿**模版**的存放位置：同为 `guixu_users` 里一条保留行（手法与 ADMIN_CONFIG_ID 一致）。
 * 玩家注册时服务端按它自动投递一封到其邮箱；后台可编辑保存。见 mailTemplate.mjs。
 */
export const ADMIN_MAIL_TEMPLATE_ID = 'admin: __mail_template__'

/** 改密长度下限。 */
export const MIN_PASSWORD_LENGTH = 6

/** scrypt 派生长度（字节）。 */
const SCRYPT_KEYLEN = 32

export function adminUserId(username) {
  return ADMIN_PREFIX + String(username)
}

export function isAdminId(userId) {
  return typeof userId === 'string' && userId.startsWith(ADMIN_PREFIX)
}

export function isAdminUser(user) {
  return user?.kind === 'admin' || isAdminId(user?.userId)
}

/**
 * 只留玩家账号 —— 后台的「注册数 / 新增 / 活跃 / 留存」都不该把运营自己算进去。
 * 在 api.mjs 的路由边界调用一次，computeStats 与 recentUsers 拿到的就是干净快照。
 */
export function playerUsers(users = {}) {
  const out = {}
  for (const [id, user] of Object.entries(users)) {
    if (!isAdminId(id) && !isAdminUser(user)) out[id] = user
  }
  return out
}

/**
 * 规整管理员用户名：去首尾空白；空、超长、含冒号或内部空白一律不合法
 * —— 冒号会与 userId 前缀撞车，故直接禁掉而不是转义。
 */
export function normalizeAdminUsername(raw) {
  const name = String(raw ?? '').trim()
  if (!name || name.length > 32) return null
  if (/[\s:]/.test(name)) return null
  return name
}

/** 密码策略检查：通过返回 null，否则返回给人看的原因。 */
export function validateAdminPassword(raw) {
  const password = String(raw ?? '')
  if (password.length < MIN_PASSWORD_LENGTH) return `密码至少 ${MIN_PASSWORD_LENGTH} 位`
  if (password.length > 128) return '密码过长（最多 128 位）'
  return null
}

/** 口令散列：每个账号独立随机盐 + scrypt 派生。库里绝不出现明文。 */
export async function hashPassword(password, salt = randomBytes(16).toString('hex')) {
  const derived = await scryptAsync(String(password), salt, SCRYPT_KEYLEN)
  return { salt, hash: derived.toString('hex') }
}

export async function verifyPassword(password, record) {
  const salt = record?.salt
  const hash = record?.hash
  if (typeof salt !== 'string' || typeof hash !== 'string') return false
  const expected = Buffer.from(hash, 'hex')
  if (expected.length !== SCRYPT_KEYLEN) return false
  const derived = await scryptAsync(String(password), salt, SCRYPT_KEYLEN)
  return timingSafeEqual(derived, expected)
}

/**
 * 造一条管理员账号记录。
 * mustChangePassword 为真时，除改密接口外的后台接口一律拒绝
 * —— 「预置默认密码」要真安全，强制改密必须落在服务端，不能只靠页面弹窗。
 */
export async function buildAdminRecord(username, password, { mustChangePassword = false, now = Date.now() } = {}) {
  return {
    userId: adminUserId(username),
    kind: 'admin',
    username,
    profile: { name: username },
    createdAt: now,
    password: await hashPassword(password),
    mustChangePassword,
    passwordUpdatedAt: now,
  }
}

/**
 * 汇总运营指标。纯函数：入参是数据快照，出参是可直接序列化的结论。
 *
 * @param {{ users?: Record<string, object>, saveCount?: number,
 *           now: number, seriesDays?: number }} input
 *   users     userId → 账号对象（含 kind / createdAt / activeDays）
 *   saveCount guixu_saves 行数
 */
export function computeStats({ users = {}, saveCount = 0, now, seriesDays = DEFAULT_SERIES_DAYS }) {
  const today = dayNumberOf(now)
  const list = Object.values(users)

  const byKind = { guest: 0, tap: 0 }
  let newToday = 0
  let newLast7d = 0
  /** userId → 注册日（缺 createdAt 的不计入新增与留存，避免把 0 当成 1970 年那天） */
  const createdDay = new Map()

  for (const u of list) {
    byKind[u?.kind === 'tap' ? 'tap' : 'guest'] += 1
    const at = u?.createdAt
    if (!Number.isFinite(at)) continue
    const d = dayNumberOf(at)
    createdDay.set(u.userId, d)
    if (d === today) newToday += 1
    if (today - d < 7) newLast7d += 1
  }

  // 活跃：以逐日活跃记录为准（登录与结算各记一笔），近 7 / 30 日窗口含今日。
  const activeDaysOf = (u) => (Array.isArray(u?.activeDays) ? u.activeDays : null)
  let dau = 0
  let wau = 0
  let mau = 0
  for (const u of list) {
    const days = activeDaysOf(u)
    if (!days) continue
    let todayActive = false
    let weekActive = false
    let monthActive = false
    for (const d of days) {
      if (!Number.isFinite(d)) continue
      const age = today - d
      if (age === 0) todayActive = true
      if (age >= 0 && age < 7) weekActive = true
      if (age >= 0 && age < 30) monthActive = true
    }
    if (todayActive) dau += 1
    if (weekActive) wau += 1
    if (monthActive) mau += 1
  }

  /**
   * N 日留存：注册日为 D，且 D+offset 那天**当天**有活跃记录。
   * 观察期未满（today - D < offset）的人不进分母 —— 否则刚注册的人会把留存拉成 0。
   */
  function retention(offset) {
    let cohort = 0
    let kept = 0
    for (const u of list) {
      const d = createdDay.get(u?.userId)
      if (d === undefined) continue
      if (today - d < offset) continue
      cohort += 1
      const days = Array.isArray(u.activeDays) ? u.activeDays : []
      if (days.includes(d + offset)) kept += 1
    }
    return { cohort, kept, rate: cohort > 0 ? kept / cohort : null }
  }

  // 逐日趋势：新增（按注册日）与活跃（按逐日活跃记录）。
  const series = []
  for (let i = seriesDays - 1; i >= 0; i--) {
    const day = today - i
    let newUsers = 0
    for (const d of createdDay.values()) if (d === day) newUsers += 1
    let activeUsers = 0
    for (const u of list) {
      const days = u?.activeDays
      if (Array.isArray(days) && days.includes(day)) activeUsers += 1
    }
    series.push({ day, newUsers, active: activeUsers })
  }

  return {
    now,
    today,
    total: list.length,
    byKind,
    newToday,
    newLast7d,
    dau,
    wau,
    mau,
    withSave: saveCount,
    retention: { d1: retention(1), d7: retention(7) },
    series,
  }
}

/** 玩家被封禁标记：被禁账号的登录与全部玩家接口一律拒绝（见 api.mjs / auth.mjs）。 */
export function isBanned(user) {
  return user?.banned === true
}

/**
 * 打/解封禁标记（纯函数，返回新账号对象）。
 * 解封会把 reason / bannedAt 一并清掉 —— 留着旧理由比没有更误导人。
 */
export function setBan(user, { banned, reason = '', now = Date.now() }) {
  const next = { ...user }
  if (banned) {
    next.banned = true
    next.bannedReason = String(reason ?? '').slice(0, 200)
    next.bannedAt = now
  } else {
    delete next.banned
    delete next.bannedReason
    delete next.bannedAt
  }
  return next
}

/** 展示名：优先玩家自定义道号（存档上传时记入 `playerName`），回落登录档案昵称。
 *  与 api.mjs 的 displayNameOf 同口径，免得后台看到的名字跟游戏里对不上。 */
function nameOf(u) {
  return String(u?.playerName || u?.profile?.name || '')
}

/** 账号 → 后台列表项（只回可公开字段；封禁态一并带上供后台展示） */
export function playerEntry(u, active = {}) {
  return {
    userId: u.userId,
    kind: u.kind === 'tap' ? 'tap' : 'guest',
    name: nameOf(u),
    createdAt: Number.isFinite(u.createdAt) ? u.createdAt : null,
    activeAt: Number.isFinite(active[u.userId]) ? active[u.userId] : null,
    activeDays: Array.isArray(u.activeDays) ? u.activeDays.length : 0,
    banned: u.banned === true,
    bannedReason: u.banned === true ? String(u.bannedReason ?? '') : '',
  }
}

/**
 * 后台「最近注册」列表：按注册时刻倒序截前 limit 条。
 * 只回可公开的字段 —— userId / kind / 昵称 / 注册与最后活跃时刻 / 封禁态。
 */
export function recentUsers(users = {}, active = {}, limit = 50) {
  return Object.values(users)
    .slice()
    .sort((a, b) => (Number(b?.createdAt) || 0) - (Number(a?.createdAt) || 0))
    .slice(0, Math.max(0, limit))
    .map((u) => playerEntry(u, active))
}

/**
 * 后台玩家检索：q 命中 userId（不分大小写子串）或昵称即算命中；空 q 等价于「最近注册」。
 *
 * 除检索外，还可按 kind（guest / tap）与封禁态过滤，并可选排序：
 *   · 过滤放在 slice(limit) **之前** —— 否则先截断再筛会把本该出现的人挤掉；
 *   · 默认仍按注册时刻倒序（与既有行为逐字一致，新增参数缺省即旧口径）。
 *
 * @param {object} opts { q, limit, kind, banned, sort }
 *   kind   '' | 'guest' | 'tap'
 *   banned '' | '1'（只看封禁）| '0'（只看正常）
 *   sort   'created'（默认）| 'active' | 'name'
 */
export function searchUsers(users = {}, active = {}, { q = '', limit = 50, kind = '', banned = '', sort = 'created' } = {}) {
  const needle = String(q ?? '').trim().toLowerCase()
  const all = Object.values(users)
  let hit = needle
    ? all.filter((u) =>
      String(u?.userId ?? '').toLowerCase().includes(needle) ||
      nameOf(u).toLowerCase().includes(needle))
    : all
  if (kind === 'guest' || kind === 'tap') {
    hit = hit.filter((u) => (u?.kind === 'tap' ? 'tap' : 'guest') === kind)
  }
  if (banned === '1') hit = hit.filter((u) => u?.banned === true)
  else if (banned === '0') hit = hit.filter((u) => u?.banned !== true)

  const cmp = sort === 'active'
    ? (a, b) => (Number(active[b?.userId]) || 0) - (Number(active[a?.userId]) || 0)
    : sort === 'name'
      ? (a, b) => nameOf(a).localeCompare(nameOf(b), 'zh')
      : (a, b) => (Number(b?.createdAt) || 0) - (Number(a?.createdAt) || 0)

  return hit
    .slice()
    .sort(cmp)
    .slice(0, Math.max(0, Math.min(200, limit)))
    .map((u) => playerEntry(u, active))
}
