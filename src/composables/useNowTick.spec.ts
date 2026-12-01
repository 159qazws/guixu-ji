import { afterEach, describe, expect, it, vi } from 'vitest'
import { ensureClock, startClock, stopClock } from './useNowTick'

// 守卫:同一个间隔在全应用只允许一条表。
// 这条断言不是为「测实现」,是为了防止以后有人图省事又在组件里单开 setInterval ——
// 那会让每页各带一条时钟,同一帧触发多次 Vue 更新(PathView / DongfuView / 天机面板
// 之前就各自带过一条,useTabDots 还被两个组件各调一次)。
afterEach(() => { vi.restoreAllMocks() })

describe('useNowTick:同频共享一条走针', () => {
  it('两个使用者挂同一间隔:只开一条定时器', () => {
    const on = vi.spyOn(globalThis, 'setInterval')
    const clock = ensureClock(1000)
    startClock(clock, 1000)
    startClock(clock, 1000)
    expect(on).toHaveBeenCalledTimes(1)
    stopClock(clock)
    stopClock(clock)
  })

  it('全部摘除后停表,不留后台空转', () => {
    const off = vi.spyOn(globalThis, 'clearInterval')
    const clock = ensureClock(1000)
    startClock(clock, 1000)
    startClock(clock, 1000)
    stopClock(clock)
    expect(off).not.toHaveBeenCalled()
    stopClock(clock)
    expect(off).toHaveBeenCalledTimes(1)
  })

  it('不同间隔各起一条(1s 与 15s 不并表)', () => {
    const on = vi.spyOn(globalThis, 'setInterval')
    const a = ensureClock(1000)
    const b = ensureClock(15000)
    expect(a).not.toBe(b)
    startClock(a, 1000)
    startClock(b, 15000)
    expect(on).toHaveBeenCalledTimes(2)
    stopClock(a)
    stopClock(b)
  })

  it('同一间隔取到的表是同一份(共享 now)', () => {
    expect(ensureClock(15000)).toBe(ensureClock(15000))
  })
})
