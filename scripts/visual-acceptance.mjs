/**
 * 画面验收脚本 · 《归墟纪》图鉴「地脉」册
 *
 * 依赖:playwright(不随仓库安装,QA 机临时装即可)
 *   npm i -D playwright
 *   npx playwright install chromium
 *
 * 运行:
 *   npm run dev
 *   node scripts/visual-acceptance.mjs
 *
 * 产出:docs/qa/visual/
 *   codex-landmark-{320x568,360x740,390x844,430x932,768x1024}.png
 *   device-{iphone13,pixel5,ipad-mini}.png
 *   grid-post-ask-soil-{320x568,390x844}.png
 *   grid-post-asked-390x844.png
 *   codex-landmark-full-390x844.png
 *   metrics.json / devices.json / performance.json / continuation.json
 *
 * 说明:
 *  · 每个浏览器上下文都是全新存档,不碰本机玩家数据。
 *  · 为验证「通关后展开六条 + 两味土贡」,脚本直接经 Vue 应用实例把
 *    adventure.cleared 推入 r_qingyun / r_guixu —— 只在测试页的内存里生效,
 *    不写入 localStorage、不新增任何调试接口。
 *  · 截图前清掉成就 toast 与开场剧情层,避免弹层遮住验收对象。
 */
import { createRequire } from 'node:module'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
let chromium
try {
  ;({ chromium } = require('playwright'))
} catch {
  const fallback = process.env.PLAYWRIGHT_PATH
  if (!fallback) {
    throw new Error('未找到 playwright。请先 `npm i -D playwright && npx playwright install chromium`,或设置 PLAYWRIGHT_PATH 指向已安装的 playwright 目录。')
  }
  ;({ chromium } = require(fallback))
}

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = join(ROOT, 'docs/qa/visual')
const URL = process.env.QA_URL || 'http://127.0.0.1:5173/'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const SIZES = [
  { name: '320x568', width: 320, height: 568 },
  { name: '360x740', width: 360, height: 740 },
  { name: '390x844', width: 390, height: 844 },
  { name: '430x932', width: 430, height: 932 },
  { name: '768x1024', width: 768, height: 1024 }
]

const DEVICES = [
  {
    name: 'iphone13',
    device: {
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 3,
      isMobile: true,
      hasTouch: true,
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1'
    }
  },
  {
    name: 'pixel5',
    device: {
      viewport: { width: 393, height: 851 },
      deviceScaleFactor: 2.75,
      isMobile: true,
      hasTouch: true,
      userAgent: 'Mozilla/5.0 (Linux; Android 13; Pixel 5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36'
    }
  },
  {
    name: 'ipad-mini',
    device: {
      viewport: { width: 768, height: 1024 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
      userAgent: 'Mozilla/5.0 (iPad; CPU OS 16_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.0 Mobile/15E148 Safari/604.1'
    }
  }
]

/** 清掉成就/引导 toast 与开场剧情层,避免遮住验收对象;只动测试上下文内存。 */
async function clearToasts(page) {
  await page.evaluate(() => {
    const ui = document.querySelector('#app')?.__vue_app__?.config?.globalProperties?.$pinia?._s?.get('ui')
    if (ui) {
      ui.toasts = []
      ui.storyQueue = []
    }
  })
  await sleep(180)
}

/** 从开屏一路进主页,再打开图鉴「地脉」 */
async function enter(page) {
  await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await sleep(3500)
  if (await page.locator('body').innerText().then((t) => t.includes('点击任意处进入'))) {
    const vp = page.viewportSize()
    await page.mouse.click(vp.width / 2, vp.height - 50)
    await sleep(700)
  }
  const start = page.getByRole('button', { name: '踏入仙途' })
  if (await start.count()) {
    await start.click()
    await sleep(6200)
  }
  const enterBtn = page.getByRole('button', { name: '就此入道' })
  if (await enterBtn.count()) {
    await enterBtn.click()
    await sleep(2800)
  }
  const know = page.getByRole('button', { name: '知道了' })
  if (await know.count()) {
    await know.click()
    await sleep(600)
  }

  // 只为验收解锁态:两个地域直接标为已通关(测试上下文内,不落存档)
  const unlocked = await page.evaluate(() => {
    const app = document.querySelector('#app')?.__vue_app__
    const pinia = app?.config?.globalProperties?.$pinia
    const adv = pinia?._s?.get('adventure')
    if (!adv) return false
    adv.cleared.push('r_qingyun', 'r_guixu')
    location.hash = '#/home?tab=codex'
    return true
  })
  if (!unlocked) throw new Error('拿不到 Vue/Pinia 实例,无法构造验收存档')
  await sleep(900)
  const tab = page.locator('button.hub-tab').filter({ hasText: /^地脉/ }).first()
  await tab.click()
  await sleep(500)
  await page.evaluate(() => {
    const ui = document.querySelector('#app')?.__vue_app__?.config?.globalProperties?.$pinia?._s?.get('ui')
    if (ui) ui.toasts = []
  })
  await sleep(250)
}

/** 全新进入主页(不进图鉴),用于走格/全录两个独立用例 */
async function bootFresh(browser, width, height) {
  const ctx = await browser.newContext({
    viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true
  })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 160)))
  await page.goto(URL, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await sleep(3000)
  if (await page.locator('body').innerText().then((t) => t.includes('点击任意处进入'))) {
    await page.mouse.click(width / 2, height - 50)
    await sleep(700)
  }
  if (await page.getByRole('button', { name: '踏入仙途' }).count()) {
    await page.getByRole('button', { name: '踏入仙途' }).click()
    await sleep(6200)
  }
  if (await page.getByRole('button', { name: '就此入道' }).count()) {
    await page.getByRole('button', { name: '就此入道' }).click()
    await sleep(2800)
  }
  const know = page.getByRole('button', { name: '知道了' })
  if (await know.count()) {
    await know.click()
    await sleep(500)
  }
  return { ctx, page, errors }
}

