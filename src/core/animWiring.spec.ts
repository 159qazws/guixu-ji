import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
/**
 * 动效接线守卫(2026-11-05)。
 *
 * 动画最容易出现的不是「写错曲线」,而是:
 *   1. 治理器写好了,页面却绕过它直接乱播 —— 高频节点照样叠在一起;
 *   2. 样式里加了 anim-lite,但只在一处写了降级,另一处照旧屏震;
 *   3. 新动效加了 @keyframes,却没人挂类(或类名拼错),等于没做。
 *
 * 这些都不依赖浏览器渲染,直接对源码断言。
 */

const read = (rel: string) => readFileSync(resolve(process.cwd(), rel), 'utf8')

describe('动效治理 · 新节点必须走统一入口', () => {
  it('App 把档位落到 html,并在切后台时清空占位', () => {
    const app = read('src/App.vue')
    expect(app).toContain("import { animGovernor, applyAnimTier, detectAnimTier } from '@/core/anim'")
    expect(app).toContain("applyAnimTier(settings.reduceFx ? 'off' : detectAnimTier())")
    expect(app).toContain('animGovernor.reset()')
    expect(app).toContain("matchMedia('(prefers-reduced-motion: reduce)')")
  })

  it('页签换页先问治理器,再挂内容轻升类', () => {
    const hub = read('src/components/TabHub.vue')
    expect(hub).toContain("import { animGovernor, ANIM_MS } from '@/core/anim'")
    expect(hub).toContain('animGovernor.request(swapChannel')
    expect(hub).toContain("priority: 'transition'")
    expect(hub).toContain("'hub-swap': swapping")
    // 通道名要全局唯一:实例内自增序号会让每个实例都叫 tab-swap:1,
    // 嵌套页签以及连着 mount 的多个实例会互抢冷却 —— 用组件 uid
    expect(hub).toContain('getCurrentInstance()?.uid')
  })

  it('战斗受击/重击分别用独立通道与冷却,不互相踩', () => {
    const combat = read('src/components/CombatPanel.vue')
    expect(combat).toContain("import { animGovernor, ANIM_MS } from '@/core/anim'")
    expect(combat).toContain("animGovernor.request('battle-hit'")
    expect(combat).toContain("animGovernor.request('battle-impact'")
    expect(combat).toContain('cooldown: 120')
    expect(combat).toContain('cooldown: 560')
    expect(combat).toContain('duel-hit-mark')
    expect(combat).toContain("impactOn && 'anim-impact'")
  })
})

describe('动效样式 · token 与低端降级都在', () => {
  const css = read('src/style.css')

  it('时长/缓动收成一套 token', () => {
    expect(css).toContain('--fx-fast: 220ms')
    expect(css).toContain('--fx-base: 340ms')
    expect(css).toContain('--fx-scene: 340ms')
    expect(css).toContain('--fx-ease-out: cubic-bezier(0.16, 1, 0.3, 1)')
    expect(css).toContain('--fx-ease-spring: cubic-bezier(0.2, 1.35, 0.4, 1)')
  })

  it('新动效的关键帧都有人挂类', () => {
    expect(css).toContain('@keyframes hubSwapIn')
    expect(css).toContain('.hub-swap > :not(.hub-tabs)')
    expect(css).toContain('@keyframes hitMark')
    expect(css).toContain('.duel-hit-mark')
    expect(css).toContain('@keyframes impactShake')
    expect(css).toContain('.anim-impact')
    expect(css).toContain('@keyframes toastMarkIn')
    expect(css).toContain(".toast-line[data-tone='good']::before")
  })

  it('低端档砍掉屏震,关档连过渡一起收掉', () => {
    expect(css).toContain('.anim-lite .anim-impact { animation: none !important; }')
    expect(css).toContain('.anim-off .hub-swap > :not(.hub-tabs)')
    expect(css).toContain('.anim-off *,')
    expect(css).toContain('transition-duration: 0.01ms !important')
  })

  it('减少动效的媒体查询与 fx-reduced 开关都覆盖新动效', () => {
    expect(css).toContain('.fx-reduced .anim-impact')
    expect(css).toContain('.fx-reduced .duel-hit-mark')
  })
})
