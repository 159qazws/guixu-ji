/**
 * 把 dist-h5 收成一个自包含的 index.html —— 配合 `vite build --mode h5`(见 vite.config.ts)。
 *
 * 目标场景:只收**一个 index.html 文件**的平台,不许带 assets/ 目录。
 * 这一步做三件事:
 *   1. `<link rel=stylesheet>` → 内联 `<style>`
 *   2. `<script src>` → 内联 `<script>`(经典脚本,不带 type="module",见下)
 *   3. CSS 里残余的 url(./assets/xxx) → data URI(兜底,防 assetsInlineLimit 漏网)
 * 另外剥掉 favicon / manifest / apple-touch-icon 三条 link —— 单文件里没有这些文件,
 * 留着只会让控制台多几行 404。
 *
 * 产物:归墟纪/index.html(投稿用 —— 平台要的就是这个名字)
 *
 * 手法照搬原作 taixu-ji 的 scripts/single-file.mjs。差别只在归墟纪没有音频采样,
 * 故原脚本第 4 步(把乐器采样转成 window.__TAIXU_AUDIO__ 表)在这里不需要。
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Script } from 'node:vm'
import { createHash } from 'node:crypto'
import sharp from 'sharp'

const root = fileURLToPath(new URL('..', import.meta.url))
const DIST = join(root, 'dist-h5')
const OUT_DIR = join(root, '归墟纪')
const OUT_HTML = join(OUT_DIR, 'index.html')

const MIME = {
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.json': 'application/json'
}

const mimeOf = (p) => MIME[p.slice(p.lastIndexOf('.'))] ?? 'application/octet-stream'

async function toDataUri(absPath) {
  const buf = await readFile(absPath)
  return `data:${mimeOf(absPath)};base64,${buf.toString('base64')}`
}

// ---------- 图片压缩:把已内联的 data URI 就地换成小图 ----------
//
// h5 支线 assetsInlineLimit 设为 MAX_SAFE_INTEGER,src/assets 下 200 多张图全部被
// Vite 以 base64 塞进 JS/CSS —— 这是单文件 13 MB 的主因(base64 比原图再胖三分之一)。
// 源图与 import 路径一概不动,只在**收口这一步**把 data URI 解码、缩放、转 WebP 再塞回:
//   · 只处理 png/jpeg/webp(动画 GIF 跳过,避免掉帧);
//   · 最大宽度 960(手机端首屏够用),WebP q46;
//   · 压完反而更大(小图标)就保留原图,不为了统一格式把包做大;
//   · 按原图 sha1 缓存到 node_modules/.cache,重复构建不必再压一遍。
//
// 2026-10 复压实证(sharp 对源图逐个试压):
//   源图多为 720x1280 / 960x540,原先 1280 的宽度上限**从来没生效过**(没有一张宽于 1280),
//   真正吃空间的是 q60 这个档位。降到 q46 + 宽度上限 960 后单张普遍再降 20%~55%:
//   bg_tribulation 134→67KB、bg_battle 126→61KB、bg_market 121→56KB、jindan 109→40KB、
//   区域背景 78~93KB → 61~74KB。这几张正是首屏最大的下载项,且都是水墨远景,
//   q46 在手机尺寸下与 q60 肉眼难分(单文件包给 WebView 一次性加载,省下的是首屏时间)。
//   注意:这里只压**收口内联进 HTML 的那一份**,src/assets 原图一律不动 ——
//   常规 dist/ 构建仍用原图,art.spec 的体积预算(单张≤160KB / 全库≤6MB)也不受影响。
const MAX_IMG_WIDTH = 960
const WEBP_QUALITY = 46
const IMG_CACHE = join(root, 'node_modules', '.cache', 'guixu-img')
const IMG_URI_RE = /data:image\/(?:png|jpe?g|webp);base64,[A-Za-z0-9+/]+={0,2}/g

async function shrinkOne(uri) {
  const b64 = uri.slice(uri.indexOf(',') + 1)
  const buf = Buffer.from(b64, 'base64')
  if (buf.length < 2 * 1024) return null // 小图压不出多少,跳过
  const sha = createHash('sha1').update(buf).digest('hex')
  const cachePath = join(IMG_CACHE, `${sha}-w${MAX_IMG_WIDTH}-q${WEBP_QUALITY}.webp`)
  try {
    return await readFile(cachePath)
  } catch {
    // 未命中缓存,继续压
  }
  try {
    const meta = await sharp(buf).metadata()
    let pipeline = sharp(buf)
    if ((meta.width ?? 0) > MAX_IMG_WIDTH) {
      pipeline = pipeline.resize({ width: MAX_IMG_WIDTH, withoutEnlargement: true })
    }
    const out = await pipeline.webp({ quality: WEBP_QUALITY, effort: 5, smartSubsample: true }).toBuffer()
    if (out.length >= buf.length) return null // 压不小就不换
    await mkdir(IMG_CACHE, { recursive: true })
    await writeFile(cachePath, out)
    return out
  } catch (err) {
    console.warn(`[single-file] 图片压缩跳过一张:${err.message}`)
    return null
  }
}

/** 一遍扫描出全部唯一 data URI(先换占位符,压完再换回,避免 200 多次整串复制) */
async function shrinkInlineImages(html) {
  const order = []
  const index = new Map()
  const withSlots = html.replace(IMG_URI_RE, (uri) => {
    let i = index.get(uri)
    if (i === undefined) {
      i = order.length
      index.set(uri, i)
      order.push(uri)
    }
    return `__GX_IMG_${i}__`
  })
  if (order.length === 0) return { html, before: 0, after: 0, replaced: 0 }

  const out = new Array(order.length)
  let cursor = 0
  let replaced = 0
  let before = 0
  let after = 0
  async function worker() {
    while (cursor < order.length) {
      const i = cursor++
      const uri = order[i]
      before += Math.floor((uri.length * 3) / 4)
      const buf = await shrinkOne(uri)
      if (buf) {
        out[i] = `data:image/webp;base64,${buf.toString('base64')}`
        after += buf.length
        replaced += 1
      } else {
        out[i] = uri
        after += Math.floor((uri.length * 3) / 4)
      }
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker))
  const rebuilt = withSlots.replace(/__GX_IMG_(\d+)__/g, (_, n) => out[Number(n)])
  return { html: rebuilt, before, after, replaced }
}

