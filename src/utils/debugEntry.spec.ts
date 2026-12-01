import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import {
  isDebugEnabled, parseDebugParams, buildDebugSnapshot,
  applyDebugHandle, DEBUG_FLAG, DEBUG_GLOBAL
} from '@/utils/debugEntry'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { useGame } from '@/stores/game'
import { profileFromLegacy } from '@/core/linggenGen'

/**
 * 仅开发用的调试入口(ROADMAP §5.3)。
 *
 * 由来:docs/ROADMAP.md §5.3 记录的痛点 ——「改存档被运行中的应用覆盖,
 * 很难构造特定测试状态」。浏览器实测时想验「金丹期破境面板」「大罗无下一境」
 * 这类分支,靠手动玩到那里不现实;需要一个能在控制台直接摆状态的口子。
 *
 * 纪律(与项目其它「唯一出口」同一路数):
 *  · **只在 dev 构建里生效** —— 生产构建 import.meta.env.DEV 为 false,
 *    isDebugEnabled 恒为 false,整条链路是死代码(tree-shake 后可整段消失);
 *  · **不改结算、不改存档格式** —— 只调 store 的既有公开方法(initCharacter /
 *    advanceRealm / sanitize),不新增持久化字段;
 *  · 默认关闭:必须显式带 ?debug=1 才装句柄,免得线上/正常开发时被误碰。
 */

beforeEach(() => { freshStores() })
afterEach(() => { delete (globalThis as Record<string, unknown>)[DEBUG_GLOBAL] })

describe('调试入口 · 开关判定', () => {
  it('不带 ?debug=1 时不开启', () => {
    expect(parseDebugParams('?p=home&tab=codex')).toEqual({ enabled: false })
    expect(parseDebugParams('')).toEqual({ enabled: false })
  })

  it('?debug=1 开启;?debug=0 / 缺省值都不开', () => {
    expect(parseDebugParams('?debug=1').enabled).toBe(true)
    expect(parseDebugParams('?debug=0').enabled).toBe(false)
    expect(parseDebugParams('?debug=abc').enabled).toBe(false)
  })

  it('可带 seed / major 之类的预设参数(只解析,不认的键一律忽略)', () => {
    const p = parseDebugParams('?debug=1&major=2&sub=3&foo=bar')
    expect(p.enabled).toBe(true)
    expect(p.major).toBe(2)
    expect(p.sub).toBe(3)
    expect((p as unknown as Record<string, unknown>).foo).toBeUndefined()
  })

  it('mock 模式下 isDebugEnabled 才为 true', () => {
    const had = globalThis.location
    // @ts-expect-error 测试里替换 location
    globalThis.location = { search: '?debug=1', href: 'http://x/?debug=1' }
    expect(isDebugEnabled()).toBe(true)
    // @ts-expect-error 测试里替换 location
    globalThis.location = { search: '', href: 'http://x/' }
    expect(isDebugEnabled()).toBe(false)
    globalThis.location = had
  })
})

describe('调试入口 · 只读快照', () => {
  it('dump 出关键读数,便于控制台对照', () => {
    const player = usePlayer()
    player.initCharacter('调试者', profileFromLegacy('wood'))
    useGame().startNow(Date.now())
    const snap = buildDebugSnapshot()
    expect(snap.player.name).toBe('调试者')
    expect(snap.player.major).toBe(0)
    expect(typeof snap.game.started).toBe('boolean')
    expect(Object.keys(snap).sort()).toEqual(['game', 'player', 'save', 't'])
  })
})

describe('调试入口 · 摆状态', () => {
  it('设境界走既有 advanceRealm / 直赋 ref,不新增持久化字段', () => {
    const player = usePlayer()
    player.initCharacter('调试者', profileFromLegacy('wood'))
    useGame().startNow(Date.now())
    const handle = applyDebugHandle()

    handle.setRealm(3, 2)
    expect(player.major).toBe(3)
    expect(player.sub).toBe(2)
    // 不新增持久化字段:句柄只写既有 ref(major/sub),不往 store 里塞新键。
    // (落盘走 persistPlugin 的节流队列,不在这里断言 localStorage —— 那测的是别人的时序)
    expect(Object.keys(player.$state)).not.toContain('__debug')
  })

  it('境界越界会被钳住,不会把档搞坏', () => {
    const player = usePlayer()
    player.initCharacter('调试者', profileFromLegacy('wood'))
    useGame().startNow(Date.now())
    const handle = applyDebugHandle()
    handle.setRealm(999, 999)
    expect(player.major).toBeLessThanOrEqual(11)
    expect(player.sub).toBeGreaterThanOrEqual(0)
  })

  it('句柄挂到 globalThis,便于控制台直接用', () => {
    applyDebugHandle()
    expect((globalThis as Record<string, unknown>)[DEBUG_GLOBAL]).toBeTruthy()
  })

  it('只带调试标记:' + DEBUG_FLAG + ' 是 URL 上的那个键', () => {
    expect(DEBUG_FLAG).toBe('debug')
  })
})
