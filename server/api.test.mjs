// 接口级测试：用 node:http 起临时端口（0 端口自动分配），每文件独立临时库。
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from './index.mjs'

let server
let base
let adminServer
let adminBase
let tmpDir

// 运营后台测试用的管理员口令（仅测试内使用，不代表生产取值）。
const ADMIN_TOKEN = 'test-admin-token'

before(async () => {
  tmpDir = mkdtempSync(join(tmpdir(), 'guixu-server-'))
  // env 传空对象 => 无 TAPTAP_CLIENT_ID => mock 模式，且未配 ADMIN_TOKEN（用于验证后台默认关闭）。
  server = createServer({ dbPath: join(tmpDir, 'db.json'), env: {} })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${server.address().port}`

  // 另起一个配了 ADMIN_TOKEN 的实例（独立库），专测运营后台的接口与鉴权。
  adminServer = createServer({
    dbPath: join(tmpDir, 'admin-db.json'),
    env: { ADMIN_TOKEN },
  })
  await new Promise((r) => adminServer.listen(0, '127.0.0.1', r))
  adminBase = `http://127.0.0.1:${adminServer.address().port}`
})

after(async () => {
  await new Promise((r) => adminServer.close(r))
  await new Promise((r) => server.close(r))
  rmSync(tmpDir, { recursive: true, force: true })
})

