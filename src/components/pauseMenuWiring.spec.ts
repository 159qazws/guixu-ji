import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'

// 暂停菜单的接线守卫(源码级)。
//
// 这类界面「用错了不报错」:渲染了但没挂闸,就会和身死/破境叠着压;忘了 aria-modal
// 与焦点还原,键盘玩家就掉进被遮住的下层页面;Esc 只挂不摘,关闭后还会继续吞按键。
// 单测环境没有 DOM,只能把纪律钉在源码上。
const pause = readFileSync(new URL('./PauseMenu.vue', import.meta.url), 'utf8')
const app = readFileSync(new URL('../App.vue', import.meta.url), 'utf8')
const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8')

describe('暂停菜单:App 侧接线', () => {
  it('顶栏有入口,且带无障碍标签', () => {
    expect(app).toMatch(/class="tb-gear tb-pause"[\s\S]{0,200}aria-label="暂停菜单"/)
  })

  it('开之前必须过闸(不许绕过 pauseGate)', () => {
    expect(app).toContain("import { pauseGate } from '@/core/pauseMenu'")
    expect(app).toMatch(/const pauseState = computed\(\(\) => pauseGate\(\{/)
    expect(app).toMatch(/if \(!pauseState\.value\.ok\) \{/)
    // 被闸住时必须给反馈,不做「点了没反应」
    expect(app).toMatch(/pauseState\.value\.ok\)[\s\S]{0,80}ui\.toast\(pauseState\.value\.hint/)
  })

  it('闸口的六个输入都接上了真实状态', () => {
    const at = app.indexOf('const pauseState = computed(() => pauseGate({')
    const block = app.slice(at, at + 320)
    for (const key of ['offline', 'breakthrough', 'story', 'death', 'reincarnation', 'guide']) {
      expect(block, key).toContain(`${key}:`)
    }
  })

  it('三处去向都是「先收起再动作」', () => {
    expect(app).toMatch(/function pauseTo\(where: 'guide' \| 'settings' \| 'home'\) \{\s*pauseOpen\.value = false/)
    expect(app).toMatch(/@guide="pauseTo\('guide'\)" @settings="pauseTo\('settings'\)" @home="pauseTo\('home'\)"/)
  })
})

describe('暂停菜单:组件自身', () => {
  it('语义上是模态对话', () => {
    expect(pause).toContain('role="dialog"')
    expect(pause).toContain('aria-modal="true"')
    expect(pause).toContain('aria-labelledby="pause-title"')
  })

  it('Esc 收起、Tab 圈在菜单内、卸载时摘监听', () => {
    expect(pause).toMatch(/ev\.key === 'Escape'/)
    expect(pause).toMatch(/ev\.key === 'Tab' && cardEl\.value/)
    expect(pause).toContain("window.removeEventListener('keydown', onKeydown)")
  })

  it('打开时把焦点放到「继续」,关闭时还给原处', () => {
    expect(pause).toMatch(/primaryEl\.value\?\.focus\(\)/)
    expect(pause).toMatch(/document\.body\.contains\(prevFocus\)[\s\S]{0,40}prevFocus\.focus\(\)/)
  })

  it('不冻引擎:界面挂起,不碰 core/engine', () => {
    expect(pause).not.toContain("from '@/core/engine'")
    expect(pause).toContain('挂机进度不受影响')
  })

  it('双降级:系统减动效 + 游戏内减动效开关', () => {
    expect(pause).toContain('@media (prefers-reduced-motion: reduce)')
    expect(pause).toContain("settings.reduceFx ? 'fx-reduced' : ''")
    expect(pause).toMatch(/\.pause-veil\.fx-reduced \.pause-btn/)
  })
})

describe('全站键盘焦点', () => {
  it('统一的 :focus-visible 焦点环存在,并给老内核留了 :focus 回退', () => {
    expect(css).toMatch(/:where\(button, a, input, select, textarea, \[tabindex\]\):focus-visible/)
    expect(css).toContain('@supports not selector(:focus-visible)')
    expect(css).toMatch(/outline: 2px solid var\(--gx-ink\)/)
  })
})
