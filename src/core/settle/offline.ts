import type {
  AdventureSession, BuffInstance, CombatantSnap, EquipmentInstance, EventEffect, OfflineSummary, SpiritRoot
} from '@/types'
import type { RandomService } from '@/utils/random'
import { gn, gnAdd, gnValue, type GNum } from '@/utils/gnum'
import {
  AGE_YEARS_PER_HOUR, BATTLE_EXP_SECS, EXPLORE_BATTLE_INTERVAL, INSTANT_EXP_LAYER_CAP,
  OFFLINE_EFFICIENCY, OFFLINE_EVENT_CAP, OFFLINE_LORE_RATIO, OFFLINE_MIN_SECONDS
} from '@/data/constants'
import { DAILY_BATTLE_CAP } from '@/data/tables/battleConst'
import { MAPS, mapById } from '@/data/tables/maps'
import { dayNumberOf } from '@/core/daily'
import { regionDef } from '@/data/regions'
import { cfg } from '@/core/remoteConfig'
import { encounterPoolFor, enemyDef } from '@/data/enemies'
import { makeEnemySnap, sampleWinRate } from '@/core/combat'
import { afterWin } from '@/core/loot'
import { festivalStoneMult } from '@/core/festivals'
import { expFromSecs, stoneByTier } from '@/core/formulas'
import {
  deriveProsperity, isReviving, pageRankOfTier, prosperityYieldMult, suppressYield, type RegionStats
} from '@/core/worldMemory'
import { generateEquipmentAt } from '@/core/equipGen'
import { autoResolve, pickEvent, stoneFromEffect, type EventContext } from '@/core/eventEngine'
import { buffDef } from '@/data/buffs'
import { gongfaDef } from '@/data/gongfa'
import { petDef } from '@/data/pets'
import type { Posting } from '@/data/disciples'
import type { LoreEntry } from '@/data/materials'
import { dangerFactorFor, sessionRemainingFrom } from './explorationPure'
import { applyEventProgress } from './eventProgress'
import {
  produceResources, settleSectPointsPure, settleStudyPure, settleUpkeepPure, studyTickPure,
  tickPostingsPure, type StudyStateLike
} from './subsystems'
import { floorRewardMult, isBattleCapExempt, mapToRegion, settleMapBattlesPure, OFFLINE_LOOT_SIM_CAP } from './mapField'

// 离线结算的**纯核心**:服务端权威的落点。
//
// 与 core/offline.ts(客户端薄适配层)的分工:
//   · 本文件只接受一个显式状态切片 OfflineInput,产出 OfflineResult(增量 + 摘要);
//   · 不 import 任何 `@/stores/**`,不碰 localStorage/sessionStorage,
//     不出现裸 `Date.now()` 与 `Math.random()` —— rng 由 input 注入;
//   · 客户端 core/offline.ts 负责「读 store → 组装 input → 调本函数 → 把结果写回 store」,
//     服务端(server/)可直接 import 本文件,复用同一份公式。
//
// 纪律:全部数值路径与 core/offline.ts 逐位一致(离线 = 在线同一函数 × 更长 dt)。

/** 玩家侧状态切片(离线结算所需的最小集) */
export interface OfflinePlayerSlice {
  dead: boolean
  cultPerSec: number
  qiRegenPerSec: number
  qiCapValue: number
  petId: string
  dropRate: number
  expReq: GNum
  major: number
  luckPct: number
  speed: number
  offlineEfficiency: number
  explorationSpeed: number
  fortune: number
  /**
   * 灵根牌面(离线抽际遇也要按它加权)。
   *
   * 在线诸域走格子已把 roots 交给 eventEngine;离线这里缺一截,同一份存档在
   * 归来结算时会抽到「与在线不同的一池」。缺省 = 无亲和(旧调用点/服务端测试不受影响)。
   */
  roots?: readonly SpiritRoot[]
}

export interface OfflineInput {
  now: number
  started: boolean
  lastActiveAt: number
  /** 注入的随机源:同 seed 即同结果(服务端可复现) */
  rng: RandomService
  /** 面板真值快照(与在线同一 buildPlayerSnap 口径,由调用方组装) */
  playerSnap: CombatantSnap
  player: OfflinePlayerSlice
  resources: { spiritStone: GNum; qi: number }
  dongfu: { offlineCap: number; levels: Record<string, number>; frac: Record<string, number>; postings: Posting[] }
  cultivation: { studying: StudyStateLike | null; learned: Record<string, number>; buffs: BuffInstance[] }
  lore: { materials: Record<string, LoreEntry> }
  adventure: {
    session: AdventureSession | null
    seenOnceEvents: string[]
    eventChains: Record<string, number>
    pendingEventId: string
    suppressedRegions: string[]
    suppressedSince: Record<string, number>
    regionStats: Record<string, RegionStats>
  }
  world: {
    currentMapId: string
    maxFloorPerMap: Record<string, number>
    battleDay: number
    battleCount: number
  }
  sect: { joined: boolean; heldPoints: string[]; pointFrac: number; contribution: number }
  /**
   * 随行者的维持费(离线也要扣 —— 与在线 engine.tick 调同一个 settleUpkeepPure)。
   * upkeepPerHour 取自 companions.upkeepPerHour(道侣为 0);frac 是未满 1 的零头累积。
   */
  companion?: { id: string; sharedOutings: number; affinity: number; upkeepPerHour: number; upkeepFrac: number }
  /**
   * 蛋中孵化(§2.3egg 来路):离线期间也该破壳。
   * 此前只在 tick.ts 结算,离线归来蛋还在孵 —— 玩家白等一场。
   */
  incubating: { petId: string; endsAt: number } | null
}

