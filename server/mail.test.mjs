// 邮件端到端：后台发信（全服 / 单人）→ 玩家拉取 → 幂等领取。
//
// 起一个配了 ADMIN_TOKEN 的临时服务（每文件独立临时库）。
// 时钟按 settleApi.test.mjs 同款做法**逐用例冻结、afterEach 还原**：
// api.mjs 的 clock 每次调用都读 Date.now，冻结它才能精确断言 createdAt / expiresAt；
// 逐用例还原是为了不污染同进程内其它测试文件。
import { after, afterEach, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from './index.mjs'

const ADMIN_TOKEN = 'mail-test-token'
const FROZEN = 1_700_000_000_000
const D = 86400000

let server
let base
let tmpDir

before(async () => {
  tmpDir = mkdtempSync(join(tmpdir(), 'guixu-mail-'))
  server = createServer({ dbPath: join(tmpDir, 'db.json'), env: { ADMIN_TOKEN } })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${server.address().port}`
})

after(async () => {
  await new Promise((r) => server.close(r))
  rmSync(tmpDir, { recursive: true, force: true })
})

// 固定时钟：用例内调 freeze() 冻结，afterEach 统一还原。
let realNow = null
afterEach(() => { if (realNow) { Date.now = realNow; realNow = null } })
function freeze(t) { if (!realNow) realNow = Date.now; Date.now = () => t }

async function call(method, path, { body, token } = {}) {
  const headers = {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (token) headers['Authorization'] = `Bearer ${token}`
  const res = await fetch(base + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  let json = null
  try {
    json = await res.json()
  } catch {
    /* 无 body */
  }
  return { status: res.status, json }
}

/** 造一个游客账号，回 { userId, token } */
async function guest(deviceId) {
  const r = await call('POST', '/api/auth/guest', { body: { deviceId } })
  assert.equal(r.status, 200)
  return { userId: r.json.userId, token: r.json.sessionToken }
}

/** 后台发信 */
function sendMail(payload) {
  return call('POST', '/api/admin/mail', { token: ADMIN_TOKEN, body: payload })
}

/** 玩家视角拉邮箱 */
async function mailbox(token) {
  const r = await call('GET', '/api/mail', { token })
  assert.equal(r.status, 200)
  return r.json.mails
}

/**
 * 滤掉注册时服务端自动投递的那封「开服补偿」（见 api.mjs deliverWelcomeMail）。
 * 本文件多数用例只关心**其后**由后台发出的信，故先剔掉这封，断言才不受其干扰。
 */
function sent(list) {
  return list.filter((m) => m.title !== '开服补偿')
}

test('鉴权：玩家接口要玩家 token，后台发文要管理员', async () => {
  assert.equal((await call('GET', '/api/mail')).status, 401)
  assert.equal((await call('POST', '/api/mail/claim', { body: { id: 'x' } })).status, 401)

  // 后台接口：无 token / 玩家 token 都进不来
  const p = await guest('mail-auth-dev')
  assert.equal((await call('POST', '/api/admin/mail', { body: { title: 'x', userId: p.userId } })).status, 401)
  assert.equal((await call('POST', '/api/admin/mail', { token: p.token, body: { title: 'x', userId: p.userId } })).status, 401)
})

test('单人发信：只有目标玩家收到，附件原样落在信里且未领取', async () => {
  freeze(FROZEN)
  const a = await guest('mail-one-a')
  const b = await guest('mail-one-b')

  const r = await sendMail({
    userId: a.userId,
    title: '维护补偿',
    body: '感谢道友支持，奉上薄礼。',
    attachments: [
      { type: 'currency', id: 'lingshi', n: 1000 },
      { type: 'pill', id: 'p_juqi', n: 2 },
      { type: 'material', id: 'm_ore_iron', n: 3 },
      { type: 'gem', id: 'gem_atk_lvl3', n: 1 },
    ],
  })
  assert.equal(r.status, 200)
  assert.equal(r.json.sent, 1)

  const mails = sent(await mailbox(a.token))
  assert.equal(mails.length, 1)
  const m = mails[0]
  assert.equal(m.title, '维护补偿')
  assert.equal(m.body, '感谢道友支持，奉上薄礼。')
  assert.equal(m.claimed, false)
  assert.equal(m.createdAt, FROZEN)
  assert.equal(m.expiresAt, null)
  assert.deepEqual(m.attachments, [
    { type: 'currency', id: 'lingshi', n: 1000 },
    { type: 'pill', id: 'p_juqi', n: 2 },
    { type: 'material', id: 'm_ore_iron', n: 3 },
    { type: 'gem', id: 'gem_atk_lvl3', n: 1 },
  ])
  assert.ok(m.id)

  // 别人不受影响（只剩注册时自动投递的那封补偿）
  assert.deepEqual(sent(await mailbox(b.token)), [])
})

test('领取：幂等（首次 already=false，重复 already=true 且不改动）', async () => {
  freeze(FROZEN)
  const p = await guest('mail-claim-dev')
  await sendMail({ userId: p.userId, title: '补偿', attachments: [{ type: 'currency', id: 'lingshi', n: 10 }] })
  const id = sent(await mailbox(p.token))[0].id

  const first = await call('POST', '/api/mail/claim', { token: p.token, body: { id } })
  assert.equal(first.status, 200)
  assert.equal(first.json.ok, true)
  assert.equal(first.json.already, false)
  assert.equal(first.json.mail.claimed, true)
  assert.equal(first.json.mail.claimedAt, FROZEN)
  // 回执带附件 —— 客户端据此发奖，不必再拉一次邮箱
  assert.deepEqual(first.json.mail.attachments, [{ type: 'currency', id: 'lingshi', n: 10 }])

  const again = await call('POST', '/api/mail/claim', { token: p.token, body: { id } })
  assert.equal(again.status, 200)
  assert.equal(again.json.already, true)

  const mails = sent(await mailbox(p.token))
  assert.equal(mails.length, 1)
  assert.equal(mails[0].claimed, true)
  assert.equal(mails[0].claimedAt, FROZEN)
})

test('领取：不存在的 id => 404 mail_not_found；缺 id => 400', async () => {
  const p = await guest('mail-claim-bad')
  const notFound = await call('POST', '/api/mail/claim', { token: p.token, body: { id: 'm_nope' } })
  assert.equal(notFound.status, 404)
  assert.equal(notFound.json.error, 'mail_not_found')

  const noId = await call('POST', '/api/mail/claim', { token: p.token, body: {} })
  assert.equal(noId.status, 400)
  assert.equal(noId.json.error, 'invalid_mail_id')
})

test('全服发信：逐人一份独立对象，各自领取互不影响', async () => {
  freeze(FROZEN)
  const a = await guest('mail-all-a')
  const b = await guest('mail-all-b')

  const r = await sendMail({ all: true, title: '全服公告', body: '礼包已到。' })
  assert.equal(r.status, 200)
  assert.ok(r.json.sent >= 2)

  const aMails = sent(await mailbox(a.token))
  const bMails = sent(await mailbox(b.token))
  assert.equal(aMails.length, 1)
  assert.equal(bMails.length, 1)
  assert.equal(aMails[0].title, '全服公告')
  // 同一封广播信 —— id 相同（每人邮箱各自一份副本，而非逐人换 id）
  assert.equal(aMails[0].id, bMails[0].id)

  // A 领了，B 那份仍是未领取（独立对象，不是共享引用）
  const claimed = await call('POST', '/api/mail/claim', { token: a.token, body: { id: aMails[0].id } })
  assert.equal(claimed.json.already, false)
  const bAfter = sent(await mailbox(b.token))
  assert.equal(bAfter[0].claimed, false)
})

test('校验：空标题 / 坏附件 / 超量附件 一律 400 invalid_mail', async () => {
  const p = await guest('mail-validate-dev')

  const noTitle = await sendMail({ userId: p.userId, title: '   ' })
  assert.equal(noTitle.status, 400)
  assert.equal(noTitle.json.error, 'invalid_mail')

  const badType = await sendMail({ userId: p.userId, title: 'x', attachments: [{ type: 'nope', id: 'lingshi', n: 1 }] })
  assert.equal(badType.status, 400)
  assert.equal(badType.json.error, 'invalid_mail')

  const badId = await sendMail({ userId: p.userId, title: 'x', attachments: [{ type: 'currency', id: 'no_such_currency', n: 1 }] })
  assert.equal(badId.status, 400)

  const badQty = await sendMail({ userId: p.userId, title: 'x', attachments: [{ type: 'pill', id: 'p_juqi', n: 0 }] })
  assert.equal(badQty.status, 400)

  const tooMany = await sendMail({
    userId: p.userId,
    title: 'x',
    attachments: Array.from({ length: 13 }, () => ({ type: 'currency', id: 'lingshi', n: 1 })),
  })
  assert.equal(tooMany.status, 400)

  // 全部被拒 => 邮箱里没有新发的信（只剩注册时那封自动补偿）
  assert.deepEqual(sent(await mailbox(p.token)), [])
})

test('单人发信：目标不存在 / 是管理员 => 404 player_not_found', async () => {
  const missing = await sendMail({ userId: 'nobody_at_all', title: 'x' })
  assert.equal(missing.status, 404)
  assert.equal(missing.json.error, 'player_not_found')

  const admin = await sendMail({ userId: 'admin:admin', title: 'x' })
  assert.equal(admin.status, 404)
})

test('过期信：拉到时就已过期 => 不投给玩家（也不出现在邮箱里）', async () => {
  freeze(FROZEN)
  const p = await guest('mail-expire-dev')
  // 发一封「昨天就过期」的信
  const r = await sendMail({ userId: p.userId, title: '过期信', expiresAt: FROZEN - D })
  assert.equal(r.status, 200)
  assert.deepEqual(sent(await mailbox(p.token)), [])

  // 未过期的正常收
  const ok = await sendMail({ userId: p.userId, title: '有效信', expiresAt: FROZEN + D })
  assert.equal(ok.status, 200)
  const mails = sent(await mailbox(p.token))
  assert.equal(mails.length, 1)
  assert.equal(mails[0].title, '有效信')
  assert.equal(mails[0].expiresAt, FROZEN + D)
})

test('无附件公告信：attachments 为空数组，玩家侧照常可读', async () => {
  const p = await guest('mail-notice-dev')
  await sendMail({ userId: p.userId, title: '停机公告', body: '今夜三更停机维护。' })
  const mails = sent(await mailbox(p.token))
  assert.equal(mails.length, 1)
  assert.deepEqual(mails[0].attachments, [])
  assert.equal(mails[0].claimed, false)
})

test('新注册玩家：注册即按补偿模版自动收到一封，老账号重登不重复', async () => {
  freeze(FROZEN)
  const p = await guest('mail-welcome-auto')
  const box = await mailbox(p.token)
  const comp = box.filter((m) => m.title === '开服补偿')
  assert.equal(comp.length, 1, '新注册应各得一封补偿')
  assert.deepEqual(comp[0].attachments, [{ type: 'currency', id: 'lingshi', n: 5000 }])
  assert.equal(comp[0].claimed, false)
  assert.equal(comp[0].createdAt, FROZEN)

  // 同一账号再次登录：不是新注册，不再投递
  const again = await guest('mail-welcome-auto')
  assert.equal(again.userId, p.userId)
  assert.equal((await mailbox(p.token)).filter((m) => m.title === '开服补偿').length, 1)
})

test('补偿模版读写：默认回落 → 后台保存自定义 → 新注册按新模版收信', async () => {
  // 尚未自定义：GET 回默认模版（isDefault=true）
  const before = await call('GET', '/api/admin/mail-template', { token: ADMIN_TOKEN })
  assert.equal(before.status, 200)
  assert.equal(before.json.isDefault, true)
  assert.equal(before.json.template.title, '开服补偿')

  // 保存自定义模版
  const saved = await call('POST', '/api/admin/mail-template', {
    token: ADMIN_TOKEN,
    body: { template: { title: '入服礼', body: '道友请收。', attachments: [{ type: 'currency', id: 'lingshi', n: 888 }] } },
  })
  assert.equal(saved.status, 200)
  assert.equal(saved.json.isDefault, false)

  // 非管理员进不来；坏模版 400
  assert.equal((await call('GET', '/api/admin/mail-template')).status, 401)
  const bad = await call('POST', '/api/admin/mail-template', {
    token: ADMIN_TOKEN,
    body: { template: { title: '  ', attachments: [] } },
  })
  assert.equal(bad.status, 400)
  assert.equal(bad.json.error, 'invalid_mail_template')

  // 此后新注册玩家按新模版收信
  freeze(FROZEN)
  const p = await guest('mail-template-new')
  const box = await mailbox(p.token)
  const got = box.find((m) => m.title === '入服礼')
  assert.ok(got)
  assert.deepEqual(got.attachments, [{ type: 'currency', id: 'lingshi', n: 888 }])
})
