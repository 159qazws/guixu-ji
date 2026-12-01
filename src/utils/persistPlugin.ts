import type { PiniaPluginContext } from 'pinia'
import { discardPendingWrites, saveStatus, SHARD_BACKUP_SUFFIX } from './storage'

// pinia-plugin-persistedstate 的等价精简实现(全项目唯一一份,main.ts 与
// utils/test-setup.ts 都从这里取 —— 不允许再手抄第二份,两份漂移等于测试骗自己)。
// 全项目 store 的 persist 配置只用到 key / storage / pick / afterHydrate
// (已 grep 核实无 $hydrate、$persist、serializer、pause 等高级用法)。
// 行为对齐 v4 默认实现:
//   · 建店时读档 $patch(先读档、后挂订阅 —— hydrate 自身的 $patch 不允许回写,
//     否则每次开游戏都把同一份档再写一遍);
//   · pick 同时作用于读/写(写进去什么,就读什么回来);
//   · $subscribe 用 detached: 订阅不随 effectScope 释放而摘除,整店 $reset 后照写;
//   · 坏档(JSON 坏掉 / 读出来不是对象)try/catch + console.error,绝不崩店。
// 写入仍全部汇入 utils/storage 的节流队列(各店 persistConfig 提供的 storage 适配器)。

// 类型增强:让 defineStore 的第三个参数认得 persist(原由 pinia-plugin-persistedstate
// 的模块声明提供;包移除后由本项目自己声明,否则 14 个 store 的配置全过不了 vue-tsc)。
declare module 'pinia' {
  export interface DefineStoreOptionsBase<S extends StateTree, Store> {
    persist?: PersistCfg | PersistCfg[]
  }
}

export type PersistCfg = {
  key?: string
  storage?: {
    getItem(key: string): string | null
    setItem(key: string, value: string): void
  }
  pick?: string[]
  afterHydrate?: () => void
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function sliceState(pick: string[] | undefined, state: Record<string, unknown>): Record<string, unknown> {
  if (!pick) return state
  const out: Record<string, unknown> = {}
  for (const k of pick) out[k] = state[k]
  return out
}

// ---------- 软重载 / 软重置注册表 ----------
//
// 设置页的「导入存档」「毁档」原先是 location.reload() 整页刷新。整页刷新丢会话、
// 又慢,这里改用一份注册表:插件建店时记下每个分片的 { store, cfg } 与「建店默认值」,
// 之后设置页可调用下面两个函数就地生效,再由 router 软跳,不再动 document.location。
//    · resyncStoresFromStorage —— 导入存档后:清待写队列,按新分片重新 $patch 各 store
//    · resetStoresToDefaults   —— 毁档后:把各 store 就地打回建店默认值(内存与盘一并清)
type RegEntry = { store: PiniaPluginContext['store']; cfg: PersistCfg; defaults: Record<string, unknown> }
const registry: RegEntry[] = []

function cloneState<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T
}

/** 导入存档后:按 localStorage 里的新分片重灌各 store(不整页刷新) */
export function resyncStoresFromStorage(): void {
  discardPendingWrites()
  for (const { store, cfg } of registry) {
    const storage = cfg.storage ?? globalThis.localStorage
    const key = cfg.key ?? store.$id
    try {
      const raw = storage.getItem(key)
      if (!raw) continue
      const parsed: unknown = JSON.parse(raw)
      if (isPlainObject(parsed)) store.$patch(sliceState(cfg.pick, parsed) as never)
    } catch (err) {
      console.error('[persist] 软重载失败:', key, err)
    }
  }
}

/** 毁档后:清待写队列并把各 store 就地打回建店默认值(不整页刷新) */
export function resetStoresToDefaults(): void {
  discardPendingWrites()
  const seen = new Set<unknown>()
  for (const { store, defaults } of registry) {
    if (seen.has(store)) continue
    seen.add(store)
    store.$patch((state: Record<string, unknown>) => {
      for (const k of Object.keys(state)) {
        if (k in defaults) state[k] = cloneState(defaults[k])
        else delete state[k]
      }
      for (const k of Object.keys(defaults)) if (!(k in state)) state[k] = cloneState(defaults[k])
    })
  }
}

type ShardRead = { parsed: Record<string, unknown>; fromBackup: boolean }

/**
 * 读一份分片:主档能解析就绝不读备份;主档缺失/损坏才退到 <key>.bak。
 * 与 storage.ts 的滚动备份配套,对齐 PokeIdle 的存档纪律。
 */
function readShard(storage: NonNullable<PersistCfg['storage']>, key: string): ShardRead | null {
  const raw = storage.getItem(key)
  if (raw) {
    try {
      // 只认对象形态:JSON.parse('null'/数字/数组)不抛但会把 $patch 喂坏
      // (数组会按数字下标给 store 灌脏键)。
      const parsed: unknown = JSON.parse(raw)
      if (isPlainObject(parsed)) return { parsed, fromBackup: false }
      console.error('[persist] 读档不是对象,已跳过:', key)
    } catch (err) {
      console.error('[persist] 读档失败:', key, err)
    }
  }
  const bak = storage.getItem(key + SHARD_BACKUP_SUFFIX)
  if (bak) {
    try {
      const parsed: unknown = JSON.parse(bak)
      if (isPlainObject(parsed)) return { parsed, fromBackup: true }
    } catch {
      // 备份也坏:按无档处理,保留建店默认值
    }
  }
  return null
}

export function guixuPersist({ store, options }: PiniaPluginContext) {
  const persist = (options as { persist?: PersistCfg | PersistCfg[] }).persist
  if (!persist) return
  // 建店默认值:必须在 hydrate 之前抓,才是「干净初值」(毁档回滚用)
  const defaults = cloneState(store.$state as Record<string, unknown>)
  for (const cfg of Array.isArray(persist) ? persist : [persist]) {
    const storage = cfg.storage ?? globalThis.localStorage
    const key = cfg.key ?? store.$id
    const pick = cfg.pick
    const slice = (state: Record<string, unknown>) => sliceState(pick, state)
    const read = readShard(storage, key)
    if (read) {
      store.$patch(slice(read.parsed) as never)
      cfg.afterHydrate?.()
      if (read.fromBackup) {
        saveStatus.value.recovered += 1
        console.warn('[persist] 主档不可用,已读备份:', key)
        // hydrate 唯一允许的回写:主档坏着,不修的话下次启动只能退到更旧的备份
        try {
          storage.setItem(key, JSON.stringify(slice(read.parsed)))
        } catch (err) {
          console.error('[persist] 备份回写失败:', key, err)
        }
      }
    }
    store.$subscribe((_ctx, state) => {
      try {
        storage.setItem(key, JSON.stringify(slice(state as Record<string, unknown>)))
      } catch (err) {
        console.error('[persist] 写档失败:', key, err)
      }
    }, { detached: true })
    registry.push({ store, cfg, defaults })
  }
}
