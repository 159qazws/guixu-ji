// 迁移盘点:把「要对齐的界面/逻辑/资源」量出来,而不是凭印象写方案。
//
// 用法:
//   node scripts/godot-inventory.mjs          # 输出 Markdown 表
//   node scripts/godot-inventory.mjs --json   # 输出机器可读 JSON(给 CI / 对比用)
//
// 只读,不改任何文件。数字变了就说明界面或资源盘子在变,计划里的阶段范围要跟着复核。

import { readdirSync, readFileSync, statSync } from 'node:fs'
import { extname, join, relative, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const srcDir = join(root, 'src')

const SKIP = new Set(['node_modules', '.git', 'dist', 'dist-h5', '归墟纪', 'godot', 'server'])

function walk(dir) {
  const out = []
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue
    const p = join(dir, name)
    const st = statSync(p)
    if (st.isDirectory()) out.push(...walk(p))
    else out.push({ path: p, size: st.size })
  }
  return out
}

function lineCount(file) {
  return readFileSync(file, 'utf8').split('\n').length
}

/** 按目录归类:基名 → 统计 */
function tally(files, bucketOf) {
  const map = new Map()
  for (const f of files) {
    const key = bucketOf(f.path)
    if (!key) continue
    const cur = map.get(key) ?? { files: 0, lines: 0, bytes: 0 }
    cur.files++
    cur.lines += lineCount(f.path)
    cur.bytes += f.size
    map.set(key, cur)
  }
  return map
}

const all = walk(srcDir)
const vue = all.filter((f) => f.path.endsWith('.vue'))
const ts = all.filter((f) => f.path.endsWith('.ts'))
const specs = ts.filter((f) => f.path.endsWith('.spec.ts'))
const prodTs = ts.filter((f) => !f.path.endsWith('.spec.ts'))

const topDir = (p) => relative(srcDir, p).split(/[\\/]/)[0]

/** 引擎耦合点:这些 API 一旦散落在表现层之外,迁到 Godot 就会变成隐性依赖 */
const COUPLING = [
  { name: 'DOM 直取', re: /\bdocument\.(querySelector|getElementById|createElement|body)\b/ },
  { name: 'window 事件', re: /\bwindow\.(addEventListener|innerWidth|innerHeight|matchMedia)\b/ },
  { name: '本地存储', re: /\blocalStorage\b/ },
  { name: '逐帧循环', re: /\brequestAnimationFrame\b/ },
  { name: '音频合成', re: /\bAudioContext\b/ },
  { name: 'Canvas 绘制', re: /getContext\s*\(/ },
  { name: 'CSS 过渡/动画', re: /\b(Transition|TransitionGroup|animation)\b/ }
]

function coupling() {
  const rows = []
  for (const f of [...vue, ...prodTs]) {
    const text = readFileSync(f.path, 'utf8')
    for (const c of COUPLING) {
      if (c.re.test(text)) rows.push({ kind: c.name, file: relative(root, f.path) })
    }
  }
  return rows
}

const assets = all.filter((f) => /\.(webp|jpg|jpeg|png|svg|ttf|otf|woff2?|mp3|ogg|wav|glsl)$/i.test(f.path))
const assetBytes = assets.reduce((n, f) => n + f.size, 0)

const report = {
  views: tally(vue.filter((f) => topDir(f.path) === 'views'), topDir),
  components: tally(vue.filter((f) => topDir(f.path) === 'components'), topDir),
  stores: tally(prodTs.filter((f) => topDir(f.path) === 'stores'), topDir),
  core: tally(prodTs.filter((f) => topDir(f.path) === 'core'), topDir),
  data: tally(prodTs.filter((f) => topDir(f.path) === 'data'), topDir),
  totals: {
    vue: vue.length,
    tsProd: prodTs.length,
    tsSpec: specs.length,
    assets: assets.length,
    assetMB: Math.round((assetBytes / 1024 / 1024) * 10) / 10
  },
  coupling: coupling()
}

if (process.argv.includes('--json')) {
  console.log(JSON.stringify(report, null, 2))
  process.exit(0)
}

const byKind = new Map()
for (const c of report.coupling) byKind.set(c.kind, (byKind.get(c.kind) ?? 0) + 1)

console.log('## 迁移盘点')
console.log('')
console.log('| 目录 | 文件 | 行数 |')
console.log('| --- | ---: | ---: |')
for (const key of ['views', 'components', 'stores', 'core', 'data']) {
  for (const [dir, t] of report[key]) {
    console.log(`| src/${dir} | ${t.files} | ${t.lines} |`)
  }
}
console.log(`| 测试 | ${report.totals.tsSpec} | — |`)
console.log(`| 资源 | ${report.totals.assets} (${report.totals.assetMB} MB) | — |`)
console.log('')
console.log('## 引擎耦合点(按出现次数)')
console.log('')
console.log('| 类型 | 命中文件 |')
console.log('| --- | ---: |')
for (const [kind, n] of byKind) console.log(`| ${kind} | ${n} |`)
