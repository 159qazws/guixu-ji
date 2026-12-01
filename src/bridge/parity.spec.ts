import { beforeEach, describe, expect, it } from 'vitest'
import { createBridge, type BridgeSnapshot } from './coreBridge'
import {
  SCREEN_KEYS, SCREEN_ROW_KEYS, SCREEN_TAB_KEYS,
  buildDeepLinkQuery, buildScreen, isBattleDemo, resolveDeepLink
} from './screenModel'
import {
  BATTLE_KEYS, BATTLE_LINE_KEYS, BATTLE_UNIT_KEYS,
  GRID_BATTLE_KEYS, buildBattleModel, buildGridBattleModel, demoBattleModel
} from './battleModel'
import { useAdventure } from '@/stores/adventure'
import {
  SEASON_BOSS_KEYS, SEASON_KEYS, SEASON_ROW_KEYS, WORLD_BOSS_KEYS,
  buildSeasonModel, buildWorldBossModel
} from './metaModel'
import { useGame } from '@/stores/game'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { useUi } from '@/stores/ui'
import { useInventory } from '@/stores/inventory'
import { useCombat } from '@/stores/combat'
import { useCloud } from '@/stores/cloud'
import { MATERIALS } from '@/data/materials'
import { BOSS_TYPES, WORLD_BOSS_HP, WORLD_BOSS_OFFLINE_HINT } from '@/data/bossTypes'
import { enemyDef } from '@/data/enemies'
import { buildPlayerSnap } from '@/core/playerSnap'
import { makeEnemySnap, resolveCombat } from '@/core/combat'
import { readSeasonView } from '@/core/season'
import { createRandom } from '@/utils/random'
import { discardPendingWrites } from '@/utils/storage'
import { gnValue } from '@/utils/gnum'

/**
 * 对拍用例:Godot 拿到的快照,必须等于 store 现状。
 *
 * 迁移期最容易出的不是崩溃,而是「静默读空」:GDScript 里写成 `snap.get("expRatio", 0)`,
 * 字段一改就永远拿到 0,界面还在跑、数字全错。所以这里守两件事:
 *  1. **字段集冻结** —— 增删字段必须显式改这份清单,Godot 侧同步改;
 *  2. **逐字段对拍** —— 快照值 == 直接用 store 公开字段算出来的值。
 *
 * 不做「快照 vs 快照」的自证,那只能测出 JSON.parse 没坏。
 */

/** 冻结的线协议字段集:改这里 = 改 Godot 侧,必须同步 */
const SNAPSHOT_KEYS = [
  'ageYears', 'dead', 'dust', 'exp', 'expFull', 'expReq', 'fame', 'herb', 'lifespan',
  'major', 'name', 'ore', 'qi', 'qiCap', 'qiRatio', 'realm', 'saveVersion', 'started',
  'stone', 'sub', 'toasts', 'v', 'wudao'
].sort()

function snap(bridge: ReturnType<typeof createBridge>): BridgeSnapshot {
  return JSON.parse(bridge.snapshotJson()) as BridgeSnapshot
}

beforeEach(() => {
  discardPendingWrites()
  localStorage.clear()
})

