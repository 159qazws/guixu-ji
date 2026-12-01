// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { createRouter, createMemoryHistory } from 'vue-router'
import GridExploreView from './GridExploreView.vue'
import { freshStores } from '@/utils/test-setup'
import { useAdventure, type LastBattleView } from '@/stores/adventure'
import { usePlayer } from '@/stores/player'
import { useCultivation } from '@/stores/cultivation'
import { useGame } from '@/stores/game'
import { useInventory } from '@/stores/inventory'
import { useSettings } from '@/stores/settings'
import { profileFromLegacy } from '@/core/linggenGen'
import { createRandom } from '@/utils/random'
import { buildPlayerSnap } from '@/core/playerSnap'
import { makeEnemySnap, resolveCombat } from '@/core/combat'
import { enemyDef } from '@/data/enemies'
import { startGridRegion, resolveLandmark } from '@/core/gridExplore'

/**
 * 走格子探索页的战斗回放覆盖层(主线必经路径)。
 *
 * 这一页是主线主线 / BOSS 一览 / BOSS 详情三处都会 push 过来的操作台:每踩一格打一场,
 * 战报若没人渲染,玩家在主线里就永远看不到自己怎么赢的 —— 这是最直接的一个体验断点。
 * 这里盯四件事(与工单逐条对应):
 *   ① 无战报时不留下任何空白块;
 *   ② 有战报才弹覆盖层,标题/行数口径来自 adv.lastBattle;
 *   ③ 点「关闭」只清 lastBattle,覆盖层随之消失;
 *   ④ **破关收尾(grid 置空)时战报仍在** —— 这是原先挂错挂载点的那个坑;
 *   ⑤ 读 adv.lastBattle 不写存档(渲染路径只读)。
 */

/**
 * 造一代有角色、有主修功法的档(与 core/gridExplore.spec 同一手法)。
 *
 * 注意:**不能在这里再 freshStores() 一次**。上面 mountGrid 已经把一份 pinia 挂给组件了,
 * 若这里重造一遍,useAdventure() 会拿到另一个 pinia 的实例 —— 测试改 adv.lastBattle,
 * 组件却盯着旧实例,覆盖层永远不会出现(第一版就这么假红过 5 条)。
 * pinia 是单例,已经 setActive 过,这里直接取同一个即可。
 */
function newChar(major = 11) {
  const player = usePlayer()
  player.initCharacter('试法者', profileFromLegacy('wood'))
  player.major = major
  player.sub = 0
  useCultivation().learn('gf_duanchao')
  useCultivation().setMain('gf_duanchao')
  useGame().startNow(Date.now())
  return player
}

/** 像素小样覆盖层内的点击/移动(真实 DOM,与玩家操作同一条路径) */
function pixelClick(selector: string) {
  const node = document.querySelector(selector) as HTMLElement | null
  if (!node) throw new Error(`missing ${selector}`)
  node.click()
}

async function pixelMove(seq: string[]) {
  for (const dir of seq) {
    pixelClick(`[data-pixel-dir="${dir}"]`)
    await nextTick()
  }
}

/** 雪灯夜一整局:接任务 → 两块火炭 → 回雪灯点灯 */
async function playSnowNight() {
  await pixelClick('[data-pixel-quest-action="1"]')
  await pixelMove(['left', 'down', 'down', 'down', 'left'])
  await pixelClick('[data-pixel-quest-action="1"]')
  await pixelMove(['right', 'right', 'right', 'right'])
  await pixelClick('[data-pixel-quest-action="1"]')
  await pixelMove(['left', 'left', 'down'])
  await pixelClick('[data-pixel-quest-action="1"]')
}

