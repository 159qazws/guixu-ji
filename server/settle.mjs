// 服务端权威离线结算（阶段二·服务端权威的第一块）。
//
// 核心纪律：
//   · 结算公式**只有一份** —— 本模块不重算任何数值，直接复用客户端的
//     src/core/settle/offline.settleOfflinePure（经 server/loader.mjs 解析 @/ 别名）；
//   · 从「服务端侧权威存档的分片」**无损重建** OfflineInput：与客户端同一套 store 定义、
//     同一套 store → OfflineInput 适配层（src/core/offline.buildOfflineInput）。
//     做法是把游戏状态层在 Node 里就地启起来（Pinia + 全 store 实例化 + 按分片 $patch 灌档），
//     再调适配层 —— 因此不存在「分片缺字段 / 类型不匹配」的缺口，也不存在第二套面板公式。
//   · lastActiveAt 取服务端自己记录的活跃时刻（服务端时钟），客户端传的 clientNow 只做
//     「不得超前于服务端时钟」的夹取，且只能把窗口**缩短**，不能拉长。
//
// 每趟请求都在**全新 Pinia** 上重建，互不串味；重启用同一份输入（同 now + 同 seed）必得同结果。
import { createPinia, setActivePinia } from 'pinia'
import { OFFLINE_MIN_SECONDS } from '@/data/constants'

// 结算会改到的分片 —— 只有这些回写快照（其余分片原样保留，避免无谓 diff）。
// 全部为「整档持久化」分片（无 pick），JSON.stringify($state) 与客户端落盘格式逐字一致。
const MUTATED_SHARDS = ['game', 'player', 'resources', 'inventory', 'dongfu', 'cultivation', 'adventure', 'lore', 'sect', 'world', 'market']

/**
 * P3 起，服务端可改写的分片扩到**全部 23 片里的 21 片游戏态**。
 *
 * 为什么不是字面上的 23：`ui` / `settings` 两面装的是**设备本地运行态**
 * （提示已读、音效/减动效开关），不是游戏进度 —— 由服务端回写只会把玩家的
 * 本地偏好冲掉，故明确排除在外（它们是「客户端分片」，不是权威存档）。
 * 其余 21 片全部由服务端裁定（[`serializeShards`] 的默认全集）。
 */
export const WRITABLE_SHARDS = [
  'game', 'player', 'resources', 'inventory', 'adventure', 'world', 'daily',
  'dongfu', 'market', 'companions', 'lore', 'sect', 'endgame', 'towers',
  'bosses', 'cultivation', 'divine', 'marrow', 'tower', 'activities', 'mail',
  'season',
]

// 需要在结算 / 动作裁定前全部实例化的 store。
// 为什么必须「全建」而不是按需：player.finalStats 依赖 sect/companions/endgame 在各自
// setup 里注册的**单向 provider**（器魂/法宝/道侣/宗门/同游词条）。建晚了 provider 还是空的，
// 面板会静默算少 —— 那就是两地不同源。此处对齐客户端启动时已就绪的 store 集合，
// 并补上 P3 动作裁定会碰到的其余分片（daily / divine / settings / ui / tower / mail）。
const STORE_LOADERS = [
  ['game', () => import('@/stores/game'), 'useGame'],
  ['player', () => import('@/stores/player'), 'usePlayer'],
  ['resources', () => import('@/stores/resources'), 'useResources'],
  ['inventory', () => import('@/stores/inventory'), 'useInventory'],
  ['dongfu', () => import('@/stores/dongfu'), 'useDongfu'],
  ['cultivation', () => import('@/stores/cultivation'), 'useCultivation'],
  ['adventure', () => import('@/stores/adventure'), 'useAdventure'],
  ['lore', () => import('@/stores/lore'), 'useLore'],
  ['world', () => import('@/stores/world'), 'useWorld'],
  ['sect', () => import('@/stores/sect'), 'useSect'],
  ['companions', () => import('@/stores/companions'), 'useCompanions'],
  ['endgame', () => import('@/stores/endgame'), 'useEndgame'],
  ['marrow', () => import('@/stores/marrow'), 'useMarrow'],
  ['market', () => import('@/stores/market'), 'useMarket'],
  ['towers', () => import('@/stores/towers'), 'useTowers'],
  ['bosses', () => import('@/stores/bosses'), 'useBosses'],
  ['activities', () => import('@/stores/activities'), 'useActivities'],
  // —— P3 补齐：动作裁定会碰到的其余分片 ——
  ['daily', () => import('@/stores/daily'), 'useDaily'],
  ['divine', () => import('@/stores/divine'), 'useDivine'],
  ['tower', () => import('@/stores/tower'), 'useTower'],
  ['mail', () => import('@/stores/mail'), 'useMail'],
  // —— P1 运营系统：赛季进度分片（动作裁定会改它）——
  ['season', () => import('@/stores/season'), 'useSeason'],
  // settings / ui 也实例化（动作里可能读到），但**不参与回写**（见 WRITABLE_SHARDS）。
  ['settings', () => import('@/stores/settings'), 'useSettings'],
  ['ui', () => import('@/stores/ui'), 'useUi'],
]

/** 同账号最小结算间隔（秒）。取游戏自身的离线最小阈值：低于它 settleOfflinePure 本就返回空。 */
export const MIN_SETTLE_INTERVAL_SEC = OFFLINE_MIN_SECONDS

let storeDefs = null

async function loadStoreDefs() {
  if (storeDefs) return storeDefs
  storeDefs = await Promise.all(STORE_LOADERS.map(async ([id, load, fn]) => {
    const mod = await load()
    return [id, mod[fn]]
  }))
  return storeDefs
}

