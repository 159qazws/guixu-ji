// 服务端复用通道:把客户端源码里的 `@/xxx` 别名解析到 <项目根>/src/xxx,
// 让 Node 能**直接 import 同一份纯模块**(不重写、不复制结算公式)。
//
// 用法(见 package.json 的 server / test:server 脚本):
//   node --import ./server/loader.mjs ...
//
// 实现要点:
//   · 用 Node 原生 module.register() 注册一个异步解析钩子;
//   · 钩子以 data: URL 内联(因此只需本文件一个,不额外产生 hooks 模块),
//     项目根的绝对 file URL 在注册前算好并注入其中;
//   · `@/foo` → 依次尝试 <src>/foo.[ts|tsx|mjs|js] 与 <src>/foo/index.*,命中即 shortCircuit;
//   · `./foo` / `../foo`(TS 源码惯用的无扩展名相对导入)→ 相对 parentURL 补 .ts/.tsx/.mjs/.js
//     或 /index.*,命中即 shortCircuit;Node 原生不做无扩展名解析,客户端源码通篇如此,
//     故这一步是必需的(否则 core 内 `./formulas` 一类导入会在 Node 下 MODULE_NOT_FOUND);
//   · 其余裸模块一律交还 nextResolve,不影响 Node 既有解析;
//   · `.ts` 的加载交给 Node 原生类型剥离(默认 load 钩子),本加载器不干预。
import { register } from 'node:module'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { dirname, resolve as resolvePath, sep } from 'node:path'

const projectRoot = resolvePath(dirname(fileURLToPath(import.meta.url)), '..')
const srcRootUrl = pathToFileURL(resolvePath(projectRoot, 'src') + sep).href

const hooksSource = `
import { existsSync, statSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { sep } from 'node:path'

const SRC = ${JSON.stringify(srcRootUrl)}
const EXTS = ['.ts', '.tsx', '.mjs', '.js']

function firstExisting(base) {
  for (const ext of EXTS) {
    const p = base + ext
    if (existsSync(p) && statSync(p).isFile()) return p
  }
  for (const ext of EXTS) {
    const p = base + sep + 'index' + ext
    if (existsSync(p) && statSync(p).isFile()) return p
  }
  return null
}

export async function resolve(specifier, context, nextResolve) {
  let base = null
  if (specifier.startsWith('@/')) {
    base = fileURLToPath(new URL(specifier.slice(2), SRC))
  } else if (
    context.parentURL &&
    (specifier.startsWith('./') || specifier.startsWith('../'))
  ) {
    base = fileURLToPath(new URL(specifier, context.parentURL))
  }
  if (base) {
    const hit = firstExisting(base)
    if (hit) return { url: pathToFileURL(hit).href, shortCircuit: true }
  }
  return nextResolve(specifier, context)
}
`

register('data:text/javascript,' + encodeURIComponent(hooksSource), import.meta.url)
