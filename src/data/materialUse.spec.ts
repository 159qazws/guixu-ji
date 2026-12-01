import { describe, expect, it } from 'vitest'
import { MATERIALS, MATERIAL_USE_NO_ENTRY, MATERIAL_USE_TARGETS, materialUseTarget } from './materials'

/**
 * 灵材「用途 → 去向」可达性审计。
 *
 * 立这条的目的:行囊里每味灵材都要能回答「它拿去哪儿用」——
 * 要么有登记的去向(行囊给「前往」按钮),要么明确归入「暂无入口」白名单。
 * 新增一味材料若写了新的 use 值却两处都不登记,这里立刻红灯,
 * 堵住「新增内容没有入口、玩家拿了不知道怎么用」的老毛病。
 */
describe('灵材用途 · 去向可达性', () => {
  /** 各一级页签的 route name(见 router/index.ts),跳转目标必须落在这里面 */
  const ROUTE_NAMES = new Set(['home', 'companion', 'adventure', 'sect', 'market', 'dongfu', 'inventory'])

  it('每味材料的用途要么有去向,要么在「暂无入口」白名单里', () => {
    for (const m of MATERIALS) {
      const known = !!materialUseTarget(m.use) || MATERIAL_USE_NO_ENTRY.has(m.use)
      expect(known, `${m.name} 的用途「${m.use}」既没登记去向,也不在暂无入口白名单`).toBe(true)
    }
  })

  it('登记的去向必须指向已知路由名', () => {
    for (const [use, t] of Object.entries(MATERIAL_USE_TARGETS)) {
      expect(ROUTE_NAMES.has(t.to.name), `用途「${use}」指向未知路由 ${t.to.name}`).toBe(true)
    }
  })

  it('白名单里的用途确实没有登记去向(两边不许重叠)', () => {
    for (const use of MATERIAL_USE_NO_ENTRY) {
      expect(materialUseTarget(use), `「${use}」既在白名单又登记了去向`).toBeUndefined()
    }
  })
})