/** 荒驿问土:只读展示当前地域两味土贡,不写状态 */
async function checkPostTribute(browser, width, height) {
  const { ctx, page, errors } = await bootFresh(browser, width, height)
  const started = await page.evaluate(async () => {
    const mod = await import('/src/core/gridExplore.ts')
    const adv = document.querySelector('#app')?.__vue_app__?.config?.globalProperties?.$pinia?._s?.get('adventure')
    if (!adv) return false
    const ok = mod.startGridRegion('r_qingyun')
    if (!ok || !adv.grid) return false
    adv.grid.pendingLandmark = { idx: 1, type: 'post' }
    location.hash = '#/adventure/grid'
    return true
  })
  await sleep(800)
  await clearToasts(page)
  const out = await page.evaluate(() => {
    const ask = document.querySelector('[data-grid-landmark-ask-soil="1"]')
    return {
      ask: ask?.innerText || '',
      tributes: document.querySelectorAll('[data-grid-landmark-tribute]').length,
      askActions: [...document.querySelectorAll('[data-grid-landmark-ask-action]')].map((el) => el.getAttribute('data-grid-landmark-ask-action')),
      askAction: document.querySelector('[data-grid-landmark-ask-action="m_herb_common"]')?.innerText || '',
      overflowX: document.documentElement.scrollWidth > innerWidth + 1
    }
  })
  await page.screenshot({ path: join(OUT, `grid-post-ask-soil-${width}x${height}.png`) })
  let asked = null
  if (width === 390) {
    await page.locator('[data-grid-landmark-ask-action="m_beast_hide"]').click()
    await sleep(350)
    asked = { ...(await page.evaluate(() => {
      const adv = document.querySelector('#app')?.__vue_app__?.config?.globalProperties?.$pinia?._s?.get('adventure')
      const inv = document.querySelector('#app')?.__vue_app__?.config?.globalProperties?.$pinia?._s?.get('inventory')
      return {
        received: adv?.postTributes?.r_qingyun || '',
        count: inv?.materialCount?.('m_beast_hide') ?? null,
        pending: adv?.grid?.pendingLandmark ?? null
      }
    })) }
    // 同一地域再踩一处荒驿,验证只留「已问过」不再发放
    await page.evaluate(() => {
      const adv = document.querySelector('#app')?.__vue_app__?.config?.globalProperties?.$pinia?._s?.get('adventure')
      if (adv?.grid) adv.grid.pendingLandmark = { idx: 3, type: 'post' }
    })
    await sleep(500)
    await clearToasts(page)
    asked.again = await page.evaluate(() => ({
      action: !!document.querySelector('[data-grid-landmark-ask-action]'),
      asked: document.querySelector('[data-grid-landmark-asked="1"]')?.innerText || '',
      count: document.querySelector('#app')?.__vue_app__?.config?.globalProperties?.$pinia?._s?.get('inventory')?.materialCount?.('m_beast_hide') ?? null
    }))
    await page.screenshot({ path: join(OUT, 'grid-post-asked-390x844.png') })
  }
  await ctx.close()
  return { size: `${width}x${height}`, started, ...out, asked, errors }
}

