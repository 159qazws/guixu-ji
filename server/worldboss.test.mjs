// 世界 BOSS 全服讨伐（服务端权威）端到端测试。
//
// 覆盖：
//   · 每自然日 1 次：次数未尽可战，用尽即拦，伤害与次数落进 guixu_world_hits；
//   · 固定血条 1000 亿（真实伤害口径）：不随在线人数伸缩；
//   · 全服共享血条：累计真实伤害达固定上限即判「合力击败」，击杀奖 / 参与奖 / 排名奖经邮箱投递且不重复；
//   · 懒结算：日末（或击杀时）结算，次日快照给昨日参战者投递参与奖与排名奖，邮件幂等；
//   · 动作白名单接线：worldboss.challenge 经 runAction 可裁定，只回吐声明的分片。
//
// 由 run-tests.mjs 登记；运行于 `node --import ./server/loader.mjs --test server/`。
import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createEnv } from './settle.mjs'
import { createStore } from './store.mjs'
import { runAction, ADVANCE_SHARDS } from './actions.mjs'
import { challengeWorldBoss, worldSnapshot, WORLD_ROW_KEY } from './worldboss.mjs'
import { WORLD_BOSS_DAILY_ATTEMPTS } from '@/data/bossTypes'
import { sharedMaxHp, worldCycleId } from '@/core/worldBoss'

/** 北京 2025-06-10 12:00 与次日 12:00（跨过北京 0 点日界） */
const NOON = Date.UTC(2025, 5, 10, 4, 0, 0)
const NEXT_NOON = Date.UTC(2025, 5, 11, 4, 0, 0)

const dirs = []
function freshStore() {
  const d = mkdtempSync(join(tmpdir(), 'guixu-wb-'))
  dirs.push(d)
  return createStore(join(d, 'db.json'))
}
after(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true }) })

/** 起一套游戏态 store（createEnv 灌档），返回 byId 取用器 */
async function makeEnv(now) {
  const { defs } = await createEnv({})
  const byId = Object.fromEntries(defs)
  byId.game().startNow(now)
  return byId
}

test('世界 BOSS:每自然日仅 1 次,伤害与次数落入世界表', async () => {
  const store = freshStore()
  const byId = await makeEnv(NOON)
  await store.setActive('u1', NOON)

  const first = await challengeWorldBoss({ store, byId, userId: 'u1', name: '甲', now: NOON })
  assert.equal(first.ok, true, first.reason)
  assert.equal(first.attempts, 1)
  assert.equal(first.attemptsLeft, 0)
  assert.equal(first.view.cycleId, worldCycleId(NOON))
  assert.equal(first.view.maxHp, sharedMaxHp(), '血条为固定值')
  assert.ok(Number.isFinite(first.reward.fame) && first.reward.fame >= 1, '名声按伤害折算且保底 1')
  assert.ok(Number.isFinite(first.reward.xiayi) && first.reward.xiayi >= 1, '侠义同上')
  assert.ok(Number.isFinite(first.reward.stone), '灵石走 stoneByTier 折算')
  assert.equal(first.reward.cards, undefined, '即时回执不再带人物卡(改走邮箱结算)')
  assert.equal(first.reward.soul, undefined, '即时回执不再带道侣灵魂(改走邮箱结算)')

  // 第二次：今日次数已尽
  const over = await challengeWorldBoss({ store, byId, userId: 'u1', name: '甲', now: NOON })
  assert.equal(over.ok, false)
  assert.match(over.reason, /1 次/)

  const hits = await store.listWorldHits(worldCycleId(NOON))
  assert.equal(hits.length, 1)
  assert.equal(hits[0].attempts, WORLD_BOSS_DAILY_ATTEMPTS)
  assert.ok(hits[0].damage > 0, '真实伤害应累计入表')
  assert.equal((await store.getWorldRow(WORLD_ROW_KEY)).cycleId, worldCycleId(NOON))
})

test('世界 BOSS:跨北京 0 点次数重置,次日可再战一次', async () => {
  const store = freshStore()
  const byId = await makeEnv(NOON)
  await store.setActive('u1', NOON)

  const day1 = await challengeWorldBoss({ store, byId, userId: 'u1', name: '甲', now: NOON })
  assert.equal(day1.ok, true, day1.reason)

  const day2 = await challengeWorldBoss({ store, byId, userId: 'u1', name: '甲', now: NEXT_NOON })
  assert.equal(day2.ok, true, day2.reason)
  assert.equal(day2.attempts, 1, '新的一期次数归零')
  assert.equal(day2.view.cycleId, worldCycleId(NEXT_NOON))
})

