import type {
  EventDef, EventEffect, GridCell, GridCellType, GridRunState, GridLandmarkType, RegionDef
} from '@/types'
import { createRandom, type RandomService } from '@/utils/random'
import { gn, gnAdd, gnMulN, gnSubClamp, gnValue } from '@/utils/gnum'
import { REGIONS, regionDef } from '@/data/regions'
import { namedExploreMapId, namedMapDef } from '@/data/namedMaps'
import {
  gridCellCount, gridCols, gridRows, cellWeights,
  GRID_CELL_GOOD_BUFFS, GRID_CELL_BAD_BUFFS, GRID_LANDMARK_TYPES
} from '@/data/grid'
import { regionTributes } from '@/data/regionTributes'
import { landmarkPrice } from '@/data/gridLandmarks'
import { nextExplored } from './fogOfWar'
import { PILLS } from '@/data/pills'
import { pickRegionLore } from '@/data/regionLore'
import { canPickTactic, tacticDef } from '@/data/tactics'
import { sectCounterRules } from '@/data/bossSchools'
import { mansionEventLuck } from './astronomy'
import { useAdventure } from '@/stores/adventure'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { useSettings } from '@/stores/settings'
import { useSect } from '@/stores/sect'
import { useGame } from '@/stores/game'
import { useUi } from '@/stores/ui'
import { useInventory } from '@/stores/inventory'
import { useLore } from '@/stores/lore'
import { mergeRules } from './gauntlet'
import { pickEvent, autoResolve } from './eventEngine'
import { unlockSideRegions } from './sideQuest'
import { storyOnChapterClear, storyOnEnter, postgameLockReason, postgameRegionLocked } from './mainline'
import {
  applyEffects, canEnter, companionSummary, metCompanionIds, runBattle, settleEventProgress, shareOutingWithFollower
} from './exploration'

// 诸域·走格子探索:纯逻辑 + 落账。
//
// 设计要点(与计划一一对应):
//   · 一区域 = 一关;地图由 regionId + seed 确定性生成(同 seed 同图,可存可续)。
//   · 踩格触发事件,走到末尾挑战 BOSS;击败即通关并沿 requireCleared 链自动进下一域。
//   · 战斗/掉落/际遇**只复用 exploration 的唯一出口**(runBattle / applyEffects / pickEvent),
//     不新造第二套数值与结算。
//   · 战利账走 store 的 tally(与旧历练同一份),通关/退出时 endSession 出账复用 ExploreSettle。

const HASH_MOD = 0x7fffffff

/** 字符串 → 稳定正整数种子(与随机种子相乘派生,不引依赖) */
export function hashRegion(id: string): number {
  let h = 2166136261
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return (h >>> 0) % HASH_MOD
}

/**
 * 生成一张格子地图。起点固定 idx 0(左上)、关主固定 idx cells-1(右下),
 * 其余按权重掷型;权重随 danger 抬升精英/劫气占比。同 (regionId, seed) → 同图。
 *
 * 走格 2.0 追加六类地标:不塞进普通权重(否则地标会被战斗/遗宝淹没),而是在
 * 起点与关主之间单独抽 2—5 个位置替换;抽取顺序同样由 seed 决定,故仍是同一张图。
 */
export function buildGrid(regionId: string, seed: number): GridCell[] {
  const region = regionDef(regionId)
  if (!region) return []
  const cols = gridCols(region)
  const rows = gridRows(region)
  const cells = cols * rows
  const rng = createRandom(hashRegion(regionId) * 7919 + seed)
  const weights = cellWeights(region)
  const out: GridCell[] = []
  for (let i = 0; i < cells; i++) {
    let type: GridCellType
    if (i === 0) type = 'start'
    else if (i === cells - 1) type = 'boss'
    else type = rng.weighted(weights, (w) => w.weight).type
    out.push({ idx: i, col: i % cols, row: Math.floor(i / cols), type })
  }
  placeLandmarks(out, cells, seed)
  return out
}

/**
 * 地标安放:同 seed 同位置、同类型,且绝不覆盖起点/关主。
 * 8 格以下小图给 2 个,12 格以上给 4 个,20 格以上给 5 个;候选只取中段,别把「刚出门」和「关主门前」
 * 都堵成地标。池子不够时退回起点与关主之间的全部空格。
 */
function placeLandmarks(cellsOut: GridCell[], cells: number, seed: number): void {
  if (cells < 4) return
  const count = Math.min(
    GRID_LANDMARK_TYPES.length,
    cells >= 20 ? 5 : cells >= 12 ? 4 : cells >= 8 ? 2 : 1
  )
  if (count <= 0) return
  const rng = createRandom(cells * 104729 + seed * 31 + 17)
  const midLo = Math.max(1, Math.floor(cells * 0.25))
  const midHi = Math.min(cells - 2, Math.ceil(cells * 0.85))
  let pool: number[] = []
  for (let i = midLo; i <= midHi; i++) if (i > 0 && i < cells - 1) pool.push(i)
  if (pool.length < count) {
    pool = []
    for (let i = 1; i < cells - 1; i++) pool.push(i)
  }
  const types: GridLandmarkType[] = [...GRID_LANDMARK_TYPES]
  for (let k = 0; k < count && pool.length; k++) {
    const posAt = rng.int(0, pool.length - 1)
    const idx = pool.splice(posAt, 1)[0]
    const typeAt = rng.int(0, types.length - 1)
    const type = types.splice(typeAt, 1)[0]
    if (cellsOut[idx]) cellsOut[idx].type = type
  }
}