/** 期望层面的敌人照面(离线不真打,按 OFFLINE_LORE_RATIO 折算;在线则每战都记一次) */
export interface ExpectedEncounter { wins: number; losses: number; name: string; regionId: string }

/** 需要写回 store 的增量 / 终值(纯数据,不含任何 store 引用) */
export interface OfflineWrites {
  /** 修为增量(累加后一次性 gainExp) */
  expDelta: GNum
  /** 寿元增量(毫秒时间口径换算;交 player.addAge 处理死亡) */
  ageDelta: number
  /** 结算后的灵石终值 */
  spiritStone: GNum
  /** 累计「灵石入账」(成就/结局账本,等价于 addStone 的 track) */
  stonesEarned: number
  /** 结算后的灵气终值 */
  qi: number
  herbDelta: number
  oreDelta: number
  wudaoDelta: number
  /** 灵泉台凝聚的仙元力增量(§9.1;走既有十一货币出口) */
  yuanDelta: number
  dustDelta: number
  /** 残页增量:rank -> n */
  pageDeltas: Record<number, number>
  coinDelta: number
  materials: Record<string, number>
  pills: Record<string, number>
  equipment: EquipmentInstance[]
  gems: Record<string, number>
  dongfuFrac: Record<string, number>
  postings: Posting[]
  studying: StudyStateLike | null
  learned: Record<string, number>
  buffs: BuffInstance[]
  loreMaterials: Record<string, LoreEntry>
  session: AdventureSession | null
  pendingEventId: string
  seenOnceEvents: string[]
  eventChains: Record<string, number>
  echoIds: string[]
  chainStages: { id: string; stage: number }[]
  unsuppressed: string[]
  worldBattleDay: number
  worldBattleCount: number
  /** 挂机推层:mapId -> 结算后的层数(只含本趟真的推进了的图;空 = 未推进) */
  worldFloors: Record<string, number>
  sectContribution: number
  sectPointFrac: number
  /** 是否需要触发「收队即同游」(随行者) */
  shareOuting: boolean
  /** 离线期间破壳的灵兽 id(§2.3;与在线 player.settleEggHatch 同一判定) */
  hatchedPetId: string
  /** 离线期间随行维持费的零头累积(未满1 石灵的那部分) */
  companionUpkeepFrac: number
  /** 随行者因盘缠耗尽而散伙:需要写回时置其 id,否则空串 */
  companionPartedId: string
  /**
   * 区域战绩增量(§3.2 残留缺口):挂机不涨区域战绩 → 镇压三判据永远差一点。
   * 在线每战调noteRegionFight;离线按期望胜/负场与期望回合数折算后一次性入账。
   */
  regionStats: Record<string, RegionStats>
  /** 期望层面的敌人照面:enemyId -> 胜/负场数(按 OFFLINE_LORE_RATIO 折算后) */
  enemyEncounters: Record<string, ExpectedEncounter>
  /** 计数器增量(离线期间攒够,写回时一次性 game.track;成就检查在离线末尾统一跑) */
  counterDeltas: Record<string, number>
}

export interface OfflineResult {
  /** 结算摘要;null = 本次无产出(未开局 / 离线过短) */
  summary: OfflineSummary | null
  /** 是否需要把 game.lastActiveAt 推到现在 */
  stampActive: boolean
  /** 需要写回的状态;null = 无状态变更(早退 / 身死) */
  writes: OfflineWrites | null
}

/** 累加材料账(materialId -> n),空值不动 */
function addCounts(bag: Record<string, number>, add: Record<string, number>) {
  for (const [id, n] of Object.entries(add)) {
    if (n > 0) bag[id] = (bag[id] ?? 0) + n
  }
}

function addCount(bag: Record<string, number>, id: string, n: number) {
  if (n > 0) bag[id] = (bag[id] ?? 0) + n
}

/** 计数增量(game.track 的纯侧等价:离线期间攒够,写回时一次性 track) */
function addCounter(w: OfflineWrites, name: string, n: number) {
  if (n > 0) w.counterDeltas[name] = (w.counterDeltas[name] ?? 0) + n
}

