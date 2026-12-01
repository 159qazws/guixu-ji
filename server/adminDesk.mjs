// 运营后台的「桌面」纯逻辑：管理员账号 / 排行榜 / 世界 BOSS / 邮件 / 社交 / 存档富化 / 导出。
//
// 与 admin.mjs、ops.mjs 同一条纪律：**只吃数据、只回结论**，不碰存储、不碰网络，
// 因此每一条判定都能被单测直接钉住（见 adminDesk.test.mjs）。
//
// 为什么另起一个模块而不是继续堆进 admin.mjs：admin.mjs 承载的是「统计口径 + 账号口令」，
// 那是后台的**地基**；本模块承载的是后台**各功能页**的数据整形，会随页面增减而变化。
// 两者生命周期不同，混在一起会让 admin.mjs 越来越难读。
import { isAdminId, isAdminUser } from './admin.mjs'

// ───────────────────────── 管理员账号 ─────────────────────────

/** 后台「管理员列表」项：只回展示要用的字段，绝不带 password / salt / hash。 */
export function adminEntry(user) {
  const updated = Number(user?.passwordUpdatedAt)
  return {
    username: String(user?.username ?? ''),
    createdAt: Number.isFinite(user?.createdAt) ? user.createdAt : null,
    passwordUpdatedAt: Number.isFinite(updated) ? updated : null,
    mustChangePassword: user?.mustChangePassword === true,
  }
}

/** 从全量账号快照里挑出管理员账号（按创建时间倒序）。 */
export function listAdmins(users = {}) {
  return Object.values(users)
    .filter((u) => isAdminUser(u) || isAdminId(u?.userId))
    .map(adminEntry)
    .filter((e) => e.username)
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
}

// ───────────────────────── 排行榜 ─────────────────────────

/** 后台「清零某条成绩」用的空成绩（各维度归 0）。 */
export function emptyScore() {
  return { name: '', towerFloor: 0, power: 0, realmIdx: 0 }
}

/**
 * 后台三榜总览：一次给全三张榜（复用 leaderboard.mjs 的 rankEntries 口径，不另写排序）。
 * rows 由调用方注入 rankEntries（保持本模块零依赖）。返回 { tower, power, realm, total }。
 */
export function leaderboardView(scores, rankEntries, metrics, limit) {
  return {
    total: Object.keys(scores ?? {}).length,
    tower: rankEntries(scores, 'tower', limit) ?? [],
    power: rankEntries(scores, 'power', limit) ?? [],
    realm: rankEntries(scores, 'realm', limit) ?? [],
    metrics, // 透传给前端做列头（如 { tower:'towerFloor', ... }）
  }
}

// ───────────────────────── 世界 BOSS ─────────────────────────

/** 后台世界 BOSS 视图：按本期伤害倒序的榜单 + 全服账（血条进度在 view 里）。 */
export function worldAdminView(snapshot) {
  const hits = Array.isArray(snapshot?.hits) ? snapshot.hits.slice() : []
  hits.sort((a, b) => (Number(b?.damage) || 0) - (Number(a?.damage) || 0))
  return {
    cycleId: snapshot?.cycleId ?? '',
    row: snapshot?.row ?? null,
    onlineCount: Number(snapshot?.onlineCount) || 0,
    view: snapshot?.view ?? null,
    participants: hits.length,
    hits: hits.map((h) => ({
      userId: String(h?.userId ?? ''),
      name: String(h?.name ?? ''),
      damage: Number(h?.damage) || 0,
      attempts: Number(h?.attempts) || 0,
      lastAt: Number(h?.lastAt) || 0,
    })),
  }
}

/**
 * 「重开本期」：把共享行翻成未败的新一期（清击败标记与击杀奖标记）。
 * settledCycle 退回「昨日」—— 否则重开后当日又攒出的伤害在日末会被「已结算」跳过，参战者领不到奖。
 * 返回新行；伤害行的清零由调用方逐条写回（见 api.mjs）。
 */
