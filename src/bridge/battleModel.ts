import type { CombatFoe, CombatLogEntry, CombatSquadUnit } from '@/types'
import { useCombat } from '@/stores/combat'
import { usePlayer } from '@/stores/player'
import { useAdventure } from '@/stores/adventure'
import { buildPlayerSnap } from '@/core/playerSnap'
import { makeEnemySnap, resolveCombat } from '@/core/combat'
import { enemyDef } from '@/data/enemies'
import { createRandom } from '@/utils/random'

/**
 * Phase 3:战报的只读「屏幕模型」。
 *
 * 纪律与 screenModel 一致:
 *  · **只搬运,不结算** —— 每一行都原样来自 `useCombat().replay.result.log`,
 *    不改顺序、不改数值、不补算伤害;Godot 只负责画。
 *  · **字段冻结** —— 名字/数组顺序一旦动,Godot 侧会静默读空;改则升 BATTLE_VERSION。
 *  · **节奏留在 TS** —— 战报何时产生、每行代表第几回合由解算决定;
 *    Godot 侧不另立计时器,新快照到达即重绘。
 *
 * `demoBattleModel` 只是**自检夹具**(与 HUD 的「立即存档 / 推进一拍」同性质):
 * 它复用唯一的 `resolveCombat` 与 `buildPlayerSnap`,同种子同输入逐条一致,
 * 不落任何存档分片、不发奖励、不写赛季/战斗 store 之外的东西。
 */

export interface BattleUnitView {
  name: string
  /** 头像图标(emoji),空串表示由 Godot 侧兜底 */
  icon: string
  /** 气血上限(规则生效后的真值) */
  maxHp: number
}

export interface BattleLineView {
  t: string
  side: string
  text: string
  dmg: number
  php: number
  ehp: number
  /** 群战:本行属于第几个敌人;单挑为 -1 */
  foeIdx: number
  /** 我方编队各员气血比例;无编队为空数组 */
  shp: number[]
}

export interface BattleModel {
  v: number
  /** 是否有可播的战报;false 时 Godot 显示空态 */
  present: boolean
  at: number
  title: string
  regionId: string
  win: boolean
  playerName: string
  /** 双方气血上限;旧战报没有这一项时为 null */
  maxHp: { player: number; enemy: number } | null
  foes: BattleUnitView[]
  squad: BattleUnitView[]
  lines: BattleLineView[]
  rounds: number
  /** 阶段播报行数(t === 'phase'),Godot 侧做「第 N 段」标记 */
  phaseCount: number
  /** 主角收场气血比例(0~1) */
  playerHpPct: number
}

export const BATTLE_VERSION = 1

/** 冻结字段集:改这里 = 改 Godot 侧,parity 用例会同时红 */
export const BATTLE_KEYS = [
  'at', 'foes', 'lines', 'maxHp', 'phaseCount', 'playerHpPct', 'playerName',
  'present', 'regionId', 'rounds', 'squad', 'title', 'v', 'win'
].sort()

export const BATTLE_LINE_KEYS = ['dmg', 'ehp', 'foeIdx', 'php', 'shp', 'side', 't', 'text'].sort()
export const BATTLE_UNIT_KEYS = ['icon', 'maxHp', 'name'].sort()

const PLAYER_FALLBACK = '我方'

function unitOf(u: CombatFoe | CombatSquadUnit): BattleUnitView {
  return { name: String(u.name ?? ''), icon: String(u.icon ?? ''), maxHp: Number(u.maxHp ?? 0) }
}

function lineOf(l: CombatLogEntry): BattleLineView {
  return {
    t: String(l.t ?? 'info'),
    side: String(l.side ?? 'sys'),
    text: String(l.text ?? ''),
    dmg: Number(l.dmg ?? 0),
    php: Number(l.php ?? 0),
    ehp: Number(l.ehp ?? 0),
    foeIdx: typeof l.foeIdx === 'number' ? l.foeIdx : -1,
    shp: Array.isArray(l.shp) ? l.shp.map((n) => Number(n)) : []
  }
}

function emptyBattle(playerName: string): BattleModel {
  return {
    v: BATTLE_VERSION,
    present: false,
    at: 0,
    title: '',
    regionId: '',
    win: false,
    playerName,
    maxHp: null,
    foes: [],
    squad: [],
    lines: [],
    rounds: 0,
    phaseCount: 0,
    playerHpPct: 0
  }
}

/** 把当前待播战报摊平成 Godot 可直读的结构;没有战报时给稳定空态。 */
export function buildBattleModel(): BattleModel {
  const playerName = usePlayer().name || PLAYER_FALLBACK
  const replay = useCombat().replay
  if (!replay) return emptyBattle(playerName)
  const r = replay.result
  const log = r.log ?? []
  return {
    v: BATTLE_VERSION,
    present: true,
    at: Number(replay.at ?? 0),
    title: String(replay.title ?? ''),
    regionId: String(replay.regionId ?? ''),
    win: !!r.win,
    playerName,
    maxHp: r.maxHp
      ? { player: Number(r.maxHp.player ?? 0), enemy: Number(r.maxHp.enemy ?? 0) }
      : null,
    foes: (r.foes ?? []).map(unitOf),
    squad: (r.squad ?? []).map(unitOf),
    lines: log.map(lineOf),
    rounds: Number(r.rounds ?? 0),
    phaseCount: log.filter((l) => l.t === 'phase').length,
    playerHpPct: Number(r.playerHpPct ?? 0)
  }
}