describe('Godot 快照 ⇄ store 对拍', () => {
  it('字段集冻结:多一个少一个都要显式改契约', () => {
    const s = snap(createBridge())
    expect(Object.keys(s).sort()).toEqual(SNAPSHOT_KEYS)
  })

  it('默认档:每个字段都与 store 现状一致', () => {
    const bridge = createBridge()
    const s = snap(bridge)
    // 桥在建店后就已 hydrate,这里直接读同一批 store 实例做对照
    const game = useGame()
    const player = usePlayer()
    const res = useResources()

    expect(s.v).toBeGreaterThan(0)
    expect(s.started).toBe(game.started)
    expect(s.dead).toBe(player.dead)
    expect(s.name).toBe(player.name)
    expect(s.realm).toBe(player.realmName)
    expect(s.major).toBe(player.major)
    expect(s.sub).toBe(player.sub)
    expect(s.exp).toBe(gnValue(player.exp))
    expect(s.expReq).toBe(gnValue(player.expReq))
    expect(s.expFull).toBe(player.expFull)
    expect(s.ageYears).toBe(player.ageYears)
    expect(s.lifespan).toBe(player.lifespanMax)
    expect(s.stone).toEqual(res.spiritStone)
    expect(s.fame).toEqual(res.fame)
    expect(s.qi).toBe(res.qi)
    expect(s.qiCap).toBe(player.qiCapValue)
    expect(s.qiRatio).toBe(res.qiRatio)
    expect(s.herb).toBe(res.herb)
    expect(s.ore).toBe(res.ore)
    expect(s.wudao).toBe(res.wudao)
    expect(s.dust).toBe(res.dust)
    expect(s.saveVersion).toBe(game.saveVersion)
  })

  it('给定存档:快照数值与存档分片逐一相等(含 GNum 量级)', () => {
    localStorage.setItem('guixu.resources', JSON.stringify({
      spiritStone: { m: 1.5, e: 12 },
      fame: { m: 3, e: 4 },
      qi: 77,
      qiRatio: 0.62,
      herb: 11,
      ore: 12,
      wudao: 13,
      dust: 14,
      pages: { 1: 0, 2: 0, 3: 0 },
      wallet: {}
    }))
    const s = snap(createBridge())
    expect(s.stone).toEqual({ m: 1.5, e: 12 })
    expect(gnValue(s.stone)).toBe(1.5e12)
    expect(s.fame).toEqual({ m: 3, e: 4 })
    expect(s.qi).toBe(77)
    expect(s.qiRatio).toBe(0.62)
    expect(s.herb).toBe(11)
    expect(s.ore).toBe(12)
    expect(s.wudao).toBe(13)
    expect(s.dust).toBe(14)
  })

  it('toast 队列:顺序、文案、语气与 store 完全一致', () => {
    const bridge = createBridge()
    const ui = useUi()
    ui.toast('甲', 'info')
    ui.toast('乙', 'good')
    ui.toast('丙', 'bad')
    const s = snap(bridge)
    expect(s.toasts.map((t) => t.text)).toEqual(['甲', '乙', '丙'])
    expect(s.toasts).toEqual(ui.toasts.map((t) => ({ id: t.id, text: t.text, tone: t.tone })))
  })

  it('连续快照幂等:只读两次,数值不应自行变化', () => {
    const bridge = createBridge()
    expect(snap(bridge)).toEqual(snap(bridge))
  })
})

/**
 * Phase 2 对拍:屏幕模型(页签 + 只读列表)。
 *
 * 这一层守的是「页面口径」而不是数值:页签顺序/文案/红点、默认落点、空态文案、
 * 行数据与 store 直读一致。Godot 侧只按这份模型画,任何口径漂移必须先红在这里。
 */
