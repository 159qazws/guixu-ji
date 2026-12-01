import { beforeEach, describe, expect, it } from 'vitest'
import { createBridge } from './coreBridge'
import {
  BATTLE_KEYS, BATTLE_LINE_KEYS, BATTLE_UNIT_KEYS,
  GRID_BATTLE_KEYS, GRID_BATTLE_VERSION, buildBattleModel, buildGridBattleModel
} from './battleModel'
import { useAdventure } from '@/stores/adventure'
import { useCombat } from '@/stores/combat'
import { usePlayer } from '@/stores/player'
import { useCultivation } from '@/stores/cultivation'
import { useGame } from '@/stores/game'
import { freshStores } from '@/utils/test-setup'
import { discardPendingWrites } from '@/utils/storage'
import { profileFromLegacy } from '@/core/linggenGen'
import { createRandom } from '@/utils/random'
import { buildPlayerSnap } from '@/core/playerSnap'
import { makeEnemySnap, resolveCombat } from '@/core/combat'
import { enemyDef } from '@/data/enemies'
import { buildGrid, moveTo, startGridRegion } from '@/core/gridExplore'
import { gridCellCount, gridCols } from '@/data/grid'
import { regionDef } from '@/data/regions'
import type { LastBattleView } from '@/stores/adventure'

/**
 * 战报只读模型的两条读口,各守一件事:
 *   · buildBattleModel    —— 待播战报(useCombat.replay),只活在「刚解算完 → 跳 /combat」;
 *   · buildGridBattleModel —— 格子战斗成品(adv.lastBattle),主线走格子页要读的那一份。
 *
 * 后者的红线是**只读**:它跑在页面渲染路径上,一旦顺手调了 ensure / track / endSession 那一类,
 * 就是「看一眼战报把一个会话结了 / 把存档重写一遍」这类最难复现的账。
 * 所以这里除了对拍字段,还要盯 localStorage 一个字节都不许变。
 */

/** 造一代有角色、有主修功法的档(与 gridExplore.spec 同一手法) */
function newChar(major = 11) {
  freshStores()
  const player = usePlayer()
  player.initCharacter('试法者', profileFromLegacy('wood'))
  player.major = major
  player.sub = 0
  useCultivation().learn('gf_duanchao')
  useCultivation().setMain('gf_duanchao')
  useGame().startNow(Date.now())
  return player
}

/** 手搓一份「已经打完一场」的 lastBattle:走唯一出口 resolveCombat,不自己编数值 */
function fakeLastBattle(seed = 5, at = 1_700_000_000_000, extra?: Partial<LastBattleView>): LastBattleView {
  const p = buildPlayerSnap()
  const e = makeEnemySnap(enemyDef('e_wolfking'))
  const result = resolveCombat(p, e, createRandom(seed))
  return {
    enemyName: e.name,
    enemyId: 'e_wolfking',
    isBoss: false,
    result,
    at,
    lootText: '',
    ...extra
  }
}

/** localStorage 快照:键 → 值,用来断言「读完之后一个字节都没动」 */
function storageSnapshot(): Record<string, string> {
  discardPendingWrites()
  const out: Record<string, string> = {}
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)!
    out[k] = localStorage.getItem(k)!
  }
  return out
}

beforeEach(() => {
  discardPendingWrites()
  localStorage.clear()
})

describe('格子战斗只读入口:空态', () => {
  beforeEach(() => { createBridge() })

  it('无战报:present=false,字段集冻结,各数组为空', () => {
    const m = buildGridBattleModel()
    expect(Object.keys(m).sort()).toEqual(GRID_BATTLE_KEYS)
    expect(m.v).toBe(GRID_BATTLE_VERSION)
    expect(m.present).toBe(false)
    expect(m.lines).toEqual([])
    expect(m.foes).toEqual([])
    expect(m.squad).toEqual([])
    expect(m.title).toBe('')
    expect(m.enemyName).toBe('')
  })

  it('新口径不并进既有 BATTLE_KEYS —— 两份契约各管各的,互不牵连', () => {
    // 只增不改的硬约束:既有清单一个字都不该因为这个入口而变
    expect(BATTLE_KEYS).not.toEqual(GRID_BATTLE_KEYS)
    expect(GRID_BATTLE_KEYS).toContain('enemyName')
    expect(BATTLE_KEYS).not.toContain('enemyName')
    // 行/单位两份共用同一结构,故沿用同一组冻结清单
    expect(BATTLE_LINE_KEYS.length).toBeGreaterThan(0)
    expect(BATTLE_UNIT_KEYS.length).toBeGreaterThan(0)
  })
})

