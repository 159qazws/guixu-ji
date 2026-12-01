// 运营后台「改游戏」的纯逻辑：存档摘要 / 白名单改档 / 发奖 / 数值配置校验。
//
// 与 admin.mjs 同一条纪律：**只吃数据、只回结论**，不碰存储、不碰网络，
// 因此每一条判定都能被 admin.test 风格的用例直接钉住（见 ops.test.mjs）。
//
// 三条边界，先讲清楚再写代码：
//   ① **改档只认白名单**（灵石 / 境界 / 背包三样），不做「任意分片任意字段」的全量编辑
//      —— 存档结构有 23 片、字段上百，全开放等于给后台一把能悄悄毁档的枪；
//   ② **发奖只走「改云存档」这一条路**（与用户选定的「改云存档 + 玩家确认载入」一致）：
//      修改后把 savedAt 推到当下，玩家下次同步就会看到「云端更新，是否载入」；
//      服务端**绝不自动覆盖玩家档**（sync.ts 的冲突铁律）。
//   ③ **数值配置只认 CONFIG_SPECS 里的白名单 key**，值一律夹到 [min,max]。
//
// ⚠️ 只在**有云存档**的账号上生效 —— 没上传过档的玩家无从投递（这是「改云存档」方案的固有边界）。
import { MATERIALS } from '@/data/materials'
import { PILLS } from '@/data/pills'
import { parseGemId } from '@/data/gems'
import { CURRENCIES } from '@/data/tables/currencies'
import { SUB_PER_MAJOR } from '@/data/constants'
import { MAX_MAJOR } from '@/data/realms'
import { CONFIG_BY_KEY, CONFIG_SPECS, clampConfigValue } from '@/data/configKeys'
import { FLAG_BY_KEY, FLAG_SPECS } from '@/core/featureFlags'

/** n 值上限：比 gnum.norm 的钳位（1e300）低得多，避免后台手滑填出真·无穷 */
export const MAX_STONE_N = 1e18
/** 单次发奖的单件数量上限 */
export const MAX_GRANT_QTY = 9999

const CURRENCY_IDS = new Set(CURRENCIES.map((c) => c.id))
const PILL_IDS = new Set(PILLS.map((p) => p.id))
const MATERIAL_IDS = new Set(MATERIALS.map((m) => m.id))

/** 分片字符串 → 对象。坏档 / 非对象一律回 null（不抛，后台不该因一份坏档整个 500）。 */
export function parseShard(raw) {
  if (typeof raw !== 'string' || !raw) return null
  try {
    const v = JSON.parse(raw)
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null
  } catch {
    return null
  }
}

function isObject(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}

/**
 * 归一为 GNum：接受 { m, e } 或有限数（按 n 值，即 12 就是 12 石）。
 * 非法回 null —— 调用方据此回 400，不静默吞。
 */
export function toGNum(raw) {
  if (isObject(raw)) {
    const m = Number(raw.m)
    const e = Number(raw.e)
    if (!Number.isFinite(m) || !Number.isFinite(e)) return null
    if (Math.abs(m) > 1e6 || Math.abs(e) > 300) return null
    return { m, e: Math.trunc(e) }
  }
  const n = Number(raw)
  if (!Number.isFinite(n) || n < 0 || n > MAX_STONE_N) return null
  return gnFromNumber(n)
}

/** 数 → GNum（与客户端 utils/gnum.gn 同口径，但服务端不该 import 带 Vue 依赖的模块，故就地实现） */
export function gnFromNumber(n) {
  if (!Number.isFinite(n) || n === 0) return { m: 0, e: 0 }
  const e = Math.floor(Math.log10(Math.abs(n)))
  return { m: n / 10 ** e, e }
}

/** 后台详情页要看的存档摘要：读不到的分片回 null，绝不抛。 */
export function saveSummary(bundle) {
  const shards = isObject(bundle?.shards) ? bundle.shards : {}
  const resources = parseShard(shards.resources)
  const player = parseShard(shards.player)
  const inventory = parseShard(shards.inventory)
  return {
    version: bundle?.version ?? null,
    savedAt: Number.isFinite(bundle?.savedAt) ? bundle.savedAt : null,
    spiritStone: isObject(resources?.spiritStone) ? resources.spiritStone : null,
    fame: isObject(resources?.fame) ? resources.fame : null,
    major: Number.isFinite(player?.major) ? player.major : null,
    sub: Number.isFinite(player?.sub) ? player.sub : null,
    items: Array.isArray(inventory?.items) ? inventory.items.length : null,
    pills: isObject(inventory?.pills) ? inventory.pills : null,
    materials: isObject(inventory?.materials) ? inventory.materials : null,
    gems: isObject(inventory?.gems) ? inventory.gems : null,
  }
}

