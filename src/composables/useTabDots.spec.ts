import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useTabDots } from './useTabDots'

// 红点装配层的唯一性守卫。
//
// App.vue 与 HomeView.vue 各调一次,早先各建一套 computed:同一批 store 变更被算两遍。
// 现在按 pinia 弱引用缓存 —— 同 pinia 必须拿到同一个对象,不同 pinia 必须互不串。
//
// 测试环境没有组件实例,useNowTick 里的 onMounted 会打一条 Vue 警告(不执行、无害),
// 这里把 warn 静音,只关心「是不是同一套」。
describe('useTabDots:每份 pinia 只装配一套', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    setActivePinia(createPinia())
  })

  it('同一 pinia 内多次调用返回同一对象', () => {
    const a = useTabDots()
    const b = useTabDots()
    expect(a).toBe(b)
    expect(a.tabs).toBe(b.tabs)
    expect(a.home).toBe(b.home)
  })

  it('换一份 pinia 就换一套(测试/多实例互不污染)', () => {
    const a = useTabDots()
    setActivePinia(createPinia())
    const b = useTabDots()
    expect(a).not.toBe(b)
  })

  it('未入局时两根出口都熄(与 core/tabDots 的口径一致)', () => {
    const dots = useTabDots()
    expect(Object.values(dots.tabs.value).some(Boolean)).toBe(false)
    expect(dots.home.value.daily || dots.home.value.festival).toBe(false)
  })
})
