import { createBridge, BRIDGE_VERSION } from './coreBridge'

/**
 * 暴露给 Godot 的唯一全局入口。
 *
 * Godot 通过 `JavaScriptBridge.get_interface("GuixuBridge")` 拿到的就是这个对象。
 * 因此:**只挂这一个全局名**,不要在 window 上散落其他调试钩子 ——
 * 跨语言边界越窄,以后越改得动。
 *
 * 加载方式(web 导出):导出目录里的 index.html 必须在 Godot 主脚本之前引入
 * `core.bundle.js`,顺序反了 Godot 首帧就拿不到接口。
 * 生成与注入见 scripts/build-bridge.mjs。
 */

type GlobalWithBridge = typeof globalThis & { GuixuBridge?: Record<string, unknown> }

const g = globalThis as GlobalWithBridge

if (!g.GuixuBridge) {
  const bridge = createBridge()
  g.GuixuBridge = {
    version: BRIDGE_VERSION,
    bootJson: bridge.bootJson,
    snapshotJson: bridge.snapshotJson,
    tick: bridge.tick,
    start: bridge.start,
    stop: bridge.stop,
    flushJson: bridge.flushJson,
    toast: bridge.toast,
    dismiss: bridge.dismiss,
    screenJson: bridge.screenJson,
    deepLinkJson: bridge.deepLinkJson,
    setDeepLink: bridge.setDeepLink,
    tabsJson: bridge.tabsJson,
    battleJson: bridge.battleJson,
    command: bridge.command,
    overlayJson: bridge.overlayJson
  }
}