describe('Godot 屏幕模型 ⇄ store 对拍', () => {
  beforeEach(() => {
    // 屏幕模型直读 store,必须先有一代 pinia(与建桥同源)
    createBridge()
  })

  const screen = (path: string) => buildScreen(path.split('/').filter(Boolean), Date.now())

  it('字段集冻结:模型/行/页签三层字段都要显式改契约', () => {
    const s = screen('home/cultivate')
    expect(Object.keys(s).sort()).toEqual(SCREEN_KEYS)
    expect(Object.keys(s.rows[0]).sort()).toEqual(SCREEN_ROW_KEYS)
    expect(Object.keys(s.tabs[0]).sort()).toEqual(SCREEN_TAB_KEYS)
  })

  it('一级页签:顺序与文案与 App 底部栏逐字一致', () => {
    const s = screen('home/cultivate')
    expect(s.tabs.slice(0, 5).map((t) => t.key)).toEqual([
      'cultivate', 'character', 'daily', 'codex', 'rank'
    ])
    expect(s.tabs.slice(0, 5).map((t) => t.label)).toEqual(['修炼', '人物', '日常', '图鉴', '榜单'])
    // 条件页签只能出现在基表之后,且必须是已知项
    for (const t of s.tabs.slice(5)) {
      expect(['festival', 'season', 'activity', 'meta']).toContain(t.key)
    }
  })

  it('二级页签:各一级页的顺序与文案全部冻结', () => {
    const keys = (p: string) => screen(p).tabs.map((t) => t.key)
    expect(keys('companion')).toEqual([
      'squad', 'companion', 'friend', 'mentor', 'pet', 'souls', 'astro'
    ])
    expect(keys('adventure')).toEqual([
      'region', 'secret', 'idle', 'memory', 'tower', 'boss', 'theme', 'trial', 'celestial'
    ])
    expect(keys('market')).toEqual([
      'divine', 'treasure', 'inn', 'appraise', 'pawn', 'tianji', 'mystery', 'piggy'
    ])
    expect(keys('dongfu')).toEqual([
      'building', 'act', 'field', 'furnace', 'vein', 'disciple', 'alchemy', 'forge', 'dongtian'
    ])
    expect(keys('inventory')).toEqual([
      'prop', 'gear', 'artifact', 'gubao', 'material', 'pill'
    ])
  })

  it('默认落点:空路径与只给一级都落到该页首个子页签', () => {
    expect(buildScreen([], Date.now()).path).toEqual(['home', 'cultivate'])
    expect(screen('market').path).toEqual(['market', 'treasure'])
    expect(screen('inventory').path).toEqual(['inventory', 'gear'])
    expect(screen('dongfu').path).toEqual(['dongfu', 'building'])
    expect(screen('home/codex').path).toEqual(['home', 'codex', 'pet'])
  })

  it('修炼页:修为/灵气读数与 store 直读一致', () => {
    const s = screen('home/cultivate')
    const player = usePlayer()
    const res = useResources()
    const byId = (id: string) => s.rows.find((r) => r.id === id)!
    expect(byId('realm').title).toBe(player.realmName)
    expect(byId('exp').sub).toBe(
      `${Math.round(gnValue(player.exp))} / ${Math.round(gnValue(player.expReq))}`
    )
    expect(byId('qi').sub).toBe(
      `${Math.round(res.qi)} / ${Math.round(player.qiCapValue)}`
    )
    expect(byId('qi').meta).toBe(`${Math.round(res.qiRatio * 100)}%`)
    expect(byId('age').sub).toBe(`${player.ageYears} / ${player.lifespanMax} 年`)
  })

  it('图鉴:十册顺序/文案/默认分册与 CodexTab 一致', () => {
    const s = screen('home/codex')
    expect(s.children.map((t) => t.key)).toEqual([
      'pet', 'artifact', 'enemy', 'ending', 'chain', 'achv', 'echo', 'trib', 'material', 'craft'
    ])
    expect(s.childActive).toBe('pet')
    expect(s.children[0].label).toMatch(/^灵兽 \d+\/\d+$/)
    expect(s.rows.length).toBeGreaterThan(0)
    expect(new Set(s.rows.map((r) => r.id)).size).toBe(s.rows.length)
  })

  it('图鉴分册可深链:三级路径生效且行数等于数据表', () => {
    const s = screen('home/codex/material')
    expect(s.path).toEqual(['home', 'codex', 'material'])
    expect(s.childActive).toBe('material')
    expect(s.rows.length).toBe(MATERIALS.length)
    expect(s.rows[0].id).toBe(`material-${MATERIALS[0].id}`)
  })

  it('材料页:行数与持有量直接来自 inventory', () => {
    const inv = useInventory()
    const expected = inv.materialCount(MATERIALS[1].id)
    const s = screen('inventory/material')
    expect(s.rows.length).toBe(MATERIALS.length)
    const hit = s.rows.find((r) => r.id === `material-${MATERIALS[1].id}`)!
    expect(hit.meta).toBe(`×${expected}`)
    expect(hit.locked).toBe(expected <= 0)
    expect(s.rows.filter((r) => !r.locked).length).toBe(
      MATERIALS.filter((m) => inv.materialCount(m.id) > 0).length
    )
  })

  it('空态:坊市未开时 rows 为空但空态文案非空,且不算未迁移', () => {
    const s = screen('market/treasure')
    expect(s.migrated).toBe(true)
    expect(s.empty.length).toBeGreaterThan(0)
    expect(s.rows).toEqual([])
  })

  it('未迁移页:日常/买卖/炼丹等必须显式标 migrated=false,不静默给空列表', () => {
    for (const p of ['home/daily', 'home/rank', 'market/divine', 'dongfu/alchemy', 'inventory/prop', 'companion/squad']) {
      const s = screen(p)
      expect(s.migrated).toBe(false)
      expect(s.missing.length).toBeGreaterThan(0)
      expect(s.rows).toEqual([])
      expect(s.empty.length).toBeGreaterThan(0)
    }
  })

  it('列表行身份唯一:所有已迁移页的 id 不重复', () => {
    for (const p of [
      'home/cultivate', 'home/character', 'home/codex/pet', 'home/codex/achv',
      'inventory/material', 'inventory/gear', 'inventory/artifact', 'inventory/pill',
      'dongfu/building', 'dongfu/field', 'dongfu/vein'
    ]) {
      const s = screen(p)
      expect(new Set(s.rows.map((r) => r.id)).size).toBe(s.rows.length)
      for (const r of s.rows) {
        expect(['ink', 'bronze', 'good', 'bad', 'muted']).toContain(r.tone)
      }
    }
  })

  it('深链解析:?tab= 与 ?p=&tab=&book= 两种写法都归一', () => {
    expect(resolveDeepLink('?tab=codex')).toEqual(['home', 'codex'])
    expect(resolveDeepLink('?p=inventory&tab=material')).toEqual(['inventory', 'material'])
    expect(resolveDeepLink('?p=home&tab=codex&book=craft')).toEqual(['home', 'codex', 'craft'])
    expect(resolveDeepLink('?tab=material')).toEqual(['inventory', 'material'])
    expect(resolveDeepLink('')).toEqual(['home'])
    // hash 里带 query 的形态(Godot 页面两种都可能收到)
    expect(resolveDeepLink('', '#/home?tab=codex')).toEqual(['home', 'codex'])
    // 一级页签写在 tab 上
    expect(resolveDeepLink('?tab=dongfu')).toEqual(['dongfu'])
  })

  it('深链回写:切页后 query 可再解析回同一路径', () => {
    const bridge = createBridge()
    for (const path of ['dongfu/field', 'home/codex/craft', 'inventory/material']) {
      const parts = path.split('/')
      expect(resolveDeepLink(`?${buildDeepLinkQuery(parts)}`)).toEqual(parts)
    }
    // 浏览器里切页不报错(无 location 时静默跳过),且快照仍可读
    bridge.setDeepLink('homeless/none')
    expect(JSON.parse(bridge.snapshotJson()).v).toBeGreaterThan(0)
  })

  it('浏览器环境深链入口:从 location 读 search/hash,并回写规范 query', () => {
    // node 环境没有 window;桥的 readDeepLink 只在**调用时**看 window,
    // 所以先建桥,再补一个最小的假 window —— 这条用例守的是「桥真的会调到
    // resolveDeepLink」,曾因为漏 import 在浏览器里报 is not defined。
    const bridge = createBridge()
    const g = globalThis as unknown as { window?: unknown }
    const prev = g.window
    const written: string[] = []
    g.window = {
      location: { search: '?p=inventory&tab=material', hash: '', pathname: '/' },
      history: { replaceState: (_s: unknown, _t: unknown, url: string) => written.push(url) }
    }
    try {
      expect(JSON.parse(bridge.deepLinkJson()).path).toEqual(['inventory', 'material'])
      bridge.setDeepLink('home/codex/craft')
      expect(written).toEqual(['/?p=home&tab=codex&book=craft'])
    } finally {
      g.window = prev
    }
  })

  it('屏幕 JSON 可直接给 Godot:路径字段是数组而非字符串', () => {
    const bridge = createBridge()
    const raw = JSON.parse(bridge.screenJson('home/codex/pet'))
    expect(Array.isArray(raw.path)).toBe(true)
    expect(raw.path).toEqual(['home', 'codex', 'pet'])
    expect(Array.isArray(raw.rows)).toBe(true)
    expect(Array.isArray(raw.tabs)).toBe(true)
    expect(Array.isArray(raw.children)).toBe(true)
  })
})

