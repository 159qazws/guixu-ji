// 赛季通行证服务端裁定端到端（P1 运营系统）。
//
// 覆盖：
//   · GET /api/calendar 公开（无需 token）返回当期视图；
//   · GET /api/season 未鉴权 => 401；有档 => 从 season 分片重建视图（只读不自算）；
//   · POST /api/act season.claim：达档则记已领 + 经**服务端邮箱**投递奖励；重复领取判「已领取」；
//     未达档判「尚未到达该档」；高级轨未购通行证判「需先购通行证」；
//   · POST /api/act season.buyPass：缺凭据被拒（mock 付费）；有凭据即通过；重复调用回「已购通行证」。
//
// 由 run-tests.mjs 登记；运行于 `node --import ./server/loader.mjs --test server/`。
import { after, afterEach, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from './index.mjs'
import { createEnv } from './settle.mjs'
import { DAY_MS, dayNumberOf } from '@/core/daily'

let server
let base
let tmpDir

const GLOBALS = ['localStorage', 'sessionStorage', 'window', 'document']
const savedGlobals = {}
before(() => {
  for (const k of GLOBALS) savedGlobals[k] = Object.getOwnPropertyDescriptor(globalThis, k)
  tmpDir = mkdtempSync(join(tmpdir(), 'guixu-season-'))
  server = createServer({ dbPath: join(tmpDir, 'db.json'), env: {} })
  return new Promise((r) => server.listen(0, '127.0.0.1', r)).then(() => {
    base = `http://127.0.0.1:${server.address().port}`
  })
})
after(async () => {
  await new Promise((r) => server.close(r))
  rmSync(tmpDir, { recursive: true, force: true })
  for (const k of GLOBALS) {
    const d = savedGlobals[k]
    if (d) Object.defineProperty(globalThis, k, d)
    else delete globalThis[k]
  }
})

let realNow = null
afterEach(() => { if (realNow) { Date.now = realNow; realNow = null } })
function freeze(t) { if (!realNow) realNow = Date.now; Date.now = () => t }

// s1 时段（2026-10-01 起 28 天）：取其中间一天，确定性落在 s1。
const S1_MID = Date.UTC(2026, 9, 10)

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
  try { json = await res.json() } catch { /* 无 body */ }
  return { status: res.status, json }
}

async function guestToken(deviceId) {
  const r = await call('POST', '/api/auth/guest', { body: { deviceId } })
  assert.equal(r.status, 200)
  return r.json.sessionToken
}

/** 造一份带赛季进度的真实存档：分片取自真实 store $state，赛季字段在序列化前落好。 */
async function makeBundle(now, { exp = 0, seasonId = '', task } = {}) {
  const { defs } = await createEnv({})
  const byId = Object.fromEntries(defs)
  byId.game().startNow(now)
  byId.game().lastActiveAt = now
  const s = byId.season()
  s.seasonId = seasonId
  s.exp = exp
  // 战令任务：客户端建立的「日账」(周期基线 + 计数器)在序列化前落好 —— 服务端领奖时读的就是它
  if (task) {
    byId.game().track(task.counter, task.counters ?? 0)
    s.taskDay = dayNumberOf(now)
    s.taskBaselineDaily = { [task.counter]: task.base ?? 0 }
  }
  const shards = {}
  for (const [id, use] of defs) shards[id] = JSON.stringify(use().$state)
  return { magic: 'guixu-save', version: '1.0.0', savedAt: now, shards }
}

test('/api/calendar 公开：无需 token 即返回当期视图', async () => {
  const T = S1_MID
  freeze(T)
  const r = await call('GET', '/api/calendar')
  assert.equal(r.status, 200)
  assert.equal(r.json.ok, true)
  assert.ok(r.json.view, '应带回日历视图')
  assert.ok(Array.isArray(r.json.view.always) || Array.isArray(r.json.view.alwaysActivities), '常驻位应在视图内')
})

