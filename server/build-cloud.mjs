// 把云函数打成可部署产物：`npm run build:server` → cloudfunctions/guixu-api/。
//
// 产物落在 cloudfunctions/<函数名>/index.js：这是 CloudBase 部署工具约定的布局
// （`functionRootPath` 指 cloudfunctions/，SDK 自动拼函数名子目录），
// tcb CLI 与 MCP manageFunctions 都吃这套目录。
//
// 为什么要打包，而不是直接把 server/ 传上去：
//   服务端权威结算（settle.mjs）**复用客户端源码** —— 它 import 的是 `@/core/offline`、
//   `@/stores/*` 这些 TS 模块。本地靠 server/loader.mjs 这个 `--import` 钩子解析 `@/` 别名，
//   但云函数运行时不接受自定义 Node 启动参数，别名无从生效。所以部署前用 esbuild：
//     · 把 `@/xxx` 解析到 <项目根>/src/xxx（含无扩展名 → .ts 的推断）；
//     · 编译 TS、内联 pinia/vue 等依赖；
//     · 输出单个 CJS 文件，`exports.main` 即云函数入口。
//   `@cloudbase/node-sdk` 标为 external：它只存在于云端，不参与打包。
//
// 产物目录同时写一份 package.json（type=commonjs），保证云函数运行时按 CJS 加载 index.js。
import { build } from 'esbuild'
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '..')
const SRC = join(ROOT, 'src')
const OUT_DIR = join(ROOT, 'cloudfunctions', 'guixu-api')
const OUT_FILE = join(OUT_DIR, 'index.js')

const EXTS = ['.ts', '.tsx', '.mjs', '.js', '.json']

/** 命中 base 本身（补扩展名）或 base/index.*，返回存在的绝对路径，否则 null。 */
function firstExisting(base) {
  for (const ext of EXTS) {
    const p = base + ext
    if (existsSync(p) && statSync(p).isFile()) return p
  }
  for (const ext of EXTS) {
    const p = join(base, 'index' + ext)
    if (existsSync(p) && statSync(p).isFile()) return p
  }
  return null
}

// 把 `@/xxx` 解析到 src/xxx（与 server/loader.mjs 同一套规则，两处口径一致）。
const aliasPlugin = {
  name: 'guixu-src-alias',
  setup(pluginBuild) {
    pluginBuild.onResolve({ filter: /^@\// }, (args) => {
      const hit = firstExisting(join(SRC, args.path.slice(2)))
      return hit ? { path: hit } : null
    })
  },
}

async function main() {
  mkdirSync(OUT_DIR, { recursive: true })

  const result = await build({
    entryPoints: [join(HERE, 'cloudbase.mjs')],
    outfile: OUT_FILE,
    bundle: true,
    platform: 'node',
    target: 'node18',
    format: 'cjs',
    // 客户端源码惯用无扩展名的相对导入（如 `./formulas`），交给 esbuild 按这些扩展名推断。
    resolveExtensions: ['.ts', '.tsx', '.mjs', '.js', '.json'],
    // 云 SDK 只在云端存在，不打包、不解析。
    external: ['@cloudbase/node-sdk'],
    // 客户端侧运行时开关的构建期常量：服务端结算路径不读这些，置为安全值即可。
    define: {
      'process.env.NODE_ENV': '"production"',
      'import.meta.env': '{}',
    },
    plugins: [aliasPlugin],
    logLevel: 'info',
    metafile: true,
  })

  // 云函数运行时按 CJS 加载 index.js —— 显式声明，避免被上层 ESM 配置带偏。
  // dependencies 里列出 external 的云 SDK：云端 installDependency 会据此自动安装。
  writeFileSync(
    join(OUT_DIR, 'package.json'),
    JSON.stringify(
      {
        name: 'guixu-api',
        private: true,
        version: '1.0.0',
        type: 'commonjs',
        main: 'index.js',
        dependencies: { '@cloudbase/node-sdk': '^3' },
      },
      null,
      2
    ) + '\n',
    'utf8'
  )

  const bytes = Object.values(result.metafile.outputs).reduce((n, o) => n + o.bytes, 0)
  console.log(`[build:server] 已写出 ${OUT_FILE}（${(bytes / 1024).toFixed(0)} KB）`)
  console.log('[build:server] 部署根目录: cloudfunctions/（functionRootPath）')
  console.log('[build:server] 入口: index.main（CJS）')
}

main().catch((err) => {
  console.error('[build:server] 打包失败:', err)
  process.exit(1)
})
