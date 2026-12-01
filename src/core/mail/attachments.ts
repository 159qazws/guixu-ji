// 邮件附件:白名单校验 + 展示文案。
//
// 为什么单独一个**纯模块**(不 import 任何 store / Vue):
//   · 客户端要按附件把奖励发进各 store;
//   · 服务端要在后台发文时**先校验再落库**,还要在玩家领取时判定合法性;
//   · 两边必须用**同一份白名单** —— 各写一套必然漂移(服务端认的 id 客户端发不出,
//     或客户端发的 id 服务端拒收)。
// 故这里只做「吃数据、回结论」,谁都能安全引用(含云函数打包)。
//
// 附件的 id 空间**完全复用游戏内既有白名单**:货币走 CURRENCIES、
// 丹药走 PILLS、灵材走 MATERIALS(含灵田药草/种子)、宝石走 parseGemId、
// 人物卡走 DAOIST_QUALITIES、道侣灵魂走 DAOISTS、装备走品质阶(1..9)。
// 不新造第二套 id 体系。

import { MATERIALS } from '@/data/materials'
import { PILLS, pillDef } from '@/data/pills'
import { gemFullName, parseGemId } from '@/data/gems'
import { CURRENCIES, currencyDef } from '@/data/tables/currencies'
import { isHerbMaterialId, herbDef, seedDef } from '@/data/herbs'
import { DAOISTS, DAOIST_QUALITIES, cardNameOf, daoistDef, type DaoistQuality } from '@/data/companions'
import { QUALITIES, qualityByRank } from '@/data/qualities'

export type MailAttachType = 'currency' | 'pill' | 'material' | 'gem' | 'card' | 'soul' | 'equip'

export interface MailAttachment {
  type: MailAttachType
  id: string
  /** 正整数;灵石/名声这类大数货币可到 1e18,其余夹在 9999 */
  n: number
}

/** 单封邮件最多带几种附件 */
export const MAIL_ATTACH_MAX_KINDS = 12
/** 普通附件单件数量上限(与 ops.MAX_GRANT_QTY 同口径) */
export const MAIL_ATTACH_QTY_MAX = 9999
/** 大数货币(灵石/名声)单件上限,与 ops.MAX_STONE_N 同口径 */
export const MAIL_ATTACH_BIG_MAX = 1e18

const CURRENCY_IDS = new Set(CURRENCIES.map((c) => c.id))
const PILL_IDS = new Set(PILLS.map((p) => p.id))
const MATERIAL_IDS = new Set(MATERIALS.map((m) => m.id))
const CARD_IDS = new Set<string>(DAOIST_QUALITIES as readonly string[])
const SOUL_IDS = new Set(DAOISTS.map((d) => d.id))
/** 走 GNum 口径的货币:数量级会冲大,上限单列 */
const BIG_CURRENCIES = new Set<string>(['lingshi', 'mingsheng'])

/** 装备附件 id = 品质阶数字(1..QUALITIES.length);非法回 0 */
function equipRankOf(id: string): number {
  const n = Number(id)
  return Number.isInteger(n) && n >= 1 && n <= QUALITIES.length ? n : 0
}

const TYPES: MailAttachType[] = ['currency', 'pill', 'material', 'gem', 'card', 'soul', 'equip']

export function isMailAttachType(v: unknown): v is MailAttachType {
  return typeof v === 'string' && (TYPES as string[]).includes(v)
}

/** 附件 id 是否在对应类型的白名单里 */
export function isValidAttachId(type: MailAttachType, id: string): boolean {
  if (type === 'currency') return CURRENCY_IDS.has(id)
  if (type === 'pill') return PILL_IDS.has(id)
  if (type === 'material') return MATERIAL_IDS.has(id) || isHerbMaterialId(id)
  if (type === 'gem') return !!parseGemId(id)
  if (type === 'card') return CARD_IDS.has(id)
  if (type === 'soul') return SOUL_IDS.has(id)
  if (type === 'equip') return equipRankOf(id) > 0
  return false
}

