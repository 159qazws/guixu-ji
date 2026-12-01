// 运营后台纯逻辑测试：统计口径、活跃日合并、管理员口令与账号。
//
// 口径是最容易悄悄算错的地方（「今日新增」按哪个时区落、「留存」分母算谁），
// 所以这里用**构造好的快照**把每个数字钉死，而不是跑真实时钟碰运气。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  ACTIVE_DAYS_KEEP, addActiveDay, adminTokenMatches, adminUserId, buildAdminRecord,
  computeStats, hashPassword, isAdminId, normalizeAdminUsername, playerUsers, recentUsers,
  validateAdminPassword, verifyPassword,
} from './admin.mjs'
import { dayNumberOf, dayStartOf } from '@/core/daily'

// 北京日编号：dayNumberOf(d*DAY_MS) === d（该时刻落在第 d 个北京日内）。
const DAY_MS = 86_400_000
const DAY = 20000
const atDay = (d) => d * DAY_MS
const NOW = atDay(DAY)

test('addActiveDay：去重、升序、只留最近 ACTIVE_DAYS_KEEP 天', () => {
  assert.deepEqual(addActiveDay([3, 1, 2, 2], 4), [1, 2, 3, 4])
  assert.deepEqual(addActiveDay(undefined, 5), [5])
  // 乱序并入后仍升序
  assert.deepEqual(addActiveDay([10, 8], 9), [8, 9, 10])

  // 溢出裁剪：130 个旧日 + 新的一天 = 131 天，只留末尾 KEEP 天（即第 12~131 天）
  const many = Array.from({ length: ACTIVE_DAYS_KEEP + 10 }, (_, i) => i + 1)
  const trimmed = addActiveDay(many, ACTIVE_DAYS_KEEP + 11)
  assert.equal(trimmed.length, ACTIVE_DAYS_KEEP)
  assert.equal(trimmed[trimmed.length - 1], ACTIVE_DAYS_KEEP + 11)
  assert.equal(trimmed[0], 12)

  // 不改入参（纯函数）
  const src = [1, 2]
  addActiveDay(src, 9)
  assert.deepEqual(src, [1, 2])
})

test('adminTokenMatches：未配口令一律不过；错口令 / 长度不同不过', () => {
  assert.equal(adminTokenMatches('x', ''), false)
  assert.equal(adminTokenMatches('x', undefined), false)
  assert.equal(adminTokenMatches('secret', 'secrez'), false)
  assert.equal(adminTokenMatches('secret', 'secret-longer'), false)
  assert.equal(adminTokenMatches('', 'secret'), false)
  assert.equal(adminTokenMatches('secret', 'secret'), true)
})

test('computeStats：注册拆分 / 新增 / DAU-WAU-MAU / 有存档 / 留存 / 日趋势', () => {
  const users = {
    // 昨天注册，今天回来过 → 算次日留存
    u1: { userId: 'u1', kind: 'guest', createdAt: atDay(DAY - 1), activeDays: [DAY - 1, DAY] },
    // 昨天注册，只有注册当天来过 → 不算次日留存
    u2: { userId: 'u2', kind: 'guest', createdAt: atDay(DAY - 1), activeDays: [DAY - 1] },
    // 7 天前注册，今天回来过 → 算第 7 日留存，但不算次日留存
    u3: { userId: 'u3', kind: 'tap', createdAt: atDay(DAY - 7), activeDays: [DAY - 7, DAY] },
    // 今天刚注册 → 观察期未满，不进任何留存分母
    u4: { userId: 'u4', kind: 'guest', createdAt: atDay(DAY), activeDays: [DAY] },
    // 老账号缺 createdAt（历史数据）→ 计入总数与拆分，但不进新增与留存
    u5: { userId: 'u5', kind: 'tap' },
  }

  const s = computeStats({ users, saveCount: 2, now: NOW, seriesDays: 3 })

  assert.equal(s.today, DAY)
  assert.equal(s.total, 5)
  assert.deepEqual(s.byKind, { guest: 3, tap: 2 })
  assert.equal(s.newToday, 1)      // 只有 u4
  assert.equal(s.newLast7d, 3)     // u1 / u2 / u4；u3 恰好第 7 天，不算「近 7 日」
  // 活跃取自逐日记录（登录与结算各记一笔）：u1/u3/u4 今天来过 => DAU 3；
  // 近 7 日含 u2（昨天）=> WAU 4；u3 的第 7 天初值仍在 30 日窗口内 => MAU 4。
  assert.equal(s.dau, 3)
  assert.equal(s.wau, 4)
  assert.equal(s.mau, 4)
  assert.equal(s.withSave, 2)

  // 次日留存：分母是「注册日 ≤ 昨天」的 u1/u2/u3，命中者只有 u1
  assert.deepEqual(s.retention.d1, { cohort: 3, kept: 1, rate: 1 / 3 })
  // 7 日留存：分母是「注册日 ≤ 7 天前」的 u3，命中
  assert.deepEqual(s.retention.d7, { cohort: 1, kept: 1, rate: 1 })

  // 趋势：DAY-2 / DAY-1 / DAY（末点活跃数必须与 DAU 自洽）
  assert.deepEqual(s.series, [
    { day: DAY - 2, newUsers: 0, active: 0 },
    { day: DAY - 1, newUsers: 2, active: 2 },
    { day: DAY, newUsers: 1, active: 3 },
  ])
  assert.equal(s.series[s.series.length - 1].active, s.dau)
})

