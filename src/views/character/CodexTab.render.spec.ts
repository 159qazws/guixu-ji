// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { createRouter, createMemoryHistory } from 'vue-router'
import CodexTab from './CodexTab.vue'
import { freshStores } from '@/utils/test-setup'
import { useAdventure } from '@/stores/adventure'
import { useInventory } from '@/stores/inventory'
import { ENEMIES } from '@/data/enemies'
import { PETS } from '@/data/pets'
import { REGIONS } from '@/data/regions'

/**
 * 敌人册「何处遇」的渲染级守卫。
 *
 * 数据层已经算好了来路(codex.spec),但这一页是玩家唯一能看到它的地方 ——
 * 上一轮就吃过「数据有、界面没渲染」的亏(宿敌残魂的 leadIn)。
 * 这里只盯三件读代码看不出来的事:
 *   ① 每个敌人行都带 data-enemy-habitat(不是只有数据字段);
 *   ② 未照面的敌人照样写来路(剪影 + 去处),寻敌比认名更急;
 *   ③ 灰野狼真的指向苍梧林海,而不是一句空文案。
 */

async function mountEnemyTab() {
  const { pinia } = freshStores()
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', component: { template: '<div />' } }]
  })
  await router.push('/')
  await router.isReady()
  const w = mount(CodexTab, { global: { plugins: [pinia, router] } })
  const enemyTab = w.findAll('button.hub-tab').find((b) => b.text().startsWith('敌人'))
  expect(enemyTab, '图鉴里找不到「敌人」页签').toBeTruthy()
  await enemyTab!.trigger('click')
  await nextTick()
  return w
}

describe('CodexTab 敌人「何处遇」渲染', () => {
  it('每个敌人行都渲染了何处遇', async () => {
    const w = await mountEnemyTab()
    expect(w.findAll('[data-enemy]').length).toBe(ENEMIES.length)
    expect(w.findAll('[data-enemy-habitat]').length).toBe(ENEMIES.length)
  })

  it('未照面的敌人也写来路:灰野狼指向苍梧林海', async () => {
    const w = await mountEnemyTab()
    const row = w.find('[data-enemy-habitat="e_wildwolf"]')
    expect(row.exists()).toBe(true)
    expect(row.text()).toContain('何处')
    expect(row.text()).toContain('苍梧林海')
    // 未照面只给剪影 —— 但来路不藏
    expect(w.find('[data-enemy="e_wildwolf"]').text()).toContain('？？？')
  })
})

/** 灵兽册:来路与「未收只给剪影」同屏,单独挂一次 */
async function mountPetTab() {
  const { pinia } = freshStores()
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', component: { template: '<div />' } }]
  })
  await router.push('/')
  await router.isReady()
  const w = mount(CodexTab, { global: { plugins: [pinia, router] } })
  const petTab = w.findAll('button.hub-tab').find((b) => b.text().startsWith('灵兽'))
  expect(petTab, '图鉴里找不到「灵兽」页签').toBeTruthy()
  await petTab!.trigger('click')
  await nextTick()
  return w
}

describe('CodexTab 灵兽「来路」渲染', () => {
  it('每只灵兽都渲染来路,未收得只列路数、不提前说破兽名', async () => {
    const w = await mountPetTab()
    expect(w.findAll('[data-pet-source]').length).toBe(PETS.length)
    const row = w.find('[data-pet-source="pet_qingniao"]')
    expect(row.exists()).toBe(true)
    expect(row.text()).toContain('可能来路')
    expect(row.text()).toContain('蛋中孵化')
    // 详情里带「青鸾」二字,未收得时不该出现
    expect(row.text()).not.toContain('青鸾')
  })
})

/**
 * 本册筛选(按名检索 + 只看未集)。
 *
 * 只改呈现:默认不筛时条数必须还是整册;按真名可定位未收集项,但行内仍只给剪影。
 */
