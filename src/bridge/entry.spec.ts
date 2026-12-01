import { beforeEach, describe, expect, it } from 'vitest'
import { createBridge } from './coreBridge'
import './entry'
import { discardPendingWrites } from '@/utils/storage'

/**
 * 接线守卫:桥实现了什么,`window.GuixuBridge` 就必须暴露什么。
 *
 * 这层不是测逻辑,而是测「有没有漏挂」。Phase 2 实测踩过一次:
 * `coreBridge.ts` 里新加了 screenJson / deepLinkJson / setDeepLink / tabsJson,
 * entry 忘记挂——Godot 侧调用时报 `not a function`,界面只剩空态插画,
 * 而四道闸全绿(因为没人从全局入口拿过新方法)。所以这里从 bridge 实例
 * 反推方法名,逐个人查全局对象,少一个就红。
 */
describe('window.GuixuBridge 接线', () => {
  beforeEach(() => {
    discardPendingWrites()
    localStorage.clear()
  })

  it('桥实例上的每个方法都挂到了全局入口', () => {
    const g = globalThis as typeof globalThis & { GuixuBridge?: Record<string, unknown> }
    expect(g.GuixuBridge).toBeTruthy()
    const methods = Object.keys(createBridge()).filter(
      (k) => typeof (createBridge() as unknown as Record<string, unknown>)[k] === 'function'
    )
    expect(methods.length).toBeGreaterThan(10)
    for (const name of methods) {
      expect(typeof g.GuixuBridge![name], `GuixuBridge.${name} 未挂载`).toBe('function')
    }
  })

  it('Phase 2 的四个新方法必须可直接从全局调用', () => {
    const g = globalThis as typeof globalThis & { GuixuBridge?: Record<string, unknown> }
    const b = g.GuixuBridge as unknown as {
      screenJson(p: string): string
      deepLinkJson(): string
      setDeepLink(p: string): void
      tabsJson(): string
    }
    expect(JSON.parse(b.screenJson('home/cultivate')).rows.length).toBeGreaterThan(0)
    expect(JSON.parse(b.deepLinkJson()).path[0]).toBe('home')
    expect(() => b.setDeepLink('home/cultivate')).not.toThrow()
    expect(JSON.parse(b.tabsJson()).tabs.length).toBe(7)
  })
})