// ---------- 诸域·格子战斗的只读入口(Phase 4) ----------
//
// 主线必经路径是「诸域·走格子探索」(/adventure/grid):每踩一格战斗,core/exploration 的
// runBattle 就把成品写进 `adv.lastBattle`。本文件此前只有「待播战报」(useCombat)一条读口,
// 格子战报在 Godot 侧无口可读 —— 这里只加**读口**,不动上面任何既有字段与语义。
//
// 纪律(与 buildBattleModel 同一套):
//  · **只读** —— 不调任何 ensure*/track*/endSession,不写 localStorage;
//  · **不结算** —— 行数据原样搬运 result.log,不重算伤害、不改顺序;
//  · **只增不改** —— 字段名一旦动,Godot 侧静默读空;故另立一份冻结清单,不并入 BATTLE_KEYS。

/** 最近一场格子战斗(只读)。present=false 时其余字段为空态,Godot 据此不显示战报 */
export interface GridBattleModel {
  v: number
  /** 是否有可看的战报;界面只在 true 时渲染覆盖层 */
  present: boolean
  /** 开战时刻(adv.lastBattle.at) */
  at: number
  /** 标题口径与页面一致:首领前缀 + 敌方名 + 掉落 */
  title: string
  /** 敌方名(多敌成群时已带「×N」) */
  enemyName: string
  enemyId: string
  isBoss: boolean
  /** 掉落摘要(可能是空串) */
  lootText: string
  win: boolean
  rounds: number
  playerHpPct: number
  maxHp: { player: number; enemy: number } | null
  foes: BattleUnitView[]
  squad: BattleUnitView[]
  lines: BattleLineView[]
  phaseCount: number
}

export const GRID_BATTLE_VERSION = 1

/** 冻结字段集:与 BATTLE_KEYS 分开维护 —— 两份契约各自演进,互不牵连 */
export const GRID_BATTLE_KEYS = [
  'at', 'enemyId', 'enemyName', 'foes', 'isBoss', 'lines', 'lootText', 'maxHp',
  'phaseCount', 'playerHpPct', 'present', 'rounds', 'squad', 'title', 'v', 'win'
].sort()

function emptyGridBattle(): GridBattleModel {
  return {
    v: GRID_BATTLE_VERSION,
    present: false,
    at: 0,
    title: '',
    enemyName: '',
    enemyId: '',
    isBoss: false,
    lootText: '',
    win: false,
    rounds: 0,
    playerHpPct: 0,
    maxHp: null,
    foes: [],
    squad: [],
    lines: [],
    phaseCount: 0
  }
}

/**
 * 读「最近一场格子战斗」。
 *
 * 与 buildBattleModel 的区别:那条读的是**待播队列**(useCombat.replay,只活在
 * 「刚解算完 → 跳 /combat」这一跳里);这条读的是**已经写进 adventure 分片的成品**
 * (adv.lastBattle),所以它能在格子页留存、跨页也在,直到页面把它清掉。
 *
 * 严格只读:整个函数只做一次 store 取值,不触发任何写入或结算。
 * 标题口径照抄 GridExploreView 的 battleTitle —— 页面与桥必须同一句话。
 */
export function buildGridBattleModel(): GridBattleModel {
  const b = useAdventure().lastBattle
  if (!b) return emptyGridBattle()
  const r = b.result
  const log = r.log ?? []
  return {
    v: GRID_BATTLE_VERSION,
    present: true,
    at: Number(b.at ?? 0),
    title: `${b.isBoss ? '首领 · ' : ''}${b.enemyName}${b.lootText ? ` · ${b.lootText}` : ''}`,
    enemyName: String(b.enemyName ?? ''),
    enemyId: String(b.enemyId ?? ''),
    isBoss: !!b.isBoss,
    lootText: String(b.lootText ?? ''),
    win: !!r.win,
    rounds: Number(r.rounds ?? 0),
    playerHpPct: Number(r.playerHpPct ?? 0),
    maxHp: r.maxHp
      ? { player: Number(r.maxHp.player ?? 0), enemy: Number(r.maxHp.enemy ?? 0) }
      : null,
    foes: (r.foes ?? []).map(unitOf),
    squad: (r.squad ?? []).map(unitOf),
    lines: log.map(lineOf),
    phaseCount: log.filter((l) => l.t === 'phase').length
  }
}

/**
 * 自检战报:同种子、同快照、同解算 → 逐条一致。
 * 只把成品挂进 `useCombat`(该店本就不持久化),供 Godot 验证滚动与伤害数字。
 */
export function demoBattleModel(seed = 1, at = Date.now()): BattleModel {
  const p = buildPlayerSnap()
  const e = makeEnemySnap(enemyDef('e_wolfking'))
  const result = resolveCombat(p, e, createRandom(seed))
  useCombat().setReplay({
    at,
    result,
    title: `${p.name} 对战 ${e.name}`,
    regionId: '',
    returnPath: ''
  })
  return buildBattleModel()
}
