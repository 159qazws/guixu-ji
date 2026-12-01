// vitest setup(node 环境无 localStorage):内存实现补上,
// 让持久化分片链路在测试里走真实代码而不是被跳过。

import { createApp } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { guixuPersist } from './persistPlugin'
import { setGameMode } from '@/core/netPolicy'

// 单元测试覆盖的是「在线模式」下的完整链路(服务端权威裁定 / 云存档 / 邮箱 / 榜单):
// 生产默认单机(见 core/netPolicy),这些老用例显式把模式拨回 online,断言的是
// 在线链路自身的语义;单机门禁另有 core/netPolicy.spec.ts 专门覆盖。
setGameMode('online')

class MemStorage {
  private map = new Map<string, string>()
  get length() { return this.map.size }
  key(i: number) { return [...this.map.keys()][i] ?? null }
  getItem(k: string) { return this.map.has(k) ? this.map.get(k)! : null }
  setItem(k: string, v: string) { this.map.set(k, String(v)) }
  removeItem(k: string) { this.map.delete(k) }
  clear() { this.map.clear() }
}

const g = globalThis as Record<string, unknown>
// 无条件覆盖:Node 自带的实验性 localStorage(依赖 --localstorage-file)在本环境是坏的桩,
// 方法调用会抛错;统一换成内存实现,持久化链路才走真实代码。
Object.defineProperty(g, 'localStorage', { value: new MemStorage(), configurable: true, writable: true })
if (!g.window) g.window = { addEventListener: () => {}, removeEventListener: () => {} }
if (!g.document) g.document = { addEventListener: () => {}, removeEventListener: () => {}, visibilityState: 'visible' }

// 持久化插件直接用生产同一份实现(src/utils/persistPlugin.ts),
// 让测试覆盖真实读写路径 —— 测试绿不等于生产绿的那条缝,不许再存在。

/** 全新一组分片 store(隔离每个用例,持久化走内存 localStorage) */
export function freshStores() {
  ;(globalThis.localStorage as { clear?: () => void }).clear?.()
  const pinia = createPinia()
  // Pinia 3 语义:app.use(pinia) 之前 pinia.use() 注册的插件只进 toBeInstalled
  // 暂存队列,必须经一次「安装」才会进 _p。node 测试环境不 mount,但 createApp
  // 本身不碰 DOM,use 一下就足以把插件装上 —— 不装,持久化插件在全部测试里都不跑。
  const app = createApp({})
  app.use(pinia)
  pinia.use(guixuPersist)
  setActivePinia(pinia)
  return { app, pinia }
}