/** 写回一个分片（分片不存在时按当前值新建）。 */
function writeShard(shards, name, next) {
  return { ...shards, [name]: JSON.stringify(next) }
}

/**
 * 白名单改档 + 发奖。**纯函数**：不改入参 bundle，返回一份新的。
 *
 * ops 形状（全部可选）：
 *   { stone, addStone, major, sub,
 *     give: { currencies, pills, materials, gems } }
 * 成功回 { ok: true, bundle, applied: string[] }；失败回 { ok:false, reason }（中文，直接给后台展示）。
 *
 * `now` 会写进新 bundle 的 savedAt —— 这正是「让玩家端看到云端更新」的机关。
 */
export function applyOps(bundle, ops, now) {
  if (!isObject(bundle) || !isObject(bundle.shards)) return { ok: false, reason: '这份存档不完整（缺 shards）' }
  const o = isObject(ops) ? ops : {}
  let shards = { ...bundle.shards }
  const applied = []

  // ---------- 资源分片：灵石 / 发奖（货币） ----------
  const hasResourceOp =
    o.stone !== undefined || o.addStone !== undefined ||
    isObject(o.give?.currencies) && Object.keys(o.give.currencies).length > 0
  if (hasResourceOp) {
    const res = parseShard(shards.resources) ?? {}
    if (o.stone !== undefined) {
      const g = toGNum(o.stone)
      if (!g) return { ok: false, reason: '灵石数值不合法（需 0 ~ 1e18）' }
      res.spiritStone = g
      applied.push('stone')
    }
    if (o.addStone !== undefined) {
      const g = toGNum(o.addStone)
      if (!g) return { ok: false, reason: '补偿灵石数值不合法（需 0 ~ 1e18）' }
      const cur = isObject(res.spiritStone) ? res.spiritStone : { m: 0, e: 0 }
      res.spiritStone = gnAdd(cur, g)
      applied.push('addStone')
    }
    if (isObject(o.give?.currencies)) {
      const wallet = isObject(res.wallet) ? { ...res.wallet } : {}
      for (const [id, raw] of Object.entries(o.give.currencies)) {
        if (!CURRENCY_IDS.has(id)) return { ok: false, reason: `未知货币：${id}` }
        const n = toQty(raw)
        if (n === null) return { ok: false, reason: `货币数量不合法：${id}` }
        if (id === 'lingshi') {
          const cur = isObject(res.spiritStone) ? res.spiritStone : { m: 0, e: 0 }
          res.spiritStone = gnAdd(cur, gnFromNumber(n))
        } else if (id === 'mingsheng') {
          const cur = isObject(res.fame) ? res.fame : { m: 0, e: 0 }
          res.fame = gnAdd(cur, gnFromNumber(n))
        } else {
          wallet[id] = (Number(wallet[id]) || 0) + n
        }
        applied.push(`currency:${id}`)
      }
      if (Object.keys(wallet).length) res.wallet = wallet
    }
    shards = writeShard(shards, 'resources', res)
  }

  // ---------- 玩家分片：境界 ----------
  if (o.major !== undefined || o.sub !== undefined) {
    const p = parseShard(shards.player) ?? {}
    if (o.major !== undefined) {
      const m = toInt(o.major, 0, MAX_MAJOR)
      if (m === null) return { ok: false, reason: `大境界不合法（0 ~ ${MAX_MAJOR}）` }
      p.major = m
      applied.push('major')
    }
    if (o.sub !== undefined) {
      const s = toInt(o.sub, 0, SUB_PER_MAJOR - 1)
      if (s === null) return { ok: false, reason: `小层不合法（0 ~ ${SUB_PER_MAJOR - 1}）` }
      p.sub = s
      applied.push('sub')
    }
    shards = writeShard(shards, 'player', p)
  }

  // ---------- 背包分片：丹药 / 灵材 / 宝石 ----------
  const give = isObject(o.give) ? o.give : {}
  const hasBagOp = isObject(give.pills) || isObject(give.materials) || isObject(give.gems)
  if (hasBagOp) {
    const inv = parseShard(shards.inventory) ?? {}
    for (const [bag, valid, label] of [
      ['pills', PILL_IDS, '丹药'],
      ['materials', MATERIAL_IDS, '灵材'],
      ['gems', null, '宝石'],
    ]) {
      const src = give[bag]
      if (!isObject(src)) continue
      const cur = isObject(inv[bag]) ? { ...inv[bag] } : {}
      for (const [id, raw] of Object.entries(src)) {
        if (valid ? !valid.has(id) : !parseGemId(id)) return { ok: false, reason: `未知${label}：${id}` }
        const n = toQty(raw)
        if (n === null) return { ok: false, reason: `${label}数量不合法：${id}` }
        const cap = bag === 'gems' ? 9999 : MAX_GRANT_QTY
        cur[id] = Math.min(cap, (Number(cur[id]) || 0) + n)
        applied.push(`${bag}:${id}`)
      }
      inv[bag] = cur
    }
    shards = writeShard(shards, 'inventory', inv)
  }

  if (!applied.length) return { ok: false, reason: '没有要改的内容' }

  return {
    ok: true,
    applied,
    bundle: {
      magic: 'guixu-save',
      version: bundle.version ?? '1.0.0',
      savedAt: Number.isFinite(now) ? now : Date.now(),
      shards,
    },
  }
}

