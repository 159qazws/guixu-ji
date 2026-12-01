import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

/**
 * 后台自己的构建配置 —— 与主站 `vite.config.ts` **完全隔离**，这是刻意的：
 *
 *   · 主站那套 `classicEntryScript` / `stripCrossorigin` / `es2017` / `inlineDynamicImports`
 *     全是为「塞进 TapTap / 各家 WebView 的老内核」准备的补丁；后台跑在桌面浏览器里，
 *     背这些包袱只会让产物更难读、dev 更容易坏（那个 classic entry 插件就曾把 dev 打黑）。
 *   · 后台也不收成单 chunk：它按 `/admin/` 子目录静态托管，路由懒加载正合适。
 *   · `root` 指向 `admin/`，`base: './'` 让产物能放进任意子目录（`/admin/`、CDN 子路径都行）。
 *   · `css.postcss` 显式给空对象：**阻止 Vite 向上找到项目根的 `postcss.config.js`**
 *     （那份是给主站的 Tailwind 用的，后台是纯 CSS，不该被拉进 Tailwind 管线）。
 */
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  base: './',
  plugins: [vue()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  css: { postcss: {} },
  server: {
    port: 5180,
    host: '0.0.0.0',
    // 本地联调：后台在 localhost 下默认走「同源」，须把 /api 转给参考服务端（npm run server）。
    // 不配这段，请求会打到 5180 上的 dev server —— 拿到的是 index.html 而不是 JSON。
    proxy: { '/api': { target: 'http://localhost:8787', changeOrigin: true } },
  },
  build: { outDir: 'dist', emptyOutDir: true },
})
