import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * Phase 7:启动骨架与 Service Worker 的源码守卫。
 *
 * 这两件事都发生在**导出之后、浏览器之内**,四道闸一条都覆盖不到:
 *  · 骨架没注入 → 黑屏等 wasm 编译(功能全对,体感慢一秒);
 *  · 骨架收不起来 → 盖住 Godot 自己的失败提示(用户只看到永远转圈的标题);
 *  · SW 版本没带哈希 → 换包后继续吃旧 wasm,与 pck 不匹配;
 *  · SW 把 index.html 也缓存 → 换包永远看不到新版。
 * 所以这里逐条把「注入点、收起时机、兜底、缓存策略」钉在源码上。
 */

const ROOT = new URL('../../', import.meta.url)
const read = (p: string) => readFileSync(new URL(p, ROOT), 'utf8')

const pack = read('scripts/pack-godot-web.mjs')
const coreGd = read('godot/scripts/CoreBridge.gd')
const tabHub = read('godot/scripts/TabHubScreen.gd')
const splash = read('src/components/SplashScreen.vue')

describe('启动骨架接线', () => {
  it('骨架文案与 Vue 开屏同源,不另写一份', () => {
    expect(splash).toContain("title: '归墟纪'")
    expect(splash).toContain("subtitle: '诸水皆归 · 一念开天'")
    expect(pack).toContain('<h1>归墟纪</h1>')
    expect(pack).toContain('<p>诸水皆归 · 一念开天</p>')
  })

  it('骨架样式与脚本都进 head,节点紧跟 body(早于 1.15MB 的桥与引擎脚本)', () => {
    expect(pack).toContain('id="gx-boot-style"')
    expect(pack).toContain('id="gx-boot"')
    // 样式 + 脚本进 </head> 之前,骨架才能先于引擎跑起来
    expect(pack).toContain('${BOOT_STYLE}\\n${BOOT_JS}\\n</head>')
    // 节点紧跟 <body> 之后,纯 HTML 即可上屏
    expect(pack).toContain('${m}\\n${BOOT_HTML}')
  })

  it('桥脚本仍带内容哈希', () => {
    expect(pack).toContain('core.bundle.js?v=${bundleHash}')
  })

  it('骨架收起时才找节点(脚本在 head,那时节点还没被解析出来)', () => {
    expect(pack).toContain("function bootEl() { return document.getElementById('gx-boot'); }")
    expect(pack).toContain('if (!b) { return; }')
  })

  it('骨架由 Godot 首帧回敲收起,并有失败提示与超时两条兜底', () => {
    expect(pack).toContain('window.GuixuShell = { firstFrame: hideBoot, hide: hideBoot }')
    expect(pack).toContain('setTimeout(hideBoot, 15000)')
    expect(pack).toContain("notice.style.display === 'block'")
    expect(pack).toContain('new MutationObserver')
  })

  it('系统「减少动效」时进度条不动', () => {
    expect(pack).toContain('@media (prefers-reduced-motion:reduce)')
    expect(pack).toMatch(/prefers-reduced-motion:reduce\)\{#gx-boot i b\{animation:none/)
  })
})

describe('启动骨架在 Godot 侧', () => {
  it('CoreBridge 抓 GuixuShell,并在缺失时退成空操作', () => {
    expect(coreGd).toContain('JavaScriptBridge.get_interface("GuixuShell")')
    expect(coreGd).toMatch(/func shell_first_frame\(\) -> void:\n\tif _shell != null:\n\t\t_shell\.firstFrame\(\)/)
  })

  it('只在第 3 帧调用一次,不在 _ready 或逐帧路径里反复调', () => {
    expect(tabHub).toContain('if _frames == 3:\n\t\tCoreBridge.shell_first_frame()')
    const calls = tabHub.split('CoreBridge.shell_first_frame()').length - 1
    expect(calls).toBe(1)
  })
})

describe('Service Worker 策略', () => {
  it('缓存名带本次构建哈希,换包即换桶', () => {
    expect(pack).toContain("const CACHE = 'guixu-engine-' + VERSION")
    expect(pack).toContain('const buildVersion = h.digest(\'hex\').slice(0, 10)')
    expect(pack).toContain("writeFileSync(join(exportDir, 'guixu-sw.js'), swSource(buildVersion)")
  })

  it('只缓存引擎产物,index.html 永远走网络', () => {
    expect(pack).toContain("const ENGINE_ASSETS = ['index.js', 'index.wasm', 'index.pck', 'index.png', 'core.bundle.js']")
    expect(pack).toContain("if (ASSETS.indexOf(name) < 0) { return; }")
    expect(pack).toContain('index.html 永远走网络')
  })

  it('激活时清掉旧桶,注册时绕过 HTTP 缓存', () => {
    expect(pack).toContain("k.indexOf('guixu-engine-') === 0 && k !== CACHE")
    expect(pack).toContain("{ updateViaCache: 'none' }")
    expect(pack).toContain("location.protocol !== 'file:'")
  })

  it('SW 或注册失败只有一条 warn,不影响启动', () => {
    expect(pack).toContain("console.warn('[guixu] service worker 未注册(不影响启动)', e)")
  })
})
