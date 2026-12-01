import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, nextTick, ref } from 'vue'
import { createPinia, defineStore, setActivePinia } from 'pinia'
import { freshStores } from './test-setup'
import { guixuPersist } from './persistPlugin'
import { flushSaveWrites } from './storage'
import { useUi } from '@/stores/ui'
import { useSettings } from '@/stores/settings'
import { useGame } from '@/stores/game'

// 自研持久化插件行为锁(生产唯一实现 src/utils/persistPlugin.ts)。
// 这些用例走过的就是 main.ts 挂载的那份代码,不是替身:
//   pick 白名单读写、afterHydrate 自愈、坏档不崩、detached 订阅 $reset 后仍写、版本字段。

beforeEach(() => {
  freshStores()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('自研持久化插件:写路径', () => {
  it('pick 白名单生效:ui 分片只写 seenHints,toast/弹窗一律不入档', async () => {
    const ui = useUi()
    ui.markHint('first_zhuji')
    ui.toast('这条不该入档', 'info')
    // $subscribe 默认 flush:'pre',回调在微任务里才把写推进节流队列
    await nextTick()
    expect(flushSaveWrites()).toBe(true)
    const saved = JSON.parse(localStorage.getItem('guixu.ui') ?? '{}')
    expect(saved).toEqual({ seenHints: { first_zhuji: true } })
  })

  it('无 pick 的分片(settings)整态落盘', async () => {
    const s = useSettings()
    s.sfxOn = true
    s.autoSaveSec = 42
    await nextTick()
    expect(flushSaveWrites()).toBe(true)
    const saved = JSON.parse(localStorage.getItem('guixu.settings') ?? '{}')
    expect(saved.sfxOn).toBe(true)
    expect(saved.autoSaveSec).toBe(42)
  })

  it('hydrate 自身不回写:读档建店不会把同一份档再排进写队列', () => {
    const seeded = JSON.stringify({ seenHints: { first_market: true } })
    localStorage.setItem('guixu.ui', seeded)
    const ui = useUi() // 建店即 hydrate
    expect(ui.seenHints).toEqual({ first_market: true })
    expect(flushSaveWrites()).toBe(true)
    // 没有任何变更:落盘内容必须仍是原样,不许被 hydrate 的 $patch 触发重写
    expect(localStorage.getItem('guixu.ui')).toBe(seeded)
  })
})

describe('自研持久化插件:读路径与 afterHydrate', () => {
  it('pick 在读档时同样生效(档里混进未授权字段不会被 $patch 灌进 store)', () => {
    localStorage.setItem('guixu.ui', JSON.stringify({
      seenHints: { ok: true }, toasts: [{ id: 1 }], deathDialog: true
    }))
    const ui = useUi()
    expect(ui.seenHints).toEqual({ ok: true })
    expect(ui.toasts).toEqual([])
    expect(ui.deathDialog).toBe(false)
  })

  it('afterHydrate 走真实挂钩点:坏 seenHints 在建店 hydrate 后立即被清洗', () => {
    localStorage.setItem('guixu.ui', JSON.stringify({
      seenHints: { first_zhuji: true, junk: 'not-bool', oops: 1 }
    }))
    const ui = useUi()
    expect(ui.seenHints).toEqual({ first_zhuji: true })
  })

  it('普通分片缺字段时保留建店默认值(旧档向前兼容)', () => {
    localStorage.setItem('guixu.settings', JSON.stringify({ sfxOn: true }))
    const s = useSettings()
    expect(s.sfxOn).toBe(true)
    expect(s.battleSpeed).toBe(1) // 旧档没有,默认值不许被抹掉
  })

  it('存档版本字段随分片往返', () => {
    localStorage.setItem('guixu.game', JSON.stringify({ started: true, saveVersion: 1 }))
    const game = useGame()
    expect(game.started).toBe(true)
    expect(game.saveVersion).toBe(1)
  })
})

describe('自研持久化插件:坏档不崩', () => {
  it('JSON 语法坏掉:console.error 一次,建店默认值原样保留,不抛错', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    localStorage.setItem('guixu.game', '{不是合法JSON')
    expect(() => useGame()).not.toThrow()
    expect(useGame().started).toBe(false)
    expect(errSpy.mock.calls.some((c) => String(c[0]).includes('[persist]'))).toBe(true)
  })

  it.each([
    ['null 字面量', 'null'],
    ['数字', '123'],
    ['数组', '[1,2,3]'],
    ['字符串', '"hello"']
  ])('解析出来不是对象(%s):跳过 hydrate,不向 store 灌脏键', (_name, raw) => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    localStorage.setItem('guixu.settings', raw)
    const s = useSettings()
    expect(s.battleSpeed).toBe(1)
    expect(Object.keys(s).some((k) => /^\d+$/.test(k))).toBe(false)
    expect(errSpy.mock.calls.some((c) => String(c[0]).includes('[persist]'))).toBe(true)
  })

  it('写适配器抛错(配额/隐私)也只 console.error,不炸调用方', async () => {
    const pinia = createPinia()
    createApp({}).use(pinia)
    pinia.use(guixuPersist)
    setActivePinia(pinia)
    const boomStore = {
      getItem: () => null,
      setItem: () => { throw new Error('QuotaExceeded') }
    }
    // state 必须是 ref 才会被 Pinia 转进 pinia.state 树(项目所有 store 均如此);
    // 普通裸值不进 state 树,$subscribe 监不到 —— 这是 setup store 的官方约定
    const useBoom = defineStore('boom', () => ({ n: ref(1) }), {
      persist: { key: 'boom', storage: boomStore }
    })
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const store = useBoom()
    expect(() => { store.n = 2 }).not.toThrow()
    await nextTick() // pre 订阅此时才调适配器,抛错被插件吞进 console.error
    expect(errSpy.mock.calls.some((c) => String(c[0]).includes('[persist]'))).toBe(true)
  })
})

