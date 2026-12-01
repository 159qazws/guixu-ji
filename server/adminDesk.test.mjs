// 后台「桌面」纯逻辑测试：管理员列表 / 排行榜整形 / 世界 BOSS 视图 / 邮件 / 社交 /
// 存档富化 / CSV 导出 / 审计日志。
//
// 与 admin.test.mjs 同一条纪律：构造好的快照把每条判定钉死，绝不跑真实时钟碰运气。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  adminEntry, csvCell, emptyScore, friendBookView, leaderboardView, listAdmins, mailEntry,
  mailboxEntries, PLAYER_CSV_COLUMNS, removeChannelMessage, reopenWorldRow, revokeMail,
  richSaveSummary, toCsv, worldAdminView,
} from './adminDesk.mjs'
import {
  ADMIN_AUDIT_ID, appendAudit, AUDIT_CAP, cleanAuditText, newAuditId, queryAudit, sanitizeAuditRow,
} from './audit.mjs'
import { METRICS, rankEntries } from './leaderboard.mjs'

// ───────────────────────── 管理员账号 ─────────────────────────

test('adminEntry：只回展示字段，绝不漏 password / salt / hash', () => {
  const e = adminEntry({
    userId: 'admin:ops', kind: 'admin', username: 'ops',
    createdAt: 111, passwordUpdatedAt: 222, mustChangePassword: true,
    password: { salt: 's', hash: 'h' },
  })
  assert.deepEqual(e, {
    username: 'ops', createdAt: 111, passwordUpdatedAt: 222, mustChangePassword: true,
  })
  assert.equal(JSON.stringify(e).includes('hash'), false)
})

test('listAdmins：挑出管理员（前缀或 kind），按创建时间倒序，无用户名的丢', () => {
  const users = {
    'admin:old': { userId: 'admin:old', kind: 'admin', username: 'old', createdAt: 100 },
    'admin:new': { userId: 'admin:new', kind: 'admin', username: 'new', createdAt: 300 },
    // kind 缺失但前缀在 —— 脏数据也要认出来（前缀是判据）
    'admin:bare': { userId: 'admin:bare', kind: 'admin', username: 'bare', createdAt: 200 },
    // 用户名丢失 → 不进列表（展示不了）
    'admin:ghost': { userId: 'admin:ghost', kind: 'admin', createdAt: 400 },
    g1: { userId: 'g1', kind: 'guest', createdAt: 500 },
  }
  assert.deepEqual(listAdmins(users).map((a) => a.username), ['new', 'bare', 'old'])
  assert.deepEqual(listAdmins({}).map((a) => a.username), [])
})

// ───────────────────────── 排行榜 ─────────────────────────

test('leaderboardView：三榜一次给全，复用 rankEntries 口径，带 total 与 metrics', () => {
  const scores = {
    a: { name: '甲', towerFloor: 10, power: 100, realmIdx: 3 },
    b: { name: '乙', towerFloor: 30, power: 50, realmIdx: 5 },
  }
  const v = leaderboardView(scores, rankEntries, METRICS, 50)
  assert.equal(v.total, 2)
  assert.equal(v.metrics, METRICS)
  assert.deepEqual(v.tower.map((e) => [e.rank, e.userId, e.value]), [[1, 'b', 30], [2, 'a', 10]])
  // 榜行另带战力与境界实值（后台/前端同一份条目形状）
  assert.deepEqual(v.tower.map((e) => [e.userId, e.power, e.realmIdx]), [['b', 50, 5], ['a', 100, 3]])
  assert.deepEqual(v.power.map((e) => e.userId), ['a', 'b'])
  assert.deepEqual(v.realm.map((e) => e.userId), ['b', 'a'])
})

test('leaderboardView：空库不炸，三榜皆空数组', () => {
  const v = leaderboardView({}, rankEntries, METRICS, 50)
  assert.equal(v.total, 0)
  assert.deepEqual([v.tower, v.power, v.realm], [[], [], []])
})

test('emptyScore：三榜全 0、名字为空（清零用）', () => {
  assert.deepEqual(emptyScore(), { name: '', towerFloor: 0, power: 0, realmIdx: 0 })
})