test('/api/season 未鉴权 => 401', async () => {
  const r = await call('GET', '/api/season')
  assert.equal(r.status, 401)
  assert.equal(r.json.error, 'unauthorized')
})

test('/api/season 有档 => 从 season 分片重建视图（只读不自算）', async () => {
  const T = S1_MID
  freeze(T)
  const token = await guestToken('season-view')
  const bundle = await makeBundle(T, { exp: 250, seasonId: 's1' })
  await call('PUT', '/api/save', { token, body: { bundle, savedAt: T } })

  const r = await call('GET', '/api/season', { token })
  assert.equal(r.status, 200)
  assert.equal(r.json.ok, true)
  assert.equal(r.json.view.seasonId, 's1')
  assert.equal(r.json.view.exp, 250)
  assert.equal(r.json.view.tier, 2, '250 / 100 = 2 档')
})

test('season.claim：达档记已领 + 经服务端邮箱投递；重复领取判「已领取」', async () => {
  const T = S1_MID
  freeze(T)
  const token = await guestToken('season-claim')
  const bundle = await makeBundle(T, { exp: 250, seasonId: 's1' })
  await call('PUT', '/api/save', { token, body: { bundle, savedAt: T } })

  const first = await call('POST', '/api/act', { token, body: { action: 'season.claim', params: { tier: 1, track: 'free' } } })
  assert.equal(first.status, 200)
  assert.equal(first.json.ok, true)
  assert.equal(first.json.result.ok, true)
  assert.ok('season' in first.json.shards, '领取应回吐 season 分片')

  // 奖励经服务端邮箱投递：mail id 含赛季 + 档位 + 轨
  const box = await call('GET', '/api/mail', { token })
  assert.equal(box.status, 200)
  assert.ok(box.json.mails.some((m) => m.id === 'season_s1_free_1'), '应投递一封赛季奖励信')

  // 视图里该档转为已领
  const view = await call('GET', '/api/season', { token })
  assert.equal(view.json.view.rows[0].freeClaimed, true)

  // 幂等：重复领取被拒
  const again = await call('POST', '/api/act', { token, body: { action: 'season.claim', params: { tier: 1, track: 'free' } } })
  assert.equal(again.json.result.ok, false)
  assert.equal(again.json.result.reason, '该档已领取')
})

test('season.claim：未达档判「尚未到达该档」', async () => {
  const T = S1_MID
  freeze(T)
  const token = await guestToken('season-unreached')
  const bundle = await makeBundle(T, { exp: 0, seasonId: 's1' })
  await call('PUT', '/api/save', { token, body: { bundle, savedAt: T } })

  const r = await call('POST', '/api/act', { token, body: { action: 'season.claim', params: { tier: 5, track: 'free' } } })
  assert.equal(r.json.result.ok, false)
  assert.equal(r.json.result.reason, '尚未到达该档')
})

test('season.buyPass：mock 付费（缺凭据被拒 / 有凭据即过 / 重复回已购），购后可领高级轨', async () => {
  const T = S1_MID
  freeze(T)
  const token = await guestToken('season-pass')
  const bundle = await makeBundle(T, { exp: 250, seasonId: 's1' })
  await call('PUT', '/api/save', { token, body: { bundle, savedAt: T } })

  // 未购通行证：高级轨被拒
  const before = await call('POST', '/api/act', { token, body: { action: 'season.claim', params: { tier: 1, track: 'paid' } } })
  assert.equal(before.json.result.ok, false)
  assert.equal(before.json.result.reason, '需先购通行证')

  // 缺凭据被拒
  const empty = await call('POST', '/api/act', { token, body: { action: 'season.buyPass', params: {} } })
  assert.equal(empty.json.result.ok, false)
  assert.equal(empty.json.result.reason, '支付凭据缺失')

  // 有凭据即通过（mock）
  const buy = await call('POST', '/api/act', { token, body: { action: 'season.buyPass', params: { receipt: 'mock-receipt-1' } } })
  assert.equal(buy.json.result.ok, true)
  assert.ok('season' in buy.json.shards)

  // 重复调用回「已购通行证」
  const repeat = await call('POST', '/api/act', { token, body: { action: 'season.buyPass', params: { receipt: 'mock-receipt-2' } } })
  assert.equal(repeat.json.result.ok, true)
  assert.equal(repeat.json.result.reason, '已购通行证')

  // 购后可领高级轨，视图标 passPurchased
  const paid = await call('POST', '/api/act', { token, body: { action: 'season.claim', params: { tier: 2, track: 'paid' } } })
  assert.equal(paid.json.result.ok, true)
  const view = await call('GET', '/api/season', { token })
  assert.equal(view.json.view.passPurchased, true)
  assert.equal(view.json.view.rows[1].paidClaimed, true)
})