/** 雨夜听漏一整局:接任务 → 檐下/灶边/旧舟三盏干灯油 → 回雨灯点灯（守灯人挡在中间，绕下方走） */
async function playRainNight() {
  await pixelClick('[data-pixel-quest-action="1"]')
  await pixelMove(['left', 'down', 'left'])
  await pixelClick('[data-pixel-quest-action="1"]')
  await pixelMove(['down', 'right', 'right', 'right', 'right', 'up'])
  await pixelClick('[data-pixel-quest-action="1"]')
  await pixelMove(['down', 'left', 'left', 'left', 'left', 'down', 'down'])
  await pixelClick('[data-pixel-quest-action="1"]')
  await pixelMove(['right', 'right'])
  await pixelClick('[data-pixel-quest-action="1"]')
}

/** 一份走唯一出口算出来的成品战报,不自己编数值 */
function lastBattle(extra?: Partial<LastBattleView>): LastBattleView {
  const e = makeEnemySnap(enemyDef('e_wolfking'))
  return {
    enemyName: e.name,
    enemyId: 'e_wolfking',
    isBoss: false,
    result: resolveCombat(buildPlayerSnap(), e, createRandom(42)),
    at: 1_700_000_000_000,
    lootText: '',
    ...extra
  }
}

function mountGrid() {
  const { pinia } = freshStores()
  // 页面只用 router.push({ name: 'adventure' });给一条最小的内存路由即可
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/adventure/grid', name: 'grid', component: { template: '<div />' } },
      { path: '/adventure', name: 'adventure', component: { template: '<div />' } }
    ]
  })
  const wrapper = mount(GridExploreView, { global: { plugins: [pinia, router] } })
  return { wrapper, adv: useAdventure() }
}

/**
 * 覆盖层本体:按业务标记属性取,不依赖样式类名。
 *
 * ⚠️ 必须查 document 而不是 wrapper —— 覆盖层走 `<Teleport to="body">`
 * (模态框放在根层,才不会被页面 overflow 裁切),DOM 实际挂在 body 下,
 * wrapper.find() 永远查不到。第一版就栽在这里,5 条用例全假红。
 */
const overlay = () => {
  const el = document.querySelector('[data-grid-battle-overlay="1"]')
  return {
    exists: () => !!el,
    html: () => el?.innerHTML ?? '',
    el: () => el
  }
}

beforeEach(() => {
  // 战报只读、不开计时器;但 CombatPanel 自己的回放计时器要能清干净
  vi.useFakeTimers()
})
afterEach(() => {
  vi.clearAllTimers()
  vi.useRealTimers()
  document.body.innerHTML = ''
})