describe('CodexTab 本册筛选', () => {
  it('按名检索只留匹配项,未收集行仍只显示剪影', async () => {
    const w = await mountPetTab()
    await w.find('[data-codex-filter] input').setValue('青鸾')
    await nextTick()
    const rows = w.findAll('[data-pet]')
    expect(rows.length).toBe(1)
    expect(rows[0].attributes('data-pet')).toBe('pet_qingniao')
    expect(rows[0].text()).toContain('？？？')
  })

  it('无匹配时给出空态,清空检索恢复全册', async () => {
    const w = await mountPetTab()
    const input = w.find('[data-codex-filter] input')
    await input.setValue('没有这只')
    await nextTick()
    expect(w.findAll('[data-pet]').length).toBe(0)
    expect(w.text()).toContain('没有匹配的条目')
    await input.setValue('')
    await nextTick()
    expect(w.findAll('[data-pet]').length).toBe(PETS.length)
  })

  it('只看未集可与检索叠加,不改动册内总数', async () => {
    const w = await mountPetTab()
    expect(w.findAll('[data-pet]').length).toBe(PETS.length)
    await w.find('[data-codex-filter] button').trigger('click')
    await nextTick()
    expect(w.findAll('[data-pet]').length).toBeLessThanOrEqual(PETS.length)
    await w.find('[data-codex-filter] input').setValue('青鸾')
    await nextTick()
    expect(w.findAll('[data-pet]').length).toBe(1)
  })
})

/** 地脉册:21 格,通关才展开六条题记;未通关只给地名和六格剪影。 */
async function mountLandmarkTab(cleared: string[]) {
  const { pinia } = freshStores()
  const adv = useAdventure()
  adv.cleared.push(...cleared)
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', component: { template: '<div />' } }]
  })
  await router.push('/')
  await router.isReady()
  const w = mount(CodexTab, { global: { plugins: [pinia, router] } })
  const tab = w.findAll('button.hub-tab').find((b) => b.text().startsWith('地脉'))
  expect(tab, '图鉴里找不到「地脉」页签').toBeTruthy()
  await tab!.trigger('click')
  await nextTick()
  return w
}

describe('CodexTab 灵材土贡产地', () => {
  it('灵材谱反向标出「土贡产地」,与地脉册同一份数据', async () => {
    const { pinia } = freshStores()
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/', component: { template: '<div />' } }]
    })
    await router.push('/')
    await router.isReady()
    const w = mount(CodexTab, { global: { plugins: [pinia, router] } })
    const tab = w.findAll('button.hub-tab').find((b) => b.text().startsWith('灵材'))
    expect(tab, '图鉴里找不到「灵材」页签').toBeTruthy()
    await tab!.trigger('click')
    await nextTick()
    const source = w.find('[data-material-source="m_herb_common"]')
    expect(source.exists()).toBe(true)
    expect(source.text()).toContain('土贡产地')
    expect(source.text()).toContain('苍梧林海')
  })
})