/** 21/21 全录:注入全部主线地域已通关,检查徽记与进度 */
async function checkFullLandmark(browser) {
  const { ctx, page, errors } = await bootFresh(browser, 390, 844)
  const ids = await page.evaluate(() => {
    const adv = document.querySelector('#app')?.__vue_app__?.config?.globalProperties?.$pinia?._s?.get('adventure')
    if (!adv) return []
    const all = ['r_qingyun', 'r_snakemount', 'r_ashfield', 'r_moonlake', 'r_shadowvale', 'r_bloodcity', 'r_voidrift', 'r_dharma', 'r_xianmen', 'r_galaxy', 'r_daochasm', 'r_guixu', 'r_zhuixu', 'r_chaosheng', 'r_weiming', 'r_tiebei', 'r_xingpu', 'r_zhaoyin', 'r_mingjing', 'r_kongbai', 'r_dongtou']
    adv.cleared.push(...all)
    location.hash = '#/home?tab=codex'
    return all
  })
  await sleep(900)
  await page.locator('button.hub-tab').filter({ hasText: /^地脉/ }).first().click()
  await sleep(500)
  await clearToasts(page)
  await page.locator('[data-landmark-summary]').scrollIntoViewIfNeeded()
  await sleep(250)
  await clearToasts(page)
  const out = await page.evaluate(() => {
    const seal = document.querySelector('[data-landmark-complete="1"]')
    const summary = document.querySelector('[data-landmark-summary]')
    const bar = summary?.querySelector('[role="progressbar"]')
    const nav = document.querySelector('.bottom-nav')?.getBoundingClientRect()
    return {
      seal: seal?.innerText || '',
      title: document.querySelector('[data-landmark-title="1"]')?.innerText || '',
      summaryTail: summary?.innerText.slice(-100) || '',
      progress: bar?.getAttribute('aria-valuenow') || null,
      overflowX: document.documentElement.scrollWidth > innerWidth + 1,
      nav: nav ? { h: +nav.height.toFixed(1), bottom: +nav.bottom.toFixed(1) } : null
    }
  })
  await page.screenshot({ path: join(OUT, 'codex-landmark-full-390x844.png') })

  // 全录纪念卷:只在 21/21 出现;390 与 320 各验一次,长卷可滚到底
  const open = page.locator('[data-landmark-atlas-open]')
  let atlas = null
  if (await open.count()) {
    await open.click()
    await sleep(400)
    const readAtlas = () => page.evaluate(() => {
      const root = document.querySelector('[data-landmark-atlas="1"]')
      const scroller = root?.querySelector('[data-landmark-atlas-scroll="1"]')
      const box = root?.firstElementChild?.getBoundingClientRect()
      return {
        visible: Boolean(root),
        regions: document.querySelectorAll('[data-landmark-atlas-region]').length,
        keepers: document.querySelectorAll('[data-landmark-atlas-keeper]').length,
        tributes: document.querySelectorAll('[data-landmark-atlas-tribute]').length,
        lines: document.querySelectorAll('[data-landmark-atlas-line]').length,
        closeVisible: Boolean(document.querySelector('[data-landmark-atlas-close="1"]')),
        overflowX: document.documentElement.scrollWidth > innerWidth + 1,
        scroller: scroller ? { top: Math.round(scroller.scrollTop), h: scroller.clientHeight, total: scroller.scrollHeight } : null,
        box: box ? { x: +box.x.toFixed(1), y: +box.y.toFixed(1), w: +box.width.toFixed(1), h: +box.height.toFixed(1), right: +box.right.toFixed(1), bottom: +box.bottom.toFixed(1) } : null
      }
    })
    atlas = { '390x844': await readAtlas() }
    await page.screenshot({ path: join(OUT, 'codex-landmark-atlas-390x844.png') })

    await page.setViewportSize({ width: 320, height: 568 })
    await sleep(300)
    atlas['320x568'] = await readAtlas()
    await page.screenshot({ path: join(OUT, 'codex-landmark-atlas-320x568.png') })
    const bottom = await page.evaluate(() => {
      const scroller = document.querySelector('[data-landmark-atlas="1"] [data-landmark-atlas-scroll="1"]')
      if (!scroller) return null
      scroller.scrollTop = scroller.scrollHeight
      const last = document.querySelector('[data-landmark-atlas-region="r_dongtou"]')
      return {
        scrolled: Math.round(scroller.scrollTop),
        total: scroller.scrollHeight,
        lastRegionVisible: last ? last.getBoundingClientRect().bottom <= innerHeight + 1 : false
      }
    })
    atlas['320x568'].bottom = bottom
    await page.screenshot({ path: join(OUT, 'codex-landmark-atlas-bottom-320x568.png') })
  }
  await ctx.close()
  return { all: ids.length, ...out, atlas, errors }
}