/**
 * 期望层面的敌人照面入账:离线走期望模型、不真打,故按 OFFLINE_LORE_RATIO 折算。
 * 在线每战都调一次 noteEnemyEncounter(胜 +1/败 +3 分),这里按折算后的场次入账,
 * 语义与在线一致(只是量按比例缩)。
 */
function recordExpectedEncounters(
  w: OfflineWrites, enemyId: string, name: string, regionId: string, wins: number, losses: number
) {
  const rw = Math.round(Math.max(0, wins) * OFFLINE_LORE_RATIO)
  const rl = Math.round(Math.max(0, losses) * OFFLINE_LORE_RATIO)
  if (rw <= 0 && rl <= 0) return
  const cur = w.enemyEncounters[enemyId] ?? { wins: 0, losses: 0, name, regionId }
  cur.wins += rw
  cur.losses += rl
  cur.name = name
  cur.regionId = regionId
  w.enemyEncounters[enemyId] = cur
}

/** 灵石入账唯一出口(与 resources.addStone 逐字等价:gnAdd + 记 stonesEarned) */
function addStone(w: OfflineWrites, g: GNum) {
  w.spiritStone = gnAdd(w.spiritStone, g)
  const v = Math.round(gnValue(g))
  if (v > 0) w.stonesEarned += v
}

/** 同类 buff 续时不叠加(与 cultivation.addBuff 逐字等价) */
function addBuffPure(buffs: BuffInstance[], defId: string, now: number): BuffInstance[] {
  const def = buffDef(defId)
  if (!def) return buffs
  const next = buffs.map((b) => ({ ...b }))
  const exist = next.find((b) => b.defId === defId)
  if (exist) exist.endsAt = Math.max(exist.endsAt, now) + def.durationSec * 1000
  else next.push({ defId, endsAt: now + def.durationSec * 1000 })
  return next
}

/** 际遇效果的纯落账(离线白名单:exp/stone/material/pill/buff/nothing) */
function applyEffectsPure(
  effects: EventEffect[], w: OfflineWrites, player: OfflinePlayerSlice, now: number, summary?: OfflineSummary
): string[] {
  const out: string[] = []
  for (const ef of effects) {
    switch (ef.type) {
      case 'exp': {
        const g = { m: player.cultPerSec * ef.secs, e: 0 }
        w.expDelta = gnAdd(w.expDelta, g)
        // 际遇修为单列:挂机战报的 battleExp 只记「每场结算」那一份,
        // 否则归来弹窗与离线断言都分不清多出来的修为从哪来。
        if (summary) summary.eventExp = gnAdd(summary.eventExp ?? { m: 0, e: 0 }, g)
        out.push('修为 +')
        break
      }
      case 'stone': {
        const g = stoneFromEffect(ef)!
        addStone(w, g)
        out.push(`灵石 +${Math.round(gnValue(g))}`)
        break
      }
      case 'material':
        if (ef.id === 'herb') { w.herbDelta += ef.amount; out.push('灵草 +') }
        else { w.oreDelta += ef.amount; out.push('矿石 +') }
        break
      case 'buff':
        w.buffs = addBuffPure(w.buffs, ef.id, now)
        out.push('状态')
        break
      case 'pill':
        addCount(w.pills, ef.id, ef.amount)
        out.push('丹药 +')
        break
      // 白名单外(equipment/gongfa/pet)离线不会收到;保持 no-op 与在线口径一致
      default:
        break
    }
  }
  return out
}

/** 离线拾得的功法残卷:记进 learned 并留一句摘要(已学过则不动) */
function learnLootGongfa(w: OfflineWrites, id: string, summary: OfflineSummary): void {
  if (w.learned[id]) return
  const def = gongfaDef(id)
  if (!def) return
  w.learned[id] = 1
  summary.notes.push(`拾得功法残卷「${def.name}」`)
}

/**
 * 一场战利并入离线账:**w 侧写入 + summary 侧清点**。
 *
 * 两处 afterWin 循环(地图挂机 / 在途历练)共用这一份 —— 此前二者逐行重复,
 * 且都只写 w、不写 summary:装备/丹药/宝石在归来弹窗里一件也看不到,
 * 战斗掉的灵材也没并进 summary.materials(只在 w.materials 里悄悄入账)。
 */