export function reopenWorldRow(row, cycleId, now) {
  const base = row && typeof row === 'object' ? row : {}
  return {
    ...base,
    cycleId,
    bossId: base.bossId ?? 'world',
    startedAt: Number.isFinite(now) ? now : Date.now(),
    onlineCount: 0,
    onlineAt: Number.isFinite(now) ? now : Date.now(),
    defeatedAt: 0,
    killerName: '',
    killBonusPaid: false,
    settledCycle: Math.max(0, (Number.isFinite(cycleId) ? cycleId : 0) - 1),
  }
}

// ───────────────────────── 邮件 ─────────────────────────

/** 邮箱对象 → 按时间倒序的消息数组（坏数据自愈）。MailItem 的时间字段是 createdAt。 */
export function mailboxEntries(box) {
  const list = Array.isArray(box?.mails) ? box.mails : []
  return list
    .filter((m) => m && typeof m === 'object')
    .slice()
    .sort((a, b) => (Number(b?.createdAt) || 0) - (Number(a?.createdAt) || 0))
}

/**
 * 撤回/删除一封邮件（纯函数，返回新的邮箱对象）。
 * 找不到该 id 回 { ok:false }，调用方据回 404。
 */
export function revokeMail(box, mailId) {
  const list = Array.isArray(box?.mails) ? box.mails : []
  const id = String(mailId ?? '')
  const next = list.filter((m) => String(m?.id ?? '') !== id)
  if (next.length === list.length) return { ok: false, mails: list, removed: 0 }
  return { ok: true, mails: next, removed: list.length - next.length }
}

/** 后台邮件页的展示行：只回可展示字段。 */
export function mailEntry(m) {
  const atts = Array.isArray(m?.attachments) ? m.attachments : []
  return {
    id: String(m?.id ?? ''),
    title: String(m?.title ?? ''),
    body: String(m?.body ?? ''),
    createdAt: Number(m?.createdAt) || 0,
    claimed: m?.claimed === true,
    expiresAt: Number.isFinite(Number(m?.expiresAt)) ? Number(m.expiresAt) : null,
    attachments: atts.map((a) => ({
      type: String(a?.type ?? ''), id: String(a?.id ?? ''), n: Number(a?.n) || 0,
    })),
  }
}

// ───────────────────────── 社交 ─────────────────────────

/** 从频道消息数组里删掉一条（按 id）。找不到回 { ok:false }。 */
export function removeChannelMessage(messages, messageId) {
  const list = Array.isArray(messages) ? messages : []
  const id = String(messageId ?? '')
  const next = list.filter((m) => String(m?.id ?? '') !== id)
  if (next.length === list.length) return { ok: false, messages: list, removed: 0 }
  return { ok: true, messages: next, removed: list.length - next.length }
}

/** 好友簿 → 后台展示形状（好友 / 待处理 / 已发出 + 今日赠礼额度）。 */
export function friendBookView(book) {
  const arr = (v) => (Array.isArray(v) ? v : [])
  const brief = (r) => ({ userId: String(r?.userId ?? ''), name: String(r?.name ?? ''), at: Number(r?.since ?? r?.at) || 0 })
  return {
    friends: arr(book?.friends).map(brief),
    incoming: arr(book?.incoming).map(brief),
    outgoing: arr(book?.outgoing).map(brief),
    giftDay: Number(book?.giftDay) || 0,
    giftCount: Number(book?.giftCount) || 0,
  }
}

// ───────────────────────── 存档富化（玩家详情） ─────────────────────────

function isObject(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}

function parseShard(raw) {
  if (typeof raw !== 'string' || !raw) return null
  try {
    const v = JSON.parse(raw)
    return isObject(v) ? v : null
  } catch {
    return null
  }
}

function countKeys(v) {
  return isObject(v) ? Object.keys(v).length : 0
}

function firstArrayLen(obj, keys) {
  for (const k of keys) if (Array.isArray(obj?.[k])) return obj[k].length
  return 0
}

