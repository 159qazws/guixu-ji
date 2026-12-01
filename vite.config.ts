import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vitest/config'
import vue from '@vitejs/plugin-vue'

/**
 * 去掉产物 HTML 里的 `crossorigin` 属性。
 *
 * Vite 给 <script type="module"> 默认加 crossorigin(为了 preload 语义),这在
 * 「同源 + 有 CORS 头」的本地服务器上毫无影响,但**平台侧会直接加载失败**:
 * TapTap 把小游戏包解压后由它自己的容器/域名提供资源,若响应不带
 * Access-Control-Allow-Origin,带 crossorigin 的请求就被浏览器拒绝 ——
 * 报出来的正是「无法解析资源,资源可能已损坏或目录结构不符合规范」。
 *
 * 我们既不用 CDN 也不用 SRI,这个属性一点好处都没有,只是多一个失败模式,故移除。
 * (实测:本地 `serve` 会把同源请求当作满足,所以本地永远测不出这个问题。)
 */
function stripCrossorigin(): Plugin {
  return {
    name: 'strip-crossorigin',
    // 只在构建期改产物 HTML:dev 下 Vite 走原生 ESM + 自己的 HMR 注入,
    // 这里改 HTML 毫无意义(且可能干扰 dev)。
    apply: 'build',
    enforce: 'post',
    transformIndexHtml: {
      order: 'post',
      handler(html: string) {
        return html.replace(/\s+crossorigin(?:="[^"]*")?/g, '')
      }
    }
  }
}

/**
 * 把入口 bundle 降级成**经典脚本**(去掉 type="module")。网页构建与 h5 支线都挂。
 *
 * 起因:包跑在各种内嵌 WebView(TapTap 容器、QQ/微信 X5、厂商浏览器)里,打开后
 * **纯黑且连开屏都不播**。纯黑 = CSS 生效了(body 底色),JS 整段没执行 —— 这正是
 * `<script type="module">` 被内核整段丢弃的特征,而非运行时报错(CSS 能加载说明资源可达):
 *   ① 部分内核(老版 X5 / 低版本系统 WebView)不支持 ES Module,直接忽略该标签;
 *   ② 平台若把 .js 回成非 JS 的 Content-Type,按规范模块脚本必须拒收,经典脚本则不挑;
 *   ③ 模块脚本强制走 CORS,内嵌/沙箱环境下会被拦,经典脚本按 no-cors 拉取。
 * 换经典脚本把这三条一起解决。
 *
 * 2026-10 起因②之外又多一条实证:线上静态托管的 .js 响应带
 * `Content-Disposition: attachment`,部分 WebView 对模块脚本据此拒收/触发下载,
 * 经典脚本不挑该头 —— 所以**网页构建也不能只喂模块脚本**,与 h5 同此一手。
 *
 * 两条构建都 `inlineDynamicImports`(见下方 build 配置),产物没有 import/export,
 * 语义等价;唯一需要搬运的是 `import.meta.url` —— 在经典脚本里它是语法错误。
 * 这些出现点**全是** `__vitePreload(fn, deps, import.meta.url)` 的第三个参数
 * (全部内联后是死参数),换成 `document.baseURI`(同页脚本下二者本就同一语义)即可。
 */
function classicEntryScript(): Plugin {
  return {
    name: 'classic-entry-script',
    // 关键:只在构建期生效。dev 下 Vite 靠 <script type="module"> + 原生 ESM 跑源码,
    // 若此处也把 type="module" 剥掉、脚本挪到 </body>,浏览器就会以经典脚本解析
    // 含 import/export 的源码 → SyntaxError: Cannot use import statement outside a module。
    apply: 'build',
    enforce: 'post',
    transformIndexHtml: {
      order: 'post',
      handler(html: string) {
        // `<script type="module" ...>` → `<script ...>`(属性顺序不保证,故不用定长匹配)
        let out = html.replace(/(<script)([^>]*?)\s+type="module"/g, '$1$2')

        // 去 type="module" 会连带丢掉它的 defer 语义:模块脚本默认延迟到 DOM 就绪后执行,
        // 经典脚本则是**边解析边立即执行**。脚本若留在 <head>,跑的时候 #app 还没进 DOM,
        // mount('#app') 直接失败 —— 又是纯黑。故把入口脚本挪到 </body> 前。
        // (内联版本同理:inline <script> 不认 defer,也只能靠位置)
        const tags = out.match(/<script[^>]*\ssrc=[^>]*><\/script>/gi)
        if (tags) {
          out = out.replace(/<script[^>]*\ssrc=[^>]*><\/script>/gi, '')
          out = /<\/body>/i.test(out)
            ? out.replace(/<\/body>/i, `${tags.join('')}</body>`)
            : out + tags.join('')
        }
        return out
      }
    },
    generateBundle(_options, bundle) {
      for (const chunk of Object.values(bundle)) {
        if (chunk.type === 'chunk' && chunk.isEntry) {
          chunk.code = chunk.code.split('import.meta.url').join('document.baseURI')
        }
      }
    }
  }
}

// base 用相对路径:产物要能放进任意子目录 / 单文件平台里跑
//
// 两种构建,**入口都是经典脚本**(见 classicEntryScript):
//   默认 build —— 网页版(静态托管)。同样 inlineDynamicImports 收成单入口 JS,
//                 资源(图/字/CSS)仍走外链 assets/ —— 浏览器能并行加载、可缓存,
//                 牺牲路由级懒加载换老内核可进(黑屏教训见上)。
//   --mode h5  —— 单文件支线:只收一个 index.html 的平台用。关掉代码分割与 CSS 切分、
//                 资源全内联,再由 scripts/single-file.mjs 把外链的 css/js 收进 HTML。
//                 (手法照搬原作 taixu-ji 的同名支线;归墟纪没有音频采样,故少一步 data URI 注入。)
export default defineConfig(({ mode }) => {
  const single = mode === 'h5'
  return {
    base: './',
    plugins: [vue(), stripCrossorigin(), classicEntryScript()],
    build: {
      // 手机容器内核认不得 ES2020 的 ?./?? —— 直接是语法错误,整段脚本不解析。
      // 降到 ES2017(async/await 原生保留,只把 ?./?? 之类转掉)。两条构建同此目标。
      target: 'es2017',
      // 路由是懒加载的(component: () => import(...)),不处理就会散成几十个外链 js,
      // 而经典脚本无法再发起模块式 import() —— 必须收成一个入口 chunk。
      //
      // 注意:原作写的是 output.codeSplitting: false,那是 Vite 8 才认的开关;
      // 归墟纪在 Vite 6 上,该选项会被静默忽略(实测产物里仍残留 import("./XxxView.js"))。
      // 故这里用 Rollup 自己的 inlineDynamicImports —— 两个大版本都吃这一套。
      rollupOptions: {
        output: { inlineDynamicImports: true }
      },
      // h5 单文件支线特有:产物只有一个 index.html,故不拆 CSS、资源全内联。
      ...(single
        ? {
            outDir: 'dist-h5',
            cssCodeSplit: false,
            assetsInlineLimit: Number.MAX_SAFE_INTEGER,
            chunkSizeWarningLimit: Number.MAX_SAFE_INTEGER
          }
        : {})
    },
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) }
    },
    define: {
      // 全站只用 <script setup>/组合式 API(已 grep 核实无 defineComponent/选项式 store;
      // vue-router 的 RouterLink/RouterView 仅用 props+setup,不受影响)。
      // 显式关掉 Options API 后 runtime-core 的 applyOptions 一支被 tree-shake,
      // h5 单包实测净减约 4.7KB(渲染层口径 13.2KB)。devtools 一档 plugin-vue
      // 在生产构建里本就默认关闭,这里写死是防升级后默认值漂移。
      __VUE_OPTIONS_API__: JSON.stringify(false),
      __VUE_PROD_DEVTOOLS__: JSON.stringify(false),
      __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: JSON.stringify(false)
    },
    esbuild: {
      // 与原作同一手法:发布构建里 drop 掉噪音日志,但保留 console.error/warn
      // (App.vue 的全局 errorHandler 靠它落盘)
      drop: ['debugger'],
      pure: ['console.log', 'console.info', 'console.debug', 'console.trace']
    },
    test: {
      environment: 'node',
      include: ['src/**/*.spec.ts'],
      setupFiles: ['./src/utils/test-setup.ts'],
      // 20s 是单文件口径;整跑时源码扫描守卫(每根骨架逐文件比对)会和其余
      // happy-dom 渲染用例抢 CPU,实测被压到 20s 之外。放宽到 60s:断言不变,
      // 只是不再把「并行拖慢」当成失败。
      testTimeout: 60000
    }
  }
})
