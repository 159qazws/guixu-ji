import { defineConfig } from 'vite'
import { fileURLToPath, URL } from 'node:url'

/**
 * 只打「给 Godot 用的核心桥」,与 H5/desktop 两条产物链完全隔离。
 *
 * 产物:godot/web/core.bundle.js —— 一个 IIFE,加载即挂 globalThis.GuixuBridge。
 * 不产出 CSS、不碰 index.html;Godot 的导出目录由 scripts/pack-godot-web.mjs 收口。
 */
export default defineConfig({
  publicDir: false,
  // lib 模式不会自动替换 process.env.*,而浏览器里 process 根本不存在 ——
  // 不 define 的话 Vue 运行时在模块顶层读 process.env.NODE_ENV 会直接 ReferenceError。
  define: { 'process.env.NODE_ENV': '"production"' },
  resolve: {
    alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) }
  },
  build: {
    outDir: 'godot/web',
    emptyOutDir: false,
    target: 'es2020',
    minify: 'esbuild',
    lib: {
      entry: fileURLToPath(new URL('../src/bridge/entry.ts', import.meta.url)),
      formats: ['iife'],
      name: 'GuixuBridgeBundle',
      fileName: () => 'core.bundle.js'
    }
  }
})