// ───────────────────────── 世界 BOSS ─────────────────────────

test('worldAdminView：伤害榜按 damage 倒序，透传全服账', () => {
  const snap = {
    cycleId: 42,
    row: { defeatedAt: 0, killerName: '' },
    onlineCount: 7,
    view: { totalDamage: 100 },
    hits: [
      { userId: 'a', name: '甲', damage: 10, attempts: 1, lastAt: 1 },
      { userId: 'b', name: '乙', damage: 90, attempts: 3, lastAt: 2 },
    ],
  }
  const v = worldAdminView(snap)
  assert.equal(v.cycleId, 42)
  assert.equal(v.onlineCount, 7)
  assert.equal(v.participants, 2)
  assert.deepEqual(v.hits.map((h) => h.userId), ['b', 'a'])
  assert.equal(v.hits[0].attempts, 3)
})

test('worldAdminView：坏快照回空壳（不抛）', () => {
  const v = worldAdminView(null)
  assert.equal(v.cycleId, '')
  assert.equal(v.participants, 0)
  assert.deepEqual(v.hits, [])
})

test('reopenWorldRow：清击败 / 击杀奖标记，翻成未败新一期且不动未知字段', () => {
  const row = {
    cycleId: 41, bossId: 'world', startedAt: 5, onlineCount: 9, onlineAt: 6,
    defeatedAt: 999, killerName: '甲', killBonusPaid: true, extra: 'keep',
  }
  const next = reopenWorldRow(row, 42, 1000)
  assert.equal(next.cycleId, 42)
  assert.equal(next.startedAt, 1000)
  assert.equal(next.onlineCount, 0)
  assert.equal(next.defeatedAt, 0)
  assert.equal(next.killerName, '')
  assert.equal(next.killBonusPaid, false)
  assert.equal(next.extra, 'keep') // 不认识的字段原样保留（表里旧字段不丢）
  assert.equal(row.cycleId, 41)    // 纯函数：不改入参
})

// ───────────────────────── 邮件 ─────────────────────────

test('mailboxEntries：按 createdAt 倒序，剔掉坏行', () => {
  const box = {
    mails: [
      { id: 'a', createdAt: 1 }, null, { id: 'b', createdAt: 3 }, 'x', { id: 'c', createdAt: 2 },
    ],
  }
  assert.deepEqual(mailboxEntries(box).map((m) => m.id), ['b', 'c', 'a'])
  assert.deepEqual(mailboxEntries(null), [])
})

test('revokeMail：按 id 删；找不到回 ok:false 且原样返回', () => {
  const box = { mails: [{ id: 'a' }, { id: 'b' }] }
  const hit = revokeMail(box, 'a')
  assert.equal(hit.ok, true)
  assert.equal(hit.removed, 1)
  assert.deepEqual(hit.mails.map((m) => m.id), ['b'])

  const miss = revokeMail(box, 'zzz')
  assert.equal(miss.ok, false)
  assert.equal(miss.removed, 0)
  assert.equal(miss.mails.length, 2)
})

test('mailEntry：只回可展示字段，附件整形成 { type, id, n }', () => {
  const e = mailEntry({
    id: 'm1', title: '补偿', body: '略', createdAt: 5, claimed: true, expiresAt: 9,
    attachments: [{ type: 'currency', id: 'lingshi', n: 3, extra: 'drop' }],
  })
  assert.deepEqual(e, {
    id: 'm1', title: '补偿', body: '略', createdAt: 5, claimed: true, expiresAt: 9,
    attachments: [{ type: 'currency', id: 'lingshi', n: 3 }],
  })
  assert.equal(mailEntry({}).expiresAt, null)
})

// ───────────────────────── 社交 ─────────────────────────

test('removeChannelMessage：按 id 删；找不到回 ok:false', () => {
  const msgs = [{ id: 'a', text: 'x' }, { id: 'b', text: 'y' }]
  const hit = removeChannelMessage(msgs, 'b')
  assert.equal(hit.ok, true)
  assert.deepEqual(hit.messages.map((m) => m.id), ['a'])
  assert.equal(removeChannelMessage(msgs, 'nope').ok, false)
  assert.equal(removeChannelMessage(null, 'x').ok, false)
})

