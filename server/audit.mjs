// 运营后台的操作审计（纯逻辑：只吃快照、只回结论，见 adminDesk.test.mjs）。
//
// 为什么要有审计：
//   · 后台能改玩家存档、发全服奖励、封号、清榜 —— 这些动作都**不可逆**。
//     出事时（「谁把某人灵石发成了负数 / 谁把榜清了」）必须能倒查，否则只能靠猜。
//   · 记录方式与 ADMIN_CONFIG_ID 同一套「不动表结构」的做法：存进 guixu_users 的
//     一条**保留行**（id 里带空格，而 normalizeAdminUsername 明确禁掉空白，
//     故任何合法管理员用户名都构造不出这个 id），免 migration、免另建表。
//
// 纪律：
//   · 只记**写操作**（登录/改密/改档/发奖/发信/封号/清榜/改配置/增删管理员），不记读；
//   · 环形保留最近 AUDIT_CAP 条（新在前），超出即丢最旧 —— 审计不该无限膨胀；
//   · 客户端传来的任何字段都当不可信，落库前一律 sanitize（截断 + 去控制字符）。
import { randomBytes } from 'node:crypto'

/** 审计保留行的 userId。带前导空格前缀，与 ADMIN_CONFIG_ID 同一道防伪手法。 */
export const ADMIN_AUDIT_ID = 'admin: __audit_log__'

/** 最多保留多少条审计（超出丢最旧）。 */
export const AUDIT_CAP = 500

/** 单条摘要的字符上限。 */
const SUMMARY_MAX = 300

/** 去掉控制字符（含换行），并截断 —— 后台展示的是纯文本，不让它撑破表格或注入换行。 */
export function cleanAuditText(raw, max = SUMMARY_MAX) {
  return String(raw ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .trim()
    .slice(0, max)
}

/** 把库里那行审计整形成 { entries: [...] }（坏数据自愈：非数组/缺字段一律丢弃）。 */
export function sanitizeAuditRow(raw) {
  const list = Array.isArray(raw?.entries) ? raw.entries : []
  const entries = []
  for (const e of list) {
    if (!e || typeof e !== 'object') continue
    const at = Number(e.at)
    if (!Number.isFinite(at) || at <= 0) continue
    entries.push({
      id: cleanAuditText(e.id, 40),
      at: Math.trunc(at),
      actor: cleanAuditText(e.actor, 64),
      action: cleanAuditText(e.action, 48),
      target: cleanAuditText(e.target, 96),
      summary: cleanAuditText(e.summary),
    })
    if (entries.length >= AUDIT_CAP) break
  }
  return {
    userId: ADMIN_AUDIT_ID,
    entries,
    updatedAt: Number.isFinite(Number(raw?.updatedAt)) ? Math.trunc(Number(raw.updatedAt)) : 0,
  }
}

/** 新审计 id：时间戳可读 + 随机段不撞。 */
export function newAuditId(now = Date.now()) {
  return `a_${Number.isFinite(now) ? now.toString(36) : Date.now().toString(36)}_${randomBytes(4).toString('hex')}`
}

/**
 * 追加一条审计（纯函数：返回新的保留行，不改入参）。新条目排在最前，超出即截尾。
 *
 * @param {{ entries?: object[] }} raw 库里现存的保留行（可为 null）
 * @param {{ actor?: string, action?: string, target?: string, summary?: string, id?: string }} entry
 * @param {number} now 时间戳（ms）
 */
export function appendAudit(raw, entry, now = Date.now()) {
  const row = sanitizeAuditRow(raw)
  const at = Number.isFinite(now) ? Math.trunc(now) : Date.now()
  const next = {
    id: cleanAuditText(entry?.id, 40) || newAuditId(at),
    at,
    actor: cleanAuditText(entry?.actor, 64),
    action: cleanAuditText(entry?.action, 48),
    target: cleanAuditText(entry?.target, 96),
    summary: cleanAuditText(entry?.summary),
  }
  return {
    userId: ADMIN_AUDIT_ID,
    entries: [next, ...row.entries].slice(0, AUDIT_CAP),
    updatedAt: at,
  }
}

/** 后台审计页的查询：可按 action / actor 过滤，倒序（本就越新在前）。 */
export function queryAudit(raw, { action = '', actor = '', limit = 100 } = {}) {
  const row = sanitizeAuditRow(raw)
  const a = cleanAuditText(action, 48).toLowerCase()
  const who = cleanAuditText(actor, 64).toLowerCase()
  const hit = row.entries.filter((e) =>
    (!a || e.action.toLowerCase() === a) && (!who || e.actor.toLowerCase().includes(who)))
  const cap = Math.max(0, Math.min(AUDIT_CAP, Number(limit) || 100))
  return { total: hit.length, entries: hit.slice(0, cap) }
}