/**
 * Phase 3 对拍:战报、赛季、世界 BOSS。
 *
 * 这一层的出口门是「同种子同输入逐条一致」:Godot 只画 `lines`,不重算伤害。
 * 任何一行文案/数值/顺序漂移,都必须先红在这里,而不是等到浏览器截图比对。
 */
const SEASON_AT = Date.UTC(2026, 9, 10, 12)

describe('Phase 3 战报 ⇄ 解算对拍', () => {
  beforeEach(() => {
    createBridge()
  })

  it('无战报:present=false,字段集冻结', () => {
    const m = buildBattleModel()
    expect(Object.keys(m).sort()).toEqual(BATTLE_KEYS)
    expect(m.present).toBe(false)
    expect(m.lines).toEqual([])
    expect(m.foes).toEqual([])
    expect(m.squad).toEqual([])
  })

  it('同种子同输入:自检战报逐条等于 resolveCombat 直算', () => {
    const at = 1_700_000_000_000
    const m = demoBattleModel(42, at)
    const direct = resolveCombat(
      buildPlayerSnap(), makeEnemySnap(enemyDef('e_wolfking')), createRandom(42)
    )
    expect(m.present).toBe(true)
    expect(m.at).toBe(at)
    expect(m.win).toBe(direct.win)
    expect(m.rounds).toBe(direct.rounds)
    expect(m.playerHpPct).toBe(direct.playerHpPct)
    expect(m.lines).toEqual(direct.log.map((l) => ({
      t: l.t,
      side: l.side,
      text: l.text,
      dmg: l.dmg ?? 0,
      php: l.php,
      ehp: l.ehp,
      foeIdx: l.foeIdx ?? -1,
      shp: l.shp ?? []
    })))
  })

  it('同种子两次自检完全一致(可复现,不是随机假数据)', () => {
    const a = demoBattleModel(7, 1_000)
    const b = demoBattleModel(7, 1_000)
    expect(b).toEqual(a)
  })

  it('行/单位字段冻结,且直接搬运 store 的待播战报', () => {
    demoBattleModel(3, 2_000)
    const m = buildBattleModel()
    expect(Object.keys(m).sort()).toEqual(BATTLE_KEYS)
    expect(Object.keys(m.lines[0]).sort()).toEqual(BATTLE_LINE_KEYS)
    expect(Object.keys(m.foes[0]).sort()).toEqual(BATTLE_UNIT_KEYS)
    expect(m.at).toBe(2_000)
    expect(useCombat().replay!.result.log.length).toBe(m.lines.length)
    expect(m.phaseCount).toBe(m.lines.filter((l) => l.t === 'phase').length)
  })

  it('桥 battleJson:seed 走自检,后续无参读取同一份,且不落盘', () => {
    const bridge = createBridge()
    const seeded = JSON.parse(bridge.battleJson(5))
    expect(seeded.present).toBe(true)
    expect(JSON.parse(bridge.battleJson())).toEqual(seeded)
    expect(localStorage.length).toBe(0)
  })

  it('自检入口只认 ?demo=battle,不误吞其他深链参数', () => {
    expect(isBattleDemo('?demo=battle')).toBe(true)
    expect(isBattleDemo('?p=home&tab=season&demo=battle')).toBe(true)
    expect(isBattleDemo('', '#/x?demo=battle')).toBe(true)
    expect(isBattleDemo('?demo=battle2')).toBe(false)
    expect(isBattleDemo('?p=home&tab=season')).toBe(false)
    expect(isBattleDemo('')).toBe(false)
  })
})