/** 上下左右相邻格(越界自动剔除) */
export function neighbors(idx: number, cols: number, rows: number): number[] {
  const col = idx % cols
  const row = Math.floor(idx / cols)
  const out: number[] = []
  if (col > 0) out.push(idx - 1)
  if (col < cols - 1) out.push(idx + 1)
  if (row > 0) out.push(idx - cols)
  if (row < rows - 1) out.push(idx + cols)
  return out
}

/**
 * 本步可选的 2—3 个「择路」候选。
 *
 * 走格 2.0:不再把四邻全摊给玩家「随便踩」,而是只亮出 2—3 条前程 ——
 *   · 优先「朝关主方向」的邻格(行号更大,或同行走得更右),所以任何一格都至少有一个向前候选;
 *   · **不补回头路**:边缘/死角只剩一条向前路时就只亮一条 —— 宁可少一个选项,
 *     也不让玩家退回上一格重踩遗宝、把走格刷成循环;
 *   · 向前候选按「先下后右」稳定排序,同 run 同位置每次候选一致(不随点击漂移);
 *   · 最多 3 个(四邻最多只有 2 个向前格,实际通常 2 个)。
 *
 * 这样既保留了「选路线」的手感,也把回头绕圈刷格彻底挡在门外;
 * 1000 seed 连通性由「每格必有向前候选」保证,不依赖全图寻路。
 */
export function nextChoices(run: GridRunState): number[] {
  const region = regionDef(run.regionId)
  if (!region || run.finished) return []
  const cols = gridCols(region)
  const rows = gridRows(region)
  const total = cols * rows
  if (!Number.isInteger(run.pos) || run.pos < 0 || run.pos >= total) return []
  // 已至关主格:不再给「往回走」的候选,只能点应战
  if (run.pos === total - 1) return []

  const all = neighbors(run.pos, cols, rows)
  return all
    .filter((n) => n > run.pos)
    .sort((a, b) => {
      // 先「向下」后「向右」:同列下一行优先,再同行走右一格
      if (a % cols === b % cols) return a - b
      return a % cols - b % cols
    })
    .slice(0, 3)
}

/** 该格能不能走:必须是本步择路候选之一(不再接受任意四邻) */
export function canMoveTo(run: GridRunState, idx: number): boolean {
  if (!Number.isInteger(idx)) return false
  if (idx === run.pos) return false
  if (run.finished || run.extracted || run.pendingLandmark) return false
  // 深入/撤退未决时不许再走一步:先做这一站的抉择。
  if (deepPromptFor(run)) return false
  return nextChoices(run).includes(idx)
}

/** 探幽倍率:每深入一层 +0.1,上限 1.5 */
export function deepBonusMult(run: GridRunState): number {
  return Math.min(1.5, 1 + Math.max(0, Math.min(5, run.deep ?? 0)) * 0.1)
}

/**
 * 是否该弹「深入 / 撤退」抉择:
 *   · 走过半图之后、还没到关主;
 *   · 每走 3 格给一次(用 visited 长度折算,不靠计时器);
 *   · 同一个 checkpoint 只弹一次(deepAnswered 记已答次数,存档可续)。
 * 50% 之前不弹,避免把前半程的正常择路打断。
 */
export function deepPromptFor(run: GridRunState): boolean {
  if (!run || run.finished || run.extracted || run.pendingLandmark) return false
  const region = regionDef(run.regionId)
  if (!region) return false
  const total = gridCellCount(region)
  if (run.pos < Math.floor(total / 2)) return false
  if (run.pos >= total - 1) return false
  const checkpoints = Math.floor(Math.max(0, run.visited.length - 1) / 3)
  return checkpoints > (run.deepAnswered ?? 0)
}

/** 当前是否可以携宝撤退:半图之后、未收账、无未决地标/际遇。 */
export function canExtract(run: GridRunState): boolean {
  if (!run || run.finished || run.extracted || run.pendingLandmark) return false
  const region = regionDef(run.regionId)
  if (!region) return false
  return run.pos >= Math.floor(gridCellCount(region) / 2)
}

/** 每格独立派生 rng:保证重进同一 run 结果不漂移(不共享游标) */
export function rngFor(run: GridRunState, idx: number): RandomService {
  return createRandom(run.seed * 7919 + idx)
}

/** 以 run 当前位置重算「已探索并集」(开图与移动共用同一口径,幂等) */
export function refreshExplored(run: GridRunState): number[] {
  // 迷雾只认走过的格:落脚即并入已探索,没有视野半径,看不见没走过的邻格
  return nextExplored(run.explored ?? [], run.pos)
}

/** 整体替换 grid(而非改字段)—— 保证 persist 触发、sanitize 幂等 */
function patchGrid(patch: Partial<GridRunState>): void {
  const adv = useAdventure()
  if (!adv.grid) return
  adv.grid = { ...adv.grid, ...patch }
}