/** 土贡入炉:器炉四矿+一土贡、丹炉灵草减一,320/390 各验一次 */
async function checkTributeFuel(browser, width, height) {
  const { ctx, page, errors } = await bootFresh(browser, width, height)
  const injected = await page.evaluate(() => {
    const pinia = document.querySelector('#app')?.__vue_app__?.config?.globalProperties?.$pinia
    const player = pinia?._s?.get('player')
    const dong = pinia?._s?.get('dongfu')
    const inv = pinia?._s?.get('inventory')
    const res = pinia?._s?.get('resources')
    if (!player || !dong || !inv || !res) return false
    player.major = 4
    dong.levels.alchemy = 4
    res.spiritStone = { m: 9, e: 9 }
    inv.addMaterial('m_ore_iron', 4)
    inv.addMaterial('m_beast_hide', 1)
    inv.addMaterial('m_herb_common', 1)
    location.hash = '#/dongfu'
    return true
  })
  await sleep(900)
  // 注入高境界会触发情境提示与称号 toast;它们不是本轮验收对象,隐藏以免遮挡炉台
  await page.addStyleTag({ content: '.toast-line{display:none!important}[data-block="hint-bar"]{display:none!important}' })
  const dismiss = async () => {
    const know = page.getByRole('button', { name: '知道了' })
    if (await know.count()) {
      await know.first().click()
      await sleep(300)
    }
    await clearToasts(page)
    await sleep(200)
  }
  await dismiss()
  const openTab = async (label) => {
    await page.locator('button.hub-tab').filter({ hasText: new RegExp(`^${label}`) }).first().click()
    await sleep(400)
  }
  await openTab('炼器炉')
  await clearToasts(page)
  await dismiss()
  const before = await page.evaluate(() => {
    const btn = document.querySelector('[data-forge-btn="m_ore_iron"]')
    return {
      bar: document.querySelector('[data-tribute-bar="forge"]')?.innerText || '',
      trigger: document.querySelector('[data-pick="forge_tribute"]')?.innerText || '',
      oreNeed: btn?.getAttribute('data-forge-ore-need') || '',
      btn: btn?.innerText || '',
      overflowX: document.documentElement.scrollWidth > innerWidth + 1
    }
  })
  await page.locator('[data-pick="forge_tribute"]').click()
  await sleep(300)
  await page.screenshot({ path: join(OUT, `dongfu-forge-tribute-pick-${width}x${height}.png`) })
  const sheet = await page.evaluate(() => ({
    title: document.querySelector('[data-pick-sheet="1"]')?.innerText.slice(0, 120) || '',
    options: [...document.querySelectorAll('[data-pick-option]')].map((b) => b.getAttribute('data-pick-option')),
    nativeSelect: document.querySelectorAll('select').length
  }))
  await page.locator('[data-pick-option="m_beast_hide"]').click()
  await sleep(300)
  await clearToasts(page)
  const picked = await page.evaluate(() => {
    const btn = document.querySelector('[data-forge-btn="m_ore_iron"]')
    return {
      trigger: document.querySelector('[data-pick="forge_tribute"]')?.innerText || '',
      oreNeed: btn?.getAttribute('data-forge-ore-need') || '',
      btn: btn?.innerText || '',
      tributeNote: document.querySelector('[data-forge-tribute="1"]')?.innerText || ''
    }
  })
  await page.screenshot({ path: join(OUT, `dongfu-forge-tribute-${width}x${height}.png`) })
  await page.locator('[data-forge-btn="m_ore_iron"]').click()
  await sleep(450)
  const afterForge = await page.evaluate(() => {
    const pinia = document.querySelector('#app')?.__vue_app__?.config?.globalProperties?.$pinia
    const inv = pinia?._s?.get('inventory')
    const adv = pinia?._s?.get('adventure')
    return {
      ore: inv?.materialCount?.('m_ore_iron') ?? null,
      tribute: inv?.materialCount?.('m_beast_hide') ?? null,
      used: adv?.tributeUses?.m_beast_hide ?? null,
      items: inv?.items?.length ?? null
    }
  })

  await openTab('炼丹炉')
  await clearToasts(page)
  await dismiss()
  const pillBefore = await page.evaluate(() => ({
    bar: document.querySelector('[data-tribute-bar="furnace"]')?.innerText || '',
    trigger: document.querySelector('[data-pick="pill_tribute"]')?.innerText || '',
    detail: document.querySelector('[data-block="recipe-detail"]')?.innerText.slice(0, 260) || ''
  }))
  await page.locator('[data-pick="pill_tribute"]').click()
  await sleep(300)
  await page.locator('[data-pick-option="m_herb_common"]').click()
  await sleep(300)
  await clearToasts(page)
  const pillAfter = await page.evaluate(() => ({
    trigger: document.querySelector('[data-pick="pill_tribute"]')?.innerText || '',
    active: document.querySelector('[data-tribute-active="pill"]')?.innerText || '',
    detail: document.querySelector('[data-block="recipe-detail"]')?.innerText.slice(0, 280) || '',
    overflowX: document.documentElement.scrollWidth > innerWidth + 1
  }))
  await page.screenshot({ path: join(OUT, `dongfu-pill-tribute-${width}x${height}.png`) })

  // 灵材谱土贡小志:顶部资格小计 + 每味产地/门类/余次;只读,不改炉台状态
  await page.evaluate(() => { location.hash = '#/home?tab=codex' })
  await sleep(800)
  await page.locator('button.hub-tab').filter({ hasText: /^灵材/ }).first().click()
  await sleep(450)
  await clearToasts(page)
  await page.locator('[data-material-fuel="m_herb_common"]').scrollIntoViewIfNeeded()
  await sleep(250)
  const chronicle = await page.evaluate(() => ({
    stats: document.querySelector('[data-material-fuel-stats]')?.innerText || '',
    scribeStats: document.querySelector('[data-material-scribe-stats]')?.innerText || '',
    herb: document.querySelector('[data-material-fuel="m_herb_common"]')?.innerText || '',
    hide: document.querySelector('[data-material-fuel="m_beast_hide"]')?.innerText || '',
    pageTrue: document.querySelector('[data-material-scribe="m_page_true"]')?.innerText || '',
    sign: document.querySelector('[data-material-sign="1"]')?.innerText || '',
    fuelRows: document.querySelectorAll('[data-material-fuel]').length,
    scribeRows: document.querySelectorAll('[data-material-scribe]').length,
    pageRows: document.querySelectorAll('[data-material-source]').length,
    overflowX: document.documentElement.scrollWidth > innerWidth + 1
  }))
  await page.screenshot({ path: join(OUT, `codex-tribute-chronicle-${width}x${height}.png`) })
  await page.locator('[data-material-scribe="m_page_true"]').scrollIntoViewIfNeeded()
  await sleep(250)
  await page.screenshot({ path: join(OUT, `codex-tribute-scribe-${width}x${height}.png`) })

  // 抄经代纸:注入一次真实参悟态 + 三阶各一味土贡,在抄经卡上点选并真扣
  const scribeSetup = await page.evaluate(() => {
    const pinia = document.querySelector('#app')?.__vue_app__?.config?.globalProperties?.$pinia
    const cult = pinia?._s?.get('cultivation')
    const inv = pinia?._s?.get('inventory')
    if (!cult || !inv) return false
    cult.studying = { gongfaId: 'gf_duanchao', startedAt: Date.now(), needSec: 600, cost: 5, toLevel: 2 }
    inv.addMaterial('m_page_old', 1)
    inv.addMaterial('m_page_true', 1)
    inv.addMaterial('m_page_immortal', 1)
    location.hash = '#/home?tab=cultivate'
    return true
  })
  await sleep(900)
  await page.addStyleTag({ content: '.toast-line{display:none!important}[data-block="hint-bar"]{display:none!important}' })
  await dismiss()
  const paperBefore = await page.evaluate(() => ({
    card: document.querySelector('[data-block="study"]')?.innerText.slice(0, 420) || '',
    open: [...document.querySelectorAll('[data-tribute-paper-open]')].map((b) => b.getAttribute('data-tribute-paper-rank')),
    pages: document.querySelectorAll('[data-tribute-paper-sheet="1"]').length,
    nativeSelect: document.querySelector('[data-block="study"]')?.querySelectorAll('select').length ?? -1,
    overflowX: document.documentElement.scrollWidth > innerWidth + 1
  }))
  await page.locator('[data-tribute-paper-rank="1"]').scrollIntoViewIfNeeded()
  await page.locator('[data-tribute-paper-rank="1"]').click()
  await sleep(300)
  await page.screenshot({ path: join(OUT, `cultivation-tribute-paper-pick-${width}x${height}.png`) })
  const paperSheet = await page.evaluate(() => ({
    title: document.querySelector('[data-tribute-paper-sheet="1"]')?.innerText.slice(0, 150) || '',
    options: [...document.querySelectorAll('[data-tribute-paper-option]')].map((b) => b.getAttribute('data-tribute-paper-id')),
    nativeSelect: document.querySelector('[data-tribute-paper-sheet="1"]')?.querySelectorAll('select').length ?? -1
  }))
  await page.locator('[data-tribute-paper-id="m_page_old"]').click()
  await sleep(500)
  const paperAfter = await page.evaluate(() => {
    const pinia = document.querySelector('#app')?.__vue_app__?.config?.globalProperties?.$pinia
    const inv = pinia?._s?.get('inventory')
    const adv = pinia?._s?.get('adventure')
    const res = pinia?._s?.get('resources')
    return {
      pageOld: inv?.materialCount?.('m_page_old') ?? null,
      pageTrue: inv?.materialCount?.('m_page_true') ?? null,
      used: adv?.tributeUses?.m_page_old ?? null,
      normalPage: res?.pageOf?.(1) ?? null,
      sheet: document.querySelectorAll('[data-tribute-paper-sheet="1"]').length,
      card: document.querySelector('[data-block="study"]')?.innerText.slice(0, 420) || ''
    }
  })
  await page.screenshot({ path: join(OUT, `cultivation-tribute-paper-${width}x${height}.png`) })

  await ctx.close()
  return {
    size: `${width}x${height}`, injected, before, sheet, picked, afterForge, pillBefore, pillAfter, chronicle,
    scribe: { setup: scribeSetup, before: paperBefore, sheet: paperSheet, after: paperAfter }, errors
  }
}