function accumulateLoot(w: OfflineWrites, summary: OfflineSummary, loot: ReturnType<typeof afterWin>): void {
  addStone(w, loot.stone)
  summary.stone = gnAdd(summary.stone, loot.stone)
  if (loot.herb) w.herbDelta += loot.herb
  if (loot.ore) w.oreDelta += loot.ore
  if (loot.materials) {
    addCounts(w.materials, loot.materials)
    if (!summary.materials) summary.materials = {}
    addCounts(summary.materials, loot.materials)
  }
  if (loot.pill) {
    addCount(w.pills, loot.pill, 1)
    if (!summary.pills) summary.pills = {}
    addCount(summary.pills, loot.pill, 1)
  }
  if (loot.equipment) {
    w.equipment.push(loot.equipment)
    if (!summary.equipment) summary.equipment = []
    summary.equipment.push(loot.equipment)
  }
  if (loot.gems) {
    addCounts(w.gems, loot.gems)
    if (!summary.gems) summary.gems = {}
    addCounts(summary.gems, loot.gems)
  }
  if (loot.gongfa) learnLootGongfa(w, loot.gongfa, summary)
}

function emptyWrites(input: OfflineInput): OfflineWrites {
  return {
    expDelta: { m: 0, e: 0 },
    ageDelta: 0,
    spiritStone: { ...input.resources.spiritStone },
    stonesEarned: 0,
    qi: input.resources.qi,
    herbDelta: 0,
    oreDelta: 0,
    wudaoDelta: 0,
    yuanDelta: 0,
    dustDelta: 0,
    pageDeltas: {},
    coinDelta: 0,
    materials: {},
    pills: {},
    equipment: [],
    gems: {},
    dongfuFrac: { ...input.dongfu.frac },
    postings: input.dongfu.postings.map((p) => ({ ...p })),
    studying: input.cultivation.studying ? { ...input.cultivation.studying } : null,
    learned: { ...input.cultivation.learned },
    buffs: input.cultivation.buffs.map((b) => ({ ...b })),
    loreMaterials: { ...input.lore.materials },
    session: input.adventure.session ? { ...input.adventure.session } : null,
    pendingEventId: input.adventure.pendingEventId,
    seenOnceEvents: [...input.adventure.seenOnceEvents],
    eventChains: { ...input.adventure.eventChains },
    echoIds: [],
    chainStages: [],
    unsuppressed: [],
    worldBattleDay: input.world.battleDay,
    worldBattleCount: input.world.battleCount,
    worldFloors: {},
    sectContribution: input.sect.contribution,
    sectPointFrac: input.sect.pointFrac,
    shareOuting: false,
    hatchedPetId: '',
    companionUpkeepFrac: input.companion?.upkeepFrac ?? 0,
    companionPartedId: '',
    // 区域战绩整份带出(离线在其上原地折算,写回时整体覆盖 —— 与在线 noteRegionFight 同口径)
    regionStats: { ...input.adventure.regionStats },
    enemyEncounters: {},
    counterDeltas: {}
  }
}

/**
 * 区域战绩折算入账(§3.2 残留缺口的修法)。
 *
 * 在线是每战调`adventure.noteRegionFight`(指数移动平均);离线不真打,故:
 *   · 场次按 wins/losses 的期望值折算(与 enemyEncounters 同一 OFFLINE_LORE_RATIO 口径)
 *   · 回合数取该阶的**期望回合**(胜场用 1/(winRate) 量级,败场给上限附近的值)
 *   · 承伤取期望值 —— 胜场按残余血量折算,败场按 1(打到底)
 *
 * 为什么必须补:镇压的三条判据(阵数 / 均回合 / 均承伤)全读这份账。
 * 离线不记 ⇒ 挂机为主的玩家永远差最后一步,镇压产出形同虚设。
 */
function recordRegionFights(
  w: OfflineWrites, regionId: string, wins: number, losses: number,
  avgRoundsWin: number, avgRoundsLoss: number, dmgWin: number, now: number
) {
  const rw = Math.round(Math.max(0, wins) * OFFLINE_LORE_RATIO)
  const rl = Math.round(Math.max(0, losses) * OFFLINE_LORE_RATIO)
  if (rw <= 0 && rl <= 0) return
  const cur = w.regionStats[regionId] ?? { totalFights: 0, avgRounds: 0, avgDamageTakenPct: 0, consecutiveWins: 0, lastUpdateAt: now }
  const n = cur.totalFights + rw + rl
  // 与在线 noteRegionFight 逐字同口径的指数移动平均
  const avgRounds = (cur.avgRounds * cur.totalFights + avgRoundsWin * rw + avgRoundsLoss * rl) / n
  const avgDamageTakenPct =
    (cur.avgDamageTakenPct * cur.totalFights + dmgWin * rw + 1 * rl) / n
  w.regionStats[regionId] = {
    totalFights: n,
    avgRounds,
    avgDamageTakenPct,
    // 连胜:离线期间只要有败场就归零(在线逐战同理,末态一致)
    consecutiveWins: rl > 0 ? 0 : cur.consecutiveWins + rw,
    lastUpdateAt: now
  }
}

/** 地图当前层数(与 world.floorOf 同口径,纯计算) */
function floorOfPure(mapId: string, maxFloorPerMap: Record<string, number>): number {
  const map = mapById(mapId)
  const max = map?.floors ?? 1
  const raw = maxFloorPerMap[mapId] ?? 1
  return Math.min(max, Math.max(1, Math.floor(raw)))
}