/** 开一关:新 seed、回到起点、初始化本趟战利账(tally,不写 session) */
export function startGridRegion(regionId: string): boolean {
  const region = regionDef(regionId)
  if (!region) return false
  const adv = useAdventure()
  const namedId = namedExploreMapId(regionId)
  if (namedId) {
    // 名场小图不走主线解锁链:游历过才可探,探明之后不再重复开图;
    // 也不与旧历练/另一张在途名场图叠着跑(避免两套 tally 串账)
    if (!adv.namedMaps.visited.includes(namedId)) return false
    if (adv.namedMaps.explored.includes(namedId)) return false
    if (adv.session) return false
    if (adv.grid && !adv.grid.finished && adv.grid.regionId !== regionId) return false
  } else {
    const gate = canEnter(region)
    if (!gate.ok) return false
  }
  const seed = ((Date.now() ^ (hashRegion(regionId) * 7919)) >>> 0) % HASH_MOD
  const grid: GridRunState = {
    regionId, seed, pos: 0, visited: [0], explored: [0], route: [0],
    battles: 0, wins: 0, lossStreak: 0, bossTried: 0, finished: false,
    deep: 0, deepAnswered: 0, extracted: false, pendingLandmark: null
  }
  // 开图即点亮起点(战争迷雾:只亮走过的格,起点即第一格)
  grid.explored = refreshExplored(grid)
  adv.grid = grid
  adv.startTally(Date.now())
  adv.lastBattle = null
  // 主线剧情:首次进某章/某关时,把「序章 + 关卡简报」推进播放队列(已看过的自动滤掉);
  // 名场小图不是主线关卡,不播章节剧情。
  if (!namedId) useUi().pushStory(storyOnEnter(regionId, adv.seenStories))
  return true
}

/** 重开本关:同区域换一张新图(seed 重新派生) */
export function resetGridRegion(): void {
  const adv = useAdventure()
  if (!adv.grid) return
  startGridRegion(adv.grid.regionId)
}

/** 退出本关:出账并清空在途(进度不保留 —— 与「退出续玩」区分,由调用方决定清不清) */
export function abandonGridRegion(): void {
  const adv = useAdventure()
  if (!adv.grid) return
  const done = adv.endSession(Date.now())
  if (done) {
    shareOutingWithFollower()
    useUi().settlement = done
  }
  adv.grid = null
  adv.lastBattle = null
}

/** 走到相邻格并触发该格事件 */
export function moveTo(idx: number): { ok: boolean; reason: string } {
  const adv = useAdventure()
  const run = adv.grid
  if (!run) return { ok: false, reason: '当前不在诸域' }
  if (run.finished) return { ok: false, reason: '本关已通关' }
  if (run.extracted) return { ok: false, reason: '已携宝撤退' }
  if (adv.pendingEventId) return { ok: false, reason: '尚有际遇未决' }
  if (run.pendingLandmark) return { ok: false, reason: '尚有地标未决' }
  if (deepPromptFor(run)) return { ok: false, reason: '先抉择深入或撤退' }
  if (!canMoveTo(run, idx)) return { ok: false, reason: '不能走到那里' }
  const region = regionDef(run.regionId)
  if (!region) return { ok: false, reason: '无此地域' }

  // 历练记账:师承(御兽)以「历练」为期待行为 —— 旧 encounterOne 的计数出口在此续上
  useGame().track('explores')

  const visited = run.visited.includes(idx) ? run.visited : [...run.visited, idx]
  const route = [...(run.route ?? run.visited)]
  if (!route.includes(idx)) route.push(idx)
  // 迷雾:落脚即把新位置并入已探索(与 visited 同一次 patch,只触发一次持久化)
  const explored = refreshExplored({ ...run, pos: idx, visited })
  patchGrid({ pos: idx, visited, route, explored })
  triggerCell(idx)
  return { ok: true, reason: '' }
}

/** 踩格:按格型触发。boss 格不在此处开打(须玩家在页面选战术应战)。 */
export function triggerCell(idx: number): void {
  const adv = useAdventure()
  const run = adv.grid
  if (!run) return
  const region = regionDef(run.regionId)
  if (!region) return
  const cell = buildGrid(run.regionId, run.seed)[idx]
  if (!cell) return

  switch (cell.type) {
    case 'battle':
      resolveGridBattle(region, run, idx, false)
      break
    case 'elite':
      resolveGridBattle(region, run, idx, true)
      break
    case 'event':
      triggerEvent(region, run, idx)
      break
    // 异闻格:只从**本关自己的 10 条**里抽(已读优先排除),与通用际遇池分开。
    // 抽到之后仍走 triggerEvent 的同一套收尾(自动确认 / 挂弹窗),不新开链路。
    case 'lore': {
      const lore = pickRegionLore(region.id, rngFor(run, idx), adv.seenOnceEvents)
      if (lore) triggerEvent(region, run, idx, lore)
      break
    }
    case 'chest':
      triggerChest(region, run, idx)
      break
    case 'buff':
    case 'debuff':
      triggerBuff(cell.type, run, idx)
      break
    case 'stele':
    case 'clinic':
    case 'tear':
    case 'ferry':
    case 'shrine':
    case 'post':
      // 地标不做「踩了就自动发奖」:每类地标都有自己的代价或两难,统一挂到待决。
      patchGrid({ pendingLandmark: { idx, type: cell.type } })
      break
    case 'start':
    case 'boss':
      break
  }
}

/** 一场格子战斗:复用 runBattle(战斗+掉落+统计+lastBattle);elite 强制两敌成群 */
function resolveGridBattle(region: RegionDef, run: GridRunState, idx: number, elite: boolean): void {
  const adv = useAdventure()
  runBattle(region, rngFor(run, idx), false, undefined, elite ? { forceFoeCount: 2 } : undefined)
  const win = !!adv.lastBattle?.result.win
  const g = adv.grid
  if (!g) return
  patchGrid({
    battles: g.battles + 1,
    wins: win ? g.wins + 1 : g.wins,
    lossStreak: win ? 0 : g.lossStreak + 1
  })
}

