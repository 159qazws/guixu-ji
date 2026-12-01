import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { useUi } from './ui'

// 回归锁:toast 必须各自按时消失、且堆叠有上限。
// 曾经的 bug:移除回调读的是共享自增 seq 而非本条 id,导致该消失的留着、越堆越多。
describe('ui toast', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('超过 4 条只保留最近的', () => {
    freshStores()
    const ui = useUi()
    for (let i = 0; i < 6; i++) ui.toast(`t${i}`, 'info')
    expect(ui.toasts.length).toBeLessThanOrEqual(4)
    expect(ui.toasts.at(-1)!.text).toBe('t5')
    expect(ui.toasts.some((t) => t.text === 't0')).toBe(false)
  })

  it('每条各自在 4.2 秒后消失,不会永久驻留', () => {
    freshStores()
    const ui = useUi()
    ui.toast('a', 'bad')
    ui.toast('b', 'good')
    expect(ui.toasts.length).toBe(2)
    vi.advanceTimersByTime(4200)
    expect(ui.toasts.length).toBe(0)
  })

  it('可手动点掉某一条,不影响其它', () => {
    freshStores()
    const ui = useUi()
    ui.toast('x', 'info')
    ui.toast('y', 'info')
    const target = ui.toasts[0]
    ui.dismiss(target.id)
    expect(ui.toasts.map((t) => t.text)).toEqual(['y'])
  })
})

// 回归锁:同一段剧情不能重复入队 —— 未关闭前反复进关/重开本关会叠出多份,关掉一段又弹一段。
describe('ui story queue', () => {
  it('重复入队同一 id 只保留一份,且保持首次入队顺序', () => {
    freshStores()
    const ui = useUi()
    ui.pushStory(['a', 'b'])
    ui.pushStory(['a', 'c', 'b'])
    expect(ui.storyQueue).toEqual(['a', 'b', 'c'])
  })

  it('出队后同一段仍可再次入队(回看剧情)', () => {
    freshStores()
    const ui = useUi()
    ui.pushStory(['a'])
    expect(ui.shiftStory()).toBe('a')
    ui.pushStory(['a'])
    expect(ui.storyQueue).toEqual(['a'])
  })
})
