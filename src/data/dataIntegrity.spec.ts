import { describe, expect, it } from 'vitest'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

/** 仓库根:审计要直接读源码,判定「谁写了/谁读了」 */
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
import { BUFFS, buffDef } from '@/data/buffs'
import { PILLS } from '@/data/pills'
import { EVENTS } from '@/data/events'
import { ENEMIES } from '@/data/enemies'
import { REGIONS } from '@/data/regions'
import { GONGFA, GONGFA_BRANCHES } from '@/data/gongfa'
import { TALENTS } from '@/data/talents'
import { PETS } from '@/data/pets'
import { TITLES } from '@/data/titles'
import { AFFIXES } from '@/data/affixes'
import { VEINS, VEIN_PATTERNS } from '@/data/veins'
import { MATERIALS } from '@/data/materials'
import { BOSS_TYPES } from '@/data/bossTypes'
import { BOSSES } from '@/data/tables/bosses'
import { DAILY_QUESTS } from '@/data/questDaily'
import { ACTIVITY_SLOTS } from '@/data/activityPool'
import type { StatKey } from '@/types'

// 数据自洽红线(承原作 dataIntegrity):跨表引用必须真实存在,
// 任何一处拼错 id 都会让玩家在某个节点撞上「undefined」。

/**
 * 全部属性键 —— **从 types/index.ts 的 StatKey 联合类型解析出来**,
 * 不再手抄一份。手抄有两个毛病:
 *   ① 加了键忘了同步(这份清单曾经就漏过);
 *   ② 更要命的是,清单本身写在 data/ 目录下的这个文件里,
 *      而「数据表有没有出处」的审计会扫 data/ —— 于是每个键都能被自己的
 *      白名单"满足",审计变成永远通过。实测确认过这个假通过。
 * 解析式来源既准确,又不在被扫描的目录里。
 */
const TYPES_SRC = readFileSync(join(ROOT, 'src', 'types', 'index.ts'), 'utf8')
const STAT_KEYS: StatKey[] = (() => {
  const m = TYPES_SRC.match(/export type StatKey =([\s\S]*?)\n\n/)
  if (!m) throw new Error('没能从 types/index.ts 解析出 StatKey 联合类型')
  return [...m[1].matchAll(/'([A-Za-z]+)'/g)].map((x) => x[1] as StatKey)
})()
const KEY_SET = new Set<string>(STAT_KEYS)

function allModsKeys(obj: Record<string, unknown> | undefined): string[] {
  return obj ? Object.keys(obj) : []
}