/** 际遇格:autoConfirm 开 → 直接按默认处置并收尾;关 → 挂 pendingEventId 交全局弹窗 */
function triggerEvent(region: RegionDef, run: GridRunState, idx: number, fixed?: EventDef): void {
  const adv = useAdventure()
  const player = usePlayer()
  const rng = rngFor(run, idx)
  const ctx = {
    major: player.major, luckPct: player.luckPct + mansionEventLuck(region.id),
    stoneOwned: Math.floor(gnValue(useResources().spiritStone)),
    seenOnceIds: adv.seenOnceEvents, eventChains: adv.eventChains,
    companion: companionSummary(), metCompanionIds: metCompanionIds(),
    roots: player.linggen.roots
  }
  // 异闻格已经自己抽好了(它有自己的池与已读逻辑),这里不再掷一次
  const ev = fixed ?? pickEvent(ctx, region.eventTags, rng)
  if (!ev) return
  if (useSettings().autoConfirmEvent) {
    const { applied } = autoResolve(ev, ctx, rng)
    applyEffects(applied)
    settleEventProgress(ev, ev.choices.findIndex((c) => c.isDefault))
    return
  }
  adv.pendingEventId = ev.id
  adv.pendingEventSince = Date.now()
}

/** 遗宝格:一注随机财货(灵石/灵草/矿石/丹药),走既有 applyEffects 出口 */
function triggerChest(region: RegionDef, run: GridRunState, idx: number): void {
  const player = usePlayer()
  const rng = rngFor(run, idx)
  const roll = rng.int(0, 3)
  let effect: EventEffect
  if (roll === 0) effect = { type: 'stone', tier: region.tier, amount: 20 + region.tier * 8 }
  else if (roll === 1) effect = { type: 'material', id: 'herb', amount: 3 + region.tier }
  else if (roll === 2) effect = { type: 'material', id: 'ore', amount: 2 + region.tier }
  else {
    const pool = PILLS.filter((p) => p.minMajor <= player.major)
    const pill = rng.pick(pool.length ? pool : PILLS)
    effect = { type: 'pill', id: pill.id, amount: 1 }
  }
  const texts = applyEffects([effect])
  useUi().toast(`遗宝:${texts.join('、') || '空空如也'}`, 'good')
}

/** 机缘/劫气格:随机一个善/恶 buff,走既有 applyEffects 出口 */
function triggerBuff(kind: 'buff' | 'debuff', run: GridRunState, idx: number): void {
  const rng = rngFor(run, idx)
  const id = rng.pick(kind === 'buff' ? GRID_CELL_GOOD_BUFFS : GRID_CELL_BAD_BUFFS)
  const texts = applyEffects([{ type: 'buff', id }])
  useUi().toast(kind === 'buff' ? `机缘:${texts.join('、')}` : `劫气:${texts.join('、')}`, kind === 'buff' ? 'good' : 'bad')
}

/** 地标卡上的一个选项:代价先写清,禁用时给出可操作的理由 */
export interface GridLandmarkChoice {
  id: string
  label: string
  desc: string
  costStone?: number
  costHerb?: number
  disabledReason?: string
}

/** 当前待决地标的选项表(纯预览,不扣费;结算前 UI 只读它) */
export function landmarkChoices(run: GridRunState): GridLandmarkChoice[] {
  const pending = run.pendingLandmark
  const region = regionDef(run.regionId)
  if (!pending || !region) return []
  const adv = useAdventure()
  const res = useResources()
  const inv = useInventory()
  const pressure = adv.regionPressure[region.id] ?? 0
  const stone = Math.floor(gnValue(res.spiritStone))
  const total = gridCellCount(region)

  if (pending.type === 'stele') {
    return [
      { id: 'rub', label: '拓印', desc: '碑文入识,得一份认知与少许修为。' },
      { id: 'smash', label: '砸碑', desc: '取碑下灵石与矿石,但此地凶名 +1。' }
    ]
  }

  if (pending.type === 'clinic') {
    const price = landmarkPrice(region, 'clinic', pressure)
    const healCost = Math.max(1, Math.round(price * 0.6))
    return [
      {
        id: 'heal', label: '调息', desc: '就着炉火调一口气,下一战得回春。',
        costStone: healCost,
        disabledReason: stone < healCost ? '灵石不足' : undefined
      },
      {
        id: 'buy', label: '买药', desc: '坐堂人不在,药钱留在柜上即可。',
        costStone: price,
        disabledReason: stone < price ? '灵石不足' : undefined
      },
      {
        id: 'brew', label: '借炉炼丹', desc: '耗三份灵草,借他的炉子炼一枚丹。',
        costHerb: 3,
        disabledReason: inv.materialCount('herb') < 3 ? '灵草不足' : undefined
      }
    ]
  }

  if (pending.type === 'tear') {
    return [
      { id: 'enter', label: '入劫', desc: '三敌成群,胜得劫晶,败则此地凶名 +1。' },
      { id: 'avoid', label: '绕行', desc: '不取不损,只当没看见。' }
    ]
  }

  if (pending.type === 'shrine') {
    const price = landmarkPrice(region, 'shrine', pressure)
    return [
      {
        id: 'offer', label: '上香', desc: '供一炷香火,换一份护佑与少许修为。',
        costStone: price,
        disabledReason: stone < price ? '灵石不足' : undefined
      },
      {
        id: 'ask', label: '问签', desc: '不求不供,签筒自己响了一声;吉多凶少,签文不欺人。'
      },
      {
        id: 'demolish', label: '拆庙', desc: '取神像下压着的旧物,但山神会记住你的脚步声。'
      }
    ]
  }

  if (pending.type === 'post') {
    const restCost = landmarkPrice(region, 'post', pressure)
    const horseCost = Math.max(18, Math.round(restCost * 0.8))
    return [
      {
        id: 'rest', label: '歇脚', desc: '借驿站的冷灶煨一壶水,下一战得回春。',
        costStone: restCost,
        disabledReason: stone < restCost ? '灵石不足' : undefined
      },
      {
        id: 'horse', label: '换马', desc: '牵走一匹瘦马,两步并作一步。',
        costStone: horseCost,
        disabledReason: run.pos >= total - 3 ? '已近关主,不必换马' : (stone < horseCost ? '灵石不足' : undefined)
      },
      {
        id: 'search', label: '翻驿', desc: '翻检驿柜,得旧钱与草料;动静会传出去。'
      }
    ]
  }

  const ferryCost = landmarkPrice(region, 'ferry', pressure)
  const halfPassed = run.pos >= Math.floor(total / 2)
  return [
    {
      id: 'cross', label: '乘舟直抵关主', desc: '跳过余下路程,直落到关主前一格。',
      costStone: ferryCost,
      disabledReason: run.pos >= total - 2 ? '已至关主之前' : (stone < ferryCost ? '灵石不足' : undefined)
    },
    {
      id: 'retreat', label: '由此撤退', desc: '按当前战利 80% 收账,不再向前。',
      // 这里正在渡口弹窗里,run.pendingLandmark 必然非空;不能再拿 canExtract 判,
      // 否则这一项永远显示「尚未过半」。只看位置与是否已收过账。
      disabledReason: run.extracted ? '本趟已收账' : (!halfPassed ? '尚未过半,不能在此撤退' : undefined)
    },
    { id: 'leave', label: '离舟登岸', desc: '不渡,也不退,继续走陆路。' }
  ]
}