test('computeStats：老账号无 activeDays 只计入注册、不算活跃', () => {
  // 迁移前的历史账号：有 createdAt 但没逐日活跃记录 —— 不该被误算成活跃。
  const s = computeStats({
    users: { a: { userId: 'a', kind: 'guest', createdAt: atDay(DAY - 2) } },
    now: NOW,
  })
  assert.equal(s.total, 1)
  assert.equal(s.newLast7d, 1)
  assert.equal(s.dau, 0)
  assert.equal(s.wau, 0)
  assert.equal(s.mau, 0)
})

test('computeStats：空库不炸，留存率回 null 而非 0', () => {
  const s = computeStats({ users: {}, now: NOW })
  assert.equal(s.total, 0)
  assert.equal(s.dau, 0)
  assert.equal(s.retention.d1.rate, null)
  assert.equal(s.retention.d1.cohort, 0)
  assert.equal(s.series.length, 14)
})

test('dayNumberOf 口径：整点前后分属两个北京日（后台「今日」与游戏内一致）', () => {
  // 北京 DAY 日的起点（真实时刻）是 dayStartOf(DAY)，不是 DAY*DAY_MS —— 后者是北京 08:00。
  const start = dayStartOf(DAY)
  assert.equal(dayNumberOf(start), DAY)
  assert.equal(dayNumberOf(start - 1), DAY - 1)          // 差 1ms 即退到前一天
  assert.equal(dayNumberOf(start + DAY_MS - 1), DAY)     // 当天最后一毫秒
  assert.equal(dayNumberOf(start + DAY_MS), DAY + 1)     // 次日 0 点整
})

test('recentUsers：按注册时刻倒序、截断、只回公开字段', () => {
  const users = {
    a: { userId: 'a', kind: 'guest', createdAt: 300, profile: { name: '甲' }, activeDays: [1, 2] },
    b: { userId: 'b', kind: 'tap', createdAt: 100, profile: { name: '乙' } },
    c: { userId: 'c', kind: 'guest', profile: { name: '丙' } }, // 无 createdAt → 排最后
  }
  const rows = recentUsers(users, { a: 999 }, 2)
  assert.equal(rows.length, 2)
  assert.deepEqual(rows[0], {
    userId: 'a', kind: 'guest', name: '甲', createdAt: 300, activeAt: 999, activeDays: 2,
    banned: false, bannedReason: '',
  })
  assert.equal(rows[1].userId, 'b')
  assert.equal(rows[1].activeAt, null) // 没有活跃记录 → null，不是 0
  assert.equal(rows[1].activeDays, 0)
})

// ── 管理员账号 ──────────────────────────────────────────────