describe('数据自洽', () => {
  it('丹药引用的 buff 全部注册', () => {
    for (const p of PILLS.filter((x) => x.kind === 'buff')) {
      expect(buffDef(p.buffId ?? '')).toBeTruthy()
    }
  })

  it('事件效果引用的 pill/buff 都存在', () => {
    for (const ev of EVENTS) {
      for (const c of ev.choices) {
        for (const o of c.outcomes) {
          for (const ef of o.effects) {
            if (ef.type === 'pill') expect(PILLS.some((p) => p.id === ef.id)).toBe(true)
            if (ef.type === 'buff') expect(buffDef(ef.id)).toBeTruthy()
          }
        }
      }
    }
  })

  it('区域引用的敌人与 boss 都存在', () => {
    for (const r of REGIONS) {
      for (const e of r.enemies) expect(ENEMIES.some((x) => x.id === e)).toBe(true)
      expect(ENEMIES.some((x) => x.id === r.boss)).toBe(true)
    }
  })

  it('区域解锁链是环:每一环 requireCleared 指回真区,起点无前驱', () => {
    expect(REGIONS[0].requireCleared).toBeFalsy()
    for (const r of REGIONS.slice(1)) {
      expect(REGIONS.some((x) => x.id === r.requireCleared)).toBe(true)
    }
  })

  it('BOSS 掉落表不再引用查无实物的伪材料名(仙练石/进化丹)', () => {
    const phantom = ['仙练石', '进化丹']
    const allDrops = [...BOSS_TYPES.flatMap((b) => b.drops), ...BOSSES.flatMap((b) => b.drops)]
    for (const name of phantom) {
      expect(allDrops.includes(name), `掉落表仍在引用查无实物的「${name}」`).toBe(false)
    }
    // 替换后的真实材料名必须在灵材谱里查得到(掉落文案以 name 记)
    const matNames = new Set(MATERIALS.map((m) => m.name))
    expect(matNames.has('洗髓丹'), '洗髓丹未在 MATERIALS 中登记').toBe(true)
    expect(matNames.has('混元天晶'), '混元天晶未在 MATERIALS 中登记').toBe(true)
  })

  it('悟道分支指向真功法', () => {
    for (const b of GONGFA_BRANCHES) {
      expect(GONGFA.some((g) => g.id === b.gongfaId)).toBe(true)
    }
  })

  it('全部数据用到的属性键都在 StatKey 内', () => {
    const offenders: string[] = []
    for (const g of GONGFA) offenders.push(...allModsKeys(g.baseMods), ...allModsKeys(g.perLevelMods))
    for (const b of GONGFA_BRANCHES) offenders.push(...allModsKeys(b.mods))
    for (const t of TALENTS) offenders.push(...allModsKeys(t.mods))
    for (const p of PETS) offenders.push(...allModsKeys(p.mods))
    for (const bf of BUFFS) offenders.push(...allModsKeys(bf.mods))
    for (const tt of TITLES) offenders.push(...allModsKeys(tt.mods))
    for (const a of AFFIXES) offenders.push(a.key)
    for (const v of VEINS) offenders.push(...allModsKeys(v.perPoint))
    for (const p of VEIN_PATTERNS) offenders.push(...allModsKeys(p.mods))
    const bad = offenders.filter((k) => !KEY_SET.has(k))
    expect(bad).toEqual([])
  })

  /**
   * 双向审计:每个 StatKey 都必须**在数据表里有出处**,且**在结算里被取用**。
   *
   * 两条判定都必须严格,否则会假通过:
   *
   * ① 「写」不能拿 core 里的读取式充数。我第一版把 data + core + stores 混在一起
   *    做子串匹配,于是 `tribulationShield`(只在 tribulation.ts 里被 `m.xxx ?? 0`
   *    读过、数据表从未给过)被误判成「有人写」。正确判据是**出现在 data/ 的
   *    mods 对象字面量里**(或 affixes 的 key: 'xxx')。
   *
   * ② 「读」不能只看有没有提到这个字符串 —— 那样连 statFormat.ts 里的中文标签都算读过。
   *    实测:把 combat.ts 里的 executeThreshold 取用删掉,宽松版审计照样通过。
   *    正确判据是取用式:`.key` / `mods['key']` / `num(x, 'key')`。
   *
   * 已知豁免:无。`tribulationShield` / `tribulationHeal` 曾「只有读、没有数据出处」,
   * 即「无法通过任何词条获得」(ROADMAP §4.3 登记的真实缺口),当时暂列白名单;
   * 现已由「渡劫丹」`p_dujie` → buff `tribguard` 补上出处,故白名单撤除、不再豁免。
   */

  it('每个 StatKey 都既在数据表里有出处、又在结算里被取用', () => {
    const listFiles = (dir: string) =>
      readdirSync(join(ROOT, 'src', dir), { recursive: true })
        .filter((f) => String(f).endsWith('.ts') || String(f).endsWith('.vue'))
        .filter((f) => !String(f).endsWith('.spec.ts'))
        .map((f) => readFileSync(join(ROOT, 'src', dir, String(f)), 'utf8'))

    const dataText = listFiles('data').join('\n')
    const readText = ['core', 'stores', 'components', 'views'].flatMap(listFiles).join('\n')

    const noSource: string[] = []
    const neverRead: string[] = []
    for (const key of KEY_SET) {
      // ① 数据表里有出处。三种合法写法都要认:
      //    · 对象字面量  mods: { key: n }
      //    · 箭头函数    mods: (lv) => ({ key: ... })   ← buildings.ts 就是这种
      //    · 顶层数值定义 key: n
      //    以及 affixes / marrow 的 key: 'xxx' 形式 —— 词条本身就是出处
      //    (玩家掷到该词条即获得该属性)。这一条原先是**漏写的**:注释早写明要认,
      //    正则却只认「引号 + 冒号」,于是只有词条出处、无功法/丹药出处的键被误判无源。
      const declared =
        new RegExp(`\\b${key}\\s*:`, 'm').test(dataText) ||
        new RegExp(`['"]${key}['"]\\s*:`, 'm').test(dataText) ||
        new RegExp(`key:\\s*['"]${key}['"]`, 'm').test(dataText)
      if (!declared) noSource.push(key)

      // ② 结算里被取用
      const used =
        new RegExp(`\\.${key}\\b`).test(readText) ||
        new RegExp(`mods\\[['"]${key}['"]\\]`).test(readText) ||
        new RegExp(`num\\([^,)]+,\\s*['"]${key}['"]`).test(readText)
      if (!used) neverRead.push(key)
    }
    expect(noSource, `这些属性键在数据表里没有出处(玩家无从获得):${noSource.join(', ')}`).toEqual([])
    expect(neverRead, `这些属性键无人取用(玩家堆了也不生效):${neverRead.join(', ')}`).toEqual([])
  })

  it('称号的计数依赖都指向真实 track() 计数器 / 每条都有解锁条件', () => {
    // 白名单从真实的 track('xxx') 调用点派生,不再硬编码 ——
    // 原来那份手写清单漏了 soulsRefined/pillsCrafted/explores/lootPicked/defeats/pagesCopied,
    // 每加一个计数都要记得手改,迟早忘。
    const srcText = readdirSync(join(ROOT, 'src', 'core'), { recursive: true })
      .filter((f) => String(f).endsWith('.ts') && !String(f).endsWith('.spec.ts'))
      .map((f) => readFileSync(join(ROOT, 'src', 'core', String(f)), 'utf8'))
      .join('\n')
      + readdirSync(join(ROOT, 'src', 'stores'), { recursive: true })
        .filter((f) => String(f).endsWith('.ts') && !String(f).endsWith('.spec.ts'))
        .map((f) => readFileSync(join(ROOT, 'src', 'stores', String(f)), 'utf8'))
        .join('\n')
    const COUNTERS = new Set([...srcText.matchAll(/track\(\s*'([A-Za-z_]+)'/g)].map((m) => m[1]))
    // 至少得有若干个真实计数,否则说明正则失效了(空集会让下面的断言假通过)
    expect(COUNTERS.size).toBeGreaterThan(5)

    for (const t of TITLES) {
      const hasReq = Boolean(
        t.req.counter || t.req.major || t.req.cleared || t.req.daoSource || t.req.daoFruit
        || t.req.insight || t.req.unlocked || t.req.veinPoints || t.req.disciples
        || t.req.items || t.req.souls || t.req.secretClears || t.req.sectContribution
        // P1-2:同游者个人线也要算一条门槛 —— 它认的是「链走完」,不是计数器
        || t.req.chain
        // 地脉收藏:全录按主线地域通关数,不重复走 cleared 的旧口径
        || t.req.landmarkRegions
      )
      expect(hasReq).toBeTruthy() // 必有一条门槛
      if (t.req.counter) expect(COUNTERS.has(t.req.counter), `称号「${t.name}」依赖的计数 ${t.req.counter} 没有任何 track() 调用点`).toBe(true)
      expect([1, 2, 3, 4]).toContain(t.grade)
    }
    // 档位齐全:四个档次都要有,否则排序观感会塌
    const grades = new Set(TITLES.map((t) => t.grade))
    expect(grades.size).toBe(4)
  })

  it('十八日常的每个计数名都有真实 track() 产出源(legacy 项除外)', () => {
    // 与称号同一条纪律:日常挂的计数名必须真有产出,否则该任务进度恒 0、永远领不了。
    // 产出口不限于 core/stores(如「备份文件」在 views/SettingsView 的导出/上传处),
    // 故扫描面覆盖 views/components;世界 BOSS 击杀由**服务端**裁定(track 在
    // server/worldboss.mjs),故扫描面再含 server/*.mjs —— 否则会误判为「没有产出口」。
    const counterSrc = [
      ['src/core'], ['src/stores'], ['src/views'], ['src/components'], ['server'],
    ]
      .flatMap(([dir]) =>
        readdirSync(join(ROOT, dir), { recursive: true })
          .filter((f) => {
            const name = String(f)
            if (name.endsWith('.spec.ts') || name.endsWith('.test.mjs')) return false
            if (dir === 'server') return name.endsWith('.mjs')
            return name.endsWith('.ts') || name.endsWith('.vue')
          })
          .map((f) => readFileSync(join(ROOT, dir, String(f)), 'utf8')))
      .join('\n')
    const counters = new Set([...counterSrc.matchAll(/track\(\s*'([A-Za-z_]+)'/g)].map((m) => m[1]))
    expect(counters.size).toBeGreaterThan(5) // 正则失效会得到空集,下面的断言就假通过

    const missing = DAILY_QUESTS
      .filter((q) => !q.legacy && !counters.has(q.counter))
      .map((q) => `${q.id}:${q.counter}`)
    expect(missing, `这些日常的计数名没有 track() 调用点,进度会恒 0:${missing.join(', ')}`).toEqual([])
  })

  it('十八日常 / 常驻活动池的快捷跳转落点指向真实路由 / 页签 / BOSS', () => {
    // 日常面板右侧的「前往 ▸」、活动池右侧的「前往」都直接吃表里的 `to`。
    // 落点写错(=路由名拼错 / 页签早已改名 / BOSS id 不在 BOSS_TYPES)不会报错,
    // 只会静默跳到默认页 —— 玩家点了没反应,与「没有这个按钮」一样糟。
    const routerSrc = readFileSync(join(ROOT, 'src', 'router', 'index.ts'), 'utf8')
    const routeNames = new Set([...routerSrc.matchAll(/name:\s*'([A-Za-z-]+)'/g)].map((m) => m[1]))
    expect(routeNames.size).toBeGreaterThan(5) // 正则失效会得到空集,下面的断言就假通过

    // 7 个一级 tab 各自的承载页(二级页签 key 就声明在这些文件里)。
    // 门派的内容全在 SectTab(见 SectView 注释),故指到子组件。
    const hubView: Record<string, string> = {
      home: 'src/views/HomeView.vue',
      companion: 'src/views/CompanionView.vue',
      adventure: 'src/views/BattleView.vue',
      sect: 'src/views/path/SectTab.vue',
      market: 'src/views/MarketView.vue',
      dongfu: 'src/views/DongfuView.vue',
      inventory: 'src/views/InventoryView.vue'
    }
    const bossIds = new Set(BOSS_TYPES.map((b) => b.id))

    for (const q of DAILY_QUESTS) {
      const to = q.to
      if (!to) continue
      expect(routeNames.has(to.name), `${q.id} 的跳转路由「${to.name}」不是路由名`).toBe(true)
      if (to.tab) {
        const file = hubView[to.name]
        expect(file, `${q.id} 要跳到「${to.name}」的页签,但它不是一级 tab`).toBeTruthy()
        const viewSrc = readFileSync(join(ROOT, file), 'utf8')
        expect(viewSrc.includes(`key: '${to.tab}'`), `${q.id} 的页签「${to.name}/${to.tab}」在 ${file} 里不存在`).toBe(true)
      }
      if (to.boss) {
        expect(bossIds.has(to.boss), `${q.id} 的 BOSS「${to.boss}」不在 BOSS_TYPES`).toBe(true)
        expect(to.tab, `${q.id} 带了 boss 却没带 tab,落不到 BOSS 页`).toBe('boss')
      }
    }
    // 留本页即可完成的(登录即达 / 膜拜 / 新科试炼)不该给落点,免得摆一个点了没用的按钮
    for (const id of ['q_daily', 'q_memorial', 'q_quiz', 'q_memorial_exp']) {
      expect(DAILY_QUESTS.find((q) => q.id === id)!.to, `${id} 不该有跳转落点`).toBeUndefined()
    }

    // 常驻活动池的每个活动都必须点得进去 —— 「登记了却没入口」等于没落地
    for (const a of ACTIVITY_SLOTS) {
      const to = a.to
      expect(routeNames.has(to.name), `${a.id} 的跳转路由「${to.name}」不是路由名`).toBe(true)
      if (to.tab) {
        const file = hubView[to.name]
        expect(file, `${a.id} 要跳到「${to.name}」的页签,但它不是一级 tab`).toBeTruthy()
        const viewSrc = readFileSync(join(ROOT, file), 'utf8')
        expect(viewSrc.includes(`key: '${to.tab}'`), `${a.id} 的页签「${to.name}/${to.tab}」在 ${file} 里不存在`).toBe(true)
      }
      if (to.boss) {
        expect(bossIds.has(to.boss), `${a.id} 的 BOSS「${to.boss}」不在 BOSS_TYPES`).toBe(true)
        expect(to.tab, `${a.id} 带了 boss 却没带 tab,落不到 BOSS 页`).toBe('boss')
      }
    }

    // 入口文案与落点必须说的是同一页。「地图历练」长页已拆成 诸域/秘境/挂机地/世界记忆
    // (BattleView 顶部页签),文案若还写旧名,玩家照着走会落到默认的诸域;
    // 反过来,文案说秘境、`to` 却落诸域,点了「前往」也是跳去另一页。两种都静默,不会报错。
    const ADVENTURE_TAB_LABEL: Record<string, string> = {
      region: '诸域', secret: '秘境', idle: '挂机地', memory: '世界记忆',
      tower: '塔', boss: 'BOSS', theme: '命题', trial: '逆旅', celestial: '终局'
    }
    for (const q of DAILY_QUESTS) {
      expect(q.entry, `${q.id} 的入口仍写已拆分的旧页「地图历练」`).not.toContain('地图历练')
      const label = q.to?.tab ? ADVENTURE_TAB_LABEL[q.to.tab] : undefined
      if (label) expect(q.entry, `${q.id} 入口「${q.entry}」与落点页签「${label}」对不上`).toContain(label)
    }
  })

  it('词条数值区间合法(min ≤ max)', () => {
    for (const a of AFFIXES) expect(a.min).toBeLessThanOrEqual(a.max)
  })
})

// ---------- 运行基线兼容审计 ----------
//
// h5 包 target 是 es2017(vite.config.ts),而 **esbuild 只降语法、不加 polyfill**:
// ES2021+ 的内置方法会原样留在产物里,在老内核 WebView(部分安卓 X5 / 旧 Chromium)
// 上直接 "xxx is not a function",渲染期一抛就整页纯黑。线上已因此黑屏一次 ——
// CombatPanel 用了 Array.prototype.at,而战斗路由留在 hash 里,重进必黑。
//
// 基线定为 ES2020:玩家能进游戏 ⇒ 至少支持 flatMap / Object.fromEntries(ES2019)、
// globalThis(ES2020);再新的内置一律不许出现,要用就换成等价的老写法。
const NEW_BUILTINS: { re: RegExp; api: string }[] = [
  { re: /\.at\s*\(/, api: 'Array.prototype.at / String.prototype.at(ES2022)' },
  { re: /\.replaceAll\s*\(/, api: 'String.prototype.replaceAll(ES2021)' },
  { re: /Object\.hasOwn\s*\(/, api: 'Object.hasOwn(ES2022)' },
  { re: /\.findLast(?:Index)?\s*\(/, api: 'Array.prototype.findLast/findLastIndex(ES2023)' },
  { re: /\.(?:toSorted|toReversed|toSpliced)\s*\(/, api: 'Array 非破坏性副本方法(ES2023)' },
  { re: /structuredClone\s*\(/, api: 'structuredClone(2022)' },
  { re: /Promise\.(?:any|allSettled)\s*\(/, api: 'Promise.any / Promise.allSettled(ES2021/ES2020)' },
  { re: /\bnew WeakRef\s*\(/, api: 'WeakRef(ES2021)' },
  { re: /\bBigInt\s*\(/, api: 'BigInt(ES2020)' }
]

describe('运行基线兼容(h5 老内核)', () => {
  it('src 里不得使用 es2017 目标无法 polyfill 的新内置(会让线上纯黑)', () => {
    const dirs = ['core', 'stores', 'views', 'components', 'data', 'utils', 'composables', 'router', 'types']
      .filter((d) => existsSync(join(ROOT, 'src', d)))
    const targets = dirs.flatMap((dir) =>
      readdirSync(join(ROOT, 'src', dir), { recursive: true })
        .filter((f) => {
          const n = String(f)
          return (n.endsWith('.ts') || n.endsWith('.vue')) && !n.endsWith('.spec.ts')
        })
        .map((f) => ({ path: `src/${dir}/${String(f)}`, text: readFileSync(join(ROOT, 'src', dir, String(f)), 'utf8') })))
    for (const f of ['App.vue', 'main.ts']) {
      const p = join(ROOT, 'src', f)
      if (existsSync(p)) targets.push({ path: `src/${f}`, text: readFileSync(p, 'utf8') })
    }
    // 至少扫到一批文件,否则说明路径写错、下面的断言会假通过
    expect(targets.length).toBeGreaterThan(50)

    const hits: string[] = []
    for (const { path, text } of targets) {
      for (const { re, api } of NEW_BUILTINS) if (re.test(text)) hits.push(`${path} → ${api}`)
    }
    expect(hits, `以下位置用了老内核跑不动的新内置(线上会黑屏):\n${hits.join('\n')}`).toEqual([])
  })
})

// ---------- 洞府选择层:三处原生下拉已统一为底部选单 ----------
//
// 突破丹 / 五行丹方 / 播种种子原先各是一个浏览器原生 <select>(灰列表 + 系统蓝高亮),
// 与整页水墨风格割裂,长列表在小屏展开还会铺满整屏。已统一改为底部选单(复用 sheet / sheet-card)。
// 这里守住三件事:不再回退成原生下拉、三处触发按钮都在、共用选单与落定入口还在。
describe('洞府选择层(原生下拉 → 底部选单)', () => {
  const src = readFileSync(join(ROOT, 'src', 'views', 'DongfuView.vue'), 'utf8')
  const code = src
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')

  it('DongfuView 不再使用浏览器原生 <select>', () => {
    expect(/<select[\s>]/.test(code)).toBe(false)
  })

  it('三处触发按钮与共用选单都在', () => {
    for (const k of ['breakthrough', 'wuxing', 'seed']) {
      expect(code.includes(`data-pick="${k}"`), `缺少 data-pick="${k}" 触发按钮`).toBe(true)
    }
    expect(code.includes('data-pick-sheet="1"'), '缺少共用选单遮罩').toBe(true)
    expect(code.includes('openPick('), '缺少开选单入口').toBe(true)
    expect(code.includes('pickOption('), '缺少落定入口').toBe(true)
  })
})
