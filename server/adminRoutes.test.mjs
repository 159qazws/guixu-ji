// 后台新增接口的端到端测试：用 node:http 起临时端口，独立临时库。
//
// 覆盖 s2 挂载的全部 /api/admin/* 新路由：管理员增删、排行榜、世界 BOSS 重开、
// 邮件巡查与撤回、社交巡查与删帖、玩家详情富化、CSV 导出、审计留痕。
//
// 与 api.test.mjs 分开另起实例：那条用例链已在 admin-db.json 里积累了若干账号，
// 这里要一份干净的库来断言「计数类」结果。
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from './index.mjs'

let server
let base
let tmpDir

// 用 ADMIN_TOKEN 走救援通道：免改密、不进账号体系，专注测路由本身。
const ADMIN_TOKEN = 'admin-routes-token'

before(async () => {
  tmpDir = mkdtempSync(join(tmpdir(), 'guixu-admin-routes-'))
  server = createServer({ dbPath: join(tmpDir, 'db.json'), env: { ADMIN_TOKEN } })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${server.address().port}`
})

after(async () => {
  await new Promise((r) => server.close(r))
  rmSync(tmpDir, { recursive: true, force: true })
})

async function call(method, path, { body, token } = {}) {
  const headers = {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (token) headers['Authorization'] = `Bearer ${token}`
  const res = await fetch(base + path, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body),
  })
  let json = null
  try { json = await res.json() } catch { /* 无体 */ }
  return { status: res.status, json }
}

/** 后台接口调用（带 ADMIN_TOKEN）。 */
const admin = (method, path, body) => call(method, path, { body, token: ADMIN_TOKEN })

/** 造一个游客玩家，回 { userId, token }。 */
async function guest(deviceId) {
  const r = await call('POST', '/api/auth/guest', { body: { deviceId } })
  assert.equal(r.status, 200)
  return { userId: r.json.userId, token: r.json.sessionToken }
}

test('后台新接口：无 token 一律 401', async () => {
  const paths = [
    ['GET', '/api/admin/admins'], ['POST', '/api/admin/admins'],
    ['POST', '/api/admin/admins/delete'],
    ['GET', '/api/admin/leaderboard'], ['POST', '/api/admin/leaderboard/reset'],
    ['GET', '/api/admin/worldboss'], ['POST', '/api/admin/worldboss/reopen'],
    ['GET', '/api/admin/mail'], ['POST', '/api/admin/mail/revoke'],
    ['GET', '/api/admin/social/friends'], ['GET', '/api/admin/social/chat'],
    ['POST', '/api/admin/social/chat/delete'],
    ['GET', '/api/admin/audit'], ['GET', '/api/admin/export/players.csv'],
  ]
  for (const [method, path] of paths) {
    const r = await call(method, path, { body: method === 'POST' ? {} : undefined })
    assert.equal(r.status, 401, `${method} ${path}`)
    assert.equal(r.json.error, 'unauthorized')
  }
})

test('管理员：列表 / 新增 / 重复 409 / 弱密码 400 / 删除', async () => {
  // 先登录一次触发预置 admin，再进列表
  const login = await admin('POST', '/api/admin/login', { username: 'admin', password: '123456' })
  assert.equal(login.status, 200)

  const list = await admin('GET', '/api/admin/admins')
  assert.equal(list.status, 200)
  assert.ok(list.json.entries.some((a) => a.username === 'admin'))
  // 列表项绝不带口令字段
  assert.equal(JSON.stringify(list.json.entries).includes('hash'), false)

  const weak = await admin('POST', '/api/admin/admins', { username: 'ops2', password: '123' })
  assert.equal(weak.status, 400)
  assert.equal(weak.json.error, 'weak_password')

  const bad = await admin('POST', '/api/admin/admins', { username: 'a b', password: 'good-pass-1' })
  assert.equal(bad.status, 400)
  assert.equal(bad.json.error, 'invalid_username')

  const created = await admin('POST', '/api/admin/admins', { username: 'ops2', password: 'good-pass-1' })
  assert.equal(created.status, 200)
  assert.equal(created.json.username, 'ops2')

  const dup = await admin('POST', '/api/admin/admins', { username: 'ops2', password: 'good-pass-1' })
  assert.equal(dup.status, 409)
  assert.equal(dup.json.error, 'admin_exists')

  // 新管理员可登录（且不强制改密）
  const opsLogin = await admin('POST', '/api/admin/login', { username: 'ops2', password: 'good-pass-1' })
  assert.equal(opsLogin.status, 200)
  assert.equal(opsLogin.json.mustChangePassword, false)

  const del = await admin('POST', '/api/admin/admins/delete', { username: 'ops2' })
  assert.equal(del.status, 200)
  const after = await admin('GET', '/api/admin/admins')
  assert.equal(after.json.entries.some((a) => a.username === 'ops2'), false)

  // 删已不存在的 → 404
  assert.equal((await admin('POST', '/api/admin/admins/delete', { username: 'ops2' })).status, 404)
})

test('管理员：会话身份不能删自己', async () => {
  const login = await call('POST', '/api/admin/login', { body: { username: 'admin', password: '123456' } })
  assert.equal(login.status, 200)
  const tk = login.json.adminToken
  // 预置账号首次登录强制改密：先改密才能进其它接口
  const changed = await call('POST', '/api/admin/password', {
    token: tk, body: { oldPassword: '123456', newPassword: 'admin-pass-1' },
  })
  assert.equal(changed.status, 200)

  const self = await call('POST', '/api/admin/admins/delete', { token: tk, body: { username: 'admin' } })
  assert.equal(self.status, 400)
  assert.equal(self.json.error, 'cannot_delete_self')
})

test('排行榜：三榜总览 + 清零某玩家', async () => {
  const g = await guest('lb-admin-dev')
  await call('POST', '/api/leaderboard', { token: g.token, body: { towerFloor: 50, power: 7, realmIdx: 2, name: '打榜人' } })

  const view = await admin('GET', '/api/admin/leaderboard')
  assert.equal(view.status, 200)
  assert.ok(view.json.total >= 1)
  const hit = view.json.tower.find((e) => e.userId === g.userId)
  assert.ok(hit)
  assert.equal(hit.value, 50)

  await admin('POST', '/api/admin/leaderboard/reset', { userId: g.userId })
  const after = await admin('GET', '/api/admin/leaderboard')
  const cleared = after.json.tower.find((e) => e.userId === g.userId)
  assert.equal(cleared.value, 0)
  assert.equal(cleared.name, '打榜人') // 保留昵称

  // 不存在的玩家 → 404
  assert.equal((await admin('POST', '/api/admin/leaderboard/reset', { userId: 'nobody' })).status, 404)
})

test('世界 BOSS：读取全服账 + 重开本期', async () => {
  const before = await admin('GET', '/api/admin/worldboss')
  assert.equal(before.status, 200)
  assert.ok(before.json.cycleId)
  assert.deepEqual(before.json.hits, [])

  const reopen = await admin('POST', '/api/admin/worldboss/reopen')
  assert.equal(reopen.status, 200)
  assert.equal(reopen.json.ok, true)
  assert.ok(reopen.json.cycleId)
})

test('邮件：查看某玩家邮箱 + 撤回', async () => {
  const g = await guest('mail-admin-dev')
  const sent = await admin('POST', '/api/admin/mail', { userId: g.userId, title: '补偿', body: '一点心意' })
  assert.equal(sent.status, 200)

  const box = await admin('GET', `/api/admin/mail?userId=${encodeURIComponent(g.userId)}`)
  assert.equal(box.status, 200)
  // 邮箱里除这封「补偿」外，还有注册时自动投递的「开服补偿」，故按标题取
  const target = box.json.entries.find((m) => m.title === '补偿')
  assert.ok(target)
  const mailId = target.id

  const revoke = await admin('POST', '/api/admin/mail/revoke', { userId: g.userId, mailId })
  assert.equal(revoke.status, 200)
  assert.equal(revoke.json.removed, 1)

  const after = await admin('GET', `/api/admin/mail?userId=${encodeURIComponent(g.userId)}`)
  assert.equal(after.json.entries.find((m) => m.title === '补偿'), undefined)

  // 撤回不存在的 → 404
  assert.equal((await admin('POST', '/api/admin/mail/revoke', { userId: g.userId, mailId: 'nope' })).status, 404)
})

test('社交：好友巡查 + 频道消息查看与删帖', async () => {
  const a = await guest('soc-admin-a')
  const b = await guest('soc-admin-b')
  await call('POST', '/api/social/friend/request', { token: a.token, body: { userId: b.userId } })
  await call('POST', '/api/social/friend/accept', { token: b.token, body: { userId: a.userId } })

  const friends = await admin('GET', `/api/admin/social/friends?userId=${encodeURIComponent(a.userId)}`)
  assert.equal(friends.status, 200)
  assert.equal(friends.json.book.friends.length, 1)
  assert.equal(friends.json.book.friends[0].userId, b.userId)

  const posted = await call('POST', '/api/social/chat', { token: a.token, body: { channel: 'world', text: '违规发言' } })
  assert.equal(posted.status, 200)
  const msgId = posted.json.message.id

  const chat = await admin('GET', '/api/admin/social/chat?channel=world')
  assert.equal(chat.status, 200)
  assert.ok(chat.json.messages.some((m) => m.id === msgId))

  const del = await admin('POST', '/api/admin/social/chat/delete', { channel: 'world', messageId: msgId })
  assert.equal(del.status, 200)
  const after = await admin('GET', '/api/admin/social/chat?channel=world')
  assert.equal(after.json.messages.some((m) => m.id === msgId), false)

  // 非法频道 → 400
  assert.equal((await admin('GET', '/api/admin/social/chat?channel=bogus')).status, 400)
})

test('玩家详情：rich=1 回富化摘要，缺省不回', async () => {
  const g = await guest('rich-dev')
  await call('PUT', '/api/save', {
    token: g.token,
    body: {
      savedAt: 100,
      bundle: {
        magic: 'guixu-save', version: '1.0.0', savedAt: 100,
        shards: {
          player: JSON.stringify({ name: '富化甲', major: 3, sub: 1 }),
          resources: JSON.stringify({ spiritStone: { m: 1, e: 2 } }),
          inventory: JSON.stringify({ items: [1, 2] }),
        },
      },
    },
  })

  const plain = await admin('GET', `/api/admin/player/${encodeURIComponent(g.userId)}`)
  assert.equal(plain.status, 200)
  assert.equal(plain.json.rich, null)

  const rich = await admin('GET', `/api/admin/player/${encodeURIComponent(g.userId)}?rich=1`)
  assert.equal(rich.status, 200)
  assert.ok(rich.json.rich)
  assert.equal(rich.json.rich.name, '富化甲')
  assert.equal(rich.json.rich.counts.items, 2)
  assert.equal(rich.json.rich.shards.player.major, 3)
})

test('CSV 导出：回表头 + 行，筛选口径与列表一致', async () => {
  const g = await guest('csv-dev')
  const r = await admin('GET', `/api/admin/export/players.csv?q=${encodeURIComponent(g.userId)}`)
  assert.equal(r.status, 200)
  assert.equal(r.json.filename, 'players.csv')
  assert.ok(r.json.count >= 1)
  const lines = r.json.text.split('\r\n')
  assert.match(lines[0], /^userId,昵称,类型/)
  assert.ok(lines.some((l) => l.includes(g.userId)))
})

test('审计：写操作留痕，可按 action 过滤查询', async () => {
  const g = await guest('audit-dev')
  // 制造一次改档（改前需先有云存档）
  await call('PUT', '/api/save', {
    token: g.token,
    body: { savedAt: 1, bundle: { magic: 'guixu-save', version: '1.0.0', savedAt: 1, shards: { resources: JSON.stringify({}) } } },
  })
  const ops = await admin('POST', `/api/admin/player/${encodeURIComponent(g.userId)}/ops`, { addStone: 10 })
  assert.equal(ops.status, 200)

  const audit = await admin('GET', '/api/admin/audit?action=player.ops')
  assert.equal(audit.status, 200)
  assert.ok(audit.json.total >= 1)
  const hit = audit.json.entries.find((e) => e.target === g.userId)
  assert.ok(hit)
  assert.equal(hit.action, 'player.ops')
  assert.equal(hit.actor, 'ADMIN_TOKEN') // 救援通道无用户名
  assert.match(hit.summary, /addStone/)

  // 审计行权限：玩家 token 不能读
  assert.equal((await call('GET', '/api/admin/audit', { token: g.token })).status, 401)
})