async function callAt(origin, method, path, { body, token } = {}) {
  const headers = {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (token) headers['Authorization'] = `Bearer ${token}`
  const res = await fetch(origin + path, {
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
  return { status: res.status, json, headers: res.headers }
}

function call(method, path, opts) {
  return callAt(base, method, path, opts)
}

async function guestToken(deviceId) {
  const r = await call('POST', '/api/auth/guest', { body: { deviceId } })
  assert.equal(r.status, 200)
  return r.json.sessionToken
}

test('health 返回 ok 与 mock 模式', async () => {
  const r = await call('GET', '/api/health')
  assert.equal(r.status, 200)
  assert.equal(r.json.ok, true)
  assert.equal(r.json.mode, 'mock')
  assert.ok(typeof r.json.time === 'number')
})

test('CORS 预检与响应头', async () => {
  const preflight = await call('OPTIONS', '/api/save')
  assert.equal(preflight.status, 204)
  assert.equal(preflight.headers.get('access-control-allow-origin'), '*')
  assert.match(preflight.headers.get('access-control-allow-headers') ?? '', /Authorization/)
  const r = await call('GET', '/api/health')
  assert.equal(r.headers.get('access-control-allow-origin'), '*')
})

test('游客：同 deviceId 两次 => 同一 userId，token 不同', async () => {
  const a = await call('POST', '/api/auth/guest', { body: { deviceId: 'dev-A' } })
  const b = await call('POST', '/api/auth/guest', { body: { deviceId: 'dev-A' } })
  assert.equal(a.json.kind, 'guest')
  assert.equal(a.json.userId, b.json.userId)
  assert.notEqual(a.json.sessionToken, b.json.sessionToken)
  assert.ok(a.json.profile.name)

  const c = await call('POST', '/api/auth/guest', { body: { deviceId: 'dev-B' } })
  assert.notEqual(a.json.userId, c.json.userId)
})

test('鉴权：无 token 访问 /api/save => 401', async () => {
  const get = await call('GET', '/api/save')
  assert.equal(get.status, 401)
  assert.equal(get.json.error, 'unauthorized')
  const put = await call('PUT', '/api/save', { body: { bundle: {}, savedAt: 1 } })
  assert.equal(put.status, 401)
})

test('存档：版本号写服务端时钟，冲突按 baseStamp 判定', async () => {
  const token = await guestToken('save-device')

  // 首次上传：无 baseStamp => 不判冲突，版本号取服务端时钟（客户端传的 savedAt 不再参与排序）
  const first = await call('PUT', '/api/save', { token, body: { bundle: { hp: 999 }, savedAt: 200 } })
  assert.equal(first.status, 200)
  assert.ok(Number.isFinite(first.json.savedAt) && first.json.savedAt > 200)
  assert.ok(first.json.size > 0)

  // 拿着过期的基准再推 => 判冲突，交回服务端版本号，不覆盖
  const stale = await call('PUT', '/api/save', {
    token,
    body: { bundle: { hp: 1 }, savedAt: 100, baseStamp: first.json.savedAt - 1 },
  })
  assert.equal(stale.status, 200)
  assert.equal(stale.json.conflict, true)
  assert.equal(stale.json.serverSavedAt, first.json.savedAt)

  const got = await call('GET', '/api/save', { token })
  assert.equal(got.status, 200)
  assert.equal(got.json.savedAt, first.json.savedAt)
  assert.deepEqual(got.json.bundle, { hp: 999 })

  // 拿正确的基准推 => 放行，版本号再推新
  const fresh = await call('PUT', '/api/save', {
    token,
    body: { bundle: { hp: 1 }, savedAt: 100, baseStamp: first.json.savedAt },
  })
  assert.equal(fresh.status, 200)
  assert.equal(fresh.json.conflict, undefined)
  assert.ok(fresh.json.savedAt >= first.json.savedAt)
})

test('存档：无存档时 GET 返回 404 not_found', async () => {
  const token = await guestToken('empty-save-device')
  const r = await call('GET', '/api/save', { token })
  assert.equal(r.status, 404)
  assert.equal(r.json.error, 'not_found')
})

test('排行榜：同 userId 取最优、排序与 rank 正确、limit 生效', async () => {
  const tA = await guestToken('lb-A')
  const tB = await guestToken('lb-B')

  // A 先提交较低成绩
  const a1 = await call('POST', '/api/leaderboard', {
    token: tA,
    body: { towerFloor: 10, power: 100, realmIdx: 2, name: '甲' },
  })
  assert.equal(a1.json.ok, true)
  assert.equal(a1.json.rank, 1)

  // B 更高 => 排到第 1，A 掉到第 2
  const b1 = await call('POST', '/api/leaderboard', {
    token: tB,
    body: { towerFloor: 30, power: 50, realmIdx: 1, name: '乙' },
  })
  assert.equal(b1.json.rank, 1)

  // A 再提交更低的爬塔层数 => 不覆盖最优，仍是 10
  const a2 = await call('POST', '/api/leaderboard', {
    token: tA,
    body: { towerFloor: 5, power: 100, realmIdx: 2, name: '甲' },
  })
  assert.equal(a2.json.rank, 2)

  const tower = await call('GET', '/api/leaderboard?metric=tower')
  assert.equal(tower.status, 200)
  assert.equal(tower.json.entries.length, 2)
  assert.deepEqual(
    tower.json.entries.map((e) => [e.rank, e.name, e.value]),
    [
      [1, '乙', 30],
      [2, '甲', 10],
    ],
  )
  // 每条另带战力与境界实值：取任一条榜都看得到「这人在别的维度是什么水平」
  assert.deepEqual(
    tower.json.entries.map((e) => [e.name, e.power, e.realmIdx]),
    [
      ['乙', 50, 1],
      ['甲', 100, 2],
    ],
  )

  // limit 生效
  const limited = await call('GET', '/api/leaderboard?metric=tower&limit=1')
  assert.equal(limited.json.entries.length, 1)
  assert.equal(limited.json.entries[0].rank, 1)
  assert.equal(limited.json.entries[0].value, 30)

  // 另两条榜分开存：power 榜首是 A，realm 由于取大 A 为 2 仍居首
  const power = await call('GET', '/api/leaderboard?metric=power')
  assert.deepEqual(power.json.entries.map((e) => [e.name, e.value]), [['甲', 100], ['乙', 50]])
  const realm = await call('GET', '/api/leaderboard?metric=realm')
  assert.deepEqual(realm.json.entries.map((e) => [e.name, e.value]), [['甲', 2], ['乙', 1]])

  // 非法 metric => 400
  const bad = await call('GET', '/api/leaderboard?metric=nope')
  assert.equal(bad.status, 400)
  assert.equal(bad.json.error, 'invalid_metric')
})

test('排行榜：未鉴权提交 => 401', async () => {
  const r = await call('POST', '/api/leaderboard', { body: { towerFloor: 1 } })
  assert.equal(r.status, 401)
})

test('/api/me 返回当前用户资料', async () => {
  const token = await guestToken('me-device')
  const r = await call('GET', '/api/me', { token })
  assert.equal(r.status, 200)
  assert.equal(r.json.kind, 'guest')
  assert.equal(r.json.userId, (await call('POST', '/api/auth/guest', { body: { deviceId: 'me-device' } })).json.userId)
})

test('TapTap mock 流程：取码后首次 poll 即 ok 且用户确定', async () => {
  const dev = await call('POST', '/api/auth/tap/device')
  assert.equal(dev.status, 200)
  assert.ok(dev.json.deviceCode)
  assert.ok(dev.json.qrcodeUrl)
  assert.equal(dev.json.interval, 2)

  const poll = await call('GET', `/api/auth/tap/poll?deviceCode=${encodeURIComponent(dev.json.deviceCode)}`)
  assert.equal(poll.status, 200)
  assert.equal(poll.json.status, 'ok')
  assert.ok(poll.json.sessionToken)
  assert.ok(poll.json.userId)
  assert.ok(poll.json.profile.name)

  // 同一 deviceCode 再次 poll 仍是同一 userId（确定性假用户）
  const poll2 = await call('GET', `/api/auth/tap/poll?deviceCode=${encodeURIComponent(dev.json.deviceCode)}`)
  assert.equal(poll2.json.userId, poll.json.userId)
})

test('TapTap 一键登录：mock 模式下同一 code 必得同一账号，kind 为 tap', async () => {
  const a = await call('POST', '/api/auth/tap/mini', { body: { code: 'mini-code-1' } })
  assert.equal(a.status, 200)
  assert.equal(a.json.kind, 'tap')
  assert.ok(a.json.sessionToken)
  assert.ok(a.json.userId)

  const b = await call('POST', '/api/auth/tap/mini', { body: { code: 'mini-code-1' } })
  assert.equal(b.status, 200)
  assert.equal(b.json.userId, a.json.userId)
  assert.notEqual(b.json.sessionToken, a.json.sessionToken)

  const c = await call('POST', '/api/auth/tap/mini', { body: { code: 'mini-code-2' } })
  assert.notEqual(c.json.userId, a.json.userId)
})

test('TapTap 一键登录：缺 code => 400 invalid_code', async () => {
  const r = await call('POST', '/api/auth/tap/mini', { body: {} })
  assert.equal(r.status, 400)
  assert.equal(r.json.error, 'invalid_code')
})

// ── 运营后台（管理员）────────────────────────────────────────────

test('运营后台：无会话 / 玩家会话 / 错密码 => 401，且不区分账号是否存在', async () => {
  // 共享实例未配 ADMIN_TOKEN：只认管理员会话，不带 token 一律 401。
  const noHeader = await call('GET', '/api/admin/stats')
  assert.equal(noHeader.status, 401)
  assert.equal(noHeader.json.error, 'unauthorized')

  // 玩家会话进不了后台（两套身份的接口边界必须封死）。
  const cross = await call('GET', '/api/admin/stats', { token: await guestToken('admin-cross-1') })
  assert.equal(cross.status, 401)

  // 密码错与账号不存在同口径，都是 bad_credentials —— 不给账号枚举留缝隙。
  const badPwd = await call('POST', '/api/admin/login', { body: { username: 'admin', password: 'wrong' } })
  assert.equal(badPwd.status, 401)
  assert.equal(badPwd.json.error, 'bad_credentials')
  const badUser = await call('POST', '/api/admin/login', { body: { username: 'nobody', password: '123456' } })
  assert.equal(badUser.status, 401)
  assert.equal(badUser.json.error, 'bad_credentials')
})

test('运营后台：预置账号登录 → 服务端强制改密 → 改密后放行', async () => {
  // 预置账号 admin / 123456，登录即标记必须改密。
  const login = await call('POST', '/api/admin/login', { body: { username: 'admin', password: '123456' } })
  assert.equal(login.status, 200)
  assert.equal(login.json.mustChangePassword, true)
  assert.ok(login.json.adminToken)
  const tk = login.json.adminToken

  // 未改密前，数据接口一律 403 —— 强制改密落在服务端，不只是页面弹窗。
  const blocked = await call('GET', '/api/admin/stats', { token: tk })
  assert.equal(blocked.status, 403)
  assert.equal(blocked.json.error, 'password_change_required')
  const usersBlocked = await call('GET', '/api/admin/users', { token: tk })
  assert.equal(usersBlocked.status, 403)

  // 新密码太短 / 旧密码错 => 拒绝。
  const weak = await call('POST', '/api/admin/password', {
    token: tk, body: { oldPassword: '123456', newPassword: '123' },
  })
  assert.equal(weak.status, 400)
  assert.equal(weak.json.error, 'weak_password')
  const wrongOld = await call('POST', '/api/admin/password', {
    token: tk, body: { oldPassword: 'nope', newPassword: 'good-pass-1' },
  })
  assert.equal(wrongOld.status, 401)
  assert.equal(wrongOld.json.error, 'bad_old_password')

  const changed = await call('POST', '/api/admin/password', {
    token: tk, body: { oldPassword: '123456', newPassword: 'good-pass-1' },
  })
  assert.equal(changed.status, 200)
  assert.equal(changed.json.mustChangePassword, false)

  // 改完立刻能看数据，且统计与列表都不含管理员自己。
  const stats = await call('GET', '/api/admin/stats', { token: tk })
  assert.equal(stats.status, 200)
  const users = await call('GET', '/api/admin/users', { token: tk })
  assert.equal(users.status, 200)
  assert.ok(users.json.entries.every((e) => e.kind !== 'admin'))

  // 管理员会话不得当玩家 token 用。
  const asPlayer = await call('GET', '/api/me', { token: tk })
  assert.equal(asPlayer.status, 401)

  // 旧密码作废，新密码可用且不再要求改密。
  const oldLogin = await call('POST', '/api/admin/login', { body: { username: 'admin', password: '123456' } })
  assert.equal(oldLogin.status, 401)
  const newLogin = await call('POST', '/api/admin/login', { body: { username: 'admin', password: 'good-pass-1' } })
  assert.equal(newLogin.status, 200)
  assert.equal(newLogin.json.mustChangePassword, false)
})

test('运营后台：ADMIN_TOKEN 兜底 —— 免改密放行，并可重置密码救援', async () => {
  // 该实例配了 ADMIN_TOKEN：口令路径不进账号体系，不要求改密，直接放行。
  const viaToken = await callAt(adminBase, 'GET', '/api/admin/stats', { token: ADMIN_TOKEN })
  assert.equal(viaToken.status, 200)

  // 库里还没有 admin 账号 => 直接重置会 404（救援也得目标存在）。
  const missing = await callAt(adminBase, 'POST', '/api/admin/password', {
    token: ADMIN_TOKEN, body: { username: 'ghost', newPassword: 'whatever-1' },
  })
  assert.equal(missing.status, 404)
  assert.equal(missing.json.error, 'admin_not_found')

  // 先正常登录一次，把默认账号种出来（此时要求改密）……
  const login = await callAt(adminBase, 'POST', '/api/admin/login', {
    body: { username: 'admin', password: '123456' },
  })
  assert.equal(login.status, 200)
  assert.equal(login.json.mustChangePassword, true)
  // ……会话被改密闸挡住，而 ADMIN_TOKEN 不被挡（这正是「忘密码」的出路）。
  const blocked = await callAt(adminBase, 'GET', '/api/admin/stats', { token: login.json.adminToken })
  assert.equal(blocked.status, 403)

  // username 缺省即 admin；免旧密码。
  const reset = await callAt(adminBase, 'POST', '/api/admin/password', {
    token: ADMIN_TOKEN, body: { newPassword: 'rescued-pass-1' },
  })
  assert.equal(reset.status, 200)
  assert.equal(reset.json.username, 'admin')

  const after = await callAt(adminBase, 'POST', '/api/admin/login', {
    body: { username: 'admin', password: 'rescued-pass-1' },
  })
  assert.equal(after.status, 200)
  assert.equal(after.json.mustChangePassword, false)
  const ok = await callAt(adminBase, 'GET', '/api/admin/stats', { token: after.json.adminToken })
  assert.equal(ok.status, 200)
})

test('运营后台：缺省 / 错误 / 近似口令 => 401', async () => {
  const none = await callAt(adminBase, 'GET', '/api/admin/stats')
  assert.equal(none.status, 401)
  assert.equal(none.json.error, 'unauthorized')

  const wrong = await callAt(adminBase, 'GET', '/api/admin/stats', { token: 'not-the-token' })
  assert.equal(wrong.status, 401)

  // 与正确口令仅差末位（长度也不同）：定长比较必须直接判否。
  const nearly = await callAt(adminBase, 'GET', '/api/admin/stats', { token: ADMIN_TOKEN.slice(0, -1) })
  assert.equal(nearly.status, 401)

  // 两个后台接口都要过门禁。
  const usersDenied = await callAt(adminBase, 'GET', '/api/admin/users')
  assert.equal(usersDenied.status, 401)
})

test('运营后台：注册 / 拆份 / 真在玩 / 活跃 / 留存 / 趋势 / 最近注册', async () => {
  // 造两名游客 + 一名 TapTap（mock 一键登录）账号，其中只有游客 1 写了云存档。
  const g1 = await callAt(adminBase, 'POST', '/api/auth/guest', { body: { deviceId: 'admin-dev-1' } })
  const g2 = await callAt(adminBase, 'POST', '/api/auth/guest', { body: { deviceId: 'admin-dev-2' } })
  const tap = await callAt(adminBase, 'POST', '/api/auth/tap/mini', { body: { code: 'admin-code-1' } })
  assert.equal(g1.status, 200)
  assert.equal(tap.status, 200)
  assert.equal(tap.json.kind, 'tap')

  const put = await callAt(adminBase, 'PUT', '/api/save', {
    token: g1.json.sessionToken,
    body: { bundle: { magic: 'guixu-save', hp: 1 }, savedAt: 1 },
  })
  assert.equal(put.status, 200)

  const stats = await callAt(adminBase, 'GET', '/api/admin/stats', { token: ADMIN_TOKEN })
  assert.equal(stats.status, 200)
  assert.equal(stats.json.total, 3)
  assert.deepEqual(stats.json.byKind, { guest: 2, tap: 1 })
  assert.equal(stats.json.newToday, 3)
  assert.equal(stats.json.newLast7d, 3)
  assert.equal(stats.json.withSave, 1)
  // 登录即记活跃日 => 三人今天都算活跃（DAU 不要求先结算过）。
  assert.equal(stats.json.dau, 3)
  assert.equal(stats.json.wau, 3)
  assert.equal(stats.json.mau, 3)
  // 今日刚注册，观察期未满 => 留存分母为 0，率回 null 而非 0。
  assert.deepEqual(stats.json.retention.d1, { cohort: 0, kept: 0, rate: null })
  // 趋势末点即今日，且必须与 DAU 自洽。
  assert.equal(stats.json.series.length, 14)
  const last = stats.json.series[stats.json.series.length - 1]
  assert.equal(last.newUsers, 3)
  assert.equal(last.active, stats.json.dau)
  // 趋势的日号应与「今日」连续（后台与游戏内同一套北京日）。
  assert.equal(stats.json.today - last.day, 0)

  const users = await callAt(adminBase, 'GET', '/api/admin/users', { token: ADMIN_TOKEN })
  assert.equal(users.status, 200)
  assert.equal(users.json.total, 3)
  assert.equal(users.json.entries.length, 3)
  const ids = new Set(users.json.entries.map((e) => e.userId))
  assert.ok(ids.has(g1.json.userId) && ids.has(g2.json.userId) && ids.has(tap.json.userId))
  // 按注册时刻倒序（同时刻视为相等，只要不递增即可）。
  const stamps = users.json.entries.map((e) => e.createdAt)
  for (let i = 1; i < stamps.length; i++) assert.ok(stamps[i - 1] >= stamps[i])
  // 只回公开字段；游客 1 登录那天已落一笔活跃日，但没结算过 => 无「最后活跃时刻」。
  const entry = users.json.entries.find((e) => e.userId === g1.json.userId)
  assert.equal(entry.kind, 'guest')
  assert.equal(entry.activeDays, 1)
  assert.equal(entry.activeAt, null)
  assert.ok(entry.name)
  assert.ok(entry.createdAt > 0)

  // limit 生效（复用排行榜那套 clampLimit）。
  const limited = await callAt(adminBase, 'GET', '/api/admin/users?limit=2', { token: ADMIN_TOKEN })
  assert.equal(limited.json.entries.length, 2)
  assert.equal(limited.json.total, 3)
})

test('运营后台：重复登录不重复记活跃日', async () => {
  // 同一设备再登一次：仍是同一天，activeDays 不该增长成 2。
  const again = await callAt(adminBase, 'POST', '/api/auth/guest', { body: { deviceId: 'admin-dev-1' } })
  assert.equal(again.status, 200)
  const users = await callAt(adminBase, 'GET', '/api/admin/users?limit=200', { token: ADMIN_TOKEN })
  const entry = users.json.entries.find((e) => e.userId === again.json.userId)
  assert.equal(entry.activeDays, 1)
  // 注册数不因重复登录而增加。
  assert.equal(users.json.total, 3)
})

// ── 运营后台：改档 / 封禁 / 发奖 / 数值配置 ─────────────────────

test('运营后台：玩家检索 —— 空 q 等价最近注册，q 命中 userId / 昵称', async () => {
  const g = await callAt(adminBase, 'POST', '/api/auth/guest', { body: { deviceId: 'search-dev-1' } })
  const userId = g.json.userId

  const all = await callAt(adminBase, 'GET', '/api/admin/players?limit=200', { token: ADMIN_TOKEN })
  assert.equal(all.status, 200)
  assert.ok(all.json.total >= 4)
  assert.equal(all.json.entries.length, all.json.total) // 玩家数远小于 200 上限

  // 按 userId 精确命中
  const byId = await callAt(adminBase, 'GET', `/api/admin/players?q=${encodeURIComponent(userId)}`, { token: ADMIN_TOKEN })
  assert.equal(byId.json.entries.length, 1)
  assert.equal(byId.json.entries[0].userId, userId)
  assert.equal(byId.json.total, all.json.total) // total 始终是全量，不随 q 变

  // 无命中
  const none = await callAt(adminBase, 'GET', '/api/admin/players?q=zzz-no-such-player', { token: ADMIN_TOKEN })
  assert.equal(none.json.entries.length, 0)
})

test('运营后台：玩家详情 —— 有存档给摘要，无存档 hasSave=false', async () => {
  const g = await callAt(adminBase, 'POST', '/api/auth/guest', { body: { deviceId: 'ops-dev-1' } })
  const userId = g.json.userId
  const token = g.json.sessionToken

  // 无档阶段
  const empty = await callAt(adminBase, 'GET', `/api/admin/player/${encodeURIComponent(userId)}`, { token: ADMIN_TOKEN })
  assert.equal(empty.status, 200)
  assert.equal(empty.json.hasSave, false)
  assert.equal(empty.json.save, null)
  assert.equal(empty.json.player.userId, userId)

  // 写一份真存档（分片值是 JSON 字符串）
  await callAt(adminBase, 'PUT', '/api/save', {
    token,
    body: {
      bundle: {
        magic: 'guixu-save', version: '1.0.0', savedAt: 1,
        shards: {
          resources: JSON.stringify({ spiritStone: { m: 1, e: 3 } }),
          player: JSON.stringify({ major: 2, sub: 3 }),
          inventory: JSON.stringify({ items: [1], pills: { p_juqi: 1 } }),
        },
      },
      savedAt: 1,
    },
  })

  const detail = await callAt(adminBase, 'GET', `/api/admin/player/${encodeURIComponent(userId)}`, { token: ADMIN_TOKEN })
  assert.equal(detail.json.hasSave, true)
  assert.deepEqual(detail.json.save.spiritStone, { m: 1, e: 3 })
  assert.equal(detail.json.save.major, 2)
  assert.equal(detail.json.save.sub, 3)
  assert.equal(detail.json.save.items, 1)

  // 不存在的玩家 => 404
  const missing = await callAt(adminBase, 'GET', '/api/admin/player/nobody_at_all', { token: ADMIN_TOKEN })
  assert.equal(missing.status, 404)
  assert.equal(missing.json.error, 'player_not_found')

  // 管理员账号 / 数值配置保留行都不可作为操作对象
  const asPlayerReserved = await callAt(adminBase, 'GET', '/api/admin/player/admin%3Aadmin', { token: ADMIN_TOKEN })
  assert.equal(asPlayerReserved.status, 404)
})

test('运营后台：无存档玩家改档 => 400 no_save（「改云存档」方案的固有边界）', async () => {
  const g = await callAt(adminBase, 'POST', '/api/auth/guest', { body: { deviceId: 'ops-dev-nosave' } })
  const r = await callAt(adminBase, 'POST', `/api/admin/player/${encodeURIComponent(g.json.userId)}/ops`, {
    token: ADMIN_TOKEN, body: { addStone: 100 },
  })
  assert.equal(r.status, 400)
  assert.equal(r.json.error, 'no_save')
})

test('运营后台：改档写回云端存档并把 savedAt 推新（玩家端才会看到「是否载入」）', async () => {
  const g = await callAt(adminBase, 'POST', '/api/auth/guest', { body: { deviceId: 'ops-dev-2' } })
  const userId = g.json.userId
  const token = g.json.sessionToken
  await callAt(adminBase, 'PUT', '/api/save', {
    token,
    body: {
      bundle: { magic: 'guixu-save', version: '1.0.0', savedAt: 1, shards: { resources: JSON.stringify({ spiritStone: { m: 1, e: 0 } }) } },
      savedAt: 1,
    },
  })

  const r = await callAt(adminBase, 'POST', `/api/admin/player/${encodeURIComponent(userId)}/ops`, {
    token: ADMIN_TOKEN,
    body: { addStone: 999, major: 3, give: { currencies: { xiayi: 2 }, pills: { p_juqi: 1 } } },
  })
  assert.equal(r.status, 200)
  assert.equal(r.json.ok, true)
  assert.ok(r.json.applied.includes('addStone'))
  assert.ok(r.json.applied.includes('major'))
  assert.ok(r.json.savedAt > 1)

  // 玩家侧读到的是改后的档（服务端权威；客户端仍需玩家自己确认才载入）
  const got = await callAt(adminBase, 'GET', '/api/save', { token })
  assert.equal(got.json.savedAt, r.json.savedAt)
  const stone = got.json.bundle.shards.resources
  assert.match(stone, /spiritStone/)
  const res = JSON.parse(stone)
  assert.ok(Math.abs(res.spiritStone.m * 10 ** res.spiritStone.e - 1000) < 1e-6)
  assert.equal(res.wallet.xiayi, 2)
  assert.equal(JSON.parse(got.json.bundle.shards.player).major, 3)
  assert.equal(JSON.parse(got.json.bundle.shards.inventory).pills.p_juqi, 1)

  // 非法 op => 400，且存档未被改动
  const bad = await callAt(adminBase, 'POST', `/api/admin/player/${encodeURIComponent(userId)}/ops`, {
    token: ADMIN_TOKEN, body: { major: 999 },
  })
  assert.equal(bad.status, 400)
  assert.equal(bad.json.error, 'invalid_ops')
  assert.equal(bad.json.message.length > 0, true)
})

test('运营后台：封禁 / 解封 —— 被封后玩家接口与登录口一律拒', async () => {
  const g = await callAt(adminBase, 'POST', '/api/auth/guest', { body: { deviceId: 'ban-dev-1' } })
  const userId = g.json.userId
  const token = g.json.sessionToken

  // 封禁前排掉「已封」干扰：先确认能访问
  assert.equal((await callAt(adminBase, 'GET', '/api/me', { token })).status, 200)

  const ban = await callAt(adminBase, 'POST', `/api/admin/player/${encodeURIComponent(userId)}/ban`, {
    token: ADMIN_TOKEN, body: { banned: true, reason: '测试封禁' },
  })
  assert.equal(ban.status, 200)
  assert.equal(ban.json.banned, true)
  assert.equal(ban.json.player.banned, true)
  assert.equal(ban.json.player.bannedReason, '测试封禁')

  // ① 手上旧会话立即失效（authUser 每次请求都查账号）
  assert.equal((await callAt(adminBase, 'GET', '/api/me', { token })).status, 401)
  assert.equal((await callAt(adminBase, 'PUT', '/api/save', { token, body: { bundle: {}, savedAt: 9 } })).status, 401)
  // ② 同一设备再登录 => 403 banned，带上理由
  const relogin = await callAt(adminBase, 'POST', '/api/auth/guest', { body: { deviceId: 'ban-dev-1' } })
  assert.equal(relogin.status, 403)
  assert.equal(relogin.json.error, 'banned')
  assert.equal(relogin.json.message, '测试封禁')

  // 玩家列表里能看到封禁态（q 命中 userId / 昵称，deviceId 不在检索范围，故用 userId 查）
  const list = await callAt(adminBase, 'GET', `/api/admin/players?q=${encodeURIComponent(userId)}`, { token: ADMIN_TOKEN })
  assert.equal(list.json.entries.length, 1)
  assert.equal(list.json.entries[0].banned, true)

  // 解封：旧理由一并清掉，登录恢复
  const unban = await callAt(adminBase, 'POST', `/api/admin/player/${encodeURIComponent(userId)}/ban`, {
    token: ADMIN_TOKEN, body: { banned: false },
  })
  assert.equal(unban.json.banned, false)
  assert.equal(unban.json.player.banned, false)
  assert.equal(unban.json.player.bannedReason, '')
  const back = await callAt(adminBase, 'POST', '/api/auth/guest', { body: { deviceId: 'ban-dev-1' } })
  assert.equal(back.status, 200)
  assert.equal((await callAt(adminBase, 'GET', '/api/me', { token: back.json.sessionToken })).status, 200)
})

test('运营后台：全服发奖只落有存档的账号，无存档玩家进 skipped', async () => {
  // 这一实例（adminBase / admin-db.json）此刻已有若干账号；先记录基线再发。
  const before = await callAt(adminBase, 'GET', '/api/admin/players?limit=200', { token: ADMIN_TOKEN })
  const total = before.json.total

  const grant = await callAt(adminBase, 'POST', '/api/admin/grant-all', {
    token: ADMIN_TOKEN, body: { ops: { addStone: 1 } },
  })
  assert.equal(grant.status, 200)
  assert.equal(grant.json.ok, true)
  // granted 必有（前面用例写过存档），granted + skipped ≤ 玩家总数（管理员/保留行不计）
  assert.ok(grant.json.granted >= 1)
  assert.ok(grant.json.granted + grant.json.skipped <= total)

  // 再来一次空 ops => 每个有档账号都 skipped（applyOps 判「没有要改的内容」）。
  // skipped 覆盖**全部**有档账号：首轮发出的 granted 加上首轮本就跳过的坏档，
  // 二者相加即本轮 skipped 的期望值（不能直接等于 granted，坏档也应被跳过）。
  const empty = await callAt(adminBase, 'POST', '/api/admin/grant-all', { token: ADMIN_TOKEN, body: { ops: {} } })
  assert.equal(empty.json.granted, 0)
  assert.equal(empty.json.skipped, grant.json.granted + grant.json.skipped)
})

test('运营后台：数值配置读写 —— 白名单夹取、公开口只回覆盖项、整表替换可清覆盖', async () => {
  // 初始：无覆盖 => 公开口空表
  const initialPublic = await callAt(adminBase, 'GET', '/api/config')
  assert.equal(initialPublic.status, 200)
  assert.deepEqual(initialPublic.json.config, {})

  const initial = await callAt(adminBase, 'GET', '/api/admin/config', { token: ADMIN_TOKEN })
  assert.equal(initial.status, 200)
  const stoneRow = initial.json.entries.find((e) => e.key === 'stoneRate')
  assert.equal(stoneRow.overridden, false)
  assert.equal(stoneRow.value, stoneRow.def)

  // 写入：越界值被夹到 max；未知 key => 400（不静默吞）
  const bad = await callAt(adminBase, 'POST', '/api/admin/config', {
    token: ADMIN_TOKEN, body: { config: { stoneRate: 1, nope: 1 } },
  })
  assert.equal(bad.status, 400)
  assert.equal(bad.json.error, 'invalid_config')

  const saved = await callAt(adminBase, 'POST', '/api/admin/config', {
    token: ADMIN_TOKEN, body: { config: { stoneRate: 999, dropRate: 2 } },
  })
  assert.equal(saved.status, 200)
  const row = saved.json.entries.find((e) => e.key === 'stoneRate')
  assert.equal(row.value, row.max) // 999 被夹到 max
  assert.equal(row.overridden, true)

  // 公开口只回被覆盖的 key（客户端据此覆盖 constants 默认值）
  const pub = await callAt(adminBase, 'GET', '/api/config')
  assert.deepEqual(pub.json.config, { stoneRate: row.max, dropRate: 2 })

  // 整表替换：只提交一个 key => 另一个覆盖被清掉
  const replaced = await callAt(adminBase, 'POST', '/api/admin/config', {
    token: ADMIN_TOKEN, body: { config: { dropRate: 3 } },
  })
  assert.equal(replaced.status, 200)
  const pub2 = await callAt(adminBase, 'GET', '/api/config')
  assert.deepEqual(pub2.json.config, { dropRate: 3 })

  // 数值配置保留行不得出现在玩家列表 / 注册统计里
  const players = await callAt(adminBase, 'GET', '/api/admin/players?limit=200', { token: ADMIN_TOKEN })
  assert.ok(players.json.entries.every((e) => e.kind !== 'admin' && !e.userId.startsWith('admin:')))
})

test('运营后台：改档 / 发奖 / 配置 均需管理员鉴权（无 token => 401）', async () => {
  assert.equal((await callAt(adminBase, 'GET', '/api/admin/players')).status, 401)
  assert.equal((await callAt(adminBase, 'GET', '/api/admin/player/x')).status, 401)
  assert.equal((await callAt(adminBase, 'POST', '/api/admin/player/x/ops', { body: {} })).status, 401)
  assert.equal((await callAt(adminBase, 'POST', '/api/admin/player/x/ban', { body: {} })).status, 401)
  assert.equal((await callAt(adminBase, 'POST', '/api/admin/grant-all', { body: {} })).status, 401)
  assert.equal((await callAt(adminBase, 'GET', '/api/admin/config')).status, 401)
  assert.equal((await callAt(adminBase, 'POST', '/api/admin/config', { body: { config: {} } })).status, 401)
  // 玩家会话同样进不来
  const gt = await guestToken('admin-ops-cross')
  assert.equal((await callAt(adminBase, 'GET', '/api/admin/config', { token: gt })).status, 401)
})

