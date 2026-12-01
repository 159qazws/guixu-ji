/*
 * 极简 ZIP 读写（纯 Node，无第三方依赖）。
 *
 * ── 为什么要有这个文件 ──
 * 之前两个打包脚本用 Windows PowerShell 的 `Compress-Archive` 出包。它有一个
 * 致命缺陷：**写进 zip 的条目名用反斜杠做分隔符**（`guixuji\index.html`），
 * 而 ZIP 规范（APPNOTE 4.4.17.1）要求必须是正斜杠。
 *
 * 后果：平台侧按 `/` 拆路径，看到的是「根目录下有 3 个条目」——
 * TapTap 上传页的报错就是「压缩包根目录包含 3 个文件或目录」，
 * 而包的目录结构其实完全正确（只有一个 guixuji/ 文件夹）。
 *
 * 更坑的是：`unzip` / .NET / Python 这些读取端大多**会自动把反斜杠归一化**，
 * 所以本地怎么查都看不出问题，自检会误报通过。
 *
 * 因此这里自己写 zip —— 分隔符用 posix `/`，不再依赖任何外部进程
 * （顺带躲开 Compress-Archive 在 node 子进程里 0xC0000409 的那些坑）。
 *
 * ── 约定 ──
 * · 只写不压缩存储之外的两种：deflate(8) 与 store(0)，默认 deflate
 * · 不写目录条目（只有文件条目），与平台期望的「首包」形态一致
 * · 文件名一律 ASCII 或 UTF-8 直出（UTF-8 名会置通用位 11）
 */
import { deflateRawSync, inflateRawSync } from 'node:zlib'
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join, posix, sep } from 'node:path'

// ────────────────────────── CRC32 ──────────────────────────
const CRC_TABLE = (() => {
  const t = new Int32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c
  }
  return t
})()

function crc32(buf) {
  let c = -1
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ -1) >>> 0
}

/** 当前本地时间 → MS-DOS 的 date/time 两个 16 位字段 */
function dosDateTime(d = new Date()) {
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2)
  const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()
  return { time, date }
}

const isAscii = (s) => /^[\x20-\x7e]*$/.test(s)

/** 递归收集目录下所有文件，返回 posix 相对路径 → 绝对路径 */
function walkFiles(dir, base = dir, acc = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const abs = join(dir, e.name)
    if (e.isDirectory()) walkFiles(abs, base, acc)
    else if (e.isFile()) {
      const rel = abs.slice(base.length + 1).split(sep).join(posix.sep)
      acc.push({ name: rel, abs })
    }
  }
  return acc
}

/**
 * 把整个目录写成 zip。
 * @param {string} dir      源目录（其内容会成为 zip 根）
 * @param {string} outPath  输出 zip 路径
 * @param {{level?: number}} [opts] level=0 表示不压缩(store)
 * @returns {{ entries: string[], size: number }}
 */