function qtyCapOf(type: MailAttachType, id: string): number {
  // 装备按件数上限压小,免得一封邮件凭空生成成百件现造装备
  if (type === 'equip') return 9
  if (type === 'currency' && BIG_CURRENCIES.has(id)) return MAIL_ATTACH_BIG_MAX
  return MAIL_ATTACH_QTY_MAX
}

/** 数量:取正整数并按类型夹到上限;非法回 null */
export function clampAttachQty(type: MailAttachType, id: string, raw: unknown): number | null {
  const n = Number(raw)
  if (!Number.isFinite(n) || n <= 0) return null
  return Math.min(qtyCapOf(type, id), Math.floor(n))
}

/** 单条附件归一:合法回对象,非法回 null */
export function normalizeAttachment(raw: unknown): MailAttachment | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const o = raw as Record<string, unknown>
  if (!isMailAttachType(o.type)) return null
  const id = typeof o.id === 'string' ? o.id : ''
  if (!isValidAttachId(o.type, id)) return null
  const n = clampAttachQty(o.type, id, o.n)
  if (n === null) return null
  return { type: o.type, id, n }
}

/**
 * 宽松归一(客户端渲染 / 坏档自愈用):逐条校验,**坏的静默丢弃**。
 * 坏附件不该让整封邮件读不出来 —— 少一件比看不到信好。
 */
export function sanitizeAttachments(raw: unknown): MailAttachment[] {
  if (!Array.isArray(raw)) return []
  const out: MailAttachment[] = []
  for (const item of raw) {
    const a = normalizeAttachment(item)
    if (a) out.push(a)
    if (out.length >= MAIL_ATTACH_MAX_KINDS) break
  }
  return out
}

/**
 * 严格校验(后台发文用):任何一条不合法都整封拒绝并给出中文原因 ——
 * 发出去就收不回,宁可在门口拦住。空 / 缺省视为「无附件」(可发公告信)。
 */
export function validateAttachments(
  raw: unknown,
): { ok: true; list: MailAttachment[] } | { ok: false; reason: string } {
  if (raw === undefined || raw === null) return { ok: true, list: [] }
  if (!Array.isArray(raw)) return { ok: false, reason: '附件格式不正确（应为数组）' }
  if (raw.length > MAIL_ATTACH_MAX_KINDS) return { ok: false, reason: `附件最多 ${MAIL_ATTACH_MAX_KINDS} 种` }
  const list: MailAttachment[] = []
  for (const item of raw) {
    const o = (item ?? {}) as Record<string, unknown>
    if (!isMailAttachType(o.type)) return { ok: false, reason: `未知附件类型：${String(o.type)}` }
    const id = typeof o.id === 'string' ? o.id : ''
    if (!isValidAttachId(o.type, id)) return { ok: false, reason: `未知附件：${id}` }
    const n = clampAttachQty(o.type, id, o.n)
    if (n === null) return { ok: false, reason: `附件数量不合法：${id}` }
    list.push({ type: o.type, id, n })
  }
  return { ok: true, list }
}

/** 附件名(宝石给「破军石·三重」这类全名；灵田药草/种子也给出中文名) */
export function attachmentName(a: MailAttachment): string {
  if (a.type === 'currency') return currencyDef(a.id)?.name ?? a.id
  if (a.type === 'pill') return pillDef(a.id)?.name ?? a.id
  if (a.type === 'gem') return gemFullName(a.id)
  if (a.type === 'card') return cardNameOf(a.id as DaoistQuality)
  if (a.type === 'soul') return `${daoistDef(a.id)?.name ?? a.id}之魂`
  if (a.type === 'equip') return `${qualityByRank(equipRankOf(a.id)).name}装备`
  // 灵材:MATERIALS 是主表;药草/种子不在其中,另走 herbDef/seedDef 取名(取不到才回 id)
  return MATERIALS.find((m) => m.id === a.id)?.name
    ?? herbDef(a.id)?.name
    ?? seedDef(a.id)?.name
    ?? a.id
}

/** 展示文本:如「灵石 ×100」 */
export function attachmentLabel(a: MailAttachment): string {
  return `${attachmentName(a)} ×${a.n}`
}