/** 数量：正整数、≤ MAX_GRANT_QTY 之外的宝石另有上限；非法回 null */
function toQty(raw) {
  const n = Number(raw)
  if (!Number.isFinite(n) || n <= 0 || n > MAX_GRANT_QTY) return null
  return Math.floor(n)
}

function toInt(raw, min, max) {
  const n = Number(raw)
  if (!Number.isFinite(n)) return null
  const i = Math.trunc(n)
  return i < min || i > max ? null : i
}

/** GNum 相加（同 gnum.gnAdd：按较大指数对齐后相加） */
export function gnAdd(a, b) {
  const ea = Number(a?.e) || 0
  const eb = Number(b?.e) || 0
  const e = Math.max(ea, eb)
  return norm((Number(a?.m) || 0) * 10 ** (ea - e) + (Number(b?.m) || 0) * 10 ** (eb - e), e)
}

function norm(m, e) {
  if (!Number.isFinite(m) || m === 0) return { m: 0, e: 0 }
  while (Math.abs(m) >= 10) { m /= 10; e += 1 }
  while (Math.abs(m) < 1) { m *= 10; e -= 1 }
  return { m, e: Math.min(300, Math.max(-300, e)) }
}

// ───────────────────────── 数值配置 ─────────────────────────

/**
 * 校验一张来自后台的覆盖表：只收白名单 key，值按 spec 夹取。
 * 回 { config, rejected } —— rejected 供后台提示「哪几个 key 没认」。
 */
export function normalizeConfigMap(raw) {
  const config = {}
  const rejected = []
  if (!isObject(raw)) return { config, rejected }
  for (const [key, value] of Object.entries(raw)) {
    if (!CONFIG_BY_KEY[key]) { rejected.push(key); continue }
    const n = clampConfigValue(key, value)
    if (n === null) { rejected.push(key); continue }
    config[key] = n
  }
  return { config, rejected }
}

/** 存进库里的配置快照（只留白名单 key，防脏数据随旧版本残留） */
export function sanitizeStoredConfig(raw) {
  return normalizeConfigMap(raw).config
}

/** 后台「数值配置」页要渲染的整张表：每条 spec + 当前生效值（未覆盖即 def） */
export function configView(stored) {
  const cur = sanitizeStoredConfig(stored)
  return CONFIG_SPECS.map((s) => ({
    key: s.key,
    label: s.label,
    desc: s.desc,
    def: s.def,
    min: s.min,
    max: s.max,
    step: s.step,
    value: cur[s.key] ?? s.def,
    overridden: cur[s.key] !== undefined,
  }))
}

/** 对外公开的运行时配置（客户端 GET /api/config 拿它）：只回**被覆盖**的 key */
export function publicConfig(stored) {
  return sanitizeStoredConfig(stored)
}

/**
 * 校验一张来自后台的功能开关覆盖表：只收白名单 key，值必须是布尔。
 * 回 { flags, rejected } —— rejected 供后台提示「哪几个 key 没认」。
 */
export function normalizeFlagMap(raw) {
  const flags = {}
  const rejected = []
  if (!isObject(raw)) return { flags, rejected }
  for (const [key, value] of Object.entries(raw)) {
    if (!FLAG_BY_KEY[key]) { rejected.push(key); continue }
    if (typeof value !== 'boolean') { rejected.push(key); continue }
    flags[key] = value
  }
  return { flags, rejected }
}

/** 存进库里的开关快照（只留白名单 key，防脏数据随旧版本残留） */
export function sanitizeStoredFlags(raw) {
  return normalizeFlagMap(raw).flags
}

/** 后台「功能开关」页要渲染的整张表：每条 spec + 当前生效值（未覆盖即 def） */
export function flagView(stored) {
  const cur = sanitizeStoredFlags(stored)
  return FLAG_SPECS.map((s) => ({
    key: s.key,
    label: s.label,
    def: s.def,
    value: cur[s.key] ?? s.def,
    overridden: cur[s.key] !== undefined,
  }))
}

/** 对外公开的功能开关（客户端 GET /api/config 的 flags 字段）：只回**被覆盖**的 key */
export function publicFlags(stored) {
  return sanitizeStoredFlags(stored)
}