/**
 * 一批际遇的离线代拍板(地图挂机与在途历练共用)。
 *
 * 抽 → 代选默认项 → 落账 → 记 once / 推链 / 记回响,与在线 settleEventProgress 同一份账。
 * 成长型馈赠(功法)不代拍板:这一程索性不替玩家领,留着他自己在线上亲历 ——
 * 若照常收尾,once 标记会把这场际遇吃掉,那部功法就永远拿不到了。
 */
function resolveIdleEvents(
  tags: string[], count: number, input: OfflineInput,
  w: OfflineWrites, summary: OfflineSummary, player: OfflinePlayerSlice
): void {
  for (let i = 0; i < count; i++) {
    const ctx: EventContext = {
      major: player.major,
      luckPct: player.luckPct,
      stoneOwned: Math.floor(gnValue(w.spiritStone)),
      seenOnceIds: w.seenOnceEvents,
      eventChains: w.eventChains,
      companion: input.companion,
      roots: player.roots
    }
    const ev = pickEvent(ctx, tags, input.rng)
    if (!ev) break
    const { outcome, applied, skipped } = autoResolve(ev, ctx, input.rng)
    if (skipped.some((e) => e.type === 'gongfa')) continue
    applyEffectsPure(applied, w, player, input.now, summary)
    // 回响单独成列:notes 是系统提示(深探到几层/超日上限…),归来弹窗只显示前几条;
    // 际遇动辄十几二十条,混进去会把系统提示全挤没。
    if (!summary.eventNotes) summary.eventNotes = []
    summary.eventNotes.push(outcome.text)
    const prog = applyEventProgress(ev, ev.choices.findIndex((c) => c.isDefault), w.seenOnceEvents, w.eventChains)
    w.seenOnceEvents = prog.seenOnceEvents
    w.eventChains = prog.eventChains
    if (prog.chainStage) w.chainStages.push(prog.chainStage)
    if (prog.echoId) w.echoIds.push(prog.echoId)
  }
}

/** 无在途历练:按所在地图逐层逐场结算(§2.4/§10.3) */
function settleMapFieldPure(input: OfflineInput, capSec: number, w: OfflineWrites, summary: OfflineSummary): void {
  const now = input.now
  // world.ensureDaily(now):跨日则打怪次数归零
  const day = dayNumberOf(now)
  if (w.worldBattleDay !== day) { w.worldBattleDay = day; w.worldBattleCount = 0 }

  const map = mapById(input.world.currentMapId) ?? MAPS[0]
  if (!map || !map.offlineSettle) return

  const player = input.player
  const floor = floorOfPure(map.id, input.world.maxFloorPerMap)
  const exempt = isBattleCapExempt(map.countsTowardDailyCap)
  const r = settleMapBattlesPure(map, floor, capSec, player.speed, w.worldBattleCount, exempt)

  summary.mapId = map.id
  summary.mapName = map.name
  // 层数如实报「本趟探到的最深处」:归来弹窗里能看到这几小时的扎根进度
  summary.floor = r.floorAfter
  summary.overflow = (summary.overflow ?? 0) + r.overflow
  if (r.battles <= 0) {
    if (r.overflow > 0) summary.notes.push(`超日上限,${r.overflow} 场无收益`)
    return
  }
  // 层深推进写回(§10.3):此前只在解锁下一图时置 1,之后无人推进 —— floors 与 3 倍加成全是死数据
  if (r.floorAfter > floor) {
    w.worldFloors[map.id] = r.floorAfter
    summary.notes.push(
      `挂机深探至第 ${r.floorAfter} 层(本图下轮收益 ×${floorRewardMult(r.floorAfter, map.floors).toFixed(2)})`
    )
  }

  summary.battles = r.battles
  summary.wins = r.battles
  // 挂机图的每一场都算胜场(与在线 game.track('battleWins') 同键;成就在离线末尾统一检查)
  addCounter(w, 'battleWins', r.battles)
  summary.battleExp = gnAdd(summary.battleExp ?? { m: 0, e: 0 }, r.exp)
  w.expDelta = gnAdd(w.expDelta, r.exp)
  if (r.coin > 0) {
    w.coinDelta += r.coin
    summary.coin = (summary.coin ?? 0) + r.coin
  }

  const region = mapToRegion(map)
  // 离线认知/宿敌:挂机图用「本图点名的遭遇池」在期望层面记照面(不真打,故按比例)。
  //
  // 注意这里**不走 encounterPoolFor**:那个函数的语义是「区域点名的 2 种 ∪ 同阶野怪」,
  // 是给 data/regions 那种只点名两只小怪的区域用的补池手段 —— 它按 tier 派生,
  // 于是**同阶四张图派生结果必然相同**,恰好把刚做的差异化又抹平。
  // 地图侧已有专属配置(MAP_ENCOUNTERS),直接用点名的即可。
  //
  // 场次按池内人数均分(余数给前几位)。此前只记 enemies[0],于是每张图点名的
  // 第二种小怪在挂机玩家的图鉴里永远是 0 —— 「这地方住着什么」有一半落不了地。
  const roster = region.enemies.filter((id) => enemyDef(id))
  if (roster.length > 0) {
    const per = Math.floor(r.battles / roster.length)
    const extra = r.battles % roster.length
    roster.forEach((id, i) => {
      const def = enemyDef(id)!
      recordExpectedEncounters(w, def.id, def.name, region.id, per + (i < extra ? 1 : 0), 0)
    })
  }
  const sim = Math.min(r.battles, OFFLINE_LOOT_SIM_CAP)
  for (let i = 0; i < sim; i++) {
    const loot = afterWin(region, input.rng, {
      petId: player.petId, rewardMult: 1, dropRatePct: player.dropRate,
      fortunePct: player.fortune,
      festivalStoneMult: festivalStoneMult(now),
      now,
      major: player.major, gongfaOwned: Object.keys(w.learned),
      cultPerSec: player.cultPerSec, expReq: player.expReq
    })
    accumulateLoot(w, summary, loot)
  }

  // 地图专属际遇:48 张图的 tags 此前经 mapToRegion 产出 eventTags 后没有任何消费方,
  // 于是「一张图一副地志」全成了死内容。比例与在途历练一致(每 100 场约 18 次际遇)。
  const eventN = Math.min(OFFLINE_EVENT_CAP, Math.round(r.battles * 0.18))
  summary.events = eventN
  resolveIdleEvents(region.eventTags, eventN, input, w, summary, player)

  // world.recordBattles(r.battles)
  const want = Math.max(0, Math.floor(r.battles))
  const allowed = Math.max(0, DAILY_BATTLE_CAP - w.worldBattleCount)
  const counted = Math.min(want, allowed)
  if (counted > 0) w.worldBattleCount += counted
  if (r.overflow > 0) summary.notes.push(`超日上限,${r.overflow} 场无收益`)
}

