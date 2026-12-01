// 社交端到端：玩家检索 → 加好友（双向确认）→ 私聊 / 世界频道 / 好友赠礼。
//
// 起一个临时服务（每文件独立临时库），时钟按 mail.test.mjs 同款做法逐用例冻结、afterEach 还原。
// 断言只落在接口契约上：状态码 / 错误码 / 关系对称性 / 频道可见性 / 赠礼落到对方邮箱。
import { after, afterEach, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from './index.mjs'
import { playerNameOf } from './save.mjs'

const FROZEN = 1_700_000_000_000

let server
let base
let tmpDir

before(async () => {
  tmpDir = mkdtempSync(join(tmpdir(), 'guixu-social-'))
  server = createServer({ dbPath: join(tmpDir, 'db.json') })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${server.address().port}`
})

after(async () => {
  await new Promise((r) => server.close(r))
  rmSync(tmpDir, { recursive: true, force: true })
})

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

async function guest(deviceId) {
  const r = await call('POST', '/api/auth/guest', { body: { deviceId } })
  assert.equal(r.status, 200)
  return { userId: r.json.userId, token: r.json.sessionToken }
}

async function friends(token) {
  const r = await call('GET', '/api/social/friends', { token })
  assert.equal(r.status, 200)
  return r.json.book
}

/** 让 a、b 结为好友（a 请求、b 接受） */
async function befriend(a, b) {
  const req = await call('POST', '/api/social/friend/request', { token: a.token, body: { userId: b.userId } })
  assert.equal(req.status, 200)
  assert.equal(req.json.ok, true)
  const acc = await call('POST', '/api/social/friend/accept', { token: b.token, body: { userId: a.userId } })
  assert.equal(acc.status, 200)
  assert.equal(acc.json.ok, true)
}

test('鉴权：社交接口一律要玩家 token', async () => {
  assert.equal((await call('GET', '/api/social/friends')).status, 401)
  assert.equal((await call('GET', '/api/social/players?q=x')).status, 401)
  assert.equal((await call('POST', '/api/social/friend/request', { body: { userId: 'x' } })).status, 401)
  assert.equal((await call('POST', '/api/social/chat', { body: { channel: 'world', text: 'hi' } })).status, 401)
  assert.equal((await call('GET', '/api/social/chat?channel=world')).status, 401)
  assert.equal((await call('POST', '/api/social/gift', { body: { userId: 'x', amount: 1 } })).status, 401)
})

test('玩家检索：按账号 / 昵称命中，空 q 回空表，不含自己', async () => {
  const me = await guest('social-search-me')
  const other = await guest('social-search-other')

  const empty = await call('GET', '/api/social/players?q=', { token: me.token })
  assert.equal(empty.status, 200)
  assert.deepEqual(empty.json.entries, [])

  // 按对方账号片段搜（账号是 22 字符，检索词上限 32 —— 不被昵称的 16 字上限截断）
  const hit = await call('GET', `/api/social/players?q=${encodeURIComponent(other.userId.slice(0, 20))}`, { token: me.token })
  assert.equal(hit.status, 200)
  assert.equal(hit.json.entries.length, 1)
  assert.equal(hit.json.entries[0].userId, other.userId)
  assert.ok(hit.json.entries[0].name)

  // 搜自己：结果里不含自己
  const self = await call('GET', `/api/social/players?q=${encodeURIComponent(me.userId.slice(0, 20))}`, { token: me.token })
  assert.deepEqual(self.json.entries, [])
})

test('好友：请求 → 对方 incoming → 接受 → 双方 friends 各一条', async () => {
  freeze(FROZEN)
  const a = await guest('social-friend-a')
  const b = await guest('social-friend-b')

  const req = await call('POST', '/api/social/friend/request', { token: a.token, body: { userId: b.userId } })
  assert.equal(req.json.ok, true)
  // 甲这侧：outgoing 有一条，friends 空
  assert.equal(req.json.book.outgoing.length, 1)
  assert.equal(req.json.book.outgoing[0].userId, b.userId)
  assert.equal(req.json.book.friends.length, 0)
  // 乙这侧：incoming 有一条
  const bBook = await friends(b.token)
  assert.equal(bBook.incoming.length, 1)
  assert.equal(bBook.incoming[0].userId, a.userId)

  // 重复请求：直接拒（已在 outgoing）
  const dup = await call('POST', '/api/social/friend/request', { token: a.token, body: { userId: b.userId } })
  assert.equal(dup.json.ok, false)

  // 乙接受
  const acc = await call('POST', '/api/social/friend/accept', { token: b.token, body: { userId: a.userId } })
  assert.equal(acc.json.ok, true)
  assert.equal(acc.json.book.friends.length, 1)
  assert.equal(acc.json.book.friends[0].userId, a.userId)
  assert.equal(acc.json.book.incoming.length, 0)

  // 甲这侧：outgoing 被清、friends 一条（关系对称）
  const aBook = await friends(a.token)
  assert.equal(aBook.friends.length, 1)
  assert.equal(aBook.friends[0].userId, b.userId)
  assert.equal(aBook.outgoing.length, 0)
})

test('好友：拒绝只摘请求，不产生关系', async () => {
  const a = await guest('social-reject-a')
  const b = await guest('social-reject-b')
  await call('POST', '/api/social/friend/request', { token: a.token, body: { userId: b.userId } })
  const rej = await call('POST', '/api/social/friend/reject', { token: b.token, body: { userId: a.userId } })
  assert.equal(rej.json.ok, true)
  assert.equal(rej.json.book.incoming.length, 0)
  assert.equal(rej.json.book.friends.length, 0)
  const aBook = await friends(a.token)
  assert.equal(aBook.outgoing.length, 0)
  assert.equal(aBook.friends.length, 0)
})

test('好友：解除后两边都摘掉', async () => {
  const a = await guest('social-remove-a')
  const b = await guest('social-remove-b')
  await befriend(a, b)
  const rm = await call('POST', '/api/social/friend/remove', { token: a.token, body: { userId: b.userId } })
  assert.equal(rm.json.ok, true)
  assert.equal(rm.json.book.friends.length, 0)
  assert.equal((await friends(b.token)).friends.length, 0)
})

test('加好友：目标不存在 / 管理员 => 404', async () => {
  const a = await guest('social-bad-target')
  const missing = await call('POST', '/api/social/friend/request', { token: a.token, body: { userId: 'nobody_here' } })
  assert.equal(missing.status, 404)
  assert.equal(missing.json.error, 'player_not_found')
  const admin = await call('POST', '/api/social/friend/request', { token: a.token, body: { userId: 'admin:admin' } })
  assert.equal(admin.status, 404)
})

test('世界频道：发消息 → 拉取可见；空文本 400；限流拒第二条', async () => {
  freeze(FROZEN)
  const a = await guest('social-world-a')

  const send = await call('POST', '/api/social/chat', { token: a.token, body: { channel: 'world', text: '  各位道友，别来无恙  ' } })
  assert.equal(send.status, 200)
  assert.equal(send.json.ok, true)
  assert.equal(send.json.message.text, '各位道友，别来无恙')
  assert.equal(send.json.message.from, a.userId)
  assert.equal(send.json.message.at, FROZEN)

  const got = await call('GET', '/api/social/chat?channel=world', { token: a.token })
  assert.equal(got.status, 200)
  assert.equal(got.json.messages.length, 1)
  assert.equal(got.json.messages[0].text, '各位道友，别来无恙')

  const empty = await call('POST', '/api/social/chat', { token: a.token, body: { channel: 'world', text: '   ' } })
  assert.equal(empty.status, 400)
  assert.equal(empty.json.error, 'empty_message')

  // 冷却未过：拒（冷却 3s，此刻 0ms）
  const tooFast = await call('POST', '/api/social/chat', { token: a.token, body: { channel: 'world', text: '再补一句' } })
  assert.equal(tooFast.status, 200)
  assert.equal(tooFast.json.ok, false)

  // 冷却过后可再发
  freeze(FROZEN + 4000)
  const again = await call('POST', '/api/social/chat', { token: a.token, body: { channel: 'world', text: '再补一句' } })
  assert.equal(again.json.ok, true)
  const got2 = await call('GET', '/api/social/chat?channel=world', { token: a.token })
  assert.equal(got2.json.messages.length, 2)
  assert.equal(got2.json.messages[0].text, '再补一句') // 新在前
})

test('私聊：非好友 403 not_friend；结为好友后可收发；非参与者 403', async () => {
  const a = await guest('social-dm-a')
  const b = await guest('social-dm-b')
  const c = await guest('social-dm-c')

  const ch = (x, y) => `dm:${[x, y].sort().join('|')}`
  const ab = ch(a.userId, b.userId)

  // 未结好友：发私聊被拒
  const deny = await call('POST', '/api/social/chat', { token: a.token, body: { channel: ab, text: '在吗' } })
  assert.equal(deny.status, 403)
  assert.equal(deny.json.error, 'not_friend')

  await befriend(a, b)

  const send = await call('POST', '/api/social/chat', { token: a.token, body: { channel: ab, text: '在吗' } })
  assert.equal(send.json.ok, true)

  // 双方都能拉
  const bGot = await call('GET', `/api/social/chat?channel=${encodeURIComponent(ab)}`, { token: b.token })
  assert.equal(bGot.json.messages.length, 1)
  assert.equal(bGot.json.messages[0].text, '在吗')

  // 非参与者 c：拉被拒
  const cGot = await call('GET', `/api/social/chat?channel=${encodeURIComponent(ab)}`, { token: c.token })
  assert.equal(cGot.status, 403)
  // 非参与者 c：发被拒
  const cSend = await call('POST', '/api/social/chat', { token: c.token, body: { channel: ab, text: '插一句' } })
  assert.equal(cSend.status, 403)

  // 坏频道 400
  const bad = await call('GET', '/api/social/chat?channel=dm:only-one', { token: a.token })
  assert.equal(bad.status, 400)
  assert.equal(bad.json.error, 'invalid_channel')
})

test('playerNameOf：从存档分片 player 读出原始道号；坏值一律回落空串', () => {
  const bundle = (player) => ({ shards: { player } })
  assert.equal(playerNameOf(bundle(JSON.stringify({ name: '青云子' }))), '青云子')
  // 原样返回（含控制字符 / 首尾空格），由调用方 cleanName 收口 —— 本模块零依赖
  assert.equal(playerNameOf(bundle(JSON.stringify({ name: '  阿\u0000飞 ' }))), '  阿\u0000飞 ')
  // 缺分片 / 分片非字符串 / 坏 JSON / name 非字符串 → ''
  assert.equal(playerNameOf({}), '')
  assert.equal(playerNameOf({ shards: {} }), '')
  assert.equal(playerNameOf({ shards: { player: 123 } }), '')
  assert.equal(playerNameOf(bundle('{ not json')), '')
  assert.equal(playerNameOf(bundle(JSON.stringify({ name: 42 }))), '')
  assert.equal(playerNameOf(bundle(JSON.stringify({}))), '')
  assert.equal(playerNameOf(null), '')
})

test('展示名：玩家自定义道号随存档上传生效（世界频道 / 检索 / 好友）', async () => {
  const a = await guest('social-dao-a')
  const b = await guest('social-dao-b')

  // 道号只在存档分片 player 里：上传一份带自定义道号的云存档
  const put = await call('PUT', '/api/save', {
    token: a.token,
    body: { bundle: { shards: { player: JSON.stringify({ name: '青云子' }) } }, savedAt: FROZEN },
  })
  assert.equal(put.status, 200)

  // 世界频道：展示名是自定义道号（此前取登录档案昵称 = 「TapTap 用户」）
  const send = await call('POST', '/api/social/chat', { token: a.token, body: { channel: 'world', text: '见过诸位' } })
  assert.equal(send.json.ok, true)
  assert.equal(send.json.message.name, '青云子')

  // 检索：按自定义道号能搜到，回包里也是道号
  const hit = await call('GET', `/api/social/players?q=${encodeURIComponent('青云子')}`, { token: b.token })
  assert.equal(hit.status, 200)
  assert.equal(hit.json.entries.length, 1)
  assert.equal(hit.json.entries[0].userId, a.userId)
  assert.equal(hit.json.entries[0].name, '青云子')

  // 好友请求：对方 incoming 里记的也是自定义道号
  const req = await call('POST', '/api/social/friend/request', { token: a.token, body: { userId: b.userId } })
  assert.equal(req.json.ok, true)
  const book = await friends(b.token)
  assert.equal(book.incoming.length, 1)
  assert.equal(book.incoming[0].name, '青云子')
})

test('好友赠礼：非好友 403；好友赠礼落到对方邮箱（灵石附件）；额度用尽即拒', async () => {
  freeze(FROZEN)
  const a = await guest('social-gift-a')
  const b = await guest('social-gift-b')

  // 非好友：拒
  const deny = await call('POST', '/api/social/gift', { token: a.token, body: { userId: b.userId, amount: 100 } })
  assert.equal(deny.status, 403)
  assert.equal(deny.json.error, 'not_friend')

  await befriend(a, b)

  const g = await call('POST', '/api/social/gift', { token: a.token, body: { userId: b.userId, amount: 1234 } })
  assert.equal(g.status, 200)
  assert.equal(g.json.ok, true)
  assert.equal(g.json.book.giftCount, 1)

  // 对方邮箱收到一封「好友赠礼」，附件是 1234 灵石
  // （注册时另有一封「开服补偿」自动投递，按标题取「好友赠礼」这封）
  const box = await call('GET', '/api/mail', { token: b.token })
  assert.equal(box.status, 200)
  const giftMail = box.json.mails.find((m) => m.title === '好友赠礼')
  assert.ok(giftMail)
  assert.deepEqual(giftMail.attachments, [{ type: 'currency', id: 'lingshi', n: 1234 }])
  assert.equal(giftMail.claimed, false)

  // 非法数量 400
  const badAmount = await call('POST', '/api/social/gift', { token: a.token, body: { userId: b.userId, amount: 0 } })
  assert.equal(badAmount.status, 400)
  assert.equal(badAmount.json.error, 'invalid_amount')

  // 用尽每日额度（上限 10，已用 1）：再赠 9 次后第 10 次被拒
  for (let i = 0; i < 9; i++) {
    const r = await call('POST', '/api/social/gift', { token: a.token, body: { userId: b.userId, amount: 1 } })
    assert.equal(r.json.ok, true)
  }
  const over = await call('POST', '/api/social/gift', { token: a.token, body: { userId: b.userId, amount: 1 } })
  assert.equal(over.status, 200)
  assert.equal(over.json.ok, false)
  assert.equal((await friends(a.token)).giftCount, 10)

  // 跨日：额度重置
  freeze(FROZEN + 86400000)
  const nextDay = await call('POST', '/api/social/gift', { token: a.token, body: { userId: b.userId, amount: 1 } })
  assert.equal(nextDay.json.ok, true)
})
