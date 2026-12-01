import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

// 世界 BOSS 页的全服轮询守卫(源码级)。
//
// 这两条不是为了测「代码长什么样」好看,而是防一次很容易悄悄发生的回退:
// 后继谁把轮询改回「无条件 15s 一发」,或只在 onMounted 挂监听、卸载时不摘,
// 就会在后台白烧请求、或留下一条指向已卸载组件的回调。这类回退没有类型错误、
// 也没有行为断言能抓到,只有把纪律钉在源码上。
const SRC = readFileSync(new URL('./BossDetailPage.vue', import.meta.url), 'utf8')

describe('BossDetailPage:全服轮询纪律', () => {
  it('轮询回调必须先在页面可见时才发请求', () => {
    expect(SRC).toMatch(/setInterval\(\(\) => \{ if \(!document\.hidden\) void refreshWorld\(\) \}/)
  })

  it('可见性回来时补采一次,不留「切回来还是旧数」的空窗', () => {
    expect(SRC).toMatch(/function onWorldVisible\(\) \{\s*if \(!document\.hidden && isWorld\.value\) void refreshWorld\(\)/)
  })

  it('visibilitychange 监听在卸载时摘除(与挂上成对)', () => {
    const add = SRC.includes("document.addEventListener('visibilitychange', onWorldVisible)")
    const remove = SRC.includes("document.removeEventListener('visibilitychange', onWorldVisible)")
    expect(add, '未挂监听').toBe(true)
    expect(remove, '卸载时未摘除监听').toBe(true)
  })

  it('拉全服态带在途锁(轮询与补采撞车时只发一发)', () => {
    expect(SRC).toMatch(/if \(!isWorld\.value \|\| worldFetching\) return/)
    // 锁必须在 finally 里放开 —— 请求抛错也得上下一发能跑
    expect(SRC).toMatch(/worldFetching = true[\s\S]{0,120}finally \{\s*worldFetching = false/)
  })
})
