/*
 * 打 Tap 小游戏包(TapTap「Tap 小游戏包」通道)。
 *
 * 上传页对这类包的要求:
 *   · 仅支持 .zip, 单文件最大 300 MB
 *   · **包内需包含 game.json 和 main.js**
 *   · ZIP 内同时包含 game.json 和 index.html 时, 会按 Tap 小游戏包处理
 *
 * 所以这个包 = H5 产物 + 补上的 game.json + main.js 两个入口文件。
 *
 * ── 两个必须说明的点 ──
 *
 * ① 入口文件名有矛盾。上传页写 `main.js`, 但官方 API 文档
 *    (minigameapidoc/dev/tutorial/overview) 写的是:
 *      game.js(=入口) / game.json(=配置) / project.config.json(=工程配置)
 *      「以上三个文件为小游戏的三个必要文件」
 *    本脚本**两个都生成**: main.js 是上传页要求的, game.js 转发到 main.js,
 *    这样无论平台按哪套规范找入口都能命中。多一个几百字节的文件, 换来确定性。
 *
 * ② 运行环境的根本风险(如实记录, 不掩盖):
 *    官方原文:「小游戏的运行环境是一个绑定了一些方法的 JavaScript VM。
 *    不同于浏览器, **这个运行环境没有 BOM 和 DOM API**, 只有 tap 系列 API。」
 *    而 Vue 运行时强依赖 document / window。因此**真·小游戏 VM 里 Vue 挂不起来** ——
 *    main.js 只能做「兼容层 + 引导」: 若有 DOM 就直接挂载(index.html 那条路),
 *    若没有 DOM 就尽力用 tap API 上报可读的错误, 而不是白屏。
 *    真机能否跑起来, 本地无法验证; 若白屏, 说明这条路需要官方适配层。
 *
 * 用法: node scripts/pack-tap-minigame.mjs
 * 前置: npm run build:h5 (产出 dist-h5/ 与 归墟纪/index.html)
 */
import { existsSync, mkdirSync, rmSync, cpSync, readdirSync, statSync, writeFileSync, readFileSync } from 'node:fs'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { writeZipFromDir, listZipEntries } from './lib/zip.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(HERE, '..')
const SRC = join(ROOT, 'dist-h5')
const SINGLE = resolve(ROOT, '归墟纪', 'index.html')
const STAGE = join(ROOT, '.pack-minigame')
const DIRNAME = 'guixuji'
const OUT = resolve(ROOT, '归墟纪-tap-minigame.zip')

function fail(msg) { console.error('✗ ' + msg); process.exit(1) }

if (!existsSync(SRC)) fail(`找不到 ${SRC} —— 先跑 npm run build:h5`)
if (!existsSync(join(SRC, 'index.html'))) fail('dist-h5 里没有 index.html')
if (!existsSync(SINGLE)) fail(`找不到单文件产物 ${SINGLE} —— 先跑 npm run build:h5`)

rmSync(STAGE, { recursive: true, force: true })
mkdirSync(join(STAGE, DIRNAME), { recursive: true })
cpSync(SRC, join(STAGE, DIRNAME), { recursive: true })

const app = join(STAGE, DIRNAME)

// ── game.json:官方最小示例即 { "deviceOrientation": "portrait" } ──
// 字段全部可选, 见 minigameapidoc/dev/dev-support/config
writeFileSync(join(app, 'game.json'), JSON.stringify({
  deviceOrientation: 'portrait',   // 本作是竖屏
  showStatusBar: false
}, null, 2) + '\n', 'utf8')
// 主包文件名带内容哈希(每次构建都会变), 从产物里读出来, 不写死。
const htmlSrc = readFileSync(join(SRC, 'index.html'), 'utf8')
const MAIN_JS = (htmlSrc.match(/src="\.\/assets\/([^"]+\.js)"/) || [])[1]
if (!MAIN_JS) fail('没能从 index.html 里解析出主包文件名')
if (!existsSync(join(SRC, 'assets', MAIN_JS))) fail(`主包文件不存在: assets/${MAIN_JS}`)

// 不额外塞一份内联 HTML。
// 起初放了个 app.html(619KB 内联版), 结果包里同时存在两套入口 ——
// 既让体积从 222KB 涨到 446KB, 又会让平台困惑该用哪个。只留 dist-h5 那一套。
// (单文件版另有归墟纪/index.html, 给只收单个文件的平台用, 与本包无关。)

