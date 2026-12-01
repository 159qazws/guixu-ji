import { ref } from 'vue'

// 自研持久化插件(src/utils/persistPlugin.ts)消费的分片配置类型。
// 结构与 pinia-plugin-persistedstate v4 的 PersistenceOptions 子集对齐,
// 但不再依赖那个包 —— 依赖已移除,类型也在本项目内自持。
export interface PersistShardOptions {
  key: string
  storage: {
    getItem(key: string): string | null
    setItem(key: string, value: string): void
  }
  pick?: string[]
  afterHydrate?: () => void
}

// 持久化底座:每个 store 一个分片,键名 guixu.<shard>。
// 三条铁律:
// 1) 写盘走节流队列 —— 每秒 tick 都碰 store,直写 localStorage 会把主线程拖垮;
// 2) 读盘失败(配额/隐私模式)必须上报而不是静默,否则「进度丢了没人知道」;
// 3) 存档状态要可见 —— 手动「立即存档」与自动落盘都更新 saveStatus,让 UI 能显示上次保存时间。

export const SAVE_FLUSH_MS = 5000
const NS = 'guixu'

// 分片滚动备份:每次落盘前,把「上一份仍能解析的主档」留一份到 <key>.bak。
//
// 参考 PokeIdle 的存档纪律「主档能解析就不读备份,主档缺失/损坏才读备份」——
// 这里只补它缺的那一半:网页端原先主档一旦写坏(半截 JSON / 写盘异常),
// 下次启动只能回落建店默认值,**没有上一份可退**。备份按分片各留一份、60s 至多轮换一次,
// 存储占用约为主档一倍;写备份失败只吞掉,绝不影响主档落盘。
export const SHARD_BACKUP_SUFFIX = '.bak'
const BACKUP_MIN_MS = 60_000
const lastBackupAt: Record<string, number> = {}

function isPlainObjectJson(raw: string): boolean {
  try {
    const v: unknown = JSON.parse(raw)
    return typeof v === 'object' && v !== null && !Array.isArray(v)
  } catch {
    return false
  }
}

/** 落盘前留一份上一版有效主档(节流:每分片 60s 一次) */
function backupPreviousShard(key: string) {
  const now = Date.now()
  if (now - (lastBackupAt[key] ?? 0) < BACKUP_MIN_MS) return
  try {
    const prev = localStorage.getItem(key)
    // 只备份「能解析成对象」的旧档;迁移占位的 '{}' 没有可退价值,不必覆盖更好的备份
    if (!prev || prev === '{}' || !isPlainObjectJson(prev)) return
    localStorage.setItem(key + SHARD_BACKUP_SUFFIX, prev)
    lastBackupAt[key] = now
  } catch {
    // 备份失败(配额/隐私模式)不挡主档写入
  }
}

type Queue = Record<string, string>
const pending: Queue = {}
let flushTimer: ReturnType<typeof setTimeout> | null = null
const failureListeners = new Set<(key: string) => void>()

/** 响应式存档状态,供 UI 直接绑定 */
export const saveStatus = ref<{ lastSavedAt: number; pending: number; failed: boolean; recovered: number }>({
  lastSavedAt: 0, pending: 0, failed: false, recovered: 0
})

export function subscribeSaveWriteFailure(fn: (key: string) => void): () => void {
  failureListeners.add(fn)
  return () => failureListeners.delete(fn)
}

function syncPendingCount() {
  saveStatus.value.pending = Object.keys(pending).length
}

function writeThrough(key: string, raw: string): boolean {
  try {
    backupPreviousShard(key)
    localStorage.setItem(key, raw)
    saveStatus.value.lastSavedAt = Date.now()
    saveStatus.value.failed = false
    return true
  } catch {
    saveStatus.value.failed = true
    for (const fn of failureListeners) fn(key)
    return false
  }
}

function scheduleFlush() {
  syncPendingCount()
  if (flushTimer) return
  flushTimer = setTimeout(() => {
    flushTimer = null
    flushSaveWrites()
  }, SAVE_FLUSH_MS)
}

/** 立刻把队列里的写落盘(切后台/关页前 / 手动「立即存档」都走这里) */
export function flushSaveWrites(): boolean {
  if (flushTimer) {
    clearTimeout(flushTimer)
    flushTimer = null
  }
  let allOk = true
  for (const key of Object.keys(pending)) {
    const raw = pending[key]
    delete pending[key]
    if (!writeThrough(key, raw)) allOk = false
  }
  syncPendingCount()
  return allOk
}

/** 是否有尚未落盘的改动 */
export function hasPendingWrites(): boolean {
  return Object.keys(pending).length > 0
}

/** 丢弃队列里未落盘的写(导入存档覆盖前调用,免得旧的心跳把新档盖回去) */
export function discardPendingWrites() {
  if (flushTimer) {
    clearTimeout(flushTimer)
    flushTimer = null
  }
  for (const k of Object.keys(pending)) delete pending[k]
  syncPendingCount()
}

export function persistConfig(shard: string): PersistShardOptions {
  const key = `${NS}.${shard}`
  return {
    key,
    storage: {
      getItem: (k: string) => localStorage.getItem(k),
      setItem: (k: string, value: string) => {
        // 队列里只保留最新一份:同一节流窗口内改一百次也写一百次的钱不值
        pending[k] = value
        scheduleFlush()
      }
    }
  }
}

export { NS }
