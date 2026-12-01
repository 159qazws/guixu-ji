import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

// 「切后台停动画」的配对守卫(源码级)。
//
// App.vue 打 data-app-hidden、style.css 认它暂停 animation —— 这两半必须成对存在。
// 只有一半时不会有任何报错:少了 CSS 就是白打标记(动画照跑),少了 App.vue 就是
// 一条永不命中的死规则。这类断链只能钉在源码上。
const app = readFileSync(new URL('./App.vue', import.meta.url), 'utf8')
const css = readFileSync(new URL('./style.css', import.meta.url), 'utf8')

describe('切后台:动画暂停的两半必须都在', () => {
  it('App.vue 按可见性打/撤 data-app-hidden', () => {
    expect(app).toContain('function syncAppHidden()')
    expect(app).toMatch(/if \(document\.hidden\) \{[\s\S]{0,120}el\.dataset\.appHidden = '1'/)
    expect(app).toMatch(/else \{[\s\S]{0,80}delete el\.dataset\.appHidden/)
    // 切后台同时把动画占位清掉,回来后不会拿过期占位当「还在播」
    expect(app).toContain('animGovernor.reset()')
  })

  it('可见性监听挂上、卸载时摘掉', () => {
    expect(app).toContain("document.addEventListener('visibilitychange', syncAppHidden)")
    expect(app).toContain("document.removeEventListener('visibilitychange', syncAppHidden)")
  })

  it('CSS 认这个标记,且只停 animation 不停 transition', () => {
    expect(css).toMatch(/html\[data-app-hidden\][\s\S]{0,160}animation-play-state: paused/)
    // transition 必须不在暂停块里 —— 否则切回来时正在进行的页面过渡会冻在半途
    const block = css.slice(css.indexOf('html[data-app-hidden]'), css.indexOf('html[data-app-hidden]') + 220)
    expect(block).not.toContain('transition')
  })
})
