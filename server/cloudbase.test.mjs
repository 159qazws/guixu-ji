// 云函数路径测试：不碰真实 CloudBase —— 用假 db + 假事件走完整链路。
//
// 证明三件事：
//   ① 云函数事件 → ctx 的映射正确（路径补前缀、base64 体解码、查询参数透传）；
//   ② 结果 → 集成响应的映射正确（状态码 / JSON 字符串体 / CORS 头 / 204 空体）；
//   ③ cloudStore 在 PostgREST（from/select/eq/limit/range/upsert 语义）上跑出的接口行为，
//      与本地 json 存储一致（登录、存档冲突、排行榜去重与排序）。
//
// 由 run-tests.mjs 最后登记。真实 SDK 绑定只在 cloudbase.mjs 的 main() 里，
// 本文件只调 createCloudHandler，因此无需安装 @cloudbase/node-sdk。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createCloudHandler, eventToContext } from './cloudbase.mjs'

/**
 * 假 CloudBase PG 客户端：模拟 app.rdb() 的 PostgREST 链式语义。
 * 只实现 cloudStore 用到的那几个 helper：select / eq / order / limit / range / upsert，
 * 且把「链式对象」做成 thenable —— 这样 `await table.select('*').eq(...).limit(1)` 才成立。
 * 查不到时回 `{ data: [], error: null }`（PG 语义：没命中不是错）。
 */
function createFakeDb() {
  const bags = new Map()
  const bag = (name) => {
    if (!bags.has(name)) bags.set(name, new Map())
    return bags.get(name)
  }
  const clone = (v) => JSON.parse(JSON.stringify(v))

  return {
    from(name) {
      const m = bag(name)
      const state = { filters: [], order: null, limit: null, range: null, like: null }
      const api = {
        select() { return api },
        eq(col, val) { state.filters.push([col, val]); return api },
        // 前缀过滤用（cloudStore.readAll 的 prefix 分支）：只要列值含 pattern 去掉 % 后的字面量即可，
        // 本仓库只按「主键前缀」过滤（如世界 BOSS 伤害行 `${cycleId}:`），includes 足够。
        like(col, pattern) { state.like = [col, String(pattern).replace(/%/g, '')]; return api },
        order(col) { state.order = col; return api },
        limit(n) { state.limit = n; return api },
        range(from, to) { state.range = [from, to]; return api },
        // 删除（cloudStore.deleteUser 用）：`.delete().eq(...)`，await 链式对象时按 filters 命中删除。
        delete() { state.remove = true; return api },
        async upsert(values, options = {}) {
          const key = options.onConflict
          for (const row of Array.isArray(values) ? values : [values]) {
            m.set(row[key], clone(row))
          }
          return { data: null, error: null }
        },
        // await 链式对象时走这里，返回 { data, error }
        then(resolve, reject) {
          try {
            let rows = [...m.values()].filter((r) =>
              state.filters.every(([c, v]) => r[c] === v)
            )
            if (state.like) {
              const [c, needle] = state.like
              rows = rows.filter((r) => String(r[c] ?? '').includes(needle))
            }
            if (state.remove) {
              // rows 是 Map 里对象的引用，按引用即可定位并删除命中的行。
              for (const [k, v] of [...m.entries()]) if (rows.includes(v)) m.delete(k)
              resolve({ data: clone(rows), error: null })
              return
            }
            if (state.order) {
              const k = state.order
              rows = [...rows].sort((a, b) => (a[k] > b[k] ? 1 : a[k] < b[k] ? -1 : 0))
            }
            if (state.range) rows = rows.slice(state.range[0], state.range[1] + 1)
            else if (state.limit != null) rows = rows.slice(0, state.limit)
            resolve({ data: clone(rows), error: null })
          } catch (err) {
            reject(err)
          }
        },
      }
      return api
    },
  }
}

function makeHandler(env = {}) {
  return createCloudHandler({ db: createFakeDb(), env, now: () => 1_700_000_000_000 })
}

async function call(handler, method, path, { body, token, query } = {}) {
  const event = {
    httpMethod: method,
    path,
    headers: token ? { authorization: `Bearer ${token}` } : {},
    queryStringParameters: query ?? null,
    body: body === undefined ? undefined : JSON.stringify(body),
    isBase64Encoded: false,
  }
  const res = await handler(event)
  let json = null
  try { json = JSON.parse(res.body) } catch { /* 空体（204） */ }
  return { status: res.statusCode, json, headers: res.headers, raw: res.body }
}