/** 结算前把一摊战利按比例收回:只追缴灵石/修为/灵草/矿石,器物与人物卡已入袋不追。 */
function applyKeepRate(keep: number): void {
  const adv = useAdventure()
  const t = adv.tally
  if (!t) return
  const k = Math.max(0, Math.min(1, keep))
  const nextStone = gnMulN(t.stone, k)
  const stoneLost = gnValue(t.stone) - gnValue(nextStone)
  if (stoneLost > 0) useResources().deductStone(gn(stoneLost))
  t.stone = nextStone

  const nextExp = gnMulN(t.exp, k)
  const expLost = gnValue(t.exp) - gnValue(nextExp)
  if (expLost > 0) {
    const exp = usePlayer()
    exp.setExp(gnSubClamp(exp.exp, gn(expLost)))
  }
  t.exp = nextExp

  const herbKeep = Math.floor(t.herb * k)
  useResources().deductHerb(t.herb - herbKeep)
  t.herb = herbKeep
  const oreKeep = Math.floor(t.ore * k)
  useResources().deductOre(t.ore - oreKeep)
  t.ore = oreKeep
}

/** 关主胜利时把「探幽」倍率的增量补进账本与背包(基础掉落已经即时入袋) */
function grantDeepBonus(run: GridRunState): void {
  const boost = deepBonusMult(run) - 1
  const t = useAdventure().tally
  if (boost <= 0 || !t) return
  const res = useResources()
  const player = usePlayer()
  const stone = gnMulN(t.stone, boost)
  if (gnValue(stone) > 0) res.addStone(stone)
  t.stone = gnAdd(t.stone, stone)
  const exp = gnMulN(t.exp, boost)
  if (gnValue(exp) > 0) player.gainExp(exp)
  t.exp = gnAdd(t.exp, exp)
  const herb = Math.floor(t.herb * boost)
  if (herb > 0) { res.addHerb(herb); t.herb += herb }
  const ore = Math.floor(t.ore * boost)
  if (ore > 0) { res.addOre(ore); t.ore += ore }
  useUi().toast(`探幽 ×${deepBonusMult(run).toFixed(1)}:战利已加成`, 'good')
}

export function gridLootPreview(run: GridRunState, keepRate = 1): {
  stone: number; exp: number; herb: number; ore: number; keepRate: number; mult: number
} {
  const t = useAdventure().tally
  const k = Math.max(0, Math.min(1, keepRate))
  return {
    stone: t ? gnValue(t.stone) * k : 0,
    exp: t ? gnValue(t.exp) * k : 0,
    herb: t ? Math.floor(t.herb * k) : 0,
    ore: t ? Math.floor(t.ore * k) : 0,
    keepRate: k,
    mult: deepBonusMult(run)
  }
}

/** 继续深入:只加「探幽」层数,不加即时资源;真正的倍率在关主胜利或撤退清算时兑现 */
export function continueDeep(): { ok: boolean; reason: string } {
  const run = useAdventure().grid
  if (!run) return { ok: false, reason: '当前不在诸域' }
  if (!deepPromptFor(run)) return { ok: false, reason: '此刻不必抉择' }
  patchGrid({
    deep: Math.min(5, (run.deep ?? 0) + 1),
    deepAnswered: (run.deepAnswered ?? 0) + 1
  })
  useUi().toast(`继续深入 · 探幽 ×${deepBonusMult({ ...run, deep: Math.min(5, (run.deep ?? 0) + 1) }).toFixed(1)}`, 'good')
  return { ok: true, reason: '' }
}