describe('CodexTab 地脉册渲染', () => {
  it('21 个主线地域全部成格,未通关只显示六格「未录」', async () => {
    const w = await mountLandmarkTab([])
    expect(w.findAll('[data-landmark-book]').length).toBe(21)
    const row = w.find('[data-landmark-book="r_snakemount"]')
    expect(row.text()).toContain('盘蛇古径')
    expect(row.findAll('[data-landmark-line]').length).toBe(6)
    expect(row.findAll('[data-landmark-line]').every((n) => n.text() === '未录')).toBe(true)
    // 未通关不提前展示专属题记
    expect(row.text()).not.toContain('石蛇')
  })

  it('通关苍梧林海后展开六条,山神庙题记与弹窗同源', async () => {
    const w = await mountLandmarkTab(['r_qingyun'])
    const row = w.find('[data-landmark-book="r_qingyun"]')
    expect(row.text()).toContain('6/6 已录')
    expect(row.findAll('[data-landmark-line]').length).toBe(6)
    const shrine = row.find('[data-landmark-line="shrine"]')
    expect(shrine.text()).toContain('山神庙')
    expect(shrine.text()).toContain('青苔')
  })

  it('土贡随通关入册:未通关不展示,通关后两味既有灵材与进度同屏', async () => {
    const locked = await mountLandmarkTab([])
    expect(locked.find('[data-landmark-book="r_qingyun"] [data-landmark-tributes]').exists()).toBe(false)
    expect(locked.find('[data-landmark-summary]').text()).toContain('土贡 0 / 42')
    expect(locked.find('[data-landmark-summary]').text()).toContain('下一处未至：苍梧林海')

    const w = await mountLandmarkTab(['r_qingyun'])
    const row = w.find('[data-landmark-book="r_qingyun"]')
    expect(row.find('[data-landmark-tributes]').exists()).toBe(true)
    expect(row.findAll('[data-landmark-tribute]').length).toBe(2)
    expect(row.find('[data-landmark-tribute="m_herb_common"]').text()).toContain('寻常灵草')
    expect(row.find('[data-landmark-tribute="m_herb_common"]').text()).toContain('炼丹')
    expect(w.find('[data-landmark-summary]').text()).toContain('土贡 2 / 42')
    expect(w.find('[data-landmark-summary]').text()).toContain('下一处未至：盘蛇古径')
  })

  it('地脉人物随通关入册:未通关不出现,通关后姓名、身份与列传同屏', async () => {
    const locked = await mountLandmarkTab([])
    expect(locked.find('[data-landmark-book="r_qingyun"] [data-landmark-keeper]').exists()).toBe(false)

    const w = await mountLandmarkTab(['r_qingyun'])
    const row = w.find('[data-landmark-book="r_qingyun"]')
    const keeper = row.find('[data-landmark-keeper]')
    expect(keeper.exists()).toBe(true)
    expect(keeper.text()).toContain('地脉人物')
    expect(keeper.text()).toContain('陆青梧')
    expect(keeper.text()).toContain('守雾人')
    expect(keeper.text()).toContain('好让字认得回家的路')
    expect(w.find('[data-landmark-book="r_snakemount"] [data-landmark-keeper]').exists()).toBe(false)
  })

  it('21 处全录才出现「地脉全录」纪念标记,未全录不提前显示', async () => {
    const partial = await mountLandmarkTab(['r_qingyun', 'r_guixu'])
    expect(partial.find('[data-landmark-complete]').exists()).toBe(false)
    expect(partial.find('[data-landmark-title]').exists()).toBe(false)
    expect(partial.find('[data-landmark-summary]').text()).not.toContain('地脉全录')

    const all = REGIONS.filter((r) => !r.side && r.chapter > 0).map((r) => r.id)
    const w = await mountLandmarkTab(all)
    const seal = w.find('[data-landmark-complete]')
    expect(seal.exists()).toBe(true)
    expect(seal.text()).toContain('地脉全录')
    const titleHint = w.find('[data-landmark-title]')
    expect(titleHint.exists()).toBe(true)
    expect(titleHint.text()).toContain('称号「地脉全录」')
    expect(titleHint.text()).toContain('不增属性')
    expect(w.find('[data-landmark-summary]').text()).toContain('二十一处地脉已全录')
    expect(w.find('[data-landmark-summary] [role="progressbar"]').attributes('aria-valuenow')).toBe('100')
  })

  it('全录后可展卷,纪念页同屏 21 处/21 守人/42 土贡/126 题记;收卷即关', async () => {
    const partial = await mountLandmarkTab(['r_qingyun', 'r_guixu'])
    expect(partial.find('[data-landmark-atlas-open]').exists()).toBe(false)

    const all = REGIONS.filter((r) => !r.side && r.chapter > 0).map((r) => r.id)
    const w = await mountLandmarkTab(all)
    const open = w.find('[data-landmark-atlas-open]')
    expect(open.exists()).toBe(true)
    expect(open.text()).toContain('展卷')

    await open.trigger('click')
    await nextTick()
    const atlas = w.find('[data-landmark-atlas]')
    expect(atlas.exists()).toBe(true)
    expect(atlas.findAll('[data-landmark-atlas-region]').length).toBe(21)
    expect(atlas.findAll('[data-landmark-atlas-keeper]').length).toBe(21)
    expect(atlas.findAll('[data-landmark-atlas-tribute]').length).toBe(42)
    expect(atlas.findAll('[data-landmark-atlas-line]').length).toBe(126)

    await w.find('[data-landmark-atlas-close]').trigger('click')
    await nextTick()
    expect(w.find('[data-landmark-atlas]').exists()).toBe(false)
  })
})