test('事件映射：路径补 /api 前缀、base64 体解码、查询参数透传', () => {
  const ctx = eventToContext({
    httpMethod: 'POST',
    path: '/auth/guest',
    queryStringParameters: { a: '1' },
    body: Buffer.from('{"deviceId":"d"}').toString('base64'),
    isBase64Encoded: true,
  })
  assert.equal(ctx.method, 'POST')
  assert.equal(ctx.path, '/api/auth/guest')
  assert.equal(ctx.rawBody, '{"deviceId":"d"}')
  assert.equal(ctx.query.a, '1')
  // 触发路径已含 /api 时原样保留
  assert.equal(eventToContext({ path: '/api/health' }).path, '/api/health')
  // 根路径落到 /api
  assert.equal(eventToContext({ path: '/' }).path, '/api')
})

test('health：集成响应 200 + JSON 字符串体 + CORS 头', async () => {
  const r = await call(makeHandler(), 'GET', '/api/health')
  assert.equal(r.status, 200)
  assert.equal(r.json.ok, true)
  assert.equal(r.json.mode, 'mock')
  assert.equal(typeof r.raw, 'string')
  assert.equal(r.headers['Access-Control-Allow-Origin'], '*')
})

test('OPTIONS 预检：204 且空体、带 CORS 头', async () => {
  const res = await makeHandler()({ httpMethod: 'OPTIONS', path: '/api/save' })
  assert.equal(res.statusCode, 204)
  assert.equal(res.body, '')
  assert.equal(res.headers['Access-Control-Allow-Origin'], '*')
})

test('云 PG 存储：游客登录 → 存档 404/写入/冲突/读回', async () => {
  const h = makeHandler()
  const login = await call(h, 'POST', '/api/auth/guest', { body: { deviceId: 'cb-A' } })
  assert.equal(login.status, 200)
  assert.equal(login.json.kind, 'guest')
  assert.ok(login.json.profile.name)
  const token = login.json.sessionToken

  const empty = await call(h, 'GET', '/api/save', { token })
  assert.equal(empty.status, 404)
  assert.equal(empty.json.error, 'not_found')

  const put = await call(h, 'PUT', '/api/save', { token, body: { bundle: { hp: 42 }, savedAt: 200 } })
  assert.equal(put.status, 200)
  assert.ok(Number.isFinite(put.json.savedAt) && put.json.savedAt > 200) // 版本号写服务端时钟
  assert.ok(put.json.size > 0)

  const stale = await call(h, 'PUT', '/api/save', {
    token,
    body: { bundle: { hp: 1 }, savedAt: 100, baseStamp: put.json.savedAt - 1 },
  })
  assert.equal(stale.json.conflict, true)
  assert.equal(stale.json.serverSavedAt, put.json.savedAt)

  const got = await call(h, 'GET', '/api/save', { token })
  assert.deepEqual(got.json.bundle, { hp: 42 })
})

test('云 PG 存储：排行榜按 user_id 归位、同 userId 取优、limit 生效', async () => {
  const h = makeHandler()
  const tA = (await call(h, 'POST', '/api/auth/guest', { body: { deviceId: 'cb-lb-1' } })).json.sessionToken
  const tB = (await call(h, 'POST', '/api/auth/guest', { body: { deviceId: 'cb-lb-2' } })).json.sessionToken

  assert.equal((await call(h, 'POST', '/api/leaderboard', { token: tA, body: { towerFloor: 10, power: 1, realmIdx: 1, name: '甲' } })).json.rank, 1)
  assert.equal((await call(h, 'POST', '/api/leaderboard', { token: tB, body: { towerFloor: 30, power: 1, realmIdx: 1, name: '乙' } })).json.rank, 1)
  // 低分不覆盖最优
  assert.equal((await call(h, 'POST', '/api/leaderboard', { token: tA, body: { towerFloor: 5, power: 1, realmIdx: 1, name: '甲' } })).json.rank, 2)

  const tower = await call(h, 'GET', '/api/leaderboard', { query: { metric: 'tower' } })
  assert.deepEqual(tower.json.entries.map((e) => [e.rank, e.name, e.value]), [[1, '乙', 30], [2, '甲', 10]])

  const limited = await call(h, 'GET', '/api/leaderboard', { query: { metric: 'tower', limit: '1' } })
  assert.equal(limited.json.entries.length, 1)
  assert.equal(limited.json.entries[0].value, 30)

  const bad = await call(h, 'GET', '/api/leaderboard', { query: { metric: 'nope' } })
  assert.equal(bad.status, 400)
  assert.equal(bad.json.error, 'invalid_metric')
})