test('口令散列：同口令两次散列不同（随机盐），但都能验过', async () => {
  const a = await hashPassword('hunter2')
  const b = await hashPassword('hunter2')
  assert.notEqual(a.hash, b.hash) // 盐不同 => 散列不同，防彩虹表
  assert.notEqual(a.salt, b.salt)
  assert.ok(await verifyPassword('hunter2', a))
  assert.ok(await verifyPassword('hunter2', b))
})

test('verifyPassword：错口令 / 缺字段 / 坏散列长度一律不通过', async () => {
  const rec = await hashPassword('hunter2')
  assert.equal(await verifyPassword('hunter3', rec), false)
  assert.equal(await verifyPassword('', rec), false)
  // 老记录 / 脏数据里可能根本没有 password 字段 —— 不能抛异常。
  assert.equal(await verifyPassword('hunter2', undefined), false)
  assert.equal(await verifyPassword('hunter2', {}), false)
  assert.equal(await verifyPassword('hunter2', { salt: 'x', hash: 'abcd' }), false)
})

test('normalizeAdminUsername：拒空 / 超长 / 含冒号或空白（冒号会与 admin: 前缀撞车）', () => {
  assert.equal(normalizeAdminUsername('  admin  '), 'admin')
  assert.equal(normalizeAdminUsername('运营一号'), '运营一号')
  assert.equal(normalizeAdminUsername(''), null)
  assert.equal(normalizeAdminUsername('   '), null)
  assert.equal(normalizeAdminUsername(undefined), null)
  assert.equal(normalizeAdminUsername('a:b'), null)
  assert.equal(normalizeAdminUsername('a b'), null)
  assert.equal(normalizeAdminUsername('x'.repeat(33)), null)
  assert.equal(normalizeAdminUsername('x'.repeat(32)), 'x'.repeat(32))
})

test('validateAdminPassword：短于下限或超长都给出可读原因', () => {
  assert.equal(validateAdminPassword('12345'), '密码至少 6 位')
  assert.equal(validateAdminPassword('123456'), null)
  assert.equal(validateAdminPassword('x'.repeat(129)), '密码过长（最多 128 位）')
  assert.equal(validateAdminPassword(''), '密码至少 6 位')
})

test('isAdminId / playerUsers：管理员账号带 admin: 前缀，且不进玩家统计', () => {
  assert.equal(adminUserId('admin'), 'admin:admin')
  assert.equal(isAdminId('admin:admin'), true)
  assert.equal(isAdminId('guest-1'), false)
  assert.equal(isAdminId(undefined), false)

  const users = {
    'admin:admin': { userId: 'admin:admin', kind: 'admin', createdAt: NOW },
    // 前缀是唯一判据：即便 kind 缺失（脏数据）也要挡住。
    'admin:ops': { userId: 'admin:ops', createdAt: NOW },
    g1: { userId: 'g1', kind: 'guest', createdAt: NOW },
  }
  const players = playerUsers(users)
  assert.deepEqual(Object.keys(players), ['g1'])
})

test('playerUsers 过滤后，管理员不计入注册数 / 新增 / 活跃 / 最近注册', () => {
  const raw = {
    'admin:admin': { userId: 'admin:admin', kind: 'admin', createdAt: NOW, activeDays: [DAY] },
    g1: { userId: 'g1', kind: 'guest', createdAt: NOW, activeDays: [DAY] },
  }
  const s = computeStats({ users: playerUsers(raw), saveCount: 0, now: NOW })
  assert.equal(s.total, 1)
  assert.equal(s.dau, 1)
  assert.equal(s.newToday, 1)
  assert.equal(recentUsers(playerUsers(raw), {}, 10).length, 1)
})

test('buildAdminRecord：落的是散列不是明文，且强制改密标记可带', async () => {
  const rec = await buildAdminRecord('ops', 'secret-1', { mustChangePassword: true, now: NOW })
  assert.equal(rec.userId, 'admin:ops')
  assert.equal(rec.kind, 'admin')
  assert.equal(rec.username, 'ops')
  assert.equal(rec.profile.name, 'ops')
  assert.equal(rec.createdAt, NOW)
  assert.equal(rec.mustChangePassword, true)
  // 全记录里不该出现明文密码。
  assert.equal(JSON.stringify(rec).includes('secret-1'), false)
  assert.ok(await verifyPassword('secret-1', rec.password))
})
