// 服务端权威离线结算接口测试(阶段二)。
//
// 覆盖用户规格要求：
//   · 未鉴权 => 401；有鉴权但无档且未带 bundle => 400 no_save；
//   · 固定 lastActiveAt 与时钟 => 首次产出、连续第二次因最小结算间隔早退 too_soon；
//   · clientNow 超前被夹取(客户端声称「刚刚活跃」=> 无产出)；
//   · 固定 lastActiveAt 与时钟 => settleForUser 两次逐位一致(确定性)；
//   · **服务端结果 == 本地同输入结果**(最关键)。
//
// 由 run-tests.mjs 登记;运行于 `node --import ./server/loader.mjs --test server/`。
import { after, afterEach, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from './index.mjs'
import { createEnv, resolveLastActiveAt, settleForUser, MIN_SETTLE_INTERVAL_SEC } from './settle.mjs'

const HOUR_MS = 3600_000
const plain = (v) => JSON.parse(JSON.stringify(v))

let server
let base
let tmpDir

// 全局快照/还原:createEnv 会给 Node 补 window/document 桩、覆盖 localStorage；
// 用完必须还原,避免污染同进程内其它测试文件(settle.test.mjs 会断言「无 window」)。
const GLOBALS = ['localStorage', 'sessionStorage', 'window', 'document']
const savedGlobals = {}
before(() => {
  for (const k of GLOBALS) savedGlobals[k] = Object.getOwnPropertyDescriptor(globalThis, k)
  tmpDir = mkdtempSync(join(tmpdir(), 'guixu-settle-'))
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

// 固定时钟:服务端内部用 Date.now() 取 serverNow,HTTP 用例冻结它才能确定性断言。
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
  try { json = await res.json() } catch { /* 无 body */ }
  return { status: res.status, json, headers: res.headers }
}

async function guestToken(deviceId) {
  const r = await call('POST', '/api/auth/guest', { body: { deviceId } })
  assert.equal(r.status, 200)
  return r.json.sessionToken
}

/** 造一份「已开局、上次活跃在 1 小时前」的真实存档:分片取自真实 store $state(与客户端导出同形)。 */
async function makeBundle(now, lastActiveAt) {
  const { defs } = await createEnv({})
  const byId = Object.fromEntries(defs)
  byId.game().startNow(lastActiveAt)
  byId.game().lastActiveAt = lastActiveAt
  const shards = {}
  for (const [id, use] of defs) shards[id] = JSON.stringify(use().$state)
  return { magic: 'guixu-save', version: '1.0.0', savedAt: now, shards }
}

test('未鉴权 => 401', async () => {
  const r = await call('POST', '/api/settle/offline', { body: {} })
  assert.equal(r.status, 401)
  assert.equal(r.json.error, 'unauthorized')
})

test('有 token 但服务端无档且未带 bundle => 400 no_save', async () => {
  const token = await guestToken('settle-nosave')
  const r = await call('POST', '/api/settle/offline', { token, body: {} })
  assert.equal(r.status, 400)
  assert.equal(r.json.error, 'no_save')
})

test('权威结算:首次产出,第二次因最小结算间隔早退 too_soon', async () => {
  const T = 1_700_000_000_000
  freeze(T)
  const token = await guestToken('settle-run')
  const bundle = await makeBundle(T, T - HOUR_MS)

  const first = await call('POST', '/api/settle/offline', { token, body: { bundle } })
  assert.equal(first.status, 200)
  assert.equal(first.json.ok, true)
  assert.ok(first.json.summary, '首次应产出摘要')
  assert.ok(first.json.writes, '首次应产出写回')
  assert.equal(first.json.serverNow, T)
  assert.ok(first.json.elapsedSec >= MIN_SETTLE_INTERVAL_SEC, '离线窗口应超最小间隔')
  assert.ok(first.json.summary.exp.m > 0 || first.json.summary.ageYears > 0, '应有实际产出')

  const second = await call('POST', '/api/settle/offline', { token, body: {} })
  assert.equal(second.status, 200)
  assert.equal(second.json.ok, true)
  assert.equal(second.json.reason, 'too_soon')
  assert.equal(second.json.summary, null)
  assert.equal(second.json.writes, null)
})

test('clientNow 超前被夹取:客户端声称「刚刚活跃」=> 窗口归零无产出', async () => {
  const T = 1_700_000_100_000
  freeze(T)
  const token = await guestToken('settle-clamp')
  const bundle = await makeBundle(T, T - HOUR_MS)

  const r = await call('POST', '/api/settle/offline', { token, body: { bundle, clientNow: T } })
  assert.equal(r.status, 200)
  assert.equal(r.json.reason, 'too_soon', '声称刚活跃应把窗口缩到 0')
  assert.equal(r.json.elapsedSec, 0)
})

test('resolveLastActiveAt:改钟/传未来时间都不能多拿', () => {
  const T = 1_700_000_200_000
  const past = T - HOUR_MS
  // 无服务端记录 => 用存档 lastActiveAt
  assert.equal(resolveLastActiveAt({ serverActive: null, shardLastActiveAt: past, clientNow: null, serverNow: T }), past)
  // clientNow 传未来 => 夹到 serverNow(只能缩短窗口,不能拉长)
  assert.equal(resolveLastActiveAt({ serverActive: null, shardLastActiveAt: past, clientNow: T + 10 * HOUR_MS, serverNow: T }), T)
  // clientNow 传过去 => 不影响 base(不能把窗口拉长)
  assert.equal(resolveLastActiveAt({ serverActive: null, shardLastActiveAt: past, clientNow: past - 10 * HOUR_MS, serverNow: T }), past)
  // 服务端记录优先于存档自报
  const newer = T - 600_000
  assert.equal(resolveLastActiveAt({ serverActive: newer, shardLastActiveAt: past, clientNow: null, serverNow: T }), newer)
  // 全缺 => serverNow(窗口 0)
  assert.equal(resolveLastActiveAt({ serverActive: null, shardLastActiveAt: null, clientNow: null, serverNow: T }), T)
})

test('确定性:固定 lastActiveAt 与时钟,两次 settleForUser 逐位一致', async () => {
  const T = 1_700_000_300_000
  freeze(T)
  const bundle = await makeBundle(T, T - HOUR_MS)
  const args = { shards: bundle.shards, now: T, lastActiveAt: T - HOUR_MS, seed: 20261005, apply: false }
  const a = await settleForUser(args)
  const b = await settleForUser(args)
  assert.ok(a.writes, '应有写回')
  assert.deepEqual(plain(a), plain(b))
})

test('服务端结果 == 本地同输入结果(同 shards / now / lastActiveAt / seed)', async () => {
  const T = 1_700_000_400_000
  freeze(T)
  const lastActiveAt = T - HOUR_MS
  const seed = 424242
  const bundle = await makeBundle(T, lastActiveAt)

  // 服务端权威路径:从分片重建 → settleOfflinePure
  const server = await settleForUser({ shards: bundle.shards, now: T, lastActiveAt, seed, apply: false })

  // 本地单机路径:从同一份分片重建 store → 客户端自己的适配层 → 纯结算
  const { defs } = await createEnv(bundle.shards)
  const byId = Object.fromEntries(defs)
  const { sanitizeOfflineInputs, buildOfflineInput } = await import('@/core/offline')
  const { settleOfflinePure } = await import('@/core/settle/offline')
  sanitizeOfflineInputs()
  byId.cultivation().sanitize()
  byId.game().sanitize()
  byId.game().lastActiveAt = lastActiveAt
  const local = settleOfflinePure(buildOfflineInput(T, seed))

  assert.ok(server.writes && local.writes, '两侧都应有写回')
  assert.deepEqual(plain(server.summary), plain(local.summary), '摘要必须逐位一致')
  assert.deepEqual(plain(server.writes), plain(local.writes), '写回必须逐位一致')
})
