import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * H5 单文件产物的**图片编码参数守卫**。
 *
 * 背景(实测):归墟纪/index.html 里 80% 的体积是内联图片(CSS/JS 里的 data URI),
 * 单文件包是给 WebView 一次性加载的 —— 图片多大,首屏就多慢。
 * scripts/single-file.mjs 是唯一能压它们的地方(src/assets 原图一律不动,
 * 常规 dist/ 构建与 art.spec 的体积预算都不受影响)。
 *
 * 这条守卫钉两件事:
 *  · 参数**不许被悄悄调回**宽松档 —— 调宽了四道闸全绿,只有手机首屏会变慢,没人会发现;
 *  · 宽度上限要点名一个手机够用的值,而不是沿用「从来没生效过」的 1280。
 *
 * 实测依据(sharp 对源图逐张试压):源图多为 720x1280 / 960x540,原先的宽度上限 1280
 * 从未命中(没有一张宽于 1280),真正吃空间的是质量档;q60→q46 后单张普遍再降 20%~55%,
 * 单文件从 10975KB 降到 7004KB,而水墨远景在手机尺寸下与 q60 肉眼难分。
 */

const ROOT = new URL('../../', import.meta.url)
const singleFile = readFileSync(new URL('scripts/single-file.mjs', ROOT), 'utf8')

/** 从源码里取某个 const 的数值字面量,取不到就 null(不猜默认值) */
function constNumber(name: string): number | null {
  const m = singleFile.match(new RegExp(`const ${name} = (\\d+)`))
  return m ? Number(m[1]) : null
}

describe('H5 单文件 · 图片编码参数', () => {
  it('WebP 质量不高于 46(调宽即首屏变慢)', () => {
    const q = constNumber('WEBP_QUALITY')
    expect(q, 'single-file.mjs 里找不到 WEBP_QUALITY').not.toBeNull()
    expect(q!).toBeLessThanOrEqual(46)
  })

  it('宽度上限不超过 960(手机首屏够用;原 1280 从未生效)', () => {
    const w = constNumber('MAX_IMG_WIDTH')
    expect(w, 'single-file.mjs 里找不到 MAX_IMG_WIDTH').not.toBeNull()
    expect(w!).toBeLessThanOrEqual(960)
  })

  it('压不小就保留原图 —— 不为了统一格式把包做大', () => {
    // 这条策略是包不再膨胀的保险:小图标压完常常更大,必须原地放弃
    expect(singleFile).toContain('if (out.length >= buf.length) return null')
  })

  it('压缩有 sha1 缓存,重复构建不必再压一遍', () => {
    expect(singleFile).toContain('guixu-img')
    expect(singleFile).toContain('createHash')
  })

  it('只压收口内联的那一份:脚本里不出现任何回写 src/assets 的动作', () => {
    // 原图必须保持原样(dist/ 构建与 art.spec 都依赖它们)
    expect(singleFile).not.toMatch(/writeFile\([^)]*src[\\/]assets/)
    expect(singleFile).not.toMatch(/src[\\/]assets[^)]*writeFile/)
  })
})
