// 运营后台「改游戏」纯逻辑测试：存档摘要 / 白名单改档 / 发奖 / 数值配置。
//
// 与 admin.test.mjs 同一条纪律：直接钉纯函数（不启服务）—— 改档判定与配置夹取
// 是最容易被悄悄改坏、又最难在页面上看出来的两处，必须有单元级凭据。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  MAX_STONE_N, MAX_GRANT_QTY,
  parseShard, toGNum, gnFromNumber, gnAdd, saveSummary, applyOps,
  normalizeConfigMap, sanitizeStoredConfig, configView, publicConfig,
} from './ops.mjs'
import { SUB_PER_MAJOR } from '@/data/constants'
import { MAX_MAJOR } from '@/data/realms'
import { CONFIG_SPECS, CONFIG_BY_KEY } from '@/data/configKeys'

const NOW = 1_700_000_000_000

/** 一份最小可用的存档：分片值是 **JSON 字符串**（与真实 SaveBundle 一致）。 */
function bundle(shards = {}) {
  return { magic: 'guixu-save', version: '1.0.0', savedAt: 100, shards: { ...shards } }
}
const shard = (o) => JSON.stringify(o)
const read = (b, name) => JSON.parse(b.shards[name])

// ── 解析与归一 ──────────────────────────────────────────────

test('parseShard：合法对象通过；数组 / 坏 JSON / 非字符串一律 null（后台不该因坏档 500）', () => {
  assert.deepEqual(parseShard('{"a":1}'), { a: 1 })
  assert.equal(parseShard('[1,2]'), null)
  assert.equal(parseShard('{bad json'), null)
  assert.equal(parseShard(''), null)
  assert.equal(parseShard(undefined), null)
  assert.equal(parseShard(123), null)
  assert.equal(parseShard('"str"'), null)
})

test('toGNum：数按 n 值转 GNum；{m,e} 原样收；非法回 null', () => {
  const g = toGNum(12)
  assert.equal(g.m * 10 ** g.e, 12)
  assert.deepEqual(toGNum({ m: 1.5, e: 3 }), { m: 1.5, e: 3 })
  assert.equal(toGNum(-1), null)
  // 取 10 倍而非 +1：浮点下 1e18 + 1 === 1e18，+1 根本越不过上限，测不出边界
  assert.equal(toGNum(MAX_STONE_N * 10), null)
  assert.equal(toGNum({ m: 1, e: 400 }), null)
  assert.equal(toGNum({ m: NaN, e: 1 }), null)
  assert.equal(toGNum('abc'), null)
})

test('gnFromNumber / gnAdd：0 回零元；同量级相加保真', () => {
  assert.deepEqual(gnFromNumber(0), { m: 0, e: 0 })
  const s = gnFromNumber(1000)
  assert.equal(s.m * 10 ** s.e, 1000)
  const sum = gnAdd(gnFromNumber(1000), gnFromNumber(234))
  assert.ok(Math.abs(sum.m * 10 ** sum.e - 1234) < 1e-6)
})

// ── 存档摘要 ────────────────────────────────────────────────

test('saveSummary：读得到的分片给出摘要；缺失分片回 null 而不抛', () => {
  const b = bundle({
    resources: shard({ spiritStone: { m: 1.2, e: 6 }, fame: { m: 5, e: 0 } }),
    player: shard({ major: 3, sub: 4 }),
    inventory: shard({ items: [1, 2, 3], pills: { p_juqi: 2 }, materials: { m_herb_common: 5 }, gems: { gem_atk_lvl1: 1 } }),
  })
  const s = saveSummary(b)
  assert.equal(s.version, '1.0.0')
  assert.equal(s.savedAt, 100)
  assert.deepEqual(s.spiritStone, { m: 1.2, e: 6 })
  assert.deepEqual(s.fame, { m: 5, e: 0 })
  assert.equal(s.major, 3)
  assert.equal(s.sub, 4)
  assert.equal(s.items, 3)
  assert.deepEqual(s.pills, { p_juqi: 2 })
  assert.deepEqual(s.materials, { m_herb_common: 5 })
  assert.deepEqual(s.gems, { gem_atk_lvl1: 1 })

  const empty = saveSummary(bundle())
  assert.equal(empty.spiritStone, null)
  assert.equal(empty.major, null)
  assert.equal(empty.items, null)
  assert.equal(empty.version, '1.0.0')
})