/** 内联 CSS 里 url(...) 引到的本地资源(过滤 http/data/# 这几类) */
async function inlineCssUrls(css) {
  const refs = [...css.matchAll(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g)]
  let out = css
  for (const [, , ref] of refs) {
    if (/^(https?:|data:|#|\/\/)/.test(ref)) continue
    const clean = ref.split('?')[0].split('#')[0]
    const abs = join(DIST, clean.replace(/^\.?\//, ''))
    try {
      const uri = await toDataUri(abs)
      out = out.split(ref).join(uri)
    } catch {
      // 找不到就按原样留着 —— 宁可留一个 404,也不要因为少一张图整个构建失败
      console.warn(`[single-file] 未能内联(可能已不存在):${ref}`)
    }
  }
  return out
}

const html = await readFile(join(DIST, 'index.html'), 'utf8')
let out = html

// 1) 抽掉单文件里并不存在的三条 link(留着只会多几行 404)
out = out.replace(
  /\s*<link[^>]+rel=["'](?:icon|manifest|apple-touch-icon)["'][^>]*>/gi,
  ''
)

// 2) <link rel=stylesheet href=...> → <style>…</style>
const cssLinks = [...out.matchAll(/<link[^>]+rel=["']stylesheet["'][^>]*href=["']([^"']+)["'][^>]*>/gi)]
if (cssLinks.length) {
  let bundle = ''
  for (const [, href] of cssLinks) {
    const abs = join(DIST, href.split('?')[0].replace(/^\.?\//, ''))
    bundle += await inlineCssUrls(await readFile(abs, 'utf8')) + '\n'
  }
  // 用函数式替换:CSS 里可能含 $& 之类,字符串替换会被当成替换模式吃掉
  out = out.replace(/<link[^>]+rel=["']stylesheet["'][^>]*>/gi, () => `<style>${bundle}</style>`)
}

// 3) <script src=...> → 内联**经典脚本**
//
// 为什么是经典脚本而不是 type="module":h5 包最终跑在 TapTap App 的内嵌 WebView 里,
// 实测「纯黑、连开屏动画都不播」—— 纯黑说明 CSS 生效了(body 底色),JS 整段没执行,
// 这正是模块脚本被容器整段丢弃的特征(资源可达,只是不收模块):
//   · 部分内核(老版 X5 / 低版本系统 WebView)不支持 ES Module,直接忽略该标签;
//   · 平台把 .js 回成非 JS 的 Content-Type 时,模块脚本按规范必须拒收,经典脚本不挑;
//   · 模块脚本强制 CORS,内嵌/沙箱环境下会被拦,经典脚本按 no-cors 拉取。
// bundle 侧的 import.meta.url 已由 vite.config.ts 的 classicH5Script 处理,这里再来一次兜底。
const jsTags = [...out.matchAll(/<script[^>]+src=["']([^"']+)["'][^>]*><\/script>/gi)]
if (jsTags.length) {
  let bundle = ''
  for (const [, src] of jsTags) {
    const abs = join(DIST, src.split('?')[0].replace(/^\.?\//, ''))
    bundle += (await readFile(abs, 'utf8')) + '\n;\n'
  }
  // 经典脚本里 import.meta 是语法错误 —— 漏一处整个包就白屏,故这里再兜一次
  bundle = bundle.split('import.meta.url').join('document.baseURI')

  // 硬自检:必须能按**经典脚本**解析。node:vm 的 Script 就是经典脚本语义,
  // 遇到 import/export/import.meta/顶层 await 会在这里抛错。宁可构建失败,
  // 也不发出一个「打开就是黑屏」的包。
  try {
    new Script(bundle)
  } catch (err) {
    throw new Error(`[single-file] 产物不是合法经典脚本,拒绝内联:${err.message}`)
  }

  out = out.replace(/<script[^>]+src=["'][^"']+["'][^>]*><\/script>/gi, () => `<script>${bundle}</script>`)
}

// 4) 图片瘦身:把已内联的 base64 图就地换成 WebP(见上)
const before = Buffer.byteLength(out)
const shrunk = await shrinkInlineImages(out)
out = shrunk.html
if (shrunk.replaced > 0) {
  console.log(
    `[single-file] 图片压缩 ${shrunk.replaced} 张 ` +
    `(${(shrunk.before / 1024 / 1024).toFixed(1)} MB → ${(shrunk.after / 1024 / 1024).toFixed(1)} MB)`
  )
}

// 5) 落盘:整册一个 index.html
await mkdir(OUT_DIR, { recursive: true })
await writeFile(OUT_HTML, out, 'utf8')

const kb = (Buffer.byteLength(out) / 1024).toFixed(0)
const beforeKb = (before / 1024).toFixed(0)
console.log(`[single-file] 已写出 ${OUT_HTML} (${beforeKb} KB → ${kb} KB)`)
