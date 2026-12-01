// 纯模块「无污染」证明(阶段二·服务端权威的地基)。
//
// 本测试运行在**没有 localStorage、没有 Pinia** 的 Node 环境里,经 server/loader.mjs
// 把 `@/xxx`(以及客户端惯用的无扩展名相对导入)解析到 src/ 下,直接 import
// 解耦后的离线结算**纯模块** src/core/settle/offline.ts,并跑一次完整离线结算。
//
// 断言(缺一不可):
//   1. 导入成功,且即便把 localStorage / sessionStorage 从全局抹掉也照跑不误;
//   2. 给定相同 now 与相同 seed,两次结算结果**逐位一致**(可复现);
//   3. 给定不同 now,得到**不同**结算量(证明时钟由入参注入,而非裸 Date.now)。
//
// 该文件由 `node --import ./server/loader.mjs --test server/` 载入
// (见 package.json 的 test:server 脚本与 server/run-tests.mjs 的登记)。
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { settleOfflinePure } from '@/core/settle/offline'
import { createRandom } from '@/utils/random'
import { gnValue } from '@/utils/gnum'

const HOUR_MS = 3600_000

// Node 25 默认已带 webstorage 全局,这里**主动抹除**,以构造「无 localStorage」的
// 环境来验证纯模块确实不依赖浏览器存储(用例结束后复原)。
const savedWebStorage = {}
before(() => {
  for (const key of ['localStorage', 'sessionStorage']) {
    savedWebStorage[key] = Object.getOwnPropertyDescriptor(globalThis, key)
    Object.defineProperty(globalThis, key, { value: undefined, configurable: true, writable: true })
  }
})
after(() => {
  for (const [key, desc] of Object.entries(savedWebStorage)) {
    if (desc) Object.defineProperty(globalThis, key, desc)
  }
})

/**
 * 构造一份完整的离线结算入参:全部状态以字面量切片喂入,不依赖任何 store/Pinia。
 * @param {number} now 注入的时钟
 * @param {number} lastActiveAt 上次活跃时刻(可固定,用于观察 now 推进带来的结算变化)
 * @param {number} seed 随机种子
 */
function makeInput(now, lastActiveAt, seed) {
  return {
    now,
    started: true,
    lastActiveAt,
    rng: createRandom(seed),
    // 面板真值快照(本趟走「地图按层挂机」分支,不触发战斗取样,给最小合法体即可)
    playerSnap: {
      name: '测试道友',
      attack: { m: 100, e: 0 },
      defense: { m: 50, e: 0 },
      maxHp: { m: 1000, e: 0 },
      speed: 10,
      mods: {},
      skills: []
    },
    player: {
      dead: false, cultPerSec: 12, qiRegenPerSec: 2, qiCapValue: 5000,
      petId: '', dropRate: 0, expReq: { m: 1000, e: 0 }, major: 1, luckPct: 0,
      speed: 10, offlineEfficiency: 0, explorationSpeed: 0, fortune: 0
    },
    resources: { spiritStone: { m: 1000, e: 0 }, qi: 0 },
    dongfu: { offlineCap: 12, levels: {}, frac: {}, postings: [] },
    cultivation: { studying: null, learned: {}, buffs: [] },
    lore: { materials: {} },
    adventure: {
      session: null, seenOnceEvents: [], eventChains: {}, pendingEventId: '',
      suppressedRegions: [], suppressedSince: {}, regionStats: {}
    },
    // 一张声明可离线结算的已知地图(大道宗,offlineSettle: true)
    world: { currentMapId: 'daodaozong', maxFloorPerMap: {}, battleDay: 0, battleCount: 0 },
    sect: { joined: false, heldPoints: [], pointFrac: 0, contribution: 0 }
  }
}

/** 结果含 GNum 大数对象,做一次结构深拷贝后再比较,避免引用噪声。 */
const plain = (v) => JSON.parse(JSON.stringify(v))

test('无 localStorage / sessionStorage / window 的 Node 环境里,纯模块可直接导入并结算', () => {
  assert.equal(typeof globalThis.localStorage, 'undefined')
  assert.equal(typeof globalThis.sessionStorage, 'undefined')
  assert.equal(typeof globalThis.window, 'undefined')
  assert.equal(typeof settleOfflinePure, 'function', 'settleOfflinePure 应可从纯模块导入')

  // 环境确实「无浏览器」,但完整结算照跑(下面各用例在同一进程内继续验证)
  const r = settleOfflinePure(makeInput(1_700_000_000_000, 1_700_000_000_000 - HOUR_MS, 1))
  assert.ok(r.writes, '无浏览器环境也应能完成离线结算')
})

test('完整离线结算:同 now + 同 seed → 两次结果逐位一致', () => {
  const now = 1_700_000_000_000
  const lastActiveAt = now - HOUR_MS
  const a = settleOfflinePure(makeInput(now, lastActiveAt, 12345))
  const b = settleOfflinePure(makeInput(now, lastActiveAt, 12345))

  assert.ok(a.writes && b.writes, '应产生状态写回(非早退/身死)')
  assert.deepEqual(plain(a), plain(b), '同 now + 同 seed 必须完全一致')

  // 结算确有产出:修为、寿元均为正
  assert.ok(a.writes.expDelta.m > 0, '离线修为应为正')
  assert.ok(a.summary.exp.m > 0, '摘要修为应为正')
  assert.ok(a.writes.ageDelta > 0, '离线寿元流逝应为正')
})

test('不同 now → 结算量不同(时钟由入参注入,未硬编码 Date.now)', () => {
  const base = 1_700_000_000_000
  const lastActiveAt = base - HOUR_MS // 固定上次活跃时刻,只推进 now
  const one = settleOfflinePure(makeInput(base, lastActiveAt, 12345))
  const three = settleOfflinePure(makeInput(base + 2 * HOUR_MS, lastActiveAt, 12345))

  assert.ok(one.writes && three.writes)
  assert.notEqual(one.summary.cappedSeconds, three.summary.cappedSeconds, '离线秒数应随时钟变化')
  // GNum 为尾数/指数结构,必须按真值(gnValue)比较,不能直接比尾数 m
  assert.notEqual(gnValue(one.writes.expDelta), gnValue(three.writes.expDelta), '结算修为应不同')
  assert.ok(gnValue(three.writes.expDelta) > gnValue(one.writes.expDelta), '更长离线应得更多修为')
})