// ── main.js:上传页要求的入口 ──
writeFileSync(join(app, 'main.js'), `/*
 * Tap 小游戏包入口文件。
 *
 * 职责:把 H5 那套东西在两种环境下都尽量拉起来 ——
 *   · 有 DOM(浏览器 / WebView 容器):直接加载 index.html 那条路
 *   · 无 DOM(Tap 小游戏 JS VM):尽力用 tap API 给出可读的提示, 而不是白屏
 *
 * 如实说明:Vue 运行时强依赖 document / window, 在无 DOM 的 VM 里挂不起来。
 * 这个文件做不了「无中生有 DOM」, 只能保证失败时**看得见原因**。
 */
(function () {
  var boot = function () {
    // 有 DOM 就直接走浏览器那套:index.html 自己会加载 assets/
    if (typeof document !== 'undefined' && document.getElementById) {
      var host = document.getElementById('app')
      // 判据是「#app 里有没有内容」, 不是「#app 存不存在」——
      // 宿主页几乎总有一个空的 #app, 只判存在会导致这里直接 return, 游戏起不来。
      if (host && host.children.length > 0) return            // 已挂载
      if (document.querySelector('script[src*="assets/"]')) return  // 主包已在加载中
      var s = document.createElement('script')
      s.type = 'module'
      s.src = './assets/${MAIN_JS}'
      document.head.appendChild(s)
      return
    }
    // 无 DOM:小游戏 VM 环境。这里只能报错, 不能假装能跑。
    var msg = '[归墟纪] 当前运行环境没有 DOM, Vue 无法挂载。' +
              '请以 H5 游戏包 / WebView 容器方式运行。'
    try {
      if (typeof tap !== 'undefined' && tap.showToast) tap.showToast({ title: msg, duration: 5000 })
      else if (typeof console !== 'undefined') console.error(msg)
    } catch (e) {
      // 连 tap 也没有, 只能咽下 —— 但至少不抛未捕获异常
    }
  }
  if (typeof document !== 'undefined' && document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot)
  } else {
    boot()
  }
})()
`, 'utf8')

// ── game.js:转发到 main.js ──
// 官方 API 文档说入口是 game.js, 上传页说 main.js。两个都给, 谁找哪个都能命中。
writeFileSync(join(app, 'game.js'), `/* 官方 API 文档的入口名是 game.js, 上传页写的是 main.js —— 这里转发, 两边都成立。 */
require('./main.js')
`, 'utf8')

// ── project.config.json:官方列为三个必要文件之一 ──
writeFileSync(join(app, 'project.config.json'), JSON.stringify({
  description: '归墟纪 · 文字修仙放置',
  setting: { es6: true }
}, null, 2) + '\n', 'utf8')

// ── 规范自检 ──
const tops = readdirSync(STAGE)
if (tops.length !== 1) fail(`zip 第一级应只有 1 个文件夹, 实为 ${tops.length}: ${tops}`)
if (!/^[A-Za-z0-9]+$/.test(DIRNAME)) fail(`文件夹名含非英文数字: ${DIRNAME}`)
for (const need of ['game.json', 'main.js', 'index.html']) {
  if (!existsSync(join(app, need))) fail(`缺少必需文件: ${need}`)
}
const gj = JSON.parse(readFileSync(join(app, 'game.json'), 'utf8'))
if (gj.deviceOrientation !== 'portrait') fail('game.json 的方向不是 portrait')

function dirSize(p) {
  let t = 0
  for (const e of readdirSync(p, { withFileTypes: true })) {
    const fp = join(p, e.name)
    t += e.isDirectory() ? dirSize(fp) : statSync(fp).size
  }
  return t
}
const MB = dirSize(STAGE) / 1048576
if (MB > 300) fail(`包体 ${MB.toFixed(1)}MB 超过 300MB 上限`)

// ── 打包 ──
// 同 pack-taptap.mjs：改用自带的纯 Node zip 写入器，**不用 Compress-Archive**。
// 原因是 Compress-Archive 用反斜杠做条目分隔符（`guixuji\game.json`），
// ZIP 规范要求正斜杠，平台按 `/` 拆路径就会把包判成「根目录多个条目」。
// 把整条 PowerShell 通道拆掉后，历史那三条 0xC0000409 禁忌一并作废；
// 这里用 writeFileSync 直接覆盖旧包，不做预删。
const { entries: written } = writeZipFromDir(STAGE, OUT)
if (!existsSync(OUT)) fail('打包命令跑完了但 zip 没生成')

// ── 复核 zip 内条目（**原样读，不归一化**）──
const norm = listZipEntries(OUT).map((e) => e.name)
const backslash = norm.find((e) => e.includes('\\'))
if (backslash) fail(`zip 条目用了反斜杠分隔符（平台会解析失败）: ${backslash}`)
const bad = norm.find((e) => !e.startsWith(DIRNAME + '/'))
if (bad) fail(`zip 内有不符合规范的条目: ${bad}`)
const rootKeys = new Set(norm.map((e) => e.split('/')[0]))
if (rootKeys.size !== 1) fail(`zip 根目录应有且仅有 1 个条目, 实为 ${rootKeys.size}: ${[...rootKeys]}`)
if (written.length !== norm.length) fail(`写入口径不一致: 写 ${written.length} 读 ${norm.length}`)

rmSync(STAGE, { recursive: true, force: true })

console.log('✓ Tap 小游戏包已生成')
console.log('  文件:', OUT)
console.log('  体积:', (statSync(OUT).size / 1048576).toFixed(2), 'MB（解压后', MB.toFixed(2), 'MB）')
console.log('  条目:')
for (const e of norm) console.log('    ' + e)