/**
 * 纯离线结算:入参显式携带状态切片、now 与 rng,返回增量与摘要。
 * 同 now + 同 seed → 同结果;服务端可直接复用。
 */
export function settleOfflinePure(input: OfflineInput): OfflineResult {
  if (!input.started || !input.lastActiveAt) return { summary: null, stampActive: false, writes: null }
  const now = input.now
  const dt = Math.max(0, (now - input.lastActiveAt) / 1000)
  if (dt < OFFLINE_MIN_SECONDS) return { summary: null, stampActive: true, writes: null }

  const player = input.player
  const w = emptyWrites(input)

  const capSec = Math.min(dt, input.dongfu.offlineCap * 3600)
  // 洞府「离线效率」词条与全局基准相加(原作 OFFLINE_EFFICIENCY + mods.offlineEfficiency 口径)
  // 后台可调数值 `offlineRate` 的接入点之一(另一处在 mapField.ts 的地图挂机),
  // 乘在**合计效率**上:既压基准也压洞府加成,语义就是「离线收益倍率」。
  const effSec = capSec * (OFFLINE_EFFICIENCY + Math.max(0, player.offlineEfficiency)) * cfg('offlineRate')

  const summary: OfflineSummary = {
    seconds: dt, cappedSeconds: capSec, capped: dt > capSec,
    exp: { m: 0, e: 0 }, qi: 0, herb: 0, ore: 0, wudao: 0, yuan: 0,
    stone: { m: 0, e: 0 }, ageYears: 0, battles: 0, wins: 0, events: 0,
    battleExp: { m: 0, e: 0 }, coin: 0, overflow: 0, notes: []
  }

  if (player.dead) {
    summary.notes.push('身死道消,离线不产')
    return { summary, stampActive: true, writes: null }
  }

  // 修为:同一 cultPerSec
  const expGain = { m: player.cultPerSec * effSec, e: 0 } as GNum
  w.expDelta = gnAdd(w.expDelta, expGain)
  summary.exp = expGain

  // 灵气
  const qiGain = player.qiRegenPerSec * effSec
  w.qi = Math.min(player.qiCapValue, input.resources.qi + qiGain)
  summary.qi = qiGain

  // 闭关参悟:按真实 now 结算、不乘 effSec(与在线同一 settleStudy)
  const study = settleStudyPure(input.cultivation.studying, input.cultivation.learned, now, (id) => !!gongfaDef(id))
  w.studying = study.studying
  w.learned = study.learned
  if (study.completed) {
    // 只记提示,不写 studyCompleted —— 这个字段的唯一语义是「藏经阁通读了几门」
    // (见 types 注释与原生浮层的「藏经阁通读 N 门」)。参悟完成若也 +1,
    // 会被下面藏经阁那行 `summary.studyCompleted = st.completed` 覆盖掉,
    // 结果是参悟完整的这一趟回来显示「通读 0 门」,两笔账互相抹平。
    summary.notes.push(`参悟有成:练至 ${study.leveled} 层`)
  }

  // 蛋中孵化(§2.3):按真实 now 结算、不乘 effSec —— 与在线 player.settleEggHatch 同一判定。
  // 此前离线不结算,玩家归来蛋还在孵。这一条与参悟是同一「绝对时刻」口径的两种用途。
  if (input.incubating && now >= input.incubating.endsAt) {
    const pid = input.incubating.petId
    if (petDef(pid)) {
      w.hatchedPetId = pid
      summary.notes.push(`兽卵破壳:「${petDef(pid)!.name}」向你低下头`)
    }
  }

  // 洞府(produce 与在线 tick 同一实现)
  w.postings = tickPostingsPure(input.dongfu.postings, effSec)
  const produced = produceResources(input.dongfu.levels, input.dongfu.frac, w.postings, effSec)
  w.dongfuFrac = produced.frac
  w.herbDelta += produced.herb
  w.oreDelta += produced.ore
  w.wudaoDelta += produced.wudao
  w.yuanDelta += produced.yuan
  addCounts(w.materials, produced.materials)
  Object.assign(summary, {
    herb: produced.herb, ore: produced.ore, wudao: produced.wudao,
    yuan: produced.yuan,
    materials: produced.materials
  })

  // 藏经阁抄经:与在线 engine.tick 调同一个 studyTick(同一个 fracRef 口径)
  const libraryLv = input.dongfu.levels['library'] ?? 0
  if (libraryLv > 0) {
    const st = studyTickPure(input.lore.materials, w.dongfuFrac['wudao'] ?? 0, effSec, libraryLv)
    w.loreMaterials = st.materials
    w.dongfuFrac = { ...w.dongfuFrac, wudao: st.frac }
    summary.studyCompleted = st.completed
  }

  // 历练期望结算:胜率取样 → 遭遇数 × 胜场 → 逐场真 roll(白名单事件自动代拍板)
  const sessionIn = input.adventure.session
  if (sessionIn) {
    const region = regionDef(sessionIn.regionId)
    if (region) {
      const simSec = Math.min(capSec, sessionRemainingFrom(sessionIn.startedAt, now))
      const encounters = Math.floor(simSec / (EXPLORE_BATTLE_INTERVAL / (1 + player.explorationSpeed)))
      const mob = enemyDef(input.rng.pick(encounterPoolFor(region.enemies, region.tier)))
      const winRate = sampleWinRate(input.playerSnap, makeEnemySnap(mob, dangerFactorFor(region, player.petId)), input.rng, 3)
      const battles = Math.round(encounters * (1 - 0.18))
      const wins = Math.round(battles * winRate)
      // 离线认知/宿敌:在途历练同样按期望记照面(不真打,按 OFFLINE_LORE_RATIO 折算)
      recordExpectedEncounters(w, mob.id, mob.name, region.id, wins, battles - wins)
      // 区域战绩(§3.2 残留缺口):挂机也要涨,否则镇压三判据对挂机玩家永远差一点。
      // 期望回合:胜场按 1/winRate 反推(赢不了就得打更久),败场给 8 场上限;
      // 期望承伤:胜场按「赢得越勉强伤得越重」折算,败场恒为 1。
      const expRoundsWin = Math.min(12, Math.max(1, 1 / Math.max(0.1, winRate)))
      const expDmgWin = Math.min(0.95, 0.25 + (1 - winRate) * 0.7)
      recordRegionFights(w, region.id, wins, battles - wins, expRoundsWin, 8, expDmgWin, now)
      addCounter(w, 'battleWins', wins)
      summary.battles = battles
      summary.wins = wins
      for (let i = 0; i < Math.min(wins, 120); i++) {
        const loot = afterWin(region, input.rng, {
          petId: player.petId, rewardMult: 1, dropRatePct: player.dropRate,
          fortunePct: player.fortune,
          festivalStoneMult: festivalStoneMult(now),
          now,
          major: player.major, gongfaOwned: Object.keys(w.learned),
          cultPerSec: player.cultPerSec, expReq: player.expReq
        })
        accumulateLoot(w, summary, loot)
        // 期望模式只补「胜场额外修为」与灵石;基础修炼已在 cultPerSec×effSec 计过
        w.expDelta = gnAdd(w.expDelta, expFromSecs(player.expReq, BATTLE_EXP_SECS, player.cultPerSec, INSTANT_EXP_LAYER_CAP))
      }
      const events = Math.min(OFFLINE_EVENT_CAP, Math.round(encounters * 0.18))
      summary.events = events
      resolveIdleEvents(region.eventTags, events, input, w, summary, player)
      w.session = { ...sessionIn }
      w.session.encounters += encounters
      w.session.wins = w.session.wins + wins
      w.session.lastEncounterAt = now
      w.pendingEventId = ''
      // 1 小时用尽:离线里也替玩家收队出账(收队即同游一次,与在线同一个出口)
      if (simSec < capSec) {
        w.session = null
        w.shareOuting = true
        summary.notes.push('历练满一时辰,已自动结算')
      }
    }
  } else {
    settleMapFieldPure(input, capSec, w, summary)
  }

  // 镇压之地:按未封顶的 capSec 计时入账(兴衰倍率照算;72 小时无活动则解除)
  if (input.adventure.suppressedRegions.length) {
    const hours = capSec / 3600
    for (const rid of [...input.adventure.suppressedRegions]) {
      const since = input.adventure.suppressedSince[rid]
      if (isReviving(since, now)) {
        w.unsuppressed.push(rid)
        summary.notes.push('镇压之地久无来往,已自行解除')
        continue
      }
      const region = regionDef(rid)
      if (!region) continue
      const stats = input.adventure.regionStats[rid]
      const recall = deriveProsperity({
        totalWins: stats?.totalFights ?? 0,
        hasSuppressed: true,
        suppressedAt: since,
        lastActivityAt: stats?.lastUpdateAt ?? now,
        now
      })
      const mult = prosperityYieldMult(recall.prosperity)
      // 灵石:线性 × 兴衰
      const st = stoneByTier(region.tier, Math.round(150 * hours * mult))
      addStone(w, st)
      summary.stone = gnAdd(summary.stone, st)
      // 物产:线性 × 兴衰
      const y = suppressYield(region.eventTags, region.tier)
      if (y) {
        const amount = Math.floor(y.perHour * hours * mult)
        if (amount > 0) {
          if (y.resource === 'herb') w.herbDelta += amount
          else if (y.resource === 'ore') w.oreDelta += amount
          else if (y.resource === 'page') addCount(w.pageDeltas, String(pageRankOfTier(region.tier)), amount)
          else w.dustDelta += amount
          summary.notes.push(`${region.name}镇压产出:${y.name} +${amount}`)
        }
      }
      // 装备:按次数期望产出
      const expect = 0.4 * hours
      const count = Math.floor(expect) + (input.rng.chance(expect - Math.floor(expect)) ? 1 : 0)
      for (let i = 0; i < Math.min(count, 40); i++) {
        const eq = generateEquipmentAt(region.tier, input.rng, now)
        w.equipment.push(eq)
        if (!summary.equipment) summary.equipment = []
        summary.equipment.push(eq)
      }
      if (count > 0) summary.notes.push(`${region.name}镇压产出:器物 ×${count}`)
    }
  }

  // 宗门资源点:与在线 engine.tick 调同一个 settleSectPoints
  if (input.sect.joined) {
    const r = settleSectPointsPure(
      input.sect.heldPoints, input.sect.pointFrac, input.sect.contribution, effSec,
      (rid) => regionDef(rid)?.tier ?? 1
    )
    w.sectContribution = r.contribution
    w.sectPointFrac = r.pointFrac
    if (r.gained > 0) summary.notes.push(`宗门资源点:贡献 +${r.gained}`)
  }

  // 随行维持费:与在线 engine.tick 调同一个 settleUpkeepPure。
  // 放在**全部收入入账之后**才扣 —— 在线是一拍一拍扣,离线是一次扣总额,
  // 扣的时点不同但总额与散伙判定一致(付不出就是散伙,不默默欠账)。
  // 此前离线完全不扣,离线越久越划算 —— 那是白送的好处,不是设计。
  if (input.companion && input.companion.upkeepPerHour > 0) {
    const owned = Math.floor(gnValue(w.spiritStone))
    const up = settleUpkeepPure(input.companion.upkeepPerHour, w.companionUpkeepFrac, effSec, owned)
    w.companionUpkeepFrac = up.frac
    if (up.cost > 0) {
      w.spiritStone = gnAdd(w.spiritStone, gn(-up.cost))
      summary.notes.push(`同行盘缠:${up.cost} 灵石`)
    }
    if (up.parted) {
      w.companionPartedId = input.companion.id
      summary.notes.push('同行者盘缠耗尽,就此别过')
    }
  }

  // buff 过期:与在线 cult.pruneBuffs(now) 同一口径(离线期间过期的此刻清掉,
  // 不再等归来后第一个 tick —— ROADMAP §3.3 的那处不一致)
  w.buffs = w.buffs.filter((b) => b.endsAt > now)

  // 寿元:未封顶真实时间
  const age = (dt / 3600) * AGE_YEARS_PER_HOUR
  w.ageDelta = age
  summary.ageYears = age

  return { summary, stampActive: true, writes: w }
}
