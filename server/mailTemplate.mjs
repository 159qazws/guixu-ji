// 新玩家补偿邮件的**模版**：纯逻辑（校验 / 归一 / 兜底默认）。
//
// 为什么单独一个纯模块：
//   · 玩家注册时服务端要按这份模版自动投递一封（见 api.mjs 的 deliverWelcomeMail）；
//   · 后台要能读取 / 编辑保存这份模版（GET / POST /api/admin/mail-template）；
//   · 两处必须共用同一份判定，故做成「只吃数据、只回结论」的纯函数（见 mailTemplate.test.mjs）。
//
// 存放位置与 ADMIN_CONFIG_ID / ADMIN_AUDIT_ID 同一套「不动表结构」的做法：
// 存进 guixu_users 的一条**保留行**（id 里带空格，而 normalizeAdminUsername 明确禁掉空白，
// 故任何合法管理员名都构造不出这个 id），免 migration、免另建表。
import { MAIL_TITLE_MAX, MAIL_BODY_MAX } from '@/core/mail/mailbox'
import { validateAttachments } from '@/core/mail/attachments'
import { WELCOME_COMP_STONE } from '@/data/constants'

/**
 * 未做过任何编辑时生效的默认模版。
 * 内容与客户端本地兜底那封「开服补偿」**逐字一致** —— 云功能未开时客户端投本地那封，
 * 开了则由服务端按本模版投递，玩家侧看到的是同一份补偿。
 */
export const DEFAULT_WELCOME_TEMPLATE = {
  title: '开服补偿',
  body: `感念道友同行,奉上灵石 ×${WELCOME_COMP_STONE},聊表寸心。请点「领取附件」入袋。`,
  attachments: [{ type: 'currency', id: 'lingshi', n: WELCOME_COMP_STONE }],
}

function isObject(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}

/**
 * 严格校验（后台保存模版用）：标题 / 正文 / 附件逐项按**与后台发信同一套口径**裁决
 * （标题 ≤40、正文 ≤600、附件走 validateAttachments 白名单），任何一条不合法整份拒绝并给中文原因
 * —— 模版存下去会影响后续每一个新注册玩家，宁可在门口拦住。
 */
export function normalizeMailTemplate(raw) {
  if (!isObject(raw)) return { ok: false, reason: '模版格式不正确' }
  const title = String(raw.title ?? '').trim().slice(0, MAIL_TITLE_MAX)
  if (!title) return { ok: false, reason: '邮件标题不能为空' }
  const body = String(raw.body ?? '').trim().slice(0, MAIL_BODY_MAX)
  const att = validateAttachments(raw.attachments)
  if (!att.ok) return { ok: false, reason: att.reason }
  return { ok: true, template: { title, body, attachments: att.list } }
}

/** 读库里存的模版快照：坏值 / 缺失回 null（调用方据此回落到默认模版）。 */
export function sanitizeStoredTemplate(raw) {
  const r = normalizeMailTemplate(raw)
  return r.ok ? r.template : null
}

/** 生效模版：库里有合法模版就用它，否则回落到默认模版（保证任何情况下新注册都有信可投）。 */
export function effectiveTemplate(stored) {
  return sanitizeStoredTemplate(stored) ?? DEFAULT_WELCOME_TEMPLATE
}