test('friendBookView：好友 / 待处理 / 已发出 + 今日赠礼额度', () => {
  const v = friendBookView({
    friends: [{ userId: 'a', name: '甲', since: 3 }],
    incoming: [{ userId: 'b', name: '乙' }],
    outgoing: [{ userId: 'c', name: '丙' }],
    giftDay: 7, giftCount: 2,
  })
  assert.deepEqual(v.friends, [{ userId: 'a', name: '甲', at: 3 }])
  assert.deepEqual(v.incoming, [{ userId: 'b', name: '乙', at: 0 }])
  assert.equal(v.outgoing.length, 1)
  assert.equal(v.giftDay, 7)
  assert.equal(v.giftCount, 2)
  assert.deepEqual(friendBookView(null), { friends: [], incoming: [], outgoing: [], giftDay: 0, giftCount: 0 })
})

// ───────────────────────── 存档富化 ─────────────────────────

test('richSaveSummary：跨片摘要 + 分片体检 + 解析后的原对象', () => {
  const bundle = {
    version: '1.2.3',
    savedAt: 123,
    shards: {
      player: JSON.stringify({ name: '甲', major: 3, sub: 2, ownedPetIds: ['p1', 'p2'] }),
      resources: JSON.stringify({ spiritStone: { m: 1, e: 2 }, fame: { m: 5, e: 0 }, wallet: { a: 1 } }),
      inventory: JSON.stringify({ items: [1, 2, 3], pills: { x: 1, y: 2 }, materials: { m: 1 }, gems: {} }),
      companions: JSON.stringify({ ownedPets: ['a'], deployed: ['q', 'w'] }),
      game: JSON.stringify({ x: 1 }),
      bad: '{not json',
    },
  }
  const s = richSaveSummary(bundle)
  assert.equal(s.version, '1.2.3')
  assert.equal(s.savedAt, 123)
  assert.equal(s.name, '甲')
  assert.equal(s.major, 3)
  assert.equal(s.sub, 2)
  assert.deepEqual(s.stone, { m: 1, e: 2 })
  assert.deepEqual(s.fame, { m: 5, e: 0 })
  assert.deepEqual(s.wallet, { a: 1 })
  assert.deepEqual(s.counts, { items: 3, pills: 2, materials: 1, gems: 0, pets: 2, daoists: 0, squad: 2 })
  // digest 按体量倒序，且坏分片如实标 ok:false / type:'bad'
  const bad = s.digest.find((d) => d.name === 'bad')
  assert.equal(bad.ok, false)
  assert.equal(bad.type, 'bad')
  assert.ok(s.digest[0].bytes >= s.digest[s.digest.length - 1].bytes)
  // 解析后的原对象直接给前端做 JSON 树
  assert.equal(s.shards.player.name, '甲')
  assert.equal(s.shards.bad, null)
})

test('richSaveSummary：空档 / 坏入参不抛，全回空壳', () => {
  const s = richSaveSummary(null)
  assert.equal(s.name, '')
  assert.equal(s.major, null)
  assert.equal(s.stone, null)
  assert.deepEqual(s.digest, [])
  assert.deepEqual(s.counts, { items: 0, pills: 0, materials: 0, gems: 0, pets: 0, daoists: 0, squad: 0 })
})

// ───────────────────────── CSV 导出 ─────────────────────────

test('csvCell：含分隔符 / 引号 / 换行才加引号，内部引号翻倍（RFC 4180）', () => {
  assert.equal(csvCell('abc'), 'abc')
  assert.equal(csvCell('a,b'), '"a,b"')
  assert.equal(csvCell('a"b'), '"a""b"')
  assert.equal(csvCell('a\nb'), '"a\nb"')
  assert.equal(csvCell(null), '')
  assert.equal(csvCell(undefined), '')
  assert.equal(csvCell(0), '0')
})