// ---------- Node 环境补丁（只补结算链路真正会碰到的全局） ----------
class MemStorage {
  #map = new Map()
  get length() { return this.#map.size }
  key(i) { return [...this.#map.keys()][i] ?? null }
  getItem(k) { return this.#map.has(k) ? this.#map.get(k) : null }
  setItem(k, v) { this.#map.set(k, String(v)) }
  removeItem(k) { this.#map.delete(k) }
  clear() { this.#map.clear() }
}

let globalsInstalled = false
function installGlobals() {
  if (globalsInstalled) return
  globalsInstalled = true
  const g = globalThis
  // 无条件覆盖：Node 自带的实验性 localStorage（依赖 --localstorage-file）是坏桩，
  // 调用会抛错；统一换成内存实现（与客户端测试的 test-setup 同一手法）。
  Object.defineProperty(g, 'localStorage', { value: new MemStorage(), configurable: true, writable: true })
  Object.defineProperty(g, 'sessionStorage', { value: new MemStorage(), configurable: true, writable: true })
  if (!g.window) g.window = { addEventListener() {}, removeEventListener() {} }
  if (!g.document) g.document = { addEventListener() {}, removeEventListener() {}, visibilityState: 'visible' }
}

/** 只认对象形态的坏档跳过（与客户端 persist 插件的读档判定一致）。 */
function patchShard(use, raw) {
  if (typeof raw !== 'string') return
  let parsed
  try { parsed = JSON.parse(raw) } catch { return }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return
  use().$patch(parsed)
}

/**
 * 在全新 Pinia 上把游戏状态层启起来，并按分片灌档。
 * @param {Record<string,string>} shards 权威存档分片（guixu.<shard> 的 <shard> → 原始 JSON 串）
 */
export async function createEnv(shards) {
  installGlobals()
  const pinia = createPinia()
  setActivePinia(pinia)
  const defs = await loadStoreDefs()
  // 1) 全实例化：把各 store 的单向 provider 注册齐
  for (const [, use] of defs) use()
  // 2) 灌档：逐分片 $patch（与客户端启动读盘同语义）
  for (const [id, use] of defs) patchShard(use, shards?.[id])
  return { pinia, defs }
}

/** 把指定分片重新序列化（未列出的分片原样保留，避免无谓 diff）。 */
export function serializeShards(shards, defs, ids) {
  const next = { ...(shards ?? {}) }
  for (const [id, use] of defs) {
    if (!ids.includes(id)) continue
    next[id] = JSON.stringify(use().$state)
  }
  return next
}

/** 把结算改动过的分片重新序列化（其余分片原样保留）。 */
function serialize(shards, defs) {
  return serializeShards(shards, defs, MUTATED_SHARDS)
}

/**
 * 服务端权威结算：从分片无损重建 OfflineInput → settleOfflinePure → （可选）写回 store 快照。
 * @param {object} o
 * @param {Record<string,string>} o.shards  权威存档分片
 * @param {number} o.now                    服务端时钟（ms）
 * @param {number} o.lastActiveAt           服务端裁定的上次活跃时刻（ms）
 * @param {number} [o.seed]                 可复现随机种子（不传 = 新鲜随机）
 * @param {boolean} [o.apply]               是否把 writes 写回 store 并回吐新分片（默认 true）
 * @returns {Promise<{ summary: object|null, writes: object|null, shards?: Record<string,string> }>}
 */
export async function settleForUser({ shards, now, lastActiveAt, seed, apply = true }) {
  const { defs } = await createEnv(shards)
  const byId = Object.fromEntries(defs)
  const { sanitizeOfflineInputs, settleOfflineRun, buildOfflineInput } = await import('@/core/offline')
  const { settleOfflinePure } = await import('@/core/settle/offline')

  // 与客户端 engine.start 完全同序：坏档自愈 → 参悟/账本 sanitize → 离线结算
  sanitizeOfflineInputs()
  byId.cultivation().sanitize()
  byId.game().sanitize()
  // lastActiveAt 由服务端裁定（覆盖存档里客户端写的值）
  byId.game().lastActiveAt = lastActiveAt

  const run = apply
    ? settleOfflineRun(now, seed)
    : (() => {
        const r = settleOfflinePure(buildOfflineInput(now, seed))
        return { summary: r.summary, writes: r.writes }
      })()

  return { summary: run.summary, writes: run.writes, shards: apply ? serialize(shards, defs) : undefined }
}

/**
 * 服务端裁定的上次活跃时刻。
 * 取服务端记录；缺失时回落到存档里的 lastActiveAt（一次性 bootstrap，且夹到 ≤ serverNow）。
 * clientNow 只做「不得超前于服务端时钟」的夹取：clamp 后只能把 lastActiveAt **推后**（缩短离线窗口），
 * 绝不能拉长 —— 因此客户端既不能靠改时钟多拿，也不能靠传未来时间多拿。
 */
export function resolveLastActiveAt({ serverActive, shardLastActiveAt, clientNow, serverNow }) {
  const anchorOf = (t) => (Number.isFinite(t) && t > 0 ? Math.min(Math.floor(t), serverNow) : null)
  const base = anchorOf(serverActive) ?? anchorOf(shardLastActiveAt) ?? serverNow
  const claimed = anchorOf(clientNow)
  return claimed === null ? base : Math.max(base, claimed)
}

/** 从 game 分片里读客户端自报的 lastActiveAt（仅作 bootstrap 回落的候选，且会被夹取）。 */
export function shardLastActiveAt(rawGame) {
  try {
    const g = JSON.parse(rawGame)
    return g && Number.isFinite(g.lastActiveAt) ? g.lastActiveAt : null
  } catch {
    return null
  }
}

/** 同输入必得同输出的确定性种子（服务端重试不会 reroll）。 */
export function seedOf(...parts) {
  const s = parts.join('|')
  let h = 5381
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0
  return h
}