/** 落签器铭:本世问得东头土贡后,勾选落签只扣 1 晶并留器铭;320/390 各验一次 */
async function checkSignInscription(browser, width, height) {
  const { ctx, page, errors } = await bootFresh(browser, width, height)
  const seeded = await page.evaluate(() => {
    const pinia = document.querySelector('#app')?.__vue_app__?.config?.globalProperties?.$pinia
    const inv = pinia?._s?.get('inventory')
    const adv = pinia?._s?.get('adventure')
    const player = pinia?._s?.get('player')
    if (!inv || !adv || !player) return false
    player.major = 6
    const uid = 'qa-sign-inscription'
    inv.acquire({
      uid, templateId: 'weapon_t5', qualityRank: 5,
      attack: 100, defense: 100, maxHp: 1000, speed: 0, affixes: [], tier: 5,
      createdAt: Date.now()
    })
    inv.addMaterial('m_hunyuan_crystal', 1)
    adv.postTributes = { r_dongtou: 'm_hunyuan_crystal' }
    location.hash = '#/inventory'
    return { uid, crystal: inv.materialCount('m_hunyuan_crystal') }
  })
  await sleep(900)
  await page.addStyleTag({ content: '.toast-line{display:none!important}[data-block="hint-bar"]{display:none!important}' })
  await clearToasts(page)
  await page.getByRole('button', { name: '详', exact: true }).first().click()
  await sleep(450)
  await page.locator('[data-sign="1"]').scrollIntoViewIfNeeded()
  await sleep(250)
  const before = await page.evaluate(() => {
    const panel = document.querySelector('[data-sign="1"]')
    const pinia = document.querySelector('#app')?.__vue_app__?.config?.globalProperties?.$pinia
    const inv = pinia?._s?.get('inventory')
    return {
      panel: panel?.innerText.slice(0, 260) || '',
      checkbox: !!document.querySelector('[data-sign-inscribe]'),
      crystal: inv?.materialCount?.('m_hunyuan_crystal') ?? null,
      nativeSelect: panel?.querySelectorAll('select').length ?? -1,
      mark: document.querySelectorAll('[data-item-inscription-mark="1"]').length,
      overflowX: document.documentElement.scrollWidth > innerWidth + 1
    }
  })
  await page.screenshot({ path: join(OUT, `inventory-sign-inscription-${width}x${height}.png`) })

  await page.locator('[data-sign-input]').fill('归墟')
  await page.locator('[data-sign-apply]').click()
  await sleep(500)
  await clearToasts(page)
  const after = await page.evaluate((uid) => {
    const pinia = document.querySelector('#app')?.__vue_app__?.config?.globalProperties?.$pinia
    const inv = pinia?._s?.get('inventory')
    const item = inv?.items?.find?.((x) => x.uid === uid)
    const panel = document.querySelector('[data-sign="1"]')
    return {
      sign: item?.sign ?? null,
      crystal: inv?.materialCount?.('m_hunyuan_crystal') ?? null,
      inscription: document.querySelector('[data-sign-inscription]')?.innerText || '',
      inscriptionRegion: document.querySelector('[data-sign-inscription]')?.getAttribute('data-sign-inscription-region') || '',
      checkbox: !!document.querySelector('[data-sign-inscribe]'),
      panel: panel?.innerText.slice(0, 260) || '',
      nativeSelect: panel?.querySelectorAll('select').length ?? -1,
      mark: document.querySelectorAll('[data-item-inscription-mark="1"]').length,
      overflowX: document.documentElement.scrollWidth > innerWidth + 1
    }
  }, seeded?.uid)
  await page.screenshot({ path: join(OUT, `inventory-sign-inscription-done-${width}x${height}.png`) })
  if (await page.locator('[data-item-inscription-mark="1"]').count()) {
    await page.locator('[data-item-inscription-mark="1"]').scrollIntoViewIfNeeded()
    await sleep(250)
    await page.screenshot({ path: join(OUT, `inventory-sign-inscription-mark-${width}x${height}.png`) })
  }

  await ctx.close()
  return { size: `${width}x${height}`, seeded, before, after, errors }
}