describe('CodexTab 灵材谱「土贡入炉」', () => {
  async function mountMaterialTab() {
    const { pinia } = freshStores()
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/', component: { template: '<div />' } }]
    })
    await router.push('/')
    await router.isReady()
    const w = mount(CodexTab, { global: { plugins: [pinia, router] } })
    const tab = w.findAll('button.hub-tab').find((b) => b.text().startsWith('灵材'))
    expect(tab, '图鉴里找不到「灵材」页签').toBeTruthy()
    await tab!.trigger('click')
    await nextTick()
    return w
  }

  it('炼丹/炼器门土贡显示已用/上限与小志,抄经土贡不列入炉', async () => {
    const w = await mountMaterialTab()
    const stats = w.find('[data-material-fuel-stats]')
    expect(stats.exists()).toBe(true)
    expect(stats.text()).toContain('可入炉资格 32 次')
    expect(stats.text()).toContain('已用 0 次')
    expect(stats.text()).toContain('余 32 次')

    const herb = w.find('[data-material-fuel="m_herb_common"]')
    expect(herb.exists()).toBe(true)
    expect(herb.text()).toContain('土贡入炉小志 · 炼丹门')
    expect(herb.text()).toContain('已用 0/1')
    expect(herb.text()).toContain('余 1')
    expect(herb.text()).toContain('土贡产地 · 苍梧林海')
    expect(herb.text()).toContain('代 1 株通用灵草')
    expect(herb.text()).toContain('每炉耗 1 件，转世重记')
    expect(herb.attributes('data-material-fuel-left')).toBe('1')

    const hide = w.find('[data-material-fuel="m_beast_hide"]')
    expect(hide.exists()).toBe(true)
    expect(hide.text()).toContain('炼器门')
    expect(hide.text()).toContain('代 1 枚矿石')

    expect(w.find('[data-material-fuel="m_page_true"]').exists()).toBe(false)
  })

  it('入炉一次后,小志与顶部小计即时写成 1/1、余 0、已用尽', async () => {
    const w = await mountMaterialTab()
    const adv = useAdventure()
    const inv = useInventory()
    inv.addMaterial('m_herb_common', 1)
    adv.noteTributeUse('m_herb_common')
    await nextTick()
    const row = w.find('[data-material-fuel="m_herb_common"]')
    expect(row.text()).toContain('已用 1/1')
    expect(row.text()).toContain('已用尽')
    expect(row.attributes('data-material-fuel-left')).toBe('0')
    const stats = w.find('[data-material-fuel-stats]')
    expect(stats.text()).toContain('已用 1 次')
    expect(stats.text()).toContain('余 31 次')
  })

  it('抄经土贡显示代纸小志与 9 次总账,签名土贡只保留原用说明', async () => {
    const w = await mountMaterialTab()
    const scribe = w.find('[data-material-scribe-stats]')
    expect(scribe.exists()).toBe(true)
    expect(scribe.text()).toContain('土贡代纸小志 · 可代纸资格 9 次')
    expect(scribe.text()).toContain('已用 0 次')
    expect(scribe.text()).toContain('余 9 次')

    const row = w.find('[data-material-scribe="m_page_true"]')
    expect(row.exists()).toBe(true)
    expect(row.text()).toContain('土贡代纸小志 · 抄经门')
    expect(row.text()).toContain('已用 0/3')
    expect(row.text()).toContain('余 3')
    expect(row.text()).toContain('土贡产地 · ')
    expect(row.text()).toContain('代 1 张真解残章')
    expect(row.text()).toContain('每抄 1 张耗 1 件，转世重记')
    expect(row.attributes('data-material-scribe-left')).toBe('3')
    expect(w.find('[data-material-fuel="m_page_true"]').exists()).toBe(false)

    const sign = w.find('[data-material-sign="1"]')
    expect(sign.exists()).toBe(true)
    expect(sign.text()).toContain('混元天晶本身就是落签料')
    expect(sign.text()).toContain('不另开代朱')
    expect(w.find('[data-material-scribe="m_hunyuan_crystal"]').exists()).toBe(false)
  })
})