describe('格子战斗只读入口:对拍', () => {
  beforeEach(() => { createBridge() })

  it('同种子同输入:逐行逐字段等于 adv.lastBattle 的 result.log(不重算、不补算)', () => {
    const adv = useAdventure()
    adv.lastBattle = fakeLastBattle(42)
    const m = buildGridBattleModel()
    const direct = adv.lastBattle.result
    expect(m.present).toBe(true)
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
    expect(m.phaseCount).toBe(direct.log.filter((l) => l.t === 'phase').length)
  })

  it('同种子读两次完全一致(可复现,不是随机假数据)', () => {
    const adv = useAdventure()
    adv.lastBattle = fakeLastBattle(7, 1_000)
    expect(buildGridBattleModel()).toEqual(buildGridBattleModel())
  })

  it('标题口径 = 首领前缀 + 敌方名 + 掉落,与 GridExploreView 的 battleTitle 同一句话', () => {
    const adv = useAdventure()
    const name = enemyDef('e_wolfking').name
    adv.lastBattle = fakeLastBattle(3, 1, { isBoss: false, lootText: '灵石 +12' })
    expect(buildGridBattleModel().title).toBe(`${name} · 灵石 +12`)

    adv.lastBattle = fakeLastBattle(3, 1, { isBoss: true, lootText: '' })
    const boss = buildGridBattleModel()
    expect(boss.title).toBe(`首领 · ${name}`)
    expect(boss.isBoss).toBe(true)
    expect(boss.lootText).toBe('')
  })

  it('单位/行字段结构与待播战报同一套,交接给 Godot 不会变形', () => {
    useAdventure().lastBattle = fakeLastBattle(11)
    const m = buildGridBattleModel()
    expect(Object.keys(m.lines[0]).sort()).toEqual(BATTLE_LINE_KEYS)
    // 单挑必有敌方单位;有编队才有我方单位,故只断言敌方那一份的字段集
    if (m.foes.length) expect(Object.keys(m.foes[0]).sort()).toEqual(BATTLE_UNIT_KEYS)
    if (m.squad.length) expect(Object.keys(m.squad[0]).sort()).toEqual(BATTLE_UNIT_KEYS)
    expect(m.foes.length).toBeGreaterThan(0)
  })

  it('两条读口互不串台:格子战报不写 useCombat,待播战报不写 adv.lastBattle', () => {
    const adv = useAdventure()
    const combat = useCombat()
    adv.lastBattle = fakeLastBattle(9)
    expect(combat.replay).toBeNull()
    buildGridBattleModel()
    // 读格子战报不该顺手往待播队列里塞东西
    expect(combat.replay).toBeNull()
    // 反过来读待播战报也不该动 lastBattle
    const before = adv.lastBattle
    buildBattleModel()
    expect(adv.lastBattle).toBe(before)
  })
})

describe('严格只读:读完之后 localStorage 一个字节都不动', () => {
  it('无战报空态:length 不变,内容也不变', () => {
    createBridge()
    const before = storageSnapshot()
    const n = localStorage.length
    for (let i = 0; i < 5; i++) buildGridBattleModel()
    expect(localStorage.length).toBe(n)
    expect(storageSnapshot()).toEqual(before)
  })

  it('有战报:连续读 5 次,length 与每一片的取值都不变', () => {
    createBridge()
    useAdventure().lastBattle = fakeLastBattle(13)
    const before = storageSnapshot()
    const n = localStorage.length
    for (let i = 0; i < 5; i++) expect(buildGridBattleModel().present).toBe(true)
    expect(localStorage.length).toBe(n)
    expect(storageSnapshot()).toEqual(before)
  })

  it('读完不动会话账:不调 endSession —— tally 与 lastBattle 原地不动', () => {
    createBridge()
    const adv = useAdventure()
    adv.startTally(Date.now())
    const tally = adv.tally
    adv.lastBattle = fakeLastBattle(17)
    const battle = adv.lastBattle
    buildGridBattleModel()
    expect(adv.tally).toBe(tally)
    expect(adv.session).toBeNull()
    expect(adv.lastBattle).toBe(battle)
  })

  it('真实走一格打一场:页面读口能读到刚写下的那一场,且读的过程不再落盘', () => {
    newChar()
    expect(startGridRegion('r_qingyun')).toBe(true)
    const adv = useAdventure()
    const region = regionDef('r_qingyun')!
    const cols = gridCols(region)
    // 起点(idx 0)的两处邻格:右邻 1、下邻 cols。逐张图找一个战斗/恶战格走进去。
    const cells = buildGrid(adv.grid!.regionId, adv.grid!.seed)
    expect(cells.length).toBe(gridCellCount(region))
    const target = [1, cols].find((i) => {
      const t = cells[i]?.type
      return t === 'battle' || t === 'elite'
    })
    // 起点邻格若恰好都不是战斗格,换一张重开本关的图再试 —— 最多几张,不空转
    let hit = target
    for (let tries = 0; hit === undefined && tries < 40; tries++) {
      startGridRegion('r_qingyun')
      const g = adv.grid!
      const c = buildGrid(g.regionId, g.seed)
      hit = [1, cols].find((i) => c[i]?.type === 'battle' || c[i]?.type === 'elite')
    }
    expect(hit, '连续重开的多张图里,起点邻格应出现过战斗格').toBeDefined()
    expect(moveTo(hit!).ok).toBe(true)

    const battle = adv.lastBattle
    expect(battle).not.toBeNull()
    const before = storageSnapshot()
    const n = localStorage.length
    const m = buildGridBattleModel()
    expect(m.present).toBe(true)
    expect(m.at).toBe(battle!.at)
    expect(m.enemyName).toBe(battle!.enemyName)
    expect(m.isBoss).toBe(false)
    expect(m.lines.length).toBe(battle!.result.log.length)
    // 这一条是重点:页面渲染路径上的读口,不许落盘
    expect(localStorage.length).toBe(n)
    expect(storageSnapshot()).toEqual(before)
  })
})