test('世界 BOSS:累计真实伤害达固定血条即全服击败,击杀奖 / 参与奖 / 排名奖经邮箱投递且不重复', async () => {
  const store = freshStore()
  const byId = await makeEnv(NOON)
  await store.setActive('u1', NOON)

  const cycle = worldCycleId(NOON)
  const maxHp = sharedMaxHp()
  // 预置一位「参战者」已打满固定血条（此后任一人再出手即触发全服击败）
  await store.setWorldHit(`${cycle}:u0`, { userId: 'u0', name: '乙', damage: maxHp, attempts: 1, lastAt: NOON })

  const r = await challengeWorldBoss({ store, byId, userId: 'u1', name: '甲', now: NOON })
  assert.equal(r.ok, true, r.reason)
  assert.equal(r.defeated, true)
  assert.equal(r.view.hp, 0)
  assert.ok((await store.getWorldRow(WORLD_ROW_KEY)).defeatedAt > 0)

  const box0 = await store.getMailbox('u0')
  const kill0 = box0.mails.find((m) => /合力讨伐/.test(m.title))
  assert.ok(kill0, '参战者应得击杀奖')
  assert.ok(kill0.attachments.some((a) => a.id === 'mingsheng'))
  assert.ok(kill0.attachments.some((a) => a.id === 'xiayi'))

  const part0 = box0.mails.find((m) => /参与奖/.test(m.title))
  assert.ok(part0, '参战者应得参与奖')
  assert.ok(part0.attachments.some((a) => a.type === 'card'), '参与奖含中/下人物卡')
  assert.ok(part0.attachments.some((a) => a.type === 'soul'), '参与奖含道侣灵魂')

  const rank0 = box0.mails.find((m) => /第 1 名/.test(m.title))
  assert.ok(rank0, '伤害榜首应得排名奖')
  assert.ok(rank0.attachments.some((a) => a.type === 'equip'), '排名奖含道器/神品装备')
  assert.ok(rank0.attachments.some((a) => a.type === 'material'), '排名奖含混元天晶')

  // 已击败：今日再挑战直接拒，且发奖不重复投递
  const again = await challengeWorldBoss({ store, byId, userId: 'u1', name: '甲', now: NOON })
  assert.equal(again.ok, false)
  assert.match(again.reason, /击败/)
  assert.equal((await store.getMailbox('u0')).mails.length, box0.mails.length)
})

test('世界 BOSS:日末懒结算,次日快照给昨日参战者发参与奖与排名奖(邮件幂等)', async () => {
  const store = freshStore()
  const byId = await makeEnv(NOON)
  await store.setActive('u1', NOON)

  const r = await challengeWorldBoss({ store, byId, userId: 'u1', name: '甲', now: NOON })
  assert.equal(r.ok, true, r.reason)
  const day1 = worldCycleId(NOON)
  const emptyBox = await store.getMailbox('u1')
  assert.equal(emptyBox?.mails?.length ?? 0, 0, '当日未结束不发结算奖')

  // 次日：懒结算给昨日发奖
  const snap = await worldSnapshot({ store, userId: 'u1', now: NEXT_NOON })
  assert.equal(snap.view.cycleId, worldCycleId(NEXT_NOON))
  const box = await store.getMailbox('u1')
  assert.ok(box.mails.some((m) => m.id === `wbpart_${day1}_u1`), '参与奖应于次日结算')
  assert.ok(box.mails.some((m) => m.id === `wbrank_${day1}_u1`), '唯一参战者应得第 1 名排名奖')

  // 幂等：再拉一次快照不重发
  const n = box.mails.length
  await worldSnapshot({ store, userId: 'u1', now: NEXT_NOON })
  assert.equal((await store.getMailbox('u1')).mails.length, n, '重复结算不应重发')
})

test('世界 BOSS:血条为固定值,不随在线人数伸缩', async () => {
  const store = freshStore()
  await store.setActive('u1', NOON)
  const solo = await worldSnapshot({ store, userId: 'u1', now: NOON })
  assert.equal(solo.view.onlineCount, 1)
  assert.equal(solo.view.maxHp, sharedMaxHp())
  assert.equal(solo.view.attemptsPerBoss, WORLD_BOSS_DAILY_ATTEMPTS)
  assert.equal(solo.view.me.attemptsLeft, WORLD_BOSS_DAILY_ATTEMPTS)
  assert.deepEqual(solo.hits, [])

  // 再上线一人 → 血条总量不变（固定值）
  await store.setActive('u2', NOON)
  const duo = await worldSnapshot({ store, userId: 'u1', now: NOON })
  assert.equal(duo.view.onlineCount, 2)
  assert.equal(duo.view.maxHp, sharedMaxHp(), '人数变多血条不变')
  assert.equal(duo.view.hp, solo.view.hp)
})

test('世界 BOSS:worldboss.challenge 已登记进动作白名单', async () => {
  const store = freshStore()
  await store.setActive('u1', NOON)
  const r = await runAction({
    shards: {}, action: 'worldboss.challenge', params: {}, now: NOON, seed: 42,
    store, userId: 'u1', name: '甲',
  })
  assert.equal(r.ok, true, r.reason)
  assert.ok(r.result?.reward, '应带回本次即时奖励')
  assert.equal(r.result.attempts, 1)
  for (const k of Object.keys(r.shards)) {
    assert.ok(ADVANCE_SHARDS.includes(k) || ['game', 'resources', 'companions'].includes(k), `不该回吐未声明的分片：${k}`)
  }
})