describe('自研持久化插件:分片滚动备份', () => {
  it('主档能解析时绝不读旧备份', () => {
    localStorage.setItem('guixu.settings', JSON.stringify({ sfxOn: false }))
    localStorage.setItem('guixu.settings.bak', JSON.stringify({ sfxOn: true, battleSpeed: 3 }))
    const s = useSettings()
    expect(s.sfxOn).toBe(false)
    expect(s.battleSpeed).toBe(1)
  })

  it('主档坏掉时读 <key>.bak,当场回写修好主档', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})
    localStorage.setItem('guixu.settings', '{"半截')
    localStorage.setItem('guixu.settings.bak', JSON.stringify({ sfxOn: true, battleSpeed: 2 }))
    const s = useSettings()
    expect(s.sfxOn).toBe(true)
    expect(s.battleSpeed).toBe(2)
    await nextTick()
    expect(flushSaveWrites()).toBe(true)
    expect(JSON.parse(localStorage.getItem('guixu.settings')!)).toMatchObject({ sfxOn: true, battleSpeed: 2 })
    expect(warnSpy.mock.calls.some((c) => String(c[0]).includes('[persist]'))).toBe(true)
  })
})

describe('自研持久化插件:detached 订阅', () => {
  it('$reset 后订阅仍在:整店重置把默认值重新写回(option store 实测)', async () => {
    const writes: string[] = []
    const pinia = createPinia()
    createApp({}).use(pinia)
    pinia.use(guixuPersist)
    setActivePinia(pinia)
    const useResetable = defineStore('resetable', {
      state: () => ({ a: 1, b: 2 }),
      persist: {
        key: 'resetable',
        storage: { getItem: () => null, setItem: (k, v) => writes.push(`${k}=${v}`) }
      }
    })
    const store = useResetable()
    // 分两个微任务窗口:pre 批处理会把同一窗口内的多次改动合并成一笔,
    // 隔开才能分别收到「改动」与「重置」两笔
    store.a = 5
    await nextTick()
    store.$reset()
    await nextTick()
    // 两笔都要在 —— 第二笔证明 $reset 后订阅没被摘除(detached)
    expect(writes).toContain('resetable={"a":5,"b":2}')
    expect(writes.at(-1)).toBe('resetable={"a":1,"b":2}')
  })
})