function readMetrics(page) {
  return page.evaluate(() => {
    const q = (s) => document.querySelector(s)
    const rect = (el) => {
      if (!el) return null
      const r = el.getBoundingClientRect()
      return { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), right: +r.right.toFixed(1), bottom: +r.bottom.toFixed(1) }
    }
    const cards = [...document.querySelectorAll('[data-landmark-book]')]
    const maxRight = cards.length ? Math.max(...cards.map((c) => c.getBoundingClientRect().right)) : 0
    const tabsEl = q('.hub-tabs')
    const activeTab = q('button.hub-tab[aria-current="true"]')
    const nav = q('.bottom-nav')
    const topButtons = [...document.querySelectorAll('.tb-gear,.tb-mail')].map((el) => ({
      ...rect(el),
      after: getComputedStyle(el, '::after').top + '/' + getComputedStyle(el, '::after').right
    }))
    const offenders = [...document.querySelectorAll('body *')].filter((el) => {
      const r = el.getBoundingClientRect()
      return r.width > 0 && r.height > 0 && r.right > innerWidth + 1.5 && getComputedStyle(el).position !== 'fixed'
    }).slice(0, 8).map((el) => ({ tag: el.tagName, cls: String(el.className).slice(0, 60), right: +el.getBoundingClientRect().right.toFixed(1) }))
    const navBtns = [...document.querySelectorAll('.tab-btn')].map((el) => rect(el))
    return {
      viewport: { w: innerWidth, h: innerHeight, dpr: devicePixelRatio },
      physical: { w: Math.round(innerWidth * devicePixelRatio), h: Math.round(innerHeight * devicePixelRatio) },
      doc: { scrollW: document.documentElement.scrollWidth, scrollH: document.documentElement.scrollHeight },
      body: { scrollW: document.body.scrollWidth },
      shell: rect(q('.app-shell')),
      nav: rect(nav),
      navMinH: navBtns.length ? Math.min(...navBtns.map((b) => b.h)) : null,
      tabs: tabsEl ? { rect: rect(tabsEl), scrollW: tabsEl.scrollWidth, clientW: tabsEl.clientWidth } : null,
      activeTab: rect(activeTab),
      topButtons,
      landmark: {
        books: cards.length,
        lines: document.querySelectorAll('[data-landmark-line]').length,
        tributes: document.querySelectorAll('[data-landmark-tribute]').length,
        keepers: document.querySelectorAll('[data-landmark-keeper]').length,
        maxRight: +maxRight.toFixed(1),
        summary: q('[data-landmark-summary]')?.innerText.slice(0, 150) || '',
        progressPct: (() => {
          const bar = q('[data-landmark-summary] [role="progressbar"]')
          const fill = bar?.firstElementChild
          return bar && fill ? Math.round((fill.getBoundingClientRect().width / bar.getBoundingClientRect().width) * 100) : null
        })(),
        qingyunText: q('[data-landmark-book="r_qingyun"]')?.innerText.slice(0, 320) || '',
        keeperText: q('[data-landmark-book="r_qingyun"] [data-landmark-keeper]')?.innerText || '',
        lockedText: q('[data-landmark-book="r_snakemount"]')?.innerText.slice(0, 80) || ''
      },
      overflowX: document.documentElement.scrollWidth > innerWidth + 1 || document.body.scrollWidth > innerWidth + 1,
      offenders,
      navBottom: nav ? +nav.getBoundingClientRect().bottom.toFixed(1) : null,
      toast: !!q('.toast')
    }
  })
}

