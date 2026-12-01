// 新玩家补偿模版纯逻辑测试：默认模版 / 严格校验 / 坏值回落。
//
// 与 ops.test / admin.test 同一条纪律：直接钉纯函数（不启服务）——
// 这份模版会决定**每个新注册玩家**收到什么，校验与回落口径必须单元级钉死。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  DEFAULT_WELCOME_TEMPLATE, effectiveTemplate, normalizeMailTemplate, sanitizeStoredTemplate,
} from './mailTemplate.mjs'
import { MAIL_BODY_MAX, MAIL_TITLE_MAX } from '@/core/mail/mailbox'
import { WELCOME_COMP_STONE } from '@/data/constants'

test('默认模版：与客户端本地兜底那封一致（开服补偿 · 灵石 ×WELCOME_COMP_STONE）', () => {
  assert.equal(DEFAULT_WELCOME_TEMPLATE.title, '开服补偿')
  assert.deepEqual(DEFAULT_WELCOME_TEMPLATE.attachments, [
    { type: 'currency', id: 'lingshi', n: WELCOME_COMP_STONE },
  ])
  assert.match(DEFAULT_WELCOME_TEMPLATE.body, new RegExp(`灵石 ×${WELCOME_COMP_STONE}`))
})

test('normalizeMailTemplate：合法模版通过；标题去空白、正文与标题按上限截断', () => {
  const r = normalizeMailTemplate({
    title: '  维护礼包  ',
    body: ' 略 ',
    attachments: [{ type: 'currency', id: 'lingshi', n: 1000 }],
  })
  assert.equal(r.ok, true)
  assert.equal(r.template.title, '维护礼包')
  assert.equal(r.template.body, '略')
  assert.deepEqual(r.template.attachments, [{ type: 'currency', id: 'lingshi', n: 1000 }])

  const long = normalizeMailTemplate({ title: 'x'.repeat(100), body: 'y'.repeat(999), attachments: [] })
  assert.equal(long.template.title.length, MAIL_TITLE_MAX)
  assert.equal(long.template.body.length, MAIL_BODY_MAX)

  // 附件缺省 = 无附件（可发纯公告模版）
  assert.deepEqual(normalizeMailTemplate({ title: '公告' }).template.attachments, [])
})

test('normalizeMailTemplate：空标题 / 坏附件 / 非对象一律拒绝并给中文原因', () => {
  assert.equal(normalizeMailTemplate({ title: '   ' }).ok, false)
  assert.equal(normalizeMailTemplate(null).ok, false)
  assert.equal(normalizeMailTemplate({ title: 'x', attachments: [{ type: 'nope', id: 'lingshi', n: 1 }] }).ok, false)
  assert.equal(normalizeMailTemplate({ title: 'x', attachments: [{ type: 'currency', id: 'no_such', n: 1 }] }).ok, false)
  assert.equal(normalizeMailTemplate({ title: 'x', attachments: [{ type: 'pill', id: 'p_juqi', n: 0 }] }).ok, false)
  const r = normalizeMailTemplate({ title: 'x', attachments: [{ type: 'nope' }] })
  assert.match(r.reason, /未知附件类型/)
})

test('sanitizeStoredTemplate / effectiveTemplate：坏值一律回落到默认模版', () => {
  assert.equal(sanitizeStoredTemplate(undefined), null)
  assert.equal(sanitizeStoredTemplate({ title: '' }), null)
  assert.deepEqual(effectiveTemplate(undefined), DEFAULT_WELCOME_TEMPLATE)
  const custom = { title: '自定', body: '', attachments: [] }
  assert.deepEqual(effectiveTemplate(custom), custom)
  assert.deepEqual(effectiveTemplate({ title: '' }), DEFAULT_WELCOME_TEMPLATE)
})
