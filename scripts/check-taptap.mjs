/*
 * TapTap H5 包体规范自检。
 *
 * 用法: node scripts/check-taptap.mjs [zip路径]
 *
 * 对照官方规范(来源: TapTap 官方论坛《PC 游戏包体上传注意事项》与 GameJam 指南):
 *   ① zip 解压后第一级**有且仅有一个文件夹**
 *   ② 文件夹名**只能英文/数字**
 *   ③ 其下须含 **index.html** 作为启动文件
 *   ④ 第一级文件夹下**不能再嵌套**同级的游戏文件夹(即打开就是游戏内容)
 *   ⑤ 资源引用走**相对路径**(绝对路径在平台上是 404)
 *   ⑥ 无 crossorigin(平台侧资源若无 CORS 头会被浏览器拒绝加载)
 *   ⑦ 首包 ≤ 60MB
 *   ⑧ 横屏游戏须声明横屏;本作是竖屏,已带 portrait 声明
 *
 * 为什么单独写成脚本: 之前用 PowerShell 内联解析, 反斜杠经 bash/PS/Node
 * 多层转义后被吃掉, 导致自检**误报**。
 *
 * ⚠️ 血泪教训(2026-10-08): 这个脚本曾经把条目名里的反斜杠**归一化成正斜杠
 * 再判断**, 于是 Compress-Archive 写出的 `guixuji\index.html` 一路绿灯,
 * 脚本打印「✓ 全部规范通过, 可以上传」, 而平台上传页直接报
 * 「压缩包根目录包含 3 个文件或目录」。
 * 归一化会把要查的问题抹平 —— 所以现在**先按原样查分隔符**, 归一化只用于后续展示。
 */
import { existsSync, statSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { listZipEntries, readZipEntry } from './lib/zip.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const DEFAULT_ZIP = resolve(HERE, '..', '归墟纪-taptap-h5.zip')
const zip = process.argv[2] ? resolve(process.argv[2]) : DEFAULT_ZIP

if (!existsSync(zip)) {
  console.error('✗ 找不到 zip:', zip)
  process.exit(1)
}

// 条目名**原样**读出（不 replace 反斜杠）
const rawNames = listZipEntries(zip).map((e) => e.name)
const entry = rawNames.find((n) => /index\.html$/i.test(n))
const html = entry ? readZipEntry(zip, entry).toString('utf8') : ''

const norm = rawNames.map((n) => n.replace(/\\/g, '/'))
const tops = [...new Set(norm.map((n) => n.split('/')[0]))]
const maxDepth = Math.max(...norm.map((n) => n.split('/').length))
const sizeMB = statSync(zip).size / 1048576

const results = []
const check = (ok, label, detail = '') => results.push({ ok, label, detail })

// ① 分隔符检查必须排在最前：这是唯一会让平台直接拒收的硬伤
const withBackslash = rawNames.filter((n) => n.includes('\\'))
check(
  withBackslash.length === 0,
  '条目分隔符为正斜杠 /（非反斜杠 \\）',
  withBackslash.length ? `${withBackslash.length} 个条目用了反斜杠, 例: ${withBackslash[0]} —— 平台会判成「根目录多个条目」` : ''
)
check(tops.length === 1, '第一级有且仅有一个文件夹', `实为 ${tops.length} 个: ${tops.join(', ')}`)
check(/^[A-Za-z0-9]+$/.test(tops[0] ?? ''), '文件夹名只含英文/数字', `实为「${tops[0]}」`)
check(!!entry, '含 index.html 作为启动文件', entry ? '' : '未找到')
check(maxDepth === 3, '无多余嵌套(最深 文件夹/子目录/文件)', `最深 ${maxDepth} 层`)
check(/src="\.\//.test(html) && !/(?:src|href)="\//.test(html), '资源引用为相对路径', '')
check(!/crossorigin/.test(html), '不含 crossorigin', '')
// 入口必须是经典脚本:手机容器内核可能不认 ES Module / 拒收非 JS MIME 的模块脚本,
// 那样 JS 整段不执行、CSS 照常生效 —— 画面就是「纯黑、连开屏都不播」。
check(!/type=["']module["']/i.test(html), '入口为经典脚本(无 type="module")', '')
check(!norm.some((n) => /__MACOSX|\.DS_Store|Thumbs\.db/i.test(n)), '无系统垃圾文件', '')
check(sizeMB <= 60, '首包 ≤ 60MB', `${sizeMB.toFixed(2)} MB`)
check(/screen-orientation/.test(html), '含方向声明', /portrait/.test(html) ? '(竖屏)' : '')
check(rawNames.length >= 2, 'zip 可正常解析出条目', `${rawNames.length} 个`)

console.log('zip:', zip)
console.log('体积:', sizeMB.toFixed(2), 'MB')
console.log('条目（原样显示，反斜杠不会被打码）:')
for (const n of rawNames) console.log('  ' + n)
console.log('')
let bad = 0
for (const r of results) {
  if (!r.ok) bad++
  console.log(`${r.ok ? '[OK]' : '[X ]'} ${r.label}${r.detail ? '  — ' + r.detail : ''}`)
}
console.log('')
if (bad === 0) {
  console.log('✓ 全部规范通过, 可以上传')
} else {
  console.log(`✗ 有 ${bad} 项未通过`)
  process.exit(1)
}