test('saveSummary：坏档 / 空入参不抛，全回 null', () => {
  const s = saveSummary({ shards: { resources: '{bad' } })
  assert.equal(s.spiritStone, null)
  assert.equal(saveSummary(undefined).version, null)
})

// ── 改档白名单 ──────────────────────────────────────────────

test('applyOps：灵石绝对值 —— 写回 resources 分片，且不改入参 bundle', () => {
  const before = bundle({ resources: shard({ spiritStone: { m: 1, e: 0 } }) })
  const snapshot = JSON.stringify(before)
  const r = applyOps(before, { stone: 500 }, NOW)
  assert.equal(r.ok, true)
  assert.deepEqual(r.applied, ['stone'])
  const stone = read(r.bundle, 'resources').spiritStone
  assert.equal(stone.m * 10 ** stone.e, 500)
  // 纯函数铁律：入参一个字节都不能动
  assert.equal(JSON.stringify(before), snapshot)
  // savedAt 必须被推到当下 —— 这是「让玩家端看到云端更新」的机关
  assert.equal(r.bundle.savedAt, NOW)
  assert.equal(r.bundle.magic, 'guixu-save')
})

test('applyOps：灵石增量在既有值上叠加', () => {
  const b = bundle({ resources: shard({ spiritStone: { m: 1, e: 3 } }) }) // 1000
  const r = applyOps(b, { addStone: 234 }, NOW)
  const stone = read(r.bundle, 'resources').spiritStone
  assert.ok(Math.abs(stone.m * 10 ** stone.e - 1234) < 1e-6)
})

test('applyOps：货币 —— lingshi 落灵石、mingsheng 落名声、其余落 wallet', () => {
  const b = bundle({ resources: shard({ spiritStone: { m: 1, e: 0 }, fame: { m: 0, e: 0 }, wallet: { xiayi: 2 } }) })
  const r = applyOps(b, { give: { currencies: { lingshi: 100, mingsheng: 5, xiayi: 3 } } }, NOW)
  assert.equal(r.ok, true)
  const res = read(r.bundle, 'resources')
  assert.ok(Math.abs(res.spiritStone.m * 10 ** res.spiritStone.e - 101) < 1e-6)
  assert.ok(Math.abs(res.fame.m * 10 ** res.fame.e - 5) < 1e-6)
  assert.equal(res.wallet.xiayi, 5)
})

test('applyOps：未知货币 / 非法数量一律拒（不静默吞）', () => {
  const b = bundle({ resources: shard({}) })
  const unknown = applyOps(b, { give: { currencies: { nope: 1 } } }, NOW)
  assert.equal(unknown.ok, false)
  assert.match(unknown.reason, /未知货币/)
  const badQty = applyOps(b, { give: { currencies: { xiayi: 0 } } }, NOW)
  assert.equal(badQty.ok, false)
})

test('applyOps：境界夹取在合法区间（含边界值）', () => {
  const b = bundle({ player: shard({ major: 0, sub: 0 }) })
  const ok = applyOps(b, { major: MAX_MAJOR, sub: SUB_PER_MAJOR - 1 }, NOW)
  assert.equal(ok.ok, true)
  assert.equal(read(ok.bundle, 'player').major, MAX_MAJOR)
  assert.equal(read(ok.bundle, 'player').sub, SUB_PER_MAJOR - 1)

  assert.equal(applyOps(b, { major: MAX_MAJOR + 1 }, NOW).ok, false)
  assert.equal(applyOps(b, { sub: SUB_PER_MAJOR }, NOW).ok, false)
  assert.equal(applyOps(b, { sub: -1 }, NOW).ok, false)
})

test('applyOps：背包发奖 —— 丹药 / 灵材 / 宝石各走 id 白名单', () => {
  const b = bundle({ inventory: shard({ pills: { p_juqi: 1 } }) })
  const r = applyOps(b, {
    give: { pills: { p_juqi: 2 }, materials: { m_herb_common: 3 }, gems: { gem_atk_lvl1: 1 } },
  }, NOW)
  assert.equal(r.ok, true)
  const inv = read(r.bundle, 'inventory')
  assert.equal(inv.pills.p_juqi, 3)      // 叠加
  assert.equal(inv.materials.m_herb_common, 3)
  assert.equal(inv.gems.gem_atk_lvl1, 1)
})