/** 携宝撤退:走同一本账,只改保留比例;撤退后整趟收账,不能再进来刷倍率 */
export function extractRun(reason = 'extract', keepRate = 0.8) {
  const adv = useAdventure()
  const run = adv.grid
  if (!run) return { ok: false, reason: '当前不在诸域', settlement: null }
  if (adv.pendingEventId) return { ok: false, reason: '尚有际遇未决', settlement: null }
  if (run.pendingLandmark) return { ok: false, reason: '尚有地标未决', settlement: null }
  if (!canExtract(run)) return { ok: false, reason: '尚未过半,不能撤退', settlement: null }

  applyKeepRate(keepRate)
  const done = adv.endSession(Date.now())
  if (done) {
    shareOutingWithFollower()
    useUi().settlement = done
  }
  adv.grid = null
  adv.lastBattle = null
  useUi().toast(reason === 'ferry' ? '已由渡口收舟' : '已携宝撤退', 'info')
  return { ok: true, reason: '', settlement: done }
}

/** 深入抉择里的「撤退」:统一走 80% 清算 */
export function retreatNow() {
  return extractRun('extract', 0.8)
}

/** 处置一个待决地标;扣费与发奖都在这里,UI 只传 choice id(问土另传所取土贡 id) */
export function resolveLandmark(choiceId: string, tributeId?: string): { ok: boolean; reason: string } {
  const adv = useAdventure()
  const run = adv.grid
  const pending = run?.pendingLandmark
  const region = run ? regionDef(run.regionId) : undefined
  if (!run || !region || !pending) return { ok: false, reason: '当前没有待决地标' }
  const res = useResources()
  const inv = useInventory()
  const total = gridCellCount(region)
  const rng = rngFor(run, pending.idx)
  const close = () => patchGrid({ pendingLandmark: null })
  const pill = () => {
    const player = usePlayer()
    const pool = PILLS.filter((p) => p.minMajor <= player.major)
    return rng.pick(pool.length ? pool : PILLS)
  }

  // 荒驿问土:UI 上的独立按钮(不属于歇脚/换马/翻驿),一地一世只问一次。
  // 二选一:必须指明本地域两味中的一味;缺 id / 错味一律拒绝,不能默认发第一味。
  if (choiceId === 'ask_soil') {
    if (pending.type !== 'post') return { ok: false, reason: '此地无驿卒可问' }
    if (adv.postTributes[region.id]) return { ok: false, reason: '此地已问过土贡' }
    const tributes = regionTributes(region.id)
    if (!tributes.length) return { ok: false, reason: '此地无土贡可问' }
    if (!tributeId) return { ok: false, reason: '问土须择一味' }
    const tribute = tributes.find((t) => t.id === tributeId)
    if (!tribute) return { ok: false, reason: '此地无此味土贡' }
    inv.addMaterial(tribute.id, 1)
    adv.recordPostTribute(region.id, tribute.id)
    close()
    useUi().toast(`荒驿·问土:取「${tribute.name}」×1 · 此地只问这一回`, 'good')
    return { ok: true, reason: '' }
  }

  const choice = landmarkChoices(run).find((c) => c.id === choiceId)
  if (!choice) return { ok: false, reason: '无此处置' }
  if (choice.disabledReason) return { ok: false, reason: choice.disabledReason }

  // 赛季「山野行迹」只看真正落地的处置:选项被灵石/位置卡住时不计数。
  useGame().track('gridLandmarkChoices', 1)

  if (pending.type === 'stele') {
    close()
    if (choiceId === 'rub') {
      const texts = applyEffects([{ type: 'exp', secs: 20 + region.tier * 10 }])
      useLore().encounter('m_page_old', () => rng.next())
      useUi().toast(`古碑:${texts.join('、') || '碑文入识'} · 碑文已录`, 'good')
    } else {
      const texts = applyEffects([
        { type: 'stone', tier: region.tier, amount: 30 + region.tier * 20 },
        { type: 'material', id: 'ore', amount: 2 + region.tier }
      ])
      adv.addRegionPressure(region.id, 1)
      useUi().toast(`砸碑:${texts.join('、')} · 此地凶名 +1`, 'info')
    }
    return { ok: true, reason: '' }
  }

  if (pending.type === 'clinic') {
    if (choiceId === 'heal') {
      if (!res.spendStone(gn(choice.costStone ?? 0))) return { ok: false, reason: '灵石不足' }
      close()
      const texts = applyEffects([{ type: 'buff', id: 'vital' }])
      useUi().toast(`药庐·调息:${texts.join('、')}`, 'good')
    } else if (choiceId === 'buy') {
      if (!res.spendStone(gn(choice.costStone ?? 0))) return { ok: false, reason: '灵石不足' }
      close()
      const p = pill()
      inv.addPill(p.id, 1)
      useUi().toast(`药庐·买药:得「${p.name}」×1`, 'good')
    } else {
      if (!inv.spendMaterial('herb', 3)) return { ok: false, reason: '灵草不足' }
      close()
      const p = pill()
      inv.addPill(p.id, 1)
      useUi().toast(`药庐·借炉:得「${p.name}」×1`, 'good')
    }
    return { ok: true, reason: '' }
  }

  if (pending.type === 'tear') {
    close()
    if (choiceId === 'avoid') {
      useUi().toast('绕开劫眼,劫气未动', 'info')
      return { ok: true, reason: '' }
    }
    // 三敌成群:高风险,不是普通遭遇的换皮
    runBattle(region, rng, false, undefined, { forceFoeCount: 3 })
    const win = !!adv.lastBattle?.result.win
    const g = adv.grid
    if (g) {
      patchGrid({
        battles: g.battles + 1,
        wins: win ? g.wins + 1 : g.wins,
        lossStreak: win ? 0 : g.lossStreak + 1
      })
    }
    if (win) {
      inv.addMaterial('m_jiejing', 1)
      const b = adv.lastBattle
      if (b) adv.lastBattle = { ...b, lootText: `${b.lootText}${b.lootText ? ' · ' : ''}劫晶 ×1` }
      useUi().toast('劫眼已破:得劫晶 ×1', 'good')
    } else {
      adv.addRegionPressure(region.id, 1)
      useUi().toast('劫眼未破:此地凶名 +1', 'bad')
    }
    return { ok: true, reason: '' }
  }

  if (pending.type === 'shrine') {
    if (choiceId === 'offer') {
      if (!res.spendStone(gn(choice.costStone ?? 0))) return { ok: false, reason: '灵石不足' }
      useGame().track('gridShrineOffers', 1)
      close()
      const texts = applyEffects([
        { type: 'buff', id: 'blessed' },
        { type: 'exp', secs: 20 + region.tier * 10 }
      ])
      useUi().toast(`山神庙·上香:${texts.join('、')}`, 'good')
      return { ok: true, reason: '' }
    }
    close()
    if (choiceId === 'ask') {
      // 不求不供:七成吉签,三成凶签。结果由该格 rng 决定,重进不重掷。
      if (rng.int(0, 9) < 7) {
        const texts = applyEffects([
          { type: 'buff', id: 'blessed' },
          { type: 'exp', secs: 12 + region.tier * 6 }
        ])
        useUi().toast(`山神庙·问签:上吉 · ${texts.join('、')}`, 'good')
      } else {
        const texts = applyEffects([{ type: 'buff', id: 'injury' }])
        useUi().toast(`山神庙·问签:下下 · ${texts.join('、')}`, 'bad')
      }
      return { ok: true, reason: '' }
    }
    const texts = applyEffects([
      { type: 'stone', tier: region.tier, amount: 20 + region.tier * 12 },
      { type: 'material', id: 'ore', amount: 1 + Math.ceil(region.tier / 2) },
      { type: 'buff', id: 'wound_light' }
    ])
    adv.addRegionPressure(region.id, 1)
    useUi().toast(`拆庙:${texts.join('、')} · 此地凶名 +1`, 'info')
    return { ok: true, reason: '' }
  }

  if (pending.type === 'post') {
    if (choiceId === 'rest') {
      if (!res.spendStone(gn(choice.costStone ?? 0))) return { ok: false, reason: '灵石不足' }
      useGame().track('gridPostRests', 1)
      close()
      const texts = applyEffects([
        { type: 'buff', id: 'vital' },
        { type: 'exp', secs: 20 + region.tier * 8 }
      ])
      useUi().toast(`荒驿·歇脚:${texts.join('、')}`, 'good')
      return { ok: true, reason: '' }
    }
    if (choiceId === 'horse') {
      if (!res.spendStone(gn(choice.costStone ?? 0))) return { ok: false, reason: '灵石不足' }
      useGame().track('gridHorseRides', 1)
      // 换马只跳两格,不触发落点事件;关主前两格以内不再给换,避免直接跳到关主。
      const target = Math.min(total - 2, run.pos + 2)
      const visited = run.visited.includes(target) ? run.visited : [...run.visited, target]
      const route = [...(run.route ?? run.visited)]
      if (!route.includes(target)) route.push(target)
      const explored = refreshExplored({ ...run, pos: target, visited })
      patchGrid({ pos: target, visited, route, explored, pendingLandmark: null })
      useUi().toast('荒驿·换马:两步并作一步', 'good')
      return { ok: true, reason: '' }
    }
    close()
    const texts = applyEffects([
      { type: 'stone', tier: region.tier, amount: 18 + region.tier * 8 },
      { type: 'material', id: 'herb', amount: 1 + region.tier }
    ])
    adv.addRegionPressure(region.id, 1)
    useUi().toast(`翻驿:${texts.join('、')} · 此地凶名 +1`, 'info')
    return { ok: true, reason: '' }
  }

  // ferry
  if (choiceId === 'cross') {
    if (!res.spendStone(gn(choice.costStone ?? 0))) return { ok: false, reason: '灵石不足' }
    const target = gridCellCount(region) - 2
    const visited = run.visited.includes(target) ? run.visited : [...run.visited, target]
    const route = [...(run.route ?? run.visited)]
    if (!route.includes(target)) route.push(target)
    const explored = refreshExplored({ ...run, pos: target, visited })
    patchGrid({ pos: target, visited, route, explored, pendingLandmark: null })
    useUi().toast('乘舟直抵关主之前', 'good')
    return { ok: true, reason: '' }
  }
  if (choiceId === 'retreat') {
    close()
    const out = extractRun('ferry', 0.8)
    return { ok: out.ok, reason: out.reason }
  }
  close()
  useUi().toast('离舟登岸,继续陆行', 'info')
  return { ok: true, reason: '' }
}

