import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildTodayList, todayAllClear, type TodayInput, type TodayItem } from './today'

/**
 * 主页「今日可做」的守门用例。
 *
 * 两件事必须一直成立:
 *   ① 清单只由 buildTodayList 一份口径产出,顺序 = 紧急度,不重复、不丢项;
 *   ② 每条都能落到**真实存在的**一级路由 / 二级页签 —— 漏一个就是点进去空页。
 */

/** 各一级路由真实开放的二级页签(与 router + 各 View 的 HubTab 表一致) */
const ALLOWED_TABS: Record<string, string[]> = {
  '/home': ['cultivate', 'character', 'daily', 'codex', 'rank', 'festival', 'season', 'activity', 'meta'],
  '/adventure': ['region', 'secret', 'idle', 'memory', 'tower', 'boss', 'theme', 'trial', 'celestial'],
  '/market': ['divine', 'treasure', 'inn', 'appraise', 'pawn', 'tianji', 'mystery', 'piggy'],
  '/sect': [],
  '/dongfu': []
}

const ALL_PENDING: TodayInput = {
  signinPending: true,
  festivalGift: true,
  questClaimable: 2,
  sectTaskClaimable: 1,
  seasonTaskClaimable: 3,
  btUnstable: true,
  btTrialReady: true,
  seasonBossLeft: 1,
  cropsReady: 2,
  quizPending: true,
  paperPending: true,
  memorialPending: true,
  divineFree: true,
  worldBossOnline: true
}

describe('今日可做:口径与排序', () => {
  it('全无事时清单为空(不硬凑条目)', () => {
    expect(buildTodayList({})).toEqual([])
  })

  it('每项都有真实落点:一级路由存在,二级页签在开放表内', () => {
    const list = buildTodayList(ALL_PENDING)
    expect(list.length).toBeGreaterThan(0)
    for (const it of list) {
      expect(ALLOWED_TABS[it.target.path], `${it.id} 指向了不存在的一级路由 ${it.target.path}`)
        .toBeDefined()
      if (it.target.tab) {
        expect(ALLOWED_TABS[it.target.path], `${it.id} 的二级页签 ${it.target.tab} 未开放`)
          .toContain(it.target.tab)
      }
    }
  })

  it('排序按紧急度:可领/有折损在前,纯入口在后', () => {
    const list = buildTodayList(ALL_PENDING)
    const order = list.map((it) => it.id)
    expect(order[0]).toBe('signin')
    expect(order.indexOf('btUnstable')).toBeLessThan(order.indexOf('seasonBoss'))
    expect(order.indexOf('seasonBoss')).toBeLessThan(order.indexOf('divine'))
    expect(order[order.length - 1]).toBe('worldBoss')
  })

  it('id 不重复:同时满足多项时也只出现一条', () => {
    const list = buildTodayList(ALL_PENDING)
    expect(new Set(list.map((it) => it.id)).size).toBe(list.length)
  })

  it('数量为 0 的计数项不出现(0 不是待办)', () => {
    const list = buildTodayList({ questClaimable: 0, sectTaskClaimable: 0, seasonTaskClaimable: 0, cropsReady: 0, seasonBossLeft: 0 })
    expect(list).toEqual([])
  })

  it('计数写进副标题,所见即所得', () => {
    const byId = new Map(buildTodayList({ questClaimable: 2, cropsReady: 3 }).map((it) => [it.id, it]))
    expect(byId.get('quest')?.detail).toBe('2 项已达成待领')
    expect(byId.get('crops')?.detail).toBe('3 块灵植成熟')
  })

  it('离线时不给世界 BOSS 入口(它只有在线可打)', () => {
    const list = buildTodayList({ ...ALL_PENDING, worldBossOnline: false })
    expect(list.some((it) => it.id === 'worldBoss')).toBe(false)
  })
})

describe('今日圆满:全清判定', () => {
  it('空清单算圆满(今天确实没有待办)', () => {
    expect(todayAllClear([])).toBe(true)
  })

  it('只剩纯入口也算圆满 —— 世界 BOSS 这类入口不是待办', () => {
    const list = buildTodayList({ worldBossOnline: true })
    expect(list.every((it) => it.tone === 'info')).toBe(true)
    expect(todayAllClear(list)).toBe(true)
  })

  it('有可领或有可做的条目即未圆满', () => {
    expect(todayAllClear(buildTodayList({ signinPending: true }))).toBe(false)
    expect(todayAllClear(buildTodayList({ quizPending: true }))).toBe(false)
    // 入口与待办混在一起时同样不算清
    expect(todayAllClear(buildTodayList({ worldBossOnline: true, cropsReady: 1 }))).toBe(false)
  })
})

describe('今日可做:接线守门', () => {
  const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')

  it('HomeView 真的挂载了 TodayPanel', () => {
    const src = read('src/views/HomeView.vue')
    expect(src).toContain("import TodayPanel from '@/components/TodayPanel.vue'")
    expect(src).toContain('<TodayPanel />')
  })

  it('界面的待办判定只走 buildTodayList,不另写一套', () => {
    const src = read('src/components/TodayPanel.vue')
    expect(src).toContain('buildTodayList({')
    // 组件只负责「取原始值 + 跳转」:条目拼装与排序都在 core 里,不许在界面再来一遍
    for (const forbidden of ['items.push(', '.sort(', 'priority:']) {
      expect(src.includes(forbidden), `TodayPanel 不应自己拼清单/排序:${forbidden}`).toBe(false)
    }
  })

  it('清单默认折叠:一屏最多只占抬头那一行', () => {
    const src = read('src/components/TodayPanel.vue')
    expect(src).toMatch(/const collapsed = ref\(true\)/)
    // 条目必须挂在 !collapsed 之下,否则「默认折叠」只是写在代码里、实际仍撑满整屏
    expect(src).toContain('v-if="!collapsed && todayItems.length > 0"')
    // 抬头本身是折叠开关,并给出几项待办
    expect(src).toContain('data-today-toggle')
    expect(src).toContain(':aria-expanded="!collapsed"')
    expect(src).toContain('项待办')
    // 折叠态是每次进主页都收着:不许写进任何持久化通道
    expect(src).not.toMatch(/localStorage|sessionStorage|persist|useStorage/)
  })

  it('每条 TodayItem 的 tone 都在三个语气内(模板着色有兜底)', () => {
    const list: TodayItem[] = buildTodayList(ALL_PENDING)
    for (const it of list) expect(['claim', 'do', 'info']).toContain(it.tone)
  })

  it('今日圆满的判定只走 todayAllClear,界面不自数 tone', () => {
    const src = read('src/components/TodayPanel.vue')
    expect(src).toContain('todayAllClear')
    expect(src).toContain('data-today-perfect')
    expect(src).toContain('daily.claimPerfectDay')
  })

  it('今日可做的配色与形制只走组件层,模板不写色值/渐变/三件套', () => {
    const src = read('src/components/TodayPanel.vue')
    // 色值只允许出现在 style.css 的令牌层:模板里写死色号等于把变暗一档的旧皮肤搬回来
    expect(src).not.toMatch(/#[0-9a-fA-F]{3,6}|rgb[a]?\(|linear-gradient|radial-gradient|box-shadow/)
    // 条目形制取自 .gx-item--row,而不是自己拼「圆角 + 描边 + 内距」
    expect(src).toContain('gx-item gx-item--row')
    expect(src).not.toMatch(/rounded-|border border-/)
    // 折叠态是纯即时切换:不写高度动画,也不留 scoped 样式块
    expect(src).not.toContain('<style')
  })
})