test('applyOps：未知丹药 / 伪造宝石 id 一律拒', () => {
  const b = bundle({ inventory: shard({}) })
  assert.equal(applyOps(b, { give: { pills: { p_nope: 1 } } }, NOW).ok, false)
  assert.equal(applyOps(b, { give: { materials: { m_nope: 1 } } }, NOW).ok, false)
  assert.equal(applyOps(b, { give: { gems: { 'gem_atk_lvl9': 1 } } }, NOW).ok, false)
  assert.equal(applyOps(b, { give: { gems: { 'not-a-gem': 1 } } }, NOW).ok, false)
})

test('applyOps：数量上限与无内容早退', () => {
  const b = bundle({ inventory: shard({}) })
  assert.equal(applyOps(b, { give: { pills: { p_juqi: MAX_GRANT_QTY + 1 } } }, NOW).ok, false)
  const none = applyOps(b, {}, NOW)
  assert.equal(none.ok, false)
  assert.equal(none.reason, '没有要改的内容')
  const badBundle = applyOps({ magic: 'guixu-save' }, { stone: 1 }, NOW)
  assert.equal(badBundle.ok, false)
  assert.match(badBundle.reason, /不完整/)
})

test('applyOps：所有 op 都无效果时（值非法）整体拒，不落半截档', () => {
  const b = bundle({ resources: shard({ spiritStone: { m: 1, e: 0 } }) })
  const r = applyOps(b, { stone: 'abc' }, NOW)
  assert.equal(r.ok, false)
  assert.match(r.reason, /灵石数值不合法/)
})

// ── 数值配置 ────────────────────────────────────────────────

test('CONFIG_SPECS：白名单 key 唯一、默认值在区间内（自身自洽）', () => {
  const keys = CONFIG_SPECS.map((s) => s.key)
  assert.equal(new Set(keys).size, keys.length)
  for (const s of CONFIG_SPECS) {
    assert.ok(s.min <= s.def && s.def <= s.max, `${s.key} 默认值必须落在区间内`)
    assert.ok(s.max > s.min, `${s.key} 区间必须有效`)
  }
})

test('normalizeConfigMap：只收白名单 key；值夹到区间；未知 key 进 rejected', () => {
  const r = normalizeConfigMap({ stoneRate: 999, dropRate: -5, nope: 1, expRate: 'abc' })
  assert.equal(r.config.stoneRate, CONFIG_BY_KEY.stoneRate.max)
  assert.equal(r.config.dropRate, CONFIG_BY_KEY.dropRate.min)
  assert.deepEqual(r.rejected.sort(), ['expRate', 'nope'])
  assert.equal(r.config.expRate, undefined)
})

test('normalizeConfigMap：非对象入参回空表（不抛）', () => {
  assert.deepEqual(normalizeConfigMap(null), { config: {}, rejected: [] })
  assert.deepEqual(normalizeConfigMap([1]), { config: {}, rejected: [] })
})

test('sanitizeStoredConfig：洗掉非白名单残留 —— 旧版本脏数据不会随库复活', () => {
  assert.deepEqual(sanitizeStoredConfig({ stoneRate: 2, legacyKey: 9 }), { stoneRate: 2 })
  assert.deepEqual(sanitizeStoredConfig(undefined), {})
})

test('configView：每条 spec 一行；未覆盖回默认值、overridden=false；覆盖则标true', () => {
  const view = configView({ stoneRate: 3 })
  assert.equal(view.length, CONFIG_SPECS.length)
  const stone = view.find((e) => e.key === 'stoneRate')
  assert.equal(stone.value, 3)
  assert.equal(stone.overridden, true)
  const price = view.find((e) => e.key === 'priceRate')
  assert.equal(price.value, CONFIG_BY_KEY.priceRate.def)
  assert.equal(price.overridden, false)
})

test('publicConfig：对外只回被覆盖的 key（没配过 = 空表，客户端全走默认）', () => {
  assert.deepEqual(publicConfig({}), {})
  assert.deepEqual(publicConfig({ stoneRate: 2, nope: 1 }), { stoneRate: 2 })
})