async function measureFrame(page) {
  return page.evaluate(() => new Promise((resolve) => {
    let longTasks = 0
    try {
      const po = new PerformanceObserver((list) => { longTasks += list.getEntries().length })
      po.observe({ entryTypes: ['longtask'] })
    } catch { /* 不支持 longtask 的浏览器:留 0,不伪造 */ }
    const gaps = []
    let last = performance.now()
    function tick(t) {
      gaps.push(t - last)
      last = t
      if (gaps.length < 120) requestAnimationFrame(tick)
      else {
        const sorted = [...gaps].sort((a, b) => a - b)
        resolve({
          frames: gaps.length,
          avgMs: +(gaps.reduce((n, v) => n + v, 0) / gaps.length).toFixed(2),
          p95Ms: +sorted[Math.floor(sorted.length * 0.95)].toFixed(2),
          maxMs: +Math.max(...gaps).toFixed(2),
          longTasks,
          domNodes: document.querySelectorAll('*').length,
          heapMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null
        })
      }
    }
    requestAnimationFrame(tick)
  }))
}

async function main() {
  mkdirSync(OUT, { recursive: true })
  const browser = await chromium.launch({ headless: true })

  // ── 五档 CSS 视口(同一上下文,避免重复走开场) ──
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true
  })
  const page = await ctx.newPage()
  await enter(page)
  const results = []
  for (const s of SIZES) {
    await page.setViewportSize({ width: s.width, height: s.height })
    await page.evaluate(() => { location.hash = '#/home?tab=codex' })
    await sleep(700)
    await page.locator('button.hub-tab').filter({ hasText: /^地脉/ }).first().click()
    await sleep(450)
    await clearToasts(page)
    const metrics = await readMetrics(page)
    await page.screenshot({ path: join(OUT, `codex-landmark-${s.name}.png`) })
    if (s.name === '390x844' || s.name === '768x1024') {
      const keeper = page.locator('[data-landmark-book="r_qingyun"] [data-landmark-keeper]')
      if (await keeper.count()) {
        await keeper.scrollIntoViewIfNeeded()
        await sleep(300)
        await clearToasts(page)
        await page.screenshot({ path: join(OUT, `codex-keeper-${s.name}.png`) })
      }
    }
    console.log('CHECK', s.name, JSON.stringify(metrics))
    results.push({ size: s.name, ...metrics })
  }

  // ── 帧率 / 长任务 / DOM 体量 ──
  await page.setViewportSize({ width: 390, height: 844 })
  await sleep(600)
  await page.locator('button.hub-tab').filter({ hasText: /^地脉/ }).first().click()
  await sleep(500)
  const perf = await measureFrame(page)
  console.log('PERF', JSON.stringify(perf))

  // ── 3 个带 DPR/UA 的设备档位(各自全新上下文) ──
  const devices = []
  for (const d of DEVICES) {
    const c = await browser.newContext(d.device)
    const p = await c.newPage()
    await enter(p)
    const metrics = await readMetrics(p)
    await p.screenshot({ path: join(OUT, `device-${d.name}.png`) })
    console.log('DEVICE', d.name, JSON.stringify(metrics))
    devices.push({ profile: d.name, ...metrics })
    await c.close()
  }

  // ── 荒驿问土 / 21/21 全录(独立上下文,各自新档) ──
  const continuation = { soil: [], full: null, fuel: [], inscription: [] }
  for (const [w, h] of [[320, 568], [390, 844]]) {
    const soil = await checkPostTribute(browser, w, h)
    console.log('SOIL', soil.size, JSON.stringify(soil))
    continuation.soil.push(soil)
  }
  continuation.full = await checkFullLandmark(browser)
  console.log('FULL', JSON.stringify(continuation.full))
  for (const [w, h] of [[320, 568], [390, 844]]) {
    const fuel = await checkTributeFuel(browser, w, h)
    console.log('FUEL', fuel.size, JSON.stringify(fuel))
    continuation.fuel.push(fuel)
  }
  for (const [w, h] of [[320, 568], [390, 844]]) {
    const inscription = await checkSignInscription(browser, w, h)
    console.log('INSCRIPTION', inscription.size, JSON.stringify(inscription))
    continuation.inscription.push(inscription)
  }

  writeFileSync(join(OUT, 'metrics.json'), JSON.stringify(results, null, 2))
  writeFileSync(join(OUT, 'devices.json'), JSON.stringify(devices, null, 2))
  writeFileSync(join(OUT, 'performance.json'), JSON.stringify(perf, null, 2))
  writeFileSync(join(OUT, 'continuation.json'), JSON.stringify(continuation, null, 2))
  await browser.close()
  console.log('OUT', OUT)
}

main().catch((e) => { console.error(e); process.exit(1) })