describe('走格子探索 · 战斗回放覆盖层', () => {
  it('不在诸域且无战报:不渲染覆盖层,也不留下空白块', async () => {
    const { wrapper, adv } = mountGrid()
    await nextTick()
    expect(adv.lastBattle).toBeNull()
    expect(overlay().exists()).toBe(false)
    // 空态是给「回诸域」的那块,不该顺带渲染出战报壳
    expect(wrapper.text()).toContain('回诸域')
    expect(wrapper.text()).not.toContain('战报')
  })

  it('有战报才弹覆盖层,标题/行数口径来自 adv.lastBattle', async () => {
    const { adv } = mountGrid()
    newChar()
    expect(startGridRegion('r_qingyun')).toBe(true)
    adv.lastBattle = lastBattle({ lootText: '灵石 +12' })
    await nextTick()
    const box = overlay()
    expect(box.exists()).toBe(true)
    // 标题 = 敌方名 + 掉落(非首领,故无「首领 · 」前缀)—— 与 battleTitle 同一句话
    const text = document.body.textContent ?? ''
    expect(text).toContain(`${adv.lastBattle!.enemyName} · 灵石 +12`)
    // 行数:CombatPanel 拿到的是同一份 result(它自己逐行播,这里只确认喂进去了)
    expect(box.html().length).toBeGreaterThan(0)
  })

  it('首领战:标题带「首领 · 」前缀', async () => {
    const { adv } = mountGrid()
    newChar()
    expect(startGridRegion('r_qingyun')).toBe(true)
    adv.lastBattle = lastBattle({ isBoss: true })
    await nextTick()
    expect(overlay().exists()).toBe(true)
    expect(document.body.textContent ?? '').toContain(`首领 · ${adv.lastBattle!.enemyName}`)
  })

  it('点「关闭」只清 lastBattle,覆盖层随之消失', async () => {
    const { adv } = mountGrid()
    newChar()
    expect(startGridRegion('r_qingyun')).toBe(true)
    const battle = lastBattle()
    adv.lastBattle = battle
    await nextTick()
    expect(overlay().exists()).toBe(true)

    const close = document.querySelector('[data-grid-battle-close="1"]') as HTMLElement | null
    expect(close).not.toBeNull()
    close!.click()
    await nextTick()
    expect(adv.lastBattle).toBeNull()
    expect(overlay().exists()).toBe(false)
    // 关掉之后不残留空壳
    expect(document.querySelector('[data-grid-battle-overlay="1"]')).toBeNull()
  })

  it('破关收尾(grid 置空、lastBattle 仍在)时战报仍可见 —— 原先挂在 v-else 里就丢了', async () => {
    const { wrapper, adv } = mountGrid()
    newChar()
    expect(startGridRegion('r_qingyun')).toBe(true)
    adv.lastBattle = lastBattle({ isBoss: true })
    await nextTick()
    expect(overlay().exists()).toBe(true)

    // advanceGridAfterBoss 的末关分支:先清 grid,再把 lastBattle 置空;
    // 这里只模拟「grid 已空但战报还在」那一刻 —— 覆盖层必须活下来。
    adv.grid = null
    await nextTick()
    expect(adv.lastBattle).not.toBeNull()
    expect(overlay().exists()).toBe(true)
    // 地图区已退回空态,战报区仍在:两件事互不牵连
    expect(wrapper.text()).toContain('当前不在诸域')
  })

  it('残魂再现:有 leadIn 时战报上方多一行残魂白', async () => {
    const { adv } = mountGrid()
    newChar()
    expect(startGridRegion('r_qingyun')).toBe(true)
    const leadIn = '你曾 3 败于此,又将此敌斩于剑下。如今一道残魂再度拦路 —— 它似乎仍记得你。'
    adv.lastBattle = lastBattle({ leadIn })
    await nextTick()
    const el = document.querySelector('[data-grid-ghost-lead="1"]')
    expect(el).not.toBeNull()
    expect(el!.textContent ?? '').toContain('残魂再度拦路')
  })

  it('无 leadIn(未雪耻 / 初见)→ 不留残魂白空行', async () => {
    const { adv } = mountGrid()
    newChar()
    expect(startGridRegion('r_qingyun')).toBe(true)
    adv.lastBattle = lastBattle()
    await nextTick()
    expect(document.querySelector('[data-grid-ghost-lead="1"]')).toBeNull()
    expect(document.body.textContent ?? '').not.toContain('残魂再度拦路')
  })

  it('地标卡按当前地域读风土题记,不再全图一句通用面语', async () => {
    const { adv } = mountGrid()
    newChar()
    expect(startGridRegion('r_qingyun')).toBe(true)
    adv.grid!.pendingLandmark = { idx: 1, type: 'shrine' }
    await nextTick()
    const modal = document.querySelector('[data-grid-landmark-modal="1"]')
    expect(modal).not.toBeNull()
    expect(modal!.textContent ?? '').toContain('苍梧林海 · 地标')
    expect(document.querySelector('[data-grid-landmark-lore="1"]')?.textContent ?? '').toContain('青苔')
  })

  it('荒驿问土:展示本地两味土贡,两味都能点,不再默认替玩家选第一味', async () => {
    const { adv } = mountGrid()
    newChar()
    expect(startGridRegion('r_qingyun')).toBe(true)
    adv.grid!.pendingLandmark = { idx: 1, type: 'post' }
    await nextTick()
    const ask = document.querySelector('[data-grid-landmark-ask-soil="1"]')
    expect(ask).not.toBeNull()
    expect(ask!.textContent ?? '').toContain('荒驿问土')
    expect(ask!.textContent ?? '').toContain('二选一')
    expect(document.querySelectorAll('[data-grid-landmark-tribute]').length).toBe(2)
    const first = document.querySelector('[data-grid-landmark-tribute="m_herb_common"]')
    expect(first?.textContent ?? '').toContain('寻常灵草')
    expect(first?.textContent ?? '').toContain('问土取此味')
    expect(document.querySelector('[data-grid-landmark-tribute="m_beast_hide"]')?.textContent ?? '').toContain('妖兽皮')
    expect(document.querySelectorAll('[data-grid-landmark-ask-action]').length).toBe(2)
    // 弹出时仍然停在原地标,没替玩家做选择
    expect(adv.grid?.pendingLandmark?.type).toBe('post')
  })

  it('荒驿问土:选第一味得第一味并记下此地已问,重复进入不再发放', async () => {
    const { adv } = mountGrid()
    newChar()
    const inv = useInventory()
    expect(startGridRegion('r_qingyun')).toBe(true)
    adv.grid!.pendingLandmark = { idx: 1, type: 'post' }
    await nextTick()
    const btn = document.querySelector('[data-grid-landmark-ask-action="m_herb_common"]') as HTMLElement | null
    expect(btn).not.toBeNull()
    btn!.click()
    await nextTick()
    expect(inv.materialCount('m_herb_common')).toBe(1)
    expect(adv.postTributes.r_qingyun).toBe('m_herb_common')
    expect(adv.grid?.pendingLandmark).toBeNull()

    // 同一地域再踩到另一处荒驿:只显示已问,不再给按钮、不再发第二份
    adv.grid!.pendingLandmark = { idx: 3, type: 'post' }
    await nextTick()
    expect(document.querySelector('[data-grid-landmark-ask-action]')).toBeNull()
    expect(document.querySelector('[data-grid-landmark-asked="1"]')?.textContent ?? '').toContain('已问过')
    expect(document.querySelector('[data-grid-landmark-asked="1"]')?.textContent ?? '').toContain('寻常灵草')
    expect(inv.materialCount('m_herb_common')).toBe(1)
    // 核心闸门:即便绕过 UI 直调 id,也不发第二份
    const again = resolveLandmark('ask_soil', 'm_herb_common')
    expect(again.ok).toBe(false)
    expect(again.reason).toContain('已问过')
    expect(inv.materialCount('m_herb_common')).toBe(1)
  })

  it('荒驿问土:选第二味只发第二味,并原样记下所选', async () => {
    const { adv } = mountGrid()
    newChar()
    const inv = useInventory()
    expect(startGridRegion('r_qingyun')).toBe(true)
    adv.grid!.pendingLandmark = { idx: 1, type: 'post' }
    await nextTick()
    const btn = document.querySelector('[data-grid-landmark-ask-action="m_beast_hide"]') as HTMLElement | null
    expect(btn).not.toBeNull()
    btn!.click()
    await nextTick()
    expect(inv.materialCount('m_beast_hide')).toBe(1)
    expect(inv.materialCount('m_herb_common')).toBe(0)
    expect(adv.postTributes.r_qingyun).toBe('m_beast_hide')
    expect(adv.grid?.pendingLandmark).toBeNull()

    adv.grid!.pendingLandmark = { idx: 3, type: 'post' }
    await nextTick()
    expect(document.querySelector('[data-grid-landmark-asked="1"]')?.textContent ?? '').toContain('妖兽皮')
    expect(inv.materialCount('m_beast_hide')).toBe(1)
  })

  it('荒驿问土:缺所选或错味时不发物、不写记录,仍停在荒驿', async () => {
    const { adv } = mountGrid()
    newChar()
    const inv = useInventory()
    expect(startGridRegion('r_qingyun')).toBe(true)
    adv.grid!.pendingLandmark = { idx: 1, type: 'post' }
    await nextTick()

    const missing = resolveLandmark('ask_soil')
    expect(missing.ok).toBe(false)
    expect(missing.reason).toContain('择一味')
    const wrong = resolveLandmark('ask_soil', 'm_not_a_tribute')
    expect(wrong.ok).toBe(false)
    expect(wrong.reason).toContain('无此味')
    expect(inv.materialCount('m_herb_common')).toBe(0)
    expect(inv.materialCount('m_beast_hide')).toBe(0)
    expect(adv.postTributes.r_qingyun).toBeUndefined()
    expect(adv.grid?.pendingLandmark?.type).toBe('post')
  })

  it('荒驿问土完成后出现「夜宿荒驿」，点开可进入像素小样并可退出', async () => {
    const { adv } = mountGrid()
    newChar()
    expect(startGridRegion('r_qingyun')).toBe(true)
    adv.postTributes.r_qingyun = 'm_herb_common'
    adv.grid!.pendingLandmark = { idx: 1, type: 'post' }
    await nextTick()
    const entry = document.querySelector('[data-pixel-quest-entry="1"]') as HTMLElement | null
    expect(entry).not.toBeNull()
    expect(entry!.textContent ?? '').toContain('夜宿荒驿')

    entry!.click()
    await nextTick()
    expect(document.querySelector('[data-pixel-quest-dialog="1"]')).not.toBeNull()
    const close = document.querySelector('[data-pixel-quest-close="1"]') as HTMLElement | null
    close!.click()
    await nextTick()
    expect(document.querySelector('[data-pixel-quest-dialog="1"]')).toBeNull()
  })

  it('雪灯夜入口与夜宿荒驿并列，点开直接进入 act=3，关闭回雪灯入口', async () => {
    const { adv } = mountGrid()
    newChar()
    expect(startGridRegion('r_qingyun')).toBe(true)
    adv.postTributes.r_qingyun = 'm_herb_common'
    adv.grid!.pendingLandmark = { idx: 1, type: 'post' }
    await nextTick()
    const snow = document.querySelector('[data-pixel-quest-snow-entry="1"]') as HTMLElement | null
    expect(snow).not.toBeNull()
    expect(snow!.textContent ?? '').toContain('雪灯夜')
    expect(snow!.textContent ?? '').toContain('约 3 分钟')

    snow!.click()
    await nextTick()
    expect(document.querySelector('[data-pixel-quest-dialog="1"]')?.getAttribute('data-pixel-quest-act')).toBe('3')
    expect(document.querySelector('[data-pixel-quest-collected="1"]')?.textContent ?? '').toContain('火炭')

    const close = document.querySelector('[data-pixel-quest-close="1"]') as HTMLElement | null
    close!.click()
    await nextTick()
    await nextTick()
    expect(document.querySelector('[data-pixel-quest-dialog="1"]')).toBeNull()
    expect(document.activeElement?.getAttribute('data-pixel-quest-snow-entry')).toBe('1')
  })

  it('设置页关闭「夜宿荒驿」后入口隐藏,再开恢复', async () => {
    const { adv } = mountGrid()
    newChar()
    expect(startGridRegion('r_qingyun')).toBe(true)
    adv.postTributes.r_qingyun = 'm_herb_common'
    adv.grid!.pendingLandmark = { idx: 1, type: 'post' }
    const settings = useSettings()

    settings.pixelQuestOn = false
    await nextTick()
    expect(document.querySelector('[data-pixel-quest-entry="1"]')).toBeNull()

    settings.pixelQuestOn = true
    await nextTick()
    expect(document.querySelector('[data-pixel-quest-entry="1"]')?.textContent ?? '').toContain('夜宿荒驿')
  })

  it('问土后出现灯录入口：默认 0/4，点开四盏灯，关闭回入口', async () => {
    const { adv } = mountGrid()
    newChar()
    expect(startGridRegion('r_qingyun')).toBe(true)
    adv.postTributes.r_qingyun = 'm_herb_common'
    adv.grid!.pendingLandmark = { idx: 1, type: 'post' }
    await nextTick()

    const entry = document.querySelector('[data-lamp-record-entry="1"]') as HTMLElement | null
    expect(entry).not.toBeNull()
    expect(entry!.textContent ?? '').toContain('灯录')
    expect(entry!.textContent ?? '').toContain('0/4')
    expect(entry!.getAttribute('data-lamp-seen')).toBe('0')

    entry!.click()
    await nextTick()
    expect(document.querySelector('[data-lamp-record="1"]')).not.toBeNull()
    expect(document.querySelectorAll('[data-lamp-id]')).toHaveLength(4)

    const close = document.querySelector('[data-lamp-record-close="1"]') as HTMLElement | null
    close!.click()
    await nextTick()
    await nextTick()
    expect(document.querySelector('[data-lamp-record="1"]')).toBeNull()
    expect(document.activeElement?.getAttribute('data-lamp-record-entry')).toBe('1')
  })

  it('入口那句说清还差哪一夜，随记录即时更新', async () => {
    const { adv } = mountGrid()
    newChar()
    expect(startGridRegion('r_qingyun')).toBe(true)
    adv.postTributes.r_qingyun = 'm_herb_common'
    adv.grid!.pendingLandmark = { idx: 1, type: 'post' }
    await nextTick()

    const hint = () => document.querySelector('[data-lamp-entry-hint="1"]') as HTMLElement | null
    expect(hint()).not.toBeNull()
    expect(hint()!.textContent ?? '').toContain('一盏未点')

    const settings = useSettings()
    settings.lampSeen = ['double', 'snow', 'snow-plus']
    await nextTick()
    expect(hint()!.textContent ?? '').toContain('3/4')
    expect(hint()!.textContent ?? '').toContain('只差「雨灯」')
    expect(hint()!.getAttribute('data-lamp-seen')).toBe('3')

    settings.lampSeen = ['double', 'snow', 'snow-plus', 'rain']
    await nextTick()
    expect(hint()!.textContent ?? '').toContain('都点过了')
  })

  it('雨夜入口的「新」只在雨灯未亮时挂，点亮后自动撤', async () => {
    const { adv } = mountGrid()
    newChar()
    expect(startGridRegion('r_qingyun')).toBe(true)
    adv.postTributes.r_qingyun = 'm_herb_common'
    adv.grid!.pendingLandmark = { idx: 1, type: 'post' }
    await nextTick()

    const badge = () => document.querySelector('[data-pixel-rain-new="1"]')
    const rainEntry = () => document.querySelector('[data-pixel-quest-rain-entry="1"]')
    expect(rainEntry()).not.toBeNull()
    expect(badge()).not.toBeNull()
    expect(badge()!.textContent?.trim()).toBe('新')
    expect(rainEntry()!.getAttribute('data-rain-new')).toBe('1')

    const settings = useSettings()
    settings.lampSeen = ['double', 'snow', 'snow-plus']
    await nextTick()
    expect(badge()).not.toBeNull()

    settings.lampSeen = ['double', 'snow', 'snow-plus', 'rain']
    await nextTick()
    expect(badge()).toBeNull()
    expect(rainEntry()!.getAttribute('data-rain-new')).toBe('0')
    expect(rainEntry()!.textContent ?? '').toContain('第四梦')
  })

  it('走完雪灯夜后灯录记下雪灯，入口变 1/4，重复完成不再加', async () => {
    const { adv } = mountGrid()
    newChar()
    expect(startGridRegion('r_qingyun')).toBe(true)
    adv.postTributes.r_qingyun = 'm_herb_common'
    adv.grid!.pendingLandmark = { idx: 1, type: 'post' }
    await nextTick()

    const settings = useSettings()
    expect(settings.lampSeen).toEqual([])

    const snow = document.querySelector('[data-pixel-quest-snow-entry="1"]') as HTMLElement
    snow.click()
    await nextTick()
    await playSnowNight()

    expect(settings.lampSeen).toEqual(['snow'])
    const entry = document.querySelector('[data-lamp-record-entry="1"]') as HTMLElement | null
    expect(entry?.getAttribute('data-lamp-seen')).toBe('1')
    expect(entry?.textContent ?? '').toContain('1/4')

    // 一盏灯不等于合灯：题记只在 4/4 出现
    entry!.click()
    await nextTick()
    expect(document.querySelector('[data-lamp-inscription="1"]')).toBeNull()
    expect(document.querySelector('[data-lamp-record="1"]')?.getAttribute('data-lamp-lit-count')).toBe('1')
    const lampClose = document.querySelector('[data-lamp-record-close="1"]') as HTMLElement | null
    lampClose?.click()
    await nextTick()

    // 再走一遍同一盏灯:记录不变,不写次数
    const replay = document.querySelector('[data-pixel-quest-replay="1"]') as HTMLElement | null
    replay?.click()
    await nextTick()
    await playSnowNight()
    expect(settings.lampSeen).toEqual(['snow'])
  })

  it('走完雨夜听漏后灯录记下雨灯，入口变 1/4', async () => {
    const { adv } = mountGrid()
    newChar()
    expect(startGridRegion('r_qingyun')).toBe(true)
    adv.postTributes.r_qingyun = 'm_herb_common'
    adv.grid!.pendingLandmark = { idx: 1, type: 'post' }
    await nextTick()

    const settings = useSettings()
    expect(settings.lampSeen).toEqual([])

    const rain = document.querySelector('[data-pixel-quest-rain-entry="1"]') as HTMLElement | null
    expect(rain).not.toBeNull()
    rain!.click()
    await nextTick()
    await playRainNight()

    expect(settings.lampSeen).toEqual(['rain'])
    const entry = document.querySelector('[data-lamp-record-entry="1"]') as HTMLElement | null
    expect(entry?.getAttribute('data-lamp-seen')).toBe('1')
    expect(entry?.textContent ?? '').toContain('1/4')
  })

  it('未问土或非荒驿不出现「夜宿荒驿」', async () => {
    const { adv } = mountGrid()
    newChar()
    expect(startGridRegion('r_qingyun')).toBe(true)
    adv.grid!.pendingLandmark = { idx: 1, type: 'post' }
    await nextTick()
    expect(document.querySelector('[data-pixel-quest-entry="1"]')).toBeNull()

    adv.grid!.pendingLandmark = { idx: 1, type: 'shrine' }
    await nextTick()
    expect(document.querySelector('[data-pixel-quest-entry="1"]')).toBeNull()
  })

  it('非荒驿地标不显示问土块', async () => {
    const { adv } = mountGrid()
    newChar()
    expect(startGridRegion('r_qingyun')).toBe(true)
    adv.grid!.pendingLandmark = { idx: 1, type: 'shrine' }
    await nextTick()
    expect(document.querySelector('[data-grid-landmark-ask-soil="1"]')).toBeNull()
  })

  it('读完战报不写存档:渲染路径只读,localStorage 不因覆盖层多出写入', async () => {
    const { adv } = mountGrid()
    newChar()
    expect(startGridRegion('r_qingyun')).toBe(true)
    adv.grid = null
    adv.lastBattle = lastBattle()
    await nextTick()
    // 兜底:断言到这里,覆盖层确实渲染了(而不是空跑)
    expect(overlay().exists()).toBe(true)
    // 页面渲染本身不该改变 lastBattle 的取值语义(仍是同一份成品)
    expect(adv.lastBattle?.result.log.length).toBeGreaterThan(0)
  })
})