test('toCsv：带表头、按 columns 取值、CRLF 换行', () => {
  const rows = [{ userId: 'u1', name: '甲,乙' }, { userId: 'u2', name: '丙' }]
  const csv = toCsv(rows, [{ key: 'userId', label: 'userId' }, { key: 'name', label: '昵称' }])
  assert.equal(csv, 'userId,昵称\r\nu1,"甲,乙"\r\nu2,丙')
})

test('PLAYER_CSV_COLUMNS：列与 playerEntry 字段对齐', () => {
  assert.deepEqual(PLAYER_CSV_COLUMNS.map((c) => c.key), [
    'userId', 'name', 'kind', 'banned', 'bannedReason', 'createdAt', 'activeAt', 'activeDays',
  ])
})

// ───────────────────────── 审计日志 ─────────────────────────

test('cleanAuditText：去控制字符（含换行）、去首尾空白、截断', () => {
  assert.equal(cleanAuditText('  a\nb\tc  '), 'a b c')
  assert.equal(cleanAuditText('x'.repeat(400)).length, 300)
  assert.equal(cleanAuditText(null), '')
  assert.equal(cleanAuditText('ok', 2), 'ok')
})

test('sanitizeAuditRow：非数组 / 缺 at 一律丢；整形保留行', () => {
  const row = sanitizeAuditRow({
    entries: [
      { id: 'a', at: 5, actor: 'ops', action: 'x', target: 't', summary: 's' },
      { id: 'no-at' },          // 缺 at → 丢
      { id: 'neg', at: -1 },    // 非正 → 丢
      null,
      { id: 'b', at: '9' },     // 字符串数值可收，转整
    ],
  })
  assert.equal(row.userId, ADMIN_AUDIT_ID)
  assert.deepEqual(row.entries.map((e) => e.id), ['a', 'b'])
  assert.equal(row.entries[1].at, 9)
  assert.deepEqual(sanitizeAuditRow(null).entries, [])
})

test('appendAudit：新条目在最前、超上限截尾、不改入参', () => {
  const base = { entries: [{ id: 'old', at: 1 }] }
  const row = appendAudit(base, { actor: 'ops', action: 'player.ban', target: 'u1', summary: '封禁' }, 2)
  assert.equal(row.entries.length, 2)
  assert.equal(row.entries[0].action, 'player.ban')
  assert.equal(row.entries[0].at, 2)
  assert.equal(row.entries[1].id, 'old') // 旧条目退居其次
  assert.equal(base.entries.length, 1) // 纯函数

  // 溢出：写满 AUDIT_CAP + 5，只留最近 CAP 条
  let acc = { entries: [] }
  for (let i = 0; i < AUDIT_CAP + 5; i++) acc = appendAudit(acc, { action: `a${i}` }, i + 1)
  assert.equal(acc.entries.length, AUDIT_CAP)
  assert.equal(acc.entries[0].action, `a${AUDIT_CAP + 4}`) // 最新在前
})

test('newAuditId：带时间戳基 36 + 随机段，两次不撞', () => {
  const a = newAuditId(1000)
  const b = newAuditId(1000)
  assert.match(a, /^a_/)
  assert.notEqual(a, b)
})

test('queryAudit：按 action 精确（大小写不敏感）、actor 子串过滤，limit 生效', () => {
  let row = { entries: [] }
  row = appendAudit(row, { actor: 'alice', action: 'player.ban' }, 3)
  row = appendAudit(row, { actor: 'bob', action: 'player.ops' }, 2)
  row = appendAudit(row, { actor: 'alice', action: 'player.ops' }, 1)

  assert.equal(queryAudit(row).total, 3)
  // 条目按「新在前」插入排序（与 at 无关）：alice 的 ops 最后写入 → 排最前。
  assert.deepEqual(queryAudit(row, { action: 'PLAYER.OPS' }).entries.map((e) => e.actor), ['alice', 'bob'])
  assert.equal(queryAudit(row, { actor: 'ali' }).total, 2)
  assert.equal(queryAudit(row, { limit: 1 }).entries.length, 1)
  assert.equal(queryAudit(null).total, 0)
})
