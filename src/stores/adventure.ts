import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { AdventureSession, CombatResult, GridRunState, NamedMapProgress, SecretRealmState, TeamDungeonState } from '@/types'
import type { EventMemory, NemesisRecord, RegionStats } from '@/core/worldMemory'
import { persistConfig } from '@/utils/storage'
import { START_REGION, regionDef } from '@/data/regions'
import { secretRealmDef } from '@/data/secretRealms'
import { teamDungeonDef } from '@/data/teamDungeons'
import { hellKey, namedMapDef, parseHellKey, type NamedMapDef } from '@/data/namedMaps'
import { EXPLORE_SESSION_SEC } from '@/data/constants'
import { chainDef } from '@/data/chains'
import { regionTributes, tributeHasAnyUse, tributeUseLimit } from '@/data/regionTributes'
import { gridCellCount, GRID_LANDMARK_TYPES } from '@/data/grid'
import { eventDef } from '@/data/events'
import { storyDef } from '@/data/story'
import { gnValue, type GNum } from '@/utils/gnum'
import type { DaoistQuality } from '@/data/companions'
import { useGame } from './game'

// 历练分片:只存「状态」;推进逻辑在 core/exploration.ts。
// 在途会话离线不动(原作 offlineScope 红线):归来结算只结算,不改写会话本体。

export interface LastBattleView {
  enemyName: string
  enemyId: string
  isBoss: boolean
  result: CombatResult
  at: number
  lootText: string
  /**
   * 残魂入场白:再遇「已雪耻」的宿敌时,以 ghostLeadIn 顶替常规入场白。
   * 未雪耻 / 无宿敌记录时为空 —— 战报仍从第一回合照旧开始,不占版面。
   */
  leadIn?: string
}

/** 一次历练的账本:自由退出/满 1 小时结算都读这份,不重算 */
export interface ExploreTally {
  startedAt: number
  seconds: number
  capSeconds: number
  battles: number
  wins: number
  events: number
  stone: GNum
  exp: GNum
  equipmentCount: number
  pillCount: number
  herb: number
  ore: number
  /** 本次历练顺手拾得的人物卡张数 */
  cards?: number
  /** 这批人物卡的档位(随大境界,一次历练内不变,故只记一份) */
  cardQuality?: DaoistQuality
  /** 本次历练的连败场数(供结算显示) */
  fails?: number
  /** 本次历练遇见了几个人 */
  companions?: number
}

const emptyTally = (now: number): ExploreTally => ({
  startedAt: now, seconds: 0, capSeconds: EXPLORE_SESSION_SEC,
  battles: 0, wins: 0, events: 0,
  stone: { m: 0, e: 0 }, exp: { m: 0, e: 0 },
  equipmentCount: 0, pillCount: 0, herb: 0, ore: 0, fails: 0
})

