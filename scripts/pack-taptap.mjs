/*
 * 打 TapTap H5 上架包。
 *
 * 包体规范(来自 TapTap 提交页):
 *   ① zip 内**第一级有且仅有一个文件夹**, 且文件夹名**只能是英文/数字**
 *   ② 该文件夹下须有 index.html 作为启动文件
 *   ③ 资源走相对路径
 *   ④ 首包 ≤ 60MB
 *
 * 用法: node scripts/pack-taptap.mjs
 * 前置: 先跑 `npm run build:h5`(产出 dist-h5)
 *
 * 产物: ./归墟纪-taptap-h5.zip —— 顶层即 guixuji/ 一个目录。
 *
 * 为什么用脚本而不是手点: 这个包要跟着每次发版重出,
 * 手点容易漏掉「先构建」这一步(上一版就是因为漏了,包里的代码落后好几轮)。
 */
import { existsSync, mkdirSync, rmSync, cpSync, readdirSync, statSync, readFileSync } from 'node:fs'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { writeZipFromDir, listZipEntries } from './lib/zip.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '..')            // 仓库根(即《归墟纪》工程根)
const SRC = join(ROOT, 'dist-h5')
const STAGE = join(ROOT, '.pack-taptap')    // 临时组装区
const DIRNAME = 'guixuji'                   // 第一级文件夹名(只能英文/数字)
const OUT = resolve(ROOT, '归墟纪-taptap-h5.zip')

function fail(msg) { console.error('✗ ' + msg); process.exit(1) }

if (!existsSync(SRC)) fail(`找不到 ${SRC} —— 先跑 npm run build:h5`)
if (!existsSync(join(SRC, 'index.html'))) fail('dist-h5 里没有 index.html(启动文件)')

// 清掉上一次的组装
rmSync(STAGE, { recursive: true, force: true })
mkdirSync(join(STAGE, DIRNAME), { recursive: true })

// 把 dist-h5 的内容整体拷进 guixuji/
cpSync(SRC, join(STAGE, DIRNAME), { recursive: true })

// —— 规范自检 ——
const topLevel = readdirSync(STAGE)
if (topLevel.length !== 1) fail(`zip 第一级应只有 1 个文件夹, 实为 ${topLevel.length} 个: ${topLevel}`)
if (!/^[A-Za-z0-9]+$/.test(DIRNAME)) fail(`文件夹名含非英文数字字符: ${DIRNAME}`)
const entry = join(STAGE, DIRNAME, 'index.html')
if (!existsSync(entry)) fail('文件夹里没有 index.html')

// index.html 的资源引用必须是相对路径(绝对路径在平台上是 404)
const html = readFileSync(entry, 'utf8')
const absRefs = [...html.matchAll(/(?:src|href)="(\/[^"]*)"/g)].map((m) => m[1])
if (absRefs.length) fail(`index.html 里有绝对路径引用(平台会 404): ${absRefs.join(', ')}`)

// 不能带 crossorigin —— 平台侧资源若不返回 CORS 头,带它的请求会被浏览器拒绝,
// 报出来就是「无法解析资源」。本地 serve 会把同源请求当作满足,所以本地测不出来。
// (已在 vite.config.ts 里用插件剥掉;这里再兜一道,防止回归。)
if (/\scrossorigin/.test(html)) {
  fail('index.html 里还有 crossorigin —— 平台侧可能因此拒绝加载资源(见 vite.config.ts 的 stripCrossorigin)')
}

// 体积检查(首包上限 60MB)
function dirSize(p) {
  let total = 0
  for (const e of readdirSync(p, { withFileTypes: true })) {
    const fp = join(p, e.name)
    total += e.isDirectory() ? dirSize(fp) : statSync(fp).size
  }
  return total
}
const bytes = dirSize(STAGE)
const MB = bytes / 1048576
if (MB > 60) fail(`首包 ${MB.toFixed(1)}MB 超过 60MB 上限`)

// —— 打包 ——
// 用自带的纯 Node 写 zip（scripts/lib/zip.mjs），**不用 PowerShell 的 Compress-Archive**。
//
// 为什么换掉：Compress-Archive 写出的条目名用**反斜杠**做分隔符
// （`guixuji\index.html`），ZIP 规范要求是正斜杠。平台侧按 `/` 拆路径，
// 于是根目录被看成 3 个条目，TapTap 上传页直接报
// 「压缩包根目录包含 3 个文件或目录」——而包的目录结构其实是对的。
//
// 顺带说一句历史包袱：以前为了躲开 Compress-Archive 在 node 子进程里
// 稳定打成 0xC0000409 的问题，攒了「不要 shell:true / 不要 stdio:inherit /
// 不要对非 ASCII 文件名调 rmSync」三条禁忌。现在整条 PowerShell 通道都拆了，
// 那三条一并作废。下面用 writeFileSync 直接覆盖旧包，不做预删。
const { entries: written } = writeZipFromDir(STAGE, OUT)

if (!existsSync(OUT)) fail('打包跑完了但 zip 没生成')

// 复核 zip 内的条目路径（**原样读，不做任何归一化**）
const entries = listZipEntries(OUT).map((e) => e.name)

// 反斜杠是这次事故的根因，必须显式拦下 —— 归一化后再判等于放它过去。
const backslash = entries.find((e) => e.includes('\\'))
if (backslash) fail(`zip 条目用了反斜杠分隔符（平台会解析失败）: ${backslash}`)
if (entries.some((e) => !e.startsWith(DIRNAME + '/'))) {
  fail(`zip 内有不符合规范的条目: ${entries.find((e) => !e.startsWith(DIRNAME + '/'))}`)
}
const rootKeys = new Set(entries.map((e) => e.split('/')[0]))
if (rootKeys.size !== 1) fail(`zip 根目录应有且仅有 1 个条目, 实为 ${rootKeys.size}: ${[...rootKeys]}`)
if (!entries.some((e) => /index\.html$/.test(e))) fail('zip 里没有 index.html')
if (written.length !== entries.length) fail(`写入口径不一致: 写 ${written.length} 读 ${entries.length}`)

rmSync(STAGE, { recursive: true, force: true })

console.log('✓ TapTap 包已生成')
console.log('  文件:', OUT)
console.log('  体积:', (statSync(OUT).size / 1048576).toFixed(2), 'MB（解压后', MB.toFixed(2), 'MB）')
console.log('  条目:')
for (const e of entries) console.log('    ' + e)