/**
 * 应战关主:校验段照抄旧 engageBoss(战术可拾 + 扣石 + 门派克制),
 * 战斗复用 runBattle(region, rng, true, rules)。胜利 → 通关并沿链进下一域。
 */
export function engageGridBoss(tacticId: string): { ok: boolean; reason: string } {
  const adv = useAdventure()
  const run = adv.grid
  if (!run) return { ok: false, reason: '当前不在诸域' }
  if (run.finished) return { ok: false, reason: '本关已通关' }
  if (run.extracted) return { ok: false, reason: '已携宝撤退' }
  const region = regionDef(run.regionId)
  if (!region) return { ok: false, reason: '无此地域' }
  if (run.pos !== gridCellCount(region) - 1) return { ok: false, reason: '尚未行至关主之处' }

  const tactic = tacticDef(tacticId)
  if (!tactic) return { ok: false, reason: '无此战术' }
  const gate = canPickTactic(tactic.id)
  if (!gate.ok) return { ok: false, reason: gate.reason }
  if (tactic.stoneCost && !useResources().spendStone(gn(tactic.stoneCost))) {
    return { ok: false, reason: '灵石不足' }
  }

  // 门派克制:本门渊源恰好克这只首领 → 并入一条克制规则(mergeRules 透传,undefined 即无加成)
  const sect = useSect()
  const counter = sect.sectId ? sectCounterRules(sect.sectId, region.boss) : undefined

  patchGrid({ bossTried: run.bossTried + 1 })
  const seed = ((Date.now() ^ (hashRegion(region.id) * 7919)) >>> 0) % HASH_MOD
  runBattle(region, createRandom(seed), true, mergeRules(tactic.rules, counter))

  const won = adv.lastBattle?.isBoss === true && adv.lastBattle.result.win === true
  const g = adv.grid
  if (!g) return { ok: true, reason: '' }
  if (won) {
    // 探幽走到关主才兑现:基础掉落已即时入袋,这里只补倍率那一段
    grantDeepBonus(run)
    patchGrid({ finished: true, battles: g.battles + 1, wins: g.wins + 1, lossStreak: 0 })
    advanceGridAfterBoss(region)
  } else {
    // 深入后失手:按「只保留 40%」清算本趟账本;深阶层数归零,避免一输再输层层剥皮。
    if ((run.deep ?? 0) > 0) {
      applyKeepRate(0.4)
      patchGrid({ battles: g.battles + 1, lossStreak: g.lossStreak + 1, deep: 0 })
      useUi().toast('深入失手:本趟战利只保留四成', 'bad')
    } else {
      patchGrid({ battles: g.battles + 1, lossStreak: g.lossStreak + 1 })
    }
  }
  return { ok: true, reason: '' }
}

