import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * 启动兜底守门(源码级)。
 *
 * 针对线上反馈「更新后一直黑屏无法进入」的三条已知成因,各钉一条断言:
 *   ① 旧缓存 HTML 引到已被替换的 assets → 资源 404,脚本整段不跑 → 必须自动重取一次;
 *   ② 整包解析期就抛错(main.ts 一行没执行)→ 必须把错误与「停在」写在屏幕上;
 *   ③ 容器先建 WebView 再显示,rAF 整段挂起 → 开屏不能把入口堵死。
 *
 * 这三条都是「一旦被后人删掉就再也测不出来」的兜底层,故用源码扫描守住。
 */

const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')

describe('启动兜底:index.html 看门狗', () => {
  const html = read('index.html')

  it('看门狗在入口脚本之前,且不依赖模块语法', () => {
    const boot = html.indexOf('__GX_BOOT')
    const entry = html.indexOf('src="/src/main.ts"')
    expect(boot).toBeGreaterThan(0)
    expect(entry).toBeGreaterThan(boot)
    // 这段必须能跑在会被模块脚本整段丢弃的内核上:不许出现 import/export
    const script = html.slice(html.indexOf('<script>'), html.indexOf('</script>'))
    expect(script).not.toMatch(/\bimport\s|\bexport\s/)
  })

  it('资源标签加载失败会自动带时间戳重取一次(旧缓存 HTML 自愈)', () => {
    expect(html).toContain('retryStale')
    expect(html).toContain('gx.assetRetry')
    expect(html).toMatch(/tagName === 'SCRIPT' \|\| t\.tagName === 'LINK'/)
    expect(html).toContain("'_r=' + Date.now()")
  })

  it('12 秒仍停在开机画面就抬面板,并写明错误与停在哪一步', () => {
    expect(html).toContain('setTimeout(panel, 12000)')
    expect(html).toContain("data-boot-fail")
    expect(html).toContain('停在:')
    expect(html).toContain('重新加载')
  })

  it('开机画面挂在 #app 之内 —— Vue 挂载时自动清掉,不需要额外卸载逻辑', () => {
    expect(html).toMatch(/<div id="app"><div class="boot-splash">/)
  })
})

describe('启动兜底:main.ts 与开屏组件', () => {
  const main = read('src/main.ts')
  const splash = read('src/components/SplashScreen.vue')

  it('main.ts 记录启动阶段,挂载成功即通知看门狗', () => {
    expect(main).toContain("markBootStage('pre-mount')")
    expect(main).toMatch(/app\.mount\('#app'\)/)
    expect(main).toContain('markBootOk()')
    // 顺序:必须先 mount 再报 ok,否则看门狗会在真正的挂载失败上沉默
    expect(main.indexOf("markBootStage('pre-mount')")).toBeLessThan(main.indexOf("app.mount('#app')"))
    expect(main.lastIndexOf('markBootOk()')).toBeGreaterThan(main.indexOf("app.mount('#app')"))
  })

  it('开屏有计时器兜底:rAF 被容器挂起也必须转场', () => {
    expect(splash).toContain('window.setTimeout(finish, props.duration + 800)')
    expect(splash).toContain('clearTimeout(fallback)')
  })

  it('后台加载的冷启动直接跳过开屏,切回前台不再堵一次', () => {
    expect(splash).toContain("if (document.hidden) { finish(); return }")
    expect(splash).toContain("document.addEventListener('visibilitychange', onVisible)")
    expect(splash).toContain("document.removeEventListener('visibilitychange', onVisible)")
  })

  it('转场出口幂等:计时器与 rAF 同时到点也只 emit 一次', () => {
    expect(splash).toMatch(/function finish\(\) \{\s*if \(finished\) return/)
  })
})