/**
 * Phase 4 对拍:诸域·格子战斗的只读入口。
 *
 * 主线必经路径是走格子探索:每踩一格战斗,core/exploration 的 runBattle 就把成品写进
 * `adv.lastBattle`。这条读口是给 Godot 侧「最近一场格子战斗」用的,守两件事:
 *  1. **字段集冻结** —— 与 BATTLE_KEYS 分开维护,只增不改,不牵连既有战报契约;
 *  2. **严格只读** —— 读完 localStorage 一个字节都不许变(它跑在渲染路径上)。
 */
describe('Phase 4 格子战斗 ⇄ lastBattle 对拍', () => {
  beforeEach(() => {
    createBridge()
  })

  it('空态:present=false,字段集冻结', () => {
    const m = buildGridBattleModel()
    expect(Object.keys(m).sort()).toEqual(GRID_BATTLE_KEYS)
    expect(m.present).toBe(false)
    expect(m.lines).toEqual([])
    expect(m.title).toBe('')
  })

  it('同种子同输入:逐行等于 adv.lastBattle.result.log 直算(不重算、不补算)', () => {
    const at = 1_700_000_000_000
    // 走唯一出口出成品:与格子战斗同一条 resolveCombat,不自编数值
    const direct = resolveCombat(
      buildPlayerSnap(), makeEnemySnap(enemyDef('e_wolfking')), createRandom(42)
    )
    const adv = useAdventure()
    adv.lastBattle = {
      enemyName: enemyDef('e_wolfking').name,
      enemyId: 'e_wolfking',
      isBoss: false,
      result: direct,
      at,
      lootText: ''
    }
    const m = buildGridBattleModel()
    expect(m.present).toBe(true)
    expect(m.at).toBe(at)
    expect(m.win).toBe(direct.win)
    expect(m.rounds).toBe(direct.rounds)
    expect(m.playerHpPct).toBe(direct.playerHpPct)
    expect(m.lines).toEqual(direct.log.map((l) => ({
      t: l.t,
      side: l.side,
      text: l.text,
      dmg: l.dmg ?? 0,
      php: l.php,
      ehp: l.ehp,
      foeIdx: l.foeIdx ?? -1,
      shp: l.shp ?? []
    })))
    // 行/单位结构与待播战报同一套:Godot 侧画法不必分叉
    expect(Object.keys(m.lines[0]).sort()).toEqual(BATTLE_LINE_KEYS)
    if (m.foes.length) expect(Object.keys(m.foes[0]).sort()).toEqual(BATTLE_UNIT_KEYS)
  })

  it('同种子读两次完全一致(可复现,不是随机假数据)', () => {
    const direct = resolveCombat(
      buildPlayerSnap(), makeEnemySnap(enemyDef('e_wolfking')), createRandom(7)
    )
    useAdventure().lastBattle = {
      enemyName: enemyDef('e_wolfking').name,
      enemyId: 'e_wolfking',
      isBoss: true,
      result: direct,
      at: 1_000,
      lootText: '灵石 +9'
    }
    const a = buildGridBattleModel()
    expect(buildGridBattleModel()).toEqual(a)
    // 标题口径:首领前缀 + 敌方名 + 掉落,与 GridExploreView 的 battleTitle 同一句话
    expect(a.title).toBe(`首领 · ${enemyDef('e_wolfking').name} · 灵石 +9`)
  })

  it('严格只读:读完之后 localStorage.length 不变、每一片取值不变', () => {
    const direct = resolveCombat(
      buildPlayerSnap(), makeEnemySnap(enemyDef('e_wolfking')), createRandom(5)
    )
    useAdventure().lastBattle = {
      enemyName: enemyDef('e_wolfking').name,
      enemyId: 'e_wolfking',
      isBoss: false,
      result: direct,
      at: 1_500,
      lootText: ''
    }
    // 先让惰性写入落地,再取基线 —— 之后一个字节都不许动
    discardPendingWrites()
    const n = localStorage.length
    const before: Record<string, string> = {}
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)!
      before[k] = localStorage.getItem(k)!
    }
    for (let i = 0; i < 5; i++) expect(buildGridBattleModel().present).toBe(true)
    discardPendingWrites()
    expect(localStorage.length).toBe(n)
    const after: Record<string, string> = {}
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)!
      after[k] = localStorage.getItem(k)!
    }
    expect(after).toEqual(before)
  })

  it('两条读口互不串台:读格子战报不动待播队列', () => {
    expect(useCombat().replay).toBeNull()
    buildGridBattleModel()
    expect(useCombat().replay).toBeNull()
  })
})

