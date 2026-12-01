// 服务端权威「动作裁定」接口测试（P3）。
//
// 覆盖：
//   · 未鉴权 => 401；无档 => 400 no_save；非白名单动作 => 400 unknown_action（绝不反射调用）；
//   · 端到端：market.ensure 在**服务端那份档**上生效，回吐的分片只含声明的那些；
//   · 确定性：同一份档 + 同一 action + 同时刻 + 同 seed，两次 runAction 逐位一致
//     （证明动作里那些「未传种子的 createRandom」已被服务端钉死）；
//   · seed 不同 => 随机动作结果不同（证明钉种子确实在起作用）。
//
// 由 run-tests.mjs 登记；运行于 `node --import ./server/loader.mjs --test server/`。
import { after, afterEach, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from './index.mjs'
import { createEnv } from './settle.mjs'
import { runAction, ADVANCE_SHARDS } from './actions.mjs'

const plain = (v) => JSON.parse(JSON.stringify(v ?? null))

let server
let base
let tmpDir

const GLOBALS = ['localStorage', 'sessionStorage', 'window', 'document']
const savedGlobals = {}
before(() => {
  for (const k of GLOBALS) savedGlobals[k] = Object.getOwnPropertyDescriptor(globalThis, k)
  tmpDir = mkdtempSync(join(tmpdir(), 'guixu-act-'))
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

async function call(method, path, { body, token } = {}) {
  const headers = {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (token) headers['Authorization'] = `Bearer ${token}`
  const res = await fetch(base + path, {
    method, headers,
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

/** 造一份真实存档：全部 23 片取自真实 store $state（与客户端导出同形）。
 *  lastActiveAt 可指定「上次活跃」—— 产出推进（P4）要按它算 dt。 */
async function makeBundle(now, lastActiveAt = now) {
  const { defs } = await createEnv({})
  const byId = Object.fromEntries(defs)
  byId.game().startNow(now)
  byId.game().lastActiveAt = lastActiveAt
  const shards = {}
  for (const [id, use] of defs) shards[id] = JSON.stringify(use().$state)
  return { magic: 'guixu-save', version: '1.0.0', savedAt: now, shards }
}

test('未鉴权 => 401', async () => {
  const r = await call('POST', '/api/act', { body: { action: 'market.ensure' } })
  assert.equal(r.status, 401)
  assert.equal(r.json.error, 'unauthorized')
})

test('有 token 但服务端无档 => 400 no_save', async () => {
  const token = await guestToken('act-nosave')
  const r = await call('POST', '/api/act', { token, body: { action: 'market.ensure', params: {} } })
  assert.equal(r.status, 400)
  assert.equal(r.json.error, 'no_save')
})

test('非白名单动作 => 400 unknown_action（不反射调用）', async () => {
  const T = 1_700_100_000_000
  freeze(T)
  const token = await guestToken('act-unknown')
  await call('PUT', '/api/save', { token, body: { bundle: await makeBundle(T), savedAt: T } })
  for (const bad of ['constructor', '__proto__', 'store.hack', 'toString']) {
    const r = await call('POST', '/api/act', { token, body: { action: bad, params: {} } })
    assert.equal(r.status, 400, `动作「${bad}」应被拒`)
    assert.equal(r.json.error, 'unknown_action', `动作「${bad}」应判 unknown_action`)
  }
  // 空 action 是「参数没给」，单独一类错误码
  const empty = await call('POST', '/api/act', { token, body: { action: '', params: {} } })
  assert.equal(empty.status, 400)
  assert.equal(empty.json.error, 'invalid_action')
})

test('端到端:market.ensure 在服务端档上生效,回吐分片 = 产出分片 ∪ 动作声明分片', async () => {
  const T = 1_700_100_100_000
  freeze(T)
  const token = await guestToken('act-market')
  const bundle = await makeBundle(T)
  await call('PUT', '/api/save', { token, body: { bundle, savedAt: T } })

  const r = await call('POST', '/api/act', { token, body: { action: 'market.ensure', params: {} } })
  assert.equal(r.status, 200)
  assert.equal(r.json.ok, true)
  assert.equal(r.json.action, 'market.ensure')
  assert.equal(r.json.advanced, false, '同一时刻 => dt=0，不推进产出')
  const keys = Object.keys(r.json.shards)
  assert.ok(keys.includes('market'), '动作声明的 market 分片应在回吐里')
  for (const k of keys) {
    assert.ok(ADVANCE_SHARDS.includes(k) || k === 'market', `不该回吐未声明的分片：${k}`)
  }
  assert.equal(typeof r.json.shards.market, 'string')

  // 服务端那份档确实被改了（货架时辰推进）
  const after1 = await call('GET', '/api/save', { token })
  const slotAfter = JSON.parse(after1.json.bundle.shards.market).slot
  assert.notEqual(slotAfter, JSON.parse(bundle.shards.market).slot, '服务端存档的货架应已推进')
})

test('产出推进(P4):动作先按 dt 把时间产出推进到当下,再跑动作', async () => {
  const T = 1_700_100_500_000
  const HOUR = 3600_000
  freeze(T)
  const token = await guestToken('act-advance')
  // 存档停在 1 小时前
  const bundle = await makeBundle(T - HOUR)
  await call('PUT', '/api/save', { token, body: { bundle, savedAt: T - HOUR } })

  // 冻结到当下,打一发纯推进
  Date.now = () => T
  const r = await call('POST', '/api/act', { token, body: { action: 'engine.advance', params: {} } })
  assert.equal(r.status, 200)
  assert.equal(r.json.ok, true)
  assert.equal(r.json.advanced, true, 'dt=1h => 应推进产出')

  const after = await call('GET', '/api/save', { token })
  const g = JSON.parse(after.json.bundle.shards.game)
  assert.equal(g.lastActiveAt, T, '产出推进后活跃锚点应落在当下')
  assert.ok(g.totalPlaySec > JSON.parse(bundle.shards.game).totalPlaySec, '游玩时长应推进')
  // 推进过的分片要一并回吐（客户端据此覆盖本地预测）
  for (const id of ['game', 'resources', 'cultivation']) {
    assert.ok(id in r.json.shards, `回吐应包含产出分片 ${id}`)
  }
})

test('确定性:同档 + 同 action + 同时刻 + 同 seed => 两次逐位一致', async () => {
  const T = 1_700_100_200_000
  const bundle = await makeBundle(T)
  const args = { shards: bundle.shards, action: 'boss.fight', params: { id: 'forbidden' }, now: T, seed: 987654321 }

  const a = await runAction(args)
  const b = await runAction(args)
  assert.equal(a.ok, true, '动作应执行成功')
  assert.ok(a.result?.feedback, '应带回战斗反馈')
  assert.deepEqual(plain(a), plain(b), '同输入的动作裁定必须逐位一致')
})

test('random 动作的 seed 不同 => 结果不同（证明种子确实在生效）', async () => {
  const T = 1_700_100_300_000
  const bundle = await makeBundle(T)
  const base1 = { shards: bundle.shards, action: 'boss.fight', params: { id: 'forbidden' }, now: T }

  const a = await runAction({ ...base1, seed: 1 })
  const b = await runAction({ ...base1, seed: 2 })
  assert.equal(a.ok, true)
  assert.equal(b.ok, true)
  assert.notDeepEqual(plain(a), plain(b), '不同种子应给出不同的战斗过程')
})

test('ui / settings 分片永不由服务端回写', async () => {
  const T = 1_700_100_400_000
  const bundle = await makeBundle(T)
  const r = await runAction({
    shards: bundle.shards,
    action: 'player.reincarnate',
    params: { talentId: 'not-a-talent' }, // 非法天赋 => false，但动作路径依旧跑过
    now: T,
    seed: 5,
  })
  assert.equal(r.ok, true)
  assert.ok(!('ui' in r.shards), 'ui 分片不该被回写')
  assert.ok(!('settings' in r.shards), 'settings 分片不该被回写')
})