test('云函数侧同样鉴权：无 token => 401', async () => {
  const h = makeHandler()
  const get = await call(h, 'GET', '/api/save')
  assert.equal(get.status, 401)
  assert.equal(get.json.error, 'unauthorized')
  const put = await call(h, 'PUT', '/api/save', { body: { bundle: {}, savedAt: 1 } })
  assert.equal(put.status, 401)
})

test('云函数侧 TapTap mock：取码 + 首次轮询即 ok', async () => {
  const h = makeHandler()
  const dev = await call(h, 'POST', '/api/auth/tap/device')
  assert.ok(dev.json.deviceCode)
  assert.ok(dev.json.qrcodeUrl)
  const poll = await call(h, 'GET', '/api/auth/tap/poll', { query: { deviceCode: dev.json.deviceCode } })
  assert.equal(poll.json.status, 'ok')
  assert.ok(poll.json.sessionToken)
  assert.ok(poll.json.userId)
})

test('云函数侧运营后台：未配 ADMIN_TOKEN 且无会话 => 401', async () => {
  const r = await call(makeHandler(), 'GET', '/api/admin/stats')
  assert.equal(r.status, 401)
  assert.equal(r.json.error, 'unauthorized')
})

test('云函数侧运营后台：鉴权 + 统计（含 allUsers/countSaves/逐日活跃）', async () => {
  const h = makeHandler({ ADMIN_TOKEN: 'cb-admin' })

  const none = await call(h, 'GET', '/api/admin/stats')
  assert.equal(none.status, 401)
  assert.equal(none.json.error, 'unauthorized')
  const wrong = await call(h, 'GET', '/api/admin/stats', { token: 'cb-admi' })
  assert.equal(wrong.status, 401)

  const g1 = await call(h, 'POST', '/api/auth/guest', { body: { deviceId: 'cb-admin-1' } })
  const g2 = await call(h, 'POST', '/api/auth/guest', { body: { deviceId: 'cb-admin-2' } })
  assert.equal(g1.status, 200)
  assert.equal(g2.status, 200)
  await call(h, 'PUT', '/api/save', { token: g1.json.sessionToken, body: { bundle: { hp: 1 }, savedAt: 1 } })

  const stats = await call(h, 'GET', '/api/admin/stats', { token: 'cb-admin' })
  assert.equal(stats.status, 200)
  assert.equal(stats.json.total, 2)
  assert.deepEqual(stats.json.byKind, { guest: 2, tap: 0 })
  assert.equal(stats.json.withSave, 1) // countSaves 在假 PostgREST 上只数行数
  assert.equal(stats.json.dau, 2)      // 登录即记活跃日
  assert.equal(stats.json.newToday, 2)

  const users = await call(h, 'GET', '/api/admin/users', { token: 'cb-admin' })
  assert.equal(users.status, 200)
  assert.equal(users.json.total, 2)
  assert.equal(users.json.entries.length, 2)
  // allUsers 把 jsonb data 原样取回：昵称与活跃日计数应完整。
  for (const e of users.json.entries) {
    assert.ok(e.name)
    assert.equal(e.activeDays, 1)
  }
})

test('云函数侧运营后台：账号登录 → 强制改密 → 放行（走 PostgREST upsert）', async () => {
  const h = makeHandler()
  const login = await call(h, 'POST', '/api/admin/login', { body: { username: 'admin', password: '123456' } })
  assert.equal(login.status, 200)
  assert.equal(login.json.mustChangePassword, true)
  const tk = login.json.adminToken

  // 改密闸在云端同样落在服务端。
  const blocked = await call(h, 'GET', '/api/admin/stats', { token: tk })
  assert.equal(blocked.status, 403)
  assert.equal(blocked.json.error, 'password_change_required')

  const changed = await call(h, 'POST', '/api/admin/password', {
    token: tk, body: { oldPassword: '123456', newPassword: 'cb-pass-1' },
  })
  assert.equal(changed.status, 200)

  const stats = await call(h, 'GET', '/api/admin/stats', { token: tk })
  assert.equal(stats.status, 200)
  // 管理员自己不进统计，也不出现在注册列表里。
  const users = await call(h, 'GET', '/api/admin/users', { token: tk })
  assert.equal(users.status, 200)
  assert.ok(users.json.entries.every((e) => e.kind !== 'admin'))

  // 管理员会话不得当玩家 token 用。
  const asPlayer = await call(h, 'GET', '/api/me', { token: tk })
  assert.equal(asPlayer.status, 401)
})