/**
 * 玩家详情用的**富化存档摘要**：在 ops.saveSummary 的少数已知字段之外，
 * 再补一层「每片分片的体量与顶层结构 + 几项跨片计数」，供后台详情页展示。
 *
 * 为什么额外给 `shards[].value`（解析后的原对象）：
 *   存档结构有 23 片、字段上百，后台若只暴露写死的几个字段，运营遇到问题就没得看。
 *   直接把每片解析结果给前端（前端做 JSON 树/折叠），既全面又不逼服务端跟着结构演进改。
 *
 * 纯函数：读不到 / 坏档一律回 null / 0，绝不抛（后台不该因一份坏档整个 500）。
 */
export function richSaveSummary(bundle) {
  const shards = isObject(bundle?.shards) ? bundle.shards : {}
  const parsed = {}
  const digest = []
  for (const [name, raw] of Object.entries(shards)) {
    const value = parseShard(raw)
    parsed[name] = value
    const bytes = typeof raw === 'string' ? Buffer.byteLength(raw, 'utf8') : 0
    digest.push({
      name,
      bytes,
      ok: value !== null,
      topKeys: countKeys(value),
      type: Array.isArray(value) ? 'array' : value === null ? 'bad' : 'object',
    })
  }
  digest.sort((a, b) => b.bytes - a.bytes)

  const player = parsed.player ?? {}
  const res = parsed.resources ?? {}
  const inv = parsed.inventory ?? {}
  const comp = parsed.companions ?? {}

  return {
    version: bundle?.version ?? null,
    savedAt: Number.isFinite(bundle?.savedAt) ? bundle.savedAt : null,
    name: String(player.name ?? ''),
    major: Number.isFinite(player.major) ? player.major : null,
    sub: Number.isFinite(player.sub) ? player.sub : null,
    stone: isObject(res.spiritStone) ? res.spiritStone : null,
    fame: isObject(res.fame) ? res.fame : null,
    wallet: isObject(res.wallet) ? res.wallet : {},
    counts: {
      items: Array.isArray(inv.items) ? inv.items.length : 0,
      pills: countKeys(inv.pills),
      materials: countKeys(inv.materials),
      gems: countKeys(inv.gems),
      pets: firstArrayLen(player, ['ownedPetIds', 'pets']) || firstArrayLen(comp, ['ownedPets', 'pets']),
      daoists: firstArrayLen(comp, ['owned', 'ownedDaoists', 'daoists']) || firstArrayLen(player, ['ownedDaoistIds']),
      squad: firstArrayLen(comp, ['deployed', 'squad']) || (comp.following ? 1 : 0),
    },
    digest,
    shards: parsed,
  }
}

// ───────────────────────── CSV 导出 ─────────────────────────

/** 单元格转义：含分隔符/引号/换行时用双引号包裹，内部引号翻倍（RFC 4180）。 */
export function csvCell(v) {
  const s = v === null || v === undefined ? '' : String(v)
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** rows 为对象数组，columns 为 [{ key, label }]；输出带表头的 CSV 文本。 */
export function toCsv(rows, columns) {
  const head = columns.map((c) => csvCell(c.label)).join(',')
  const body = rows.map((r) => columns.map((c) => csvCell(r?.[c.key])).join(','))
  return [head, ...body].join('\r\n')
}

/** 玩家列表导出用的列定义（与 admin.playerEntry 的字段对齐）。 */
export const PLAYER_CSV_COLUMNS = [
  { key: 'userId', label: 'userId' },
  { key: 'name', label: '昵称' },
  { key: 'kind', label: '类型' },
  { key: 'banned', label: '已封禁' },
  { key: 'bannedReason', label: '封禁理由' },
  { key: 'createdAt', label: '注册时间(ms)' },
  { key: 'activeAt', label: '最后活跃(ms)' },
  { key: 'activeDays', label: '活跃天数' },
]