export function writeZipFromDir(dir, outPath, opts = {}) {
  const level = opts.level ?? 9
  const files = walkFiles(dir).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
  if (!files.length) throw new Error(`目录为空，没有可打包的文件: ${dir}`)

  const chunks = []          // 本地头 + 数据
  const central = []         // 中央目录
  let offset = 0

  for (const f of files) {
    // 硬断言：条目名只允许 posix 分隔符，绝不允许反斜杠或绝对路径。
    // 这条就是当年 Compress-Archive 埋雷的地方，宁可在这里炸，也不要出一个平台解析不了的包。
    if (f.name.includes('\\')) throw new Error(`条目名含反斜杠: ${f.name}`)
    if (f.name.startsWith('/')) throw new Error(`条目名为绝对路径: ${f.name}`)

    const raw = readFileSync(f.abs)
    const crc = crc32(raw)
    const stored = level === 0
    const body = stored ? raw : deflateRawSync(raw, { level })
    const method = stored ? 0 : 8

    const nameBuf = Buffer.from(f.name, 'utf8')
    const flag = isAscii(f.name) ? 0 : 0x0800   // 非 ASCII 名置 UTF-8 位
    const { time, date } = dosDateTime(statSync(f.abs).mtime)

    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)            // version needed
    local.writeUInt16LE(flag, 6)
    local.writeUInt16LE(method, 8)
    local.writeUInt16LE(time, 10)
    local.writeUInt16LE(date, 12)
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(body.length, 18)
    local.writeUInt32LE(raw.length, 22)
    local.writeUInt16LE(nameBuf.length, 26)
    local.writeUInt16LE(0, 28)            // extra len

    chunks.push(local, nameBuf, body)
    const localSize = local.length + nameBuf.length + body.length

    const cen = Buffer.alloc(46)
    cen.writeUInt32LE(0x02014b50, 0)
    cen.writeUInt16LE(20, 4)              // version made by
    cen.writeUInt16LE(20, 6)              // version needed
    cen.writeUInt16LE(flag, 8)
    cen.writeUInt16LE(method, 10)
    cen.writeUInt16LE(time, 12)
    cen.writeUInt16LE(date, 14)
    cen.writeUInt32LE(crc, 16)
    cen.writeUInt32LE(body.length, 20)
    cen.writeUInt32LE(raw.length, 24)
    cen.writeUInt16LE(nameBuf.length, 28)
    cen.writeUInt16LE(0, 30)              // extra
    cen.writeUInt16LE(0, 32)              // comment
    cen.writeUInt16LE(0, 34)              // disk
    cen.writeUInt16LE(0, 36)              // internal attr
    cen.writeUInt32LE(0, 38)              // external attr
    cen.writeUInt32LE(offset, 42)         // local header offset
    central.push(cen, nameBuf)

    offset += localSize
  }

  const cenBuf = Buffer.concat(central)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(0, 4)
  eocd.writeUInt16LE(0, 6)
  eocd.writeUInt16LE(files.length, 8)
  eocd.writeUInt16LE(files.length, 10)
  eocd.writeUInt32LE(cenBuf.length, 12)
  eocd.writeUInt32LE(offset, 16)
  eocd.writeUInt16LE(0, 20)

  const out = Buffer.concat([...chunks, cenBuf, eocd])
  writeFileSync(outPath, out)
  return { entries: files.map((f) => f.name), size: out.length }
}

/**
 * 读 zip 的中央目录，返回**未经任何归一化**的条目名。
 * 这是关键：反斜杠必须原样暴露出来，才可能发现「平台会判成多个根条目」。
 * @param {string} zipPath
 * @returns {Array<{name:string, compSize:number, size:number, method:number, offset:number}>}
 */
export function listZipEntries(zipPath) {
  const buf = readFileSync(zipPath)
  // 从尾部找 EOCD（注释最长 65535，故最多回扫 65557 字节）
  let eocd = -1
  const from = Math.max(0, buf.length - 65557)
  for (let i = buf.length - 22; i >= from; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break }
  }
  if (eocd < 0) throw new Error('不是有效的 zip：找不到 EOCD')

  const count = buf.readUInt16LE(eocd + 10)
  let p = buf.readUInt32LE(eocd + 16)
  const out = []
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error(`中央目录签名错误 @${p}`)
    const method = buf.readUInt16LE(p + 10)
    const compSize = buf.readUInt32LE(p + 20)
    const size = buf.readUInt32LE(p + 24)
    const nameLen = buf.readUInt16LE(p + 28)
    const extraLen = buf.readUInt16LE(p + 30)
    const cmtLen = buf.readUInt16LE(p + 32)
    const offset = buf.readUInt32LE(p + 42)
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString('utf8')  // 原样，不 replace
    out.push({ name, compSize, size, method, offset })
    p += 46 + nameLen + extraLen + cmtLen
  }
  return out
}

/** 提取某个条目的原始内容 */
export function readZipEntry(zipPath, name) {
  const buf = readFileSync(zipPath)
  const e = listZipEntries(zipPath).find((x) => x.name === name)
  if (!e) throw new Error(`zip 里没有条目: ${name}`)
  const nameLen = buf.readUInt16LE(e.offset + 26)
  const extraLen = buf.readUInt16LE(e.offset + 28)
  const start = e.offset + 30 + nameLen + extraLen
  const body = buf.subarray(start, start + e.compSize)
  return e.method === 0 ? body : inflateRawSync(body)
}