describe('Phase 3 赛季 / 世界 BOSS ⇄ store 对拍', () => {
  beforeEach(() => {
    createBridge()
  })

  it('赛季:模型/行/主题 BOSS 三层字段集全部冻结', () => {
    const m = buildSeasonModel(SEASON_AT)
    expect(Object.keys(m).sort()).toEqual(SEASON_KEYS)
    expect(m.present).toBe(true)
    expect(m.seasonId).toBe('s1')
    expect(m.rows.length).toBe(m.maxTier)
    expect(Object.keys(m.rows[0]).sort()).toEqual(SEASON_ROW_KEYS)
    expect(m.boss).not.toBeNull()
    expect(Object.keys(m.boss!).sort()).toEqual(SEASON_BOSS_KEYS)
    expect(m.boss!.daily).toBe(2)
    expect(m.boss!.left).toBeGreaterThanOrEqual(0)
    expect(m.boss!.left).toBeLessThanOrEqual(2)
  })

  it('赛季:读数与 readSeasonView 同源(桥不二次结算)', () => {
    const view = readSeasonView(SEASON_AT)!
    const m = buildSeasonModel(SEASON_AT)
    expect(m.exp).toBe(view.exp)
    expect(m.tier).toBe(view.tier)
    expect(m.expInto).toBe(view.expInto)
    expect(m.passPurchased).toBe(view.passPurchased)
    expect(m.rows.map((r) => r.tier)).toEqual(view.rows.map((r) => r.tier))
    expect(m.rows.map((r) => r.freeClaimable)).toEqual(view.rows.map((r) => r.freeClaimable))
    expect(m.rows.map((r) => r.paidClaimable)).toEqual(view.rows.map((r) => r.paidClaimable))
  })

  it('非赛季时段:稳定空态,不抛错', () => {
    const m = buildSeasonModel(Date.UTC(2020, 0, 1))
    expect(Object.keys(m).sort()).toEqual(SEASON_KEYS)
    expect(m.present).toBe(false)
    expect(m.rows).toEqual([])
    expect(m.boss).toBeNull()
  })

  it('世界 BOSS:可见性只由 requireOnline 决定,离线必须给实话', () => {
    const m = buildWorldBossModel()
    expect(Object.keys(m).sort()).toEqual(WORLD_BOSS_KEYS)
    expect(m.online).toBe(useCloud().requireOnline)
    expect(m.visible).toBe(m.online)
    expect(m.hint).toBe(m.online ? '' : WORLD_BOSS_OFFLINE_HINT)
    expect(m.sharedMaxHp).toBe(WORLD_BOSS_HP)
  })

  it('赛季页:首页赛季页签渲染为本季档位(只读,migrated=true)', () => {
    const s = buildScreen(['home', 'season'], SEASON_AT)
    expect(s.title).toBe('主页 · 赛季')
    expect(s.migrated).toBe(true)
    expect(s.rows.slice(0, 3).map((r) => r.id)).toEqual([
      'season-head', 'season-exp', 'season-pass'
    ])
    expect(s.rows.some((r) => r.id === 'season-boss')).toBe(true)
    const tiers = s.rows.filter((r) => r.id.startsWith('season-tier-'))
    expect(tiers.length).toBe(buildSeasonModel(SEASON_AT).maxTier)
    expect(new Set(s.rows.map((r) => r.id)).size).toBe(s.rows.length)
  })

  it('BOSS 页:六类入口全列;世界 BOSS 离线时锁定并给实话', () => {
    const s = buildScreen(['adventure', 'boss'], SEASON_AT)
    expect(s.title).toBe('战斗 · BOSS')
    expect(s.migrated).toBe(true)
    expect(s.rows.length).toBe(BOSS_TYPES.length)
    const world = s.rows.find((r) => r.id === 'boss-world')!
    expect(world.locked).toBe(!useCloud().requireOnline)
    if (!useCloud().requireOnline) expect(world.meta).toBe(WORLD_BOSS_OFFLINE_HINT)
    expect(new Set(s.rows.map((r) => r.id)).size).toBe(s.rows.length)
  })
})