export const useAdventure = defineStore('adventure', () => {
  const unlocked = ref<string[]>([START_REGION])
  const cleared = ref<string[]>([])
  const session = ref<AdventureSession | null>(null)
  /** 诸域·走格子探索的在途状态:null = 未在诸域(旧档无此字段 → 默认 null,零迁移) */
  const grid = ref<GridRunState | null>(null)
  const lastBattle = ref<LastBattleView | null>(null)
  const pendingEventId = ref<string>('')
  const pendingEventSince = ref(0)
  const seenOnceEvents = ref<string[]>([])
  const regionWins = ref<Record<string, number>>({})
  /** 区域凶名(走格地标失败累积):只影响该区域敌势,不新增货币,也不跨区域传染 */
  const regionPressure = ref<Record<string, number>>({})
  /**
   * 荒驿问土:主线地域 → 已领到的土贡 materialId。
   * 每个地域只问一次;旧档无此字段 → 空账,不补发。随转世清空(一世一回)。
   */
  const postTributes = ref<Record<string, string>>({})
  /**
   * 土贡入炉:某味土贡已入过几次炉。
   * 上限 = 该味被几处地域列为土贡(同味多产地各给一次资格),故不是简单的 0/1。
   * 一世一清 —— 土贡是这一世问来的,转世后重新问、重新用。
   */
  const tributeUses = ref<Record<string, number>>({})
  /** 世界记忆:区域战绩(三判据的原料)、已镇压之地与镇压时刻、宿敌名册 */
  const regionStats = ref<Record<string, RegionStats>>({})
  const suppressedRegions = ref<string[]>([])
  const suppressedSince = ref<Record<string, number>>({})
  const nemeses = ref<NemesisRecord[]>([])
  const tally = ref<ExploreTally | null>(null)
  /** 秘境在途状态(可跨会话续行) */
  const secretRealm = ref<SecretRealmState | null>(null)
  /** 组队副本在途状态(与秘境互斥;旧档无此字段 → 默认 null,零迁移) */
  const teamDungeon = ref<TeamDungeonState | null>(null)
  /**
   * 名场地图进度(§10.2):已游历 / 已破地狱层 / 已探明小图。
   * 旧档无此字段 → 默认空(零迁移);与章节进度同生命周期,转世清空。
   */
  const namedMaps = ref<NamedMapProgress>({ visited: [], hellCleared: [], explored: [] })
  /**
   * 双人秘境首通表(sr_tongxin 等带 firstClearStory 的秘境 id)。
   * 一世一份 —— 首通剧情每次转世各看一次,故随 resetForRebirth 清空。
   */
  const duoFirstClear = ref<string[]>([])
  /** 奇缘链进度:chainId -> 已走到第几程(跨世保留 —— 「缘分」的语义) */
  const eventChains = ref<Record<string, number>>({})
  /** 图鉴:见过的回响事件(链走完后世界改变的那批;跨世保留 —— 见过就是见过) */
  const seenEchoEvents = ref<string[]>([])
  /**
   * 主线剧情已看表:序章/关卡简报/章节收束的 id。
   * 跨世保留(与 eventChains/seenEchoEvents 同属「认知」),转世后不重读同一段。
   */
  const seenStories = ref<string[]>([])
  /**
   * 事件余波:这一世的际遇记忆(哪场做过、选了哪项、余波是否已现)。
   * 属于「世界记忆」—— 与前世的瓜葛随世了结,故随 resetForRebirth 清空
   * (跨世保留的是认知与缘分,见 eventChains/seenEchoEvents)。
   */
  const eventMemories = ref<Record<string, EventMemory>>({})
  /** 途中遇见的同游者(待玩家在页面里处置:交谈或作别) */
  const pendingCompanionId = ref<string>('')
  const pendingCompanionSince = ref(0)

  function startSession(regionId: string, now: number) {
    session.value = {
      regionId, mode: 'explore', startedAt: now, lastEncounterAt: now,
      battles: 0, wins: 0, encounters: 0, events: 0, lossStreak: 0
    }
    tally.value = emptyTally(now)
    lastBattle.value = null
  }

  /**
   * 只开一本战利账(不写 session)—— 供诸域格子模式使用。
   * 格子模式**从不写 session**(离线主结算依赖 session,见 core/settle/offline),
   * 但本趟战利仍需一本账收口,故单开这一条:记账用 tally,endSession 出账。
   */
  function startTally(now: number) {
    tally.value = emptyTally(now)
  }

  /** 收队出账:返回本次账本供调用方弹结算 UI(结算数据不落存档,交给 ui 分片) */
  function endSession(now: number): ExploreTally | null {
    let out: ExploreTally | null = null
    if (tally.value) {
      // 已用时长以 session.startedAt 为准(tally 与 session 正常同步;此处的兜底防脱钩)
      const from = session.value ? session.value.startedAt : tally.value.startedAt
      tally.value.seconds = (now - from) / 1000
      out = tally.value
    }
    session.value = null
    tally.value = null
    return out
  }

  function resetForRebirth() {
    unlocked.value = [START_REGION]
    cleared.value = []
    session.value = null
    grid.value = null
    lastBattle.value = null
    pendingEventId.value = ''
    pendingEventSince.value = 0
    pendingCompanionId.value = ''
    pendingCompanionSince.value = 0
    seenOnceEvents.value = []
    regionWins.value = {}
    regionStats.value = {}
    regionPressure.value = {}
    postTributes.value = {}
    tributeUses.value = {}
    suppressedRegions.value = []
    suppressedSince.value = {}
    nemeses.value = []
    tally.value = null
    secretRealm.value = null
    teamDungeon.value = null
    // 名场与章节进度同生命周期:这一世的章节清了,名场也重开
    namedMaps.value = { visited: [], hellCleared: [], explored: [] }
    duoFirstClear.value = []
    // 事件余波属「世界记忆」:前世的际遇瓜葛随世了结
    eventMemories.value = {}
    // eventChains 刻意不清:缘分跨世保留
  }

  /** 推进某条链到第几程;endsChain 时直接推到链尾 */
  function setChainStage(chainId: string, stage: number) {
    const prev = eventChains.value[chainId] ?? 0
    eventChains.value = { ...eventChains.value, [chainId]: stage }
    // 链走完(含断缘推到链尾)记一次完成:成就「缘故一场」与结局「证道」都认这笔真实计数。
    // prev 已在链尾则不再记 —— 同一条链只完成一次,重复推进不重复记账。
    const c = chainDef(chainId)
    if (c && prev < c.stages.length && stage >= c.stages.length) {
      useGame().track('chainsDone')
      useGame().noteLifeChain(chainId)
    }
  }
  function advanceChain(chainId: string) {
    setChainStage(chainId, (eventChains.value[chainId] ?? 0) + 1)
  }
  function endChain(chainId: string, totalStages: number) {
    setChainStage(chainId, totalStages)
  }

  /** 图鉴:记一次回响事件照面(在线选择与离线代拍板都走 settleEventProgress,单点收录) */
  function recordEchoSeen(eventId: string) {
    if (typeof eventId !== 'string' || !eventId || seenEchoEvents.value.includes(eventId)) return
    seenEchoEvents.value = [...seenEchoEvents.value, eventId]
  }

  /** 主线剧情:标记一段已看(去重追加;由 core/mainline.dismissStory 单点调用) */
  function markStorySeen(storyId: string) {
    if (typeof storyId !== 'string' || !storyId || seenStories.value.includes(storyId)) return
    seenStories.value = [...seenStories.value, storyId]
  }

  /** 事件余波:落一笔际遇记忆(选择已定时调用,见 core/exploration.settleEventProgress) */
  function setEventMemory(memories: Record<string, EventMemory>) {
    eventMemories.value = memories
  }

  /** 余波已现 —— 同一场际遇的余波只演一次 */
  function markAftermathSeen(eventId: string) {
    const m = eventMemories.value[eventId]
    if (m && !m.aftermathSeen) {
      eventMemories.value = { ...eventMemories.value, [eventId]: { ...m, aftermathSeen: true } }
    }
  }

  function sanitize() {
    if (session.value && (!('regionId' in session.value) || typeof session.value.startedAt !== 'number')) {
      session.value = null
      tally.value = null
    }
    if (tally.value && (!Number.isFinite(gnValue(tally.value.stone)) || !Number.isFinite(gnValue(tally.value.exp)))) {
      tally.value.stone = { m: 0, e: 0 }
      tally.value.exp = { m: 0, e: 0 }
    }
    if (secretRealm.value && (typeof secretRealm.value.realmId !== 'string' || !Number.isFinite(secretRealm.value.layer))) {
      secretRealm.value = null
    }
    // 组队副本:与秘境同一条自愈纪律 —— 副本 id 必须真实存在,层数/血线必须是有效数。
    // 坏档若原样进战斗,会拿 NaN 去算携带血量(夹取成 0 后主角一进场即倒),故整条丢弃。
    if (teamDungeon.value) {
      const td = teamDungeon.value
      const bad =
        typeof td.dungeonId !== 'string' || !teamDungeonDef(td.dungeonId) ||
        !Number.isFinite(td.layer) || td.layer < 1 ||
        !Number.isFinite(td.carriedHpPct) ||
        !Array.isArray(td.carriedSquadHpPct) ||
        td.carriedSquadHpPct.some((p) => !Number.isFinite(p))
      if (bad) {
        teamDungeon.value = null
      } else {
        teamDungeon.value = {
          ...td,
          carriedHpPct: Math.min(1, Math.max(0, td.carriedHpPct)),
          carriedSquadHpPct: td.carriedSquadHpPct.map((p) => Math.min(1, Math.max(0, p)))
        }
      }
    }
    // 双人秘境首通表:旧档无此字段 → 默认空(零迁移);只认真实存在的秘境 id
    if (!Array.isArray(duoFirstClear.value)) duoFirstClear.value = []
    duoFirstClear.value = [...new Set(
      duoFirstClear.value.filter((id): id is string => typeof id === 'string' && !!secretRealmDef(id))
    )]
    // 名场进度自愈:旧档缺字段 → 空账;
    //   · visited 只认真实存在的名场 id;
    //   · hellCleared 认 id(一重,旧档原样)与 `id#2`/`id#3`(二重/三重),越界重数与假 id 一并清掉;
    //   · explored 只认真实存在的名场 id(探明小图)。
    if (!namedMaps.value || typeof namedMaps.value !== 'object') {
      namedMaps.value = { visited: [], hellCleared: [], explored: [] }
    }
    namedMaps.value = {
      visited: [...new Set(
        (Array.isArray(namedMaps.value.visited) ? namedMaps.value.visited : [])
          .filter((id): id is string => typeof id === 'string' && !!namedMapDef(id))
      )],
      hellCleared: [...new Set(
        (Array.isArray(namedMaps.value.hellCleared) ? namedMaps.value.hellCleared : [])
          .map((key) => (typeof key === 'string' ? parseHellKey(key) : undefined))
          .filter((x): x is { def: NamedMapDef; layer: number } => !!x)
          .map(({ def, layer }) => hellKey(def.id, layer))
      )],
      explored: [...new Set(
        (Array.isArray(namedMaps.value.explored) ? namedMaps.value.explored : [])
          .filter((id): id is string => typeof id === 'string' && !!namedMapDef(id))
      )]
    }
    regionWins.value = Object.fromEntries(Object.entries(regionWins.value)
      .filter(([, n]) => Number.isFinite(n) && n >= 0))
    // 区域凶名:旧档无字段 → 空账;只认真实区域,数值夹回 0—8
    if (!regionPressure.value || typeof regionPressure.value !== 'object') regionPressure.value = {}
    regionPressure.value = Object.fromEntries(
      Object.entries(regionPressure.value)
        .filter(([id, n]) => !!regionDef(id) && Number.isFinite(n))
        .map(([id, n]) => [id, Math.max(0, Math.min(8, Math.floor(n as number)))])
    )
    // 荒驿问土:旧档无字段 → 空账;只留真实地域 + 该地域真实土贡 id,防坏档显示错味。
    if (!postTributes.value || typeof postTributes.value !== 'object' || Array.isArray(postTributes.value)) {
      postTributes.value = {}
    }
    postTributes.value = Object.fromEntries(
      Object.entries(postTributes.value)
        .filter(([regionId, materialId]) =>
          !!regionDef(regionId) &&
          typeof materialId === 'string' &&
          regionTributes(regionId).some((t) => t.id === materialId)
        )
    )
    // 土贡代料:旧档无字段 → 空账;只留真实可代料土贡(丹炉/器炉/抄经纸),次数夹回 0—该味产地条数
    if (!tributeUses.value || typeof tributeUses.value !== 'object' || Array.isArray(tributeUses.value)) {
      tributeUses.value = {}
    }
    tributeUses.value = Object.fromEntries(
      Object.entries(tributeUses.value)
        .filter(([materialId, n]) =>
          tributeHasAnyUse(materialId) &&
          tributeUseLimit(materialId) > 0 &&
          Number.isFinite(n) &&
          Math.floor(n as number) > 0
        )
        .map(([materialId, n]) => [materialId, Math.min(tributeUseLimit(materialId), Math.floor(n as number))])
    )
    // 区域战绩:此前**只做存在性兜底、没有逐项校验** —— 于是坏档里的
    // avgRounds/avgDamageTakenPct 可能是 NaN,而镇压判据与宗门争夺都要读它,
    // 一旦为 NaN 就会静默算出 false(「够了却判不够」)。这里逐项夹回合法区间。
    if (!regionStats.value || typeof regionStats.value !== 'object') regionStats.value = {}
    regionStats.value = Object.fromEntries(
      Object.entries(regionStats.value)
        .filter(([id, s]) => !!regionDef(id) && !!s && typeof s === 'object')
        .map(([id, s]) => [id, {
          totalFights: Number.isFinite(s.totalFights) ? Math.max(0, Math.floor(s.totalFights)) : 0,
          avgRounds: Number.isFinite(s.avgRounds) ? Math.max(0, s.avgRounds) : 0,
          avgDamageTakenPct: Number.isFinite(s.avgDamageTakenPct) ? Math.min(1, Math.max(0, s.avgDamageTakenPct)) : 0,
          consecutiveWins: Number.isFinite(s.consecutiveWins) ? Math.max(0, Math.floor(s.consecutiveWins)) : 0,
          lastUpdateAt: Number.isFinite(s.lastUpdateAt) ? s.lastUpdateAt : Date.now()
        }])
    )
    if (!Array.isArray(suppressedRegions.value)) suppressedRegions.value = []
    if (!Array.isArray(nemeses.value)) nemeses.value = []
    // 诸域格子进度自愈(零迁移):旧档无此字段 → null;坏档则整块作废或逐项夹回。
    // 一次性自愈:网格在途却残留了 session(旧「时间驱动历练」的遗留)→ 清掉 session,
    // 免得离线主结算把格子这趟当成在途历练重复出账。
    if (grid.value && session.value) {
      session.value = null
      tally.value = null
    }
    if (grid.value) {
      const g = grid.value as Partial<GridRunState>
      const region = typeof g.regionId === 'string' ? regionDef(g.regionId) : undefined
      if (!region || typeof g.regionId !== 'string') {
        grid.value = null
      } else {
        const cells = gridCellCount(region)
        const num = (v: unknown, min = 0) => (Number.isFinite(v) ? Math.max(min, Math.floor(v as number)) : min)
        const pos = Math.min(cells - 1, num(g.pos))
        const visited = Array.isArray(g.visited)
          ? [...new Set(g.visited.filter((v) => Number.isInteger(v) && v >= 0 && v < cells))]
          : []
        if (!visited.includes(pos)) visited.push(pos)
        // 迷雾已探索集合自愈(旧档零迁移):缺省回填 visited(老档不至于全黑);
        // 坏值去重、夹回 [0,cells)、必含 pos,升序存。
        const exploredSet = new Set<number>(
          (Array.isArray(g.explored) && g.explored.length ? g.explored : visited)
            .filter((v) => Number.isInteger(v) && v >= 0 && v < cells)
        )
        exploredSet.add(pos)
        const explored = [...exploredSet].sort((a, b) => a - b)
        // 显式路线:旧档缺省用 visited 回填;与 visited 同步含当前格,避免续玩时路线断一截
        const routeSet = new Set<number>(
          (Array.isArray(g.route) && g.route.length ? g.route : visited)
            .filter((v) => Number.isInteger(v) && v >= 0 && v < cells)
        )
        routeSet.add(pos)
        const route = [...routeSet]
        // 地标待决:只认本图内、合法的四类地标;坏值清空,避免坏档卡死在弹窗
        const lm = g.pendingLandmark
        const pendingLandmark = lm && Number.isInteger(lm.idx) && lm.idx >= 0 && lm.idx < cells &&
          GRID_LANDMARK_TYPES.includes(lm.type as (typeof GRID_LANDMARK_TYPES)[number])
          ? { idx: lm.idx, type: lm.type }
          : null
        grid.value = {
          regionId: g.regionId,
          seed: num(g.seed),
          pos,
          visited,
          explored,
          battles: num(g.battles),
          wins: num(g.wins),
          lossStreak: num(g.lossStreak),
          bossTried: num(g.bossTried),
          finished: !!g.finished,
          route,
          deep: Math.min(5, num(g.deep)),
          deepAnswered: num(g.deepAnswered),
          extracted: !!g.extracted,
          pendingLandmark: g.finished ? null : pendingLandmark
        }
      }
    }
    // 挂起的同游者自愈:不是字符串就清掉
    if (typeof pendingCompanionId.value !== 'string') pendingCompanionId.value = ''
    if (!Number.isFinite(pendingCompanionSince.value)) pendingCompanionSince.value = 0
    if (typeof suppressedSince.value !== 'object' || suppressedSince.value === null) suppressedSince.value = {}
    // 回响事件收录:只留真实存在的回响事件 id(requireChainDone 指着链的那批)
    if (!Array.isArray(seenEchoEvents.value)) seenEchoEvents.value = []
    seenEchoEvents.value = [...new Set(seenEchoEvents.value.filter((id) => typeof id === 'string' && !!eventDef(id)?.requireChainDone))]
    // 主线剧情已看表:只留真实存在的剧情 id,去重;非数组归空(旧档零迁移 —— 没这字段就是没看过)
    if (!Array.isArray(seenStories.value)) seenStories.value = []
    seenStories.value = [...new Set(seenStories.value.filter((id) => typeof id === 'string' && !!storyDef(id)))]
    // 事件余波记忆:只留真实存在的际遇 id,并把逐项数值夹回合法区间
    if (!eventMemories.value || typeof eventMemories.value !== 'object') eventMemories.value = {}
    eventMemories.value = Object.fromEntries(
      Object.entries(eventMemories.value)
        .filter(([id, m]) => !!eventDef(id) && !!m && typeof m === 'object')
        .map(([id, m]) => [id, {
          eventId: id,
          times: Number.isFinite(m.times) ? Math.max(1, Math.floor(m.times)) : 1,
          lastAt: Number.isFinite(m.lastAt) ? m.lastAt : Date.now(),
          lastChoiceIdx: Number.isFinite(m.lastChoiceIdx) ? Math.max(0, Math.floor(m.lastChoiceIdx)) : 0,
          aftermathSeen: !!m.aftermathSeen
        }])
    )
  }

  /** 记一场战斗的区域统计(指数移动平均):三判据都读这份 */
  function noteRegionFight(regionId: string, won: boolean, rounds: number, damageTakenPct: number, now = Date.now()) {
    const cur = regionStats.value[regionId] ?? { totalFights: 0, avgRounds: 0, avgDamageTakenPct: 0, consecutiveWins: 0, lastUpdateAt: now }
    const n = cur.totalFights + 1
    const avgRounds = (cur.avgRounds * cur.totalFights + rounds) / n
    const avgDamageTakenPct = (cur.avgDamageTakenPct * cur.totalFights + Math.max(0, damageTakenPct)) / n
    regionStats.value = {
      ...regionStats.value,
      [regionId]: {
        totalFights: n, avgRounds, avgDamageTakenPct,
        consecutiveWins: won ? cur.consecutiveWins + 1 : 0,
        lastUpdateAt: now
      }
    }
  }

  /** 劫眼失手等「世界后果」:8 层封顶,每层让该区域敌势 +3% */
  function addRegionPressure(regionId: string, n = 1) {
    if (!regionDef(regionId) || !Number.isFinite(n) || n <= 0) return
    const cur = regionPressure.value[regionId] ?? 0
    regionPressure.value = { ...regionPressure.value, [regionId]: Math.min(8, cur + Math.floor(n)) }
  }

  /** 荒驿问土:只记「此地已向驿卒问过哪味土贡」;地域与材料都必须真实存在。 */
  function recordPostTribute(regionId: string, materialId: string) {
    if (!regionDef(regionId)) return
    if (!regionTributes(regionId).some((t) => t.id === materialId)) return
    postTributes.value = { ...postTributes.value, [regionId]: materialId }
  }

  /** 土贡代料记账:每味最多用「产地条数」次;丹炉/器炉/抄经纸共用这一本账。用满即拒绝，不静默吞次数。 */
  function noteTributeUse(materialId: string): boolean {
    if (!tributeHasAnyUse(materialId)) return false
    const limit = tributeUseLimit(materialId)
    if (limit <= 0) return false
    const used = tributeUses.value[materialId] ?? 0
    if (used >= limit) return false
    tributeUses.value = { ...tributeUses.value, [materialId]: used + 1 }
    return true
  }

  function suppressRegion(regionId: string, now = Date.now()) {
    if (!suppressedRegions.value.includes(regionId)) suppressedRegions.value = [...suppressedRegions.value, regionId]
    suppressedSince.value = { ...suppressedSince.value, [regionId]: now }
  }

  function unsuppressRegion(regionId: string) {
    suppressedRegions.value = suppressedRegions.value.filter((r) => r !== regionId)
    const next = { ...suppressedSince.value }
    delete next[regionId]
    suppressedSince.value = next
  }

  function setNemeses(list: NemesisRecord[]) { nemeses.value = list }

  return {
    unlocked, cleared, session, grid, lastBattle, pendingEventId, pendingEventSince, seenOnceEvents, regionWins,
    regionPressure, addRegionPressure, postTributes, recordPostTribute, tributeUses, noteTributeUse,
    tally, secretRealm, teamDungeon, namedMaps, duoFirstClear, eventChains, seenEchoEvents, recordEchoSeen, seenStories, markStorySeen, eventMemories, setEventMemory, markAftermathSeen, regionStats, suppressedRegions, suppressedSince, nemeses, pendingCompanionId, pendingCompanionSince,
    setChainStage, advanceChain, endChain, startSession, startTally, endSession,
    noteRegionFight, suppressRegion, unsuppressRegion, setNemeses,
    resetForRebirth, sanitize
  }
}, { persist: persistConfig('adventure') })