/**
 * 通关本关:结算本趟战利账 → 沿 requireCleared 链自动进入下一域;无下一域则收尾。
 * 一区域 = 一关,故「击败 BOSS」即「破关」。
 */
export function advanceGridAfterBoss(region: RegionDef): void {
  const adv = useAdventure()
  const ui = useUi()
  // 本关战利账出账(与旧「退出历练」同一条结束路径),交给全局 ExploreSettle 呈现
  const done = adv.endSession(Date.now())
  if (done) {
    shareOutingWithFollower()
    ui.settlement = done
  }

  // 名场小图:探明即记入名场进度,不接下一域、不播章节收束;
  // 保留 grid(finished)与关主战报,让玩家看完再自行退回名场地图。
  const namedId = namedExploreMapId(region.id)
  if (namedId) {
    if (!adv.namedMaps.explored.includes(namedId)) {
      adv.namedMaps.explored = [...adv.namedMaps.explored, namedId]
    }
    const def = namedMapDef(namedId)
    const terrain = region.terrain ?? def?.explore.terrain ?? ''
    ui.toast(`${region.name}已探明${terrain ? ` · ${terrain}` : ''}`, 'good')
    return
  }

  // 主线剧情:通关本章末关 → 播「章节收束」(先于下一段的序章入队,顺序即因果)
  ui.pushStory(storyOnChapterClear(region.id, adv.seenStories))
  // 支线关:破关即开同阶支线(不进主线链,故不影响下面的下一域判定)
  unlockSideRegions(region.id)
  // `!r.side` 不能省 —— 见 core/sideQuest.ts 的说明
  const next = REGIONS.find((r) => !r.side && r.requireCleared === region.id)
  // 余波章下一关不自动接:终章未平 / 开关关闭时停在原地,别把人直接送进未解锁的章
  if (next && !postgameRegionLocked(next) && adv.unlocked.includes(next.id)) {
    // 关主战报要留给玩家看:startGridRegion 会清 lastBattle,故先存后还原。
    const bossReport = adv.lastBattle
    startGridRegion(next.id)
    adv.lastBattle = bossReport
    ui.toast(`破关 · 入「${next.name}」`, 'good')
    return
  }
  adv.grid = null
  adv.lastBattle = null
  // 末关之后没有下一域时,把「为什么到此为止」说清楚:余波章还在门槛后,不是诸域真走完了
  if (next && postgameRegionLocked(next)) ui.toast(`${region.name}已平 · ${postgameLockReason(next)}`, 'info')
  else ui.toast('诸域已通关', 'good')
}

/** 进度读数:已踩格数 / 总格数 */
export function gridProgress(run: GridRunState): { visited: number; total: number; at: number; ratio: number } {
  const region = regionDef(run.regionId)
  const total = region ? gridCellCount(region) : 0
  // 进度条按「当前所在第几格」算,不是按去重后的 visited.length:
  // 渡口乘舟会跳过中间格,若按走过几格算,人已到关主前,读数却还停在两格。
  const at = total > 0 ? Math.min(total, run.pos + 1) : 0
  return { visited: run.visited.length, total, at, ratio: total > 0 ? at / total : 0 }
}