test('season.taskClaim：未建账判「尚未达成」；达成即领（经 accrue 折算经验）；重复判「该任务已领」', async () => {
  const T = S1_MID
  freeze(T)

  // ① 没建日账（客户端未推基线）=> 领不了
  const noAccount = await guestToken('season-task-noacct')
  await call('PUT', '/api/save', {
    token: noAccount,
    body: { bundle: await makeBundle(T, { exp: 0, seasonId: 's1' }), savedAt: T },
  })
  const miss = await call('POST', '/api/act', {
    token: noAccount,
    body: { action: 'season.taskClaim', params: { id: 'st_d_boss' } },
  })
  assert.equal(miss.json.result.ok, false)
  assert.equal(miss.json.result.reason, '尚未达成')

  // ② 建了日账且达标记已领：st_d_boss 目标 2，折算动作 boss.fight（+25）
  const token = await guestToken('season-task-claim')
  await call('PUT', '/api/save', {
    token,
    body: { bundle: await makeBundle(T, { exp: 0, seasonId: 's1', task: { counter: 'bossKills', counters: 2 } }), savedAt: T },
  })
  const r = await call('POST', '/api/act', { token, body: { action: 'season.taskClaim', params: { id: 'st_d_boss' } } })
  assert.equal(r.status, 200)
  assert.equal(r.json.ok, true)
  assert.equal(r.json.result.ok, true)
  assert.equal(r.json.result.gain, 25)
  assert.ok('season' in r.json.shards, '领任务应回吐 season 分片')

  const view = await call('GET', '/api/season', { token })
  assert.equal(view.json.view.exp, 25, '任务经验应汇入赛季档位进度')

  // 幂等：重复领被拒；表外 id 也有明确回执
  const again = await call('POST', '/api/act', { token, body: { action: 'season.taskClaim', params: { id: 'st_d_boss' } } })
  assert.equal(again.json.result.ok, false)
  assert.equal(again.json.result.reason, '该任务已领')
  const unknown = await call('POST', '/api/act', { token, body: { action: 'season.taskClaim', params: { id: 'st_nope' } } })
  assert.equal(unknown.json.result.reason, '无此任务')
})

test('赛季经验唯一来源：登记过经验映射的动作裁定时顺带计入 season 分片', async () => {
  const T = S1_MID
  freeze(T)
  const token = await guestToken('season-accrue')
  const bundle = await makeBundle(T, { exp: 0, seasonId: 's1' })
  await call('PUT', '/api/save', { token, body: { bundle, savedAt: T } })

  // market.buy 在 SEASON_EXP_BY_ACTION 内（+8）；即便动作本身因参数非法失败，经验照记
  const r = await call('POST', '/api/act', { token, body: { action: 'market.buy', params: {} } })
  assert.equal(r.status, 200)
  assert.ok('season' in r.json.shards, '登记过经验的动作应回吐 season 分片')

  const view = await call('GET', '/api/season', { token })
  assert.equal(view.json.view.exp, 8, 'market.buy 应记 8 点赛季经验')
})
