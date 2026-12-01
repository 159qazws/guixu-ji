import type { OfflineSummary } from '@/types'
import type { LoreEntry } from '@/data/materials'
import type { RegionStats } from '@/core/worldMemory'
import { createRandom } from '@/utils/random'
import { useWorld } from '@/stores/world'
import { migrateStoredSave } from '@/utils/saveMigration'
import { useGame } from '@/stores/game'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { useDongfu } from '@/stores/dongfu'
import { useAdventure } from '@/stores/adventure'
import { useInventory } from '@/stores/inventory'
import { useLore } from '@/stores/lore'
import { useCultivation } from '@/stores/cultivation'
import { useSect } from '@/stores/sect'
import { useMarket } from '@/stores/market'
import { useCompanions } from '@/stores/companions'
import { useEndgame } from '@/stores/endgame'
import { useTowers } from '@/stores/towers'
import { useBosses } from '@/stores/bosses'
import { useActivities } from '@/stores/activities'
import { useMail } from '@/stores/mail'
import { buildPlayerSnap } from './playerSnap'
import { companionUpkeepSlice, shareOutingWithFollower } from './exploration'
import { recordLoss } from './worldMemory'
import { checkAchievements } from './tick'
import { settleOfflinePure, type OfflineInput, type OfflineWrites } from './settle/offline'

// 离线结算的**客户端薄适配层**。
//
// 权威公式已全部收敛到 core/settle/*(纯模块,服务端可复用同一份实现):
//   · settle/offline.settleOfflinePure —— 主结算(入参为显式状态切片 + now + rng);
//   · settle/mapField —— 按层挂机的纯核心(每场耗时/日上限/层数倍率)。
// 本文件只负责「读各 store → 组装 OfflineInput → 调纯函数 → 把增量写回 store」,
// 不再内嵌任何公式。全部对外导出签名保持不变(worldWiring / offlineParity / sect 等 spec 原样通过)。
//
// 纪律:离线 = 在线同一函数 × 更长 dt;寿元永远按未封顶的真实流逝计。

export {
  BATTLE_TIME_BASE_SEC, BATTLE_SPEED_TIME_FACTOR, BATTLE_TIME_MIN_SEC,
  OFFLINE_FLOOR_REWARD_STEP, OFFLINE_FLOOR_REWARD_CAP, OFFLINE_LOOT_SIM_CAP,
  estimateBattleTime, isBattleCapExempt, floorRewardMult, effectiveBattleYield, settleMapBattlesPure
} from './settle/mapField'
export type { BattleEntryKind, MapSettleResult } from './settle/mapField'

/** 认知层拷贝:LoreEntry 只有 {seen, stage} 两个原始字段,手写拷贝即可(且不引入 h5 老内核没有的内置) */
function mapLore(src: Record<string, LoreEntry>): Record<string, LoreEntry> {
  const out: Record<string, LoreEntry> = {}
  for (const [k, v] of Object.entries(src)) out[k] = { seen: v.seen, stage: v.stage }
  return out
}

/** 区域战绩拷贝:RegionStats 是五个原始字段 */
function mapStats(src: Record<string, RegionStats>): Record<string, RegionStats> {
  const out: Record<string, RegionStats> = {}
  for (const [k, v] of Object.entries(src)) out[k] = { ...v }
  return out
}

/**
 * 读各分片 → 组装纯结算入参(状态切片 + now + 随机源)。
 *
 * seed 可选:不传 = 客户端单机口径(每次新鲜随机,Math.random 派生);
 * 传入 = 可复现口径(服务端权威结算用它把「同存档 + 同时刻」钉成同一结果)。
 * 这是服务端能复用本适配层无损重建 OfflineInput 的入口(见 server/settle.mjs)。
 */
export function buildOfflineInput(now: number, seed?: number): OfflineInput {
  const game = useGame()
  const player = usePlayer()
  const res = useResources()
  const dong = useDongfu()
  const cult = useCultivation()
  const adv = useAdventure()
  const lore = useLore()
  const world = useWorld()
  const sect = useSect()

  return {
    now,
    started: game.started,
    lastActiveAt: game.lastActiveAt,
    rng: seed === undefined ? createRandom() : createRandom(seed),
    playerSnap: buildPlayerSnap(),
    player: {
      dead: player.dead,
      cultPerSec: player.cultPerSec,
      qiRegenPerSec: player.qiRegenPerSec,
      qiCapValue: player.qiCapValue,
      petId: player.petId,
      dropRate: player.dropRate,
      expReq: player.expReq,
      major: player.major,
      luckPct: player.luckPct,
      speed: player.finalStats.speed,
      offlineEfficiency: Math.max(0, player.finalStats.mods.offlineEfficiency ?? 0),
      explorationSpeed: player.finalStats.mods.explorationSpeed ?? 0,
      fortune: player.finalStats.mods.fortune ?? 0,
      // 与在线 triggerEvent 同一副 roots:离线抽际遇也必须按同一灵根亲和加权
      roots: player.linggen.roots
    },
    resources: { spiritStone: { ...res.spiritStone }, qi: res.qi },
    // ↓ 以下全部深拷贝:settleOfflinePure 会在入参上就地改写(learned / buffs / session / frac…),
    //   直接把 store 的引用递进去 = 纯结算反过来改了 store。
    //   症状实测过:同seed 跑两次得到不同 herbDelta(第一次跑完 store 的 learned 已被污染,
    //   第二次 rollLootGongfa 的候选池因此不同 → rng 消耗序列错位)。
    //   这条纪律是「纯模块可被服务端复用」的前提,不是洁癖。
    dongfu: {
      offlineCap: dong.offlineCap,
      levels: { ...dong.levels },
      frac: { ...dong.frac },
      postings: dong.postings.map((p) => ({ ...p }))
    },
    cultivation: {
      studying: cult.studying ? { ...cult.studying } : null,
      learned: { ...cult.learned },
      buffs: cult.buffs.map((b) => ({ ...b }))
    },
    lore: { materials: mapLore(lore.materials) },
    adventure: {
      session: adv.session ? { ...adv.session } : null,
      seenOnceEvents: [...adv.seenOnceEvents],
      eventChains: { ...adv.eventChains },
      pendingEventId: adv.pendingEventId,
      suppressedRegions: [...adv.suppressedRegions],
      suppressedSince: { ...adv.suppressedSince },
      regionStats: mapStats(adv.regionStats)
    },
    world: {
      currentMapId: world.currentMapId,
      maxFloorPerMap: { ...world.maxFloorPerMap },
      battleDay: world.battleDay,
      battleCount: world.battleCount
    },
    sect: {
      joined: sect.joined,
      heldPoints: [...sect.heldPoints],
      pointFrac: sect.pointFrac,
      contribution: sect.contribution
    },
    companion: companionUpkeepSlice(),
    incubating: player.incubating
  }
}

/**
 * 把纯结算产出的增量/终值写回各分片(顺序对齐旧内嵌实现,保证副作用一致)。
 * @returns 本次离线期间新达成的成就名(供总结弹窗追加一行)
 */
export function applyOfflineWrites(now: number, input: OfflineInput, writes: OfflineWrites): string[] {
  const game = useGame()
  const player = usePlayer()
  const res = useResources()
  const inv = useInventory()
  const dong = useDongfu()
  const cult = useCultivation()
  const adv = useAdventure()
  const lore = useLore()
  const world = useWorld()
  const sect = useSect()
  const comp = useCompanions()
  const w = writes

  // ---- 修为 / 灵气 ----
  player.gainExp(w.expDelta)
  res.setQi(w.qi)

  // ---- 闭关参悟 / buff(离线期间过期的已在纯结算里按 now 剪掉)----
  cult.studying = w.studying
  cult.learned = w.learned
  cult.buffs = w.buffs

  // ---- 洞府产出 + 藏经阁抄经 ----
  dong.postings = w.postings
  dong.frac = w.dongfuFrac
  lore.materials = w.loreMaterials

  // ---- 历练会话 / 世界挂机次数 ----
  if (input.adventure.session) {
    // 际遇收尾副作用:setChainStage 要读到「推进前」的进度来判定链是否走完,故先于终值赋值
    for (const cs of w.chainStages) adv.setChainStage(cs.id, cs.stage)
    for (const id of w.echoIds) adv.recordEchoSeen(id)
    adv.seenOnceEvents = w.seenOnceEvents
    adv.eventChains = w.eventChains
    adv.pendingEventId = w.pendingEventId
    if (w.session) {
      adv.session = w.session
    } else {
      // 满 1 小时:离线里也替玩家收队出账(与在线 endSession 同一结果:账本给出、会话清空)
      adv.session = null
      adv.tally = null
      if (w.shareOuting) shareOutingWithFollower()
    }
  }
  world.battleDay = w.worldBattleDay
  world.battleCount = w.worldBattleCount
  // ---- 挂机推层(§10.3):离线这几小时深探的层数写回世界分片(只增不减由 setMaxFloor 保证) ----
  for (const [id, f] of Object.entries(w.worldFloors ?? {})) world.setMaxFloor(id, f)

  // ---- 镇压之地解除 ----
  for (const rid of w.unsuppressed) adv.unsuppressRegion(rid)
  // ---- 区域战绩(§3.2 残留缺口):挂机也涨,镇压三判据对挂机玩家才够得着 ----
  adv.regionStats = w.regionStats

  // ---- 蛋中孵化(§2.3):离线期间破壳的,归来即入册 ----
  if (w.hatchedPetId) player.settleEggHatch(now)

  // ---- 随行维持费(离线也扣):付不出则散伙 ----
  if (w.companionUpkeepFrac !== (input.companion?.upkeepFrac ?? 0)) comp.upkeepFrac = w.companionUpkeepFrac
  if (w.companionPartedId) comp.unfollow()

  // ---- 资源 / 材料 / 器物入账(累加,顺序无关;器物按获取顺序 acquire) ----
  res.spiritStone = w.spiritStone
  if (w.stonesEarned > 0) game.track('stonesEarned', w.stonesEarned)
  // 离线期间累计的其它计数(如 battleWins)一次性入账 —— 与在线 game.track 同键同义
  for (const [name, n] of Object.entries(w.counterDeltas)) game.track(name, n)
  if (w.herbDelta) res.addHerb(w.herbDelta)
  if (w.oreDelta) res.addOre(w.oreDelta)
  if (w.wudaoDelta) res.addWudao(w.wudaoDelta)
  // §9.1 灵泉台:仙元力与灵草/矿石/道韵同走 produce 出口,这里并入既有十一货币账本
  if (w.yuanDelta) res.addCurrency('xianyuanli', w.yuanDelta)
  if (w.dustDelta) res.addDust(w.dustDelta)
  for (const [rank, n] of Object.entries(w.pageDeltas)) res.addPage(Number(rank), n)
  if (w.coinDelta > 0) res.addCurrency('jinbi', w.coinDelta)
  for (const [id, n] of Object.entries(w.materials)) inv.addMaterial(id, n)
  for (const [id, n] of Object.entries(w.pills)) inv.addPill(id, n)
  for (const [id, n] of Object.entries(w.gems)) inv.addGem(id, n)
  for (const eq of w.equipment) inv.acquire(eq)

  // ---- 宗门资源点 ----
  sect.contribution = w.sectContribution
  sect.pointFrac = w.sectPointFrac

  // ---- 认知 / 宿敌:离线按期望场次折算后的照面,一次性补记(ROADMAP §3.2)----
  // 胜场推进「认知」;败场另按 recordLoss 累计宿敌(与在线 exploration 的出口同一函数)。
  let nemeses = adv.nemeses
  for (const [id, e] of Object.entries(w.enemyEncounters)) {
    lore.noteEnemyEncounters(id, e.wins, e.losses)
    for (let i = 0; i < e.losses; i++) nemeses = recordLoss(nemeses, id, e.name, e.regionId, now).list
  }
  adv.setNemeses(nemeses)

  // ---- 寿元:未封顶真实时间(可能触发死亡) ----
  player.addAge(w.ageDelta)

  // ---- 坊市:货架按真实时间派生,离线回来对一次账 ----
  useMarket().ensure(now)

  // ---- 成就 / 称号检查:离线末尾补跑一次,不再等下次上线(ROADMAP §3.2)----
  // 静默:归来由总结弹窗统一呈现,不逐条弹 toast;服务端路径同样不该产生 UI 反馈。
  return checkAchievements(true)
}

export interface OfflineRunResult {
  summary: OfflineSummary | null
  writes: OfflineWrites | null
}

/**
 * 完整跑一趟离线结算并写回:组装 input → settleOfflinePure → 推进活跃时刻 → 应用 writes。
 * 返回纯结算的 { summary, writes },供云权威链路把服务端裁定结果落回本地/被服务端持久化。
 * seed 语义同 buildOfflineInput。
 */
export function settleOfflineRun(now: number, seed?: number): OfflineRunResult {
  const game = useGame()
  const input = buildOfflineInput(now, seed)
  const result = settleOfflinePure(input)

  // 早退(未开局 / 离线过短)与身死:只推进「最近活跃时刻」,无状态写回
  if (result.stampActive) game.stampActive(now)
  if (!result.writes) return { summary: result.summary, writes: null }

  const achieved = applyOfflineWrites(now, input, result.writes)
  // 离线期间达成的成就也写进总结,归来弹窗里能一眼看到(不逐条弹 toast)
  if (result.summary && achieved.length) result.summary.notes.push(`成就达成:${achieved.map((n) => `「${n}」`).join('')}`)
  // 离线期间到点的远征:归队可领 —— 与「伙伴」页签红点同一件事,归来单上先说一句
  if (result.summary) {
    const exp = usePlayer().petExpedition
    if (exp && now >= exp.endsAt) result.summary.notes.unshift('灵兽远征已归,往「伙伴 · 灵兽」可领')
  }
  return { summary: result.summary, writes: result.writes }
}

export function settleOffline(now: number): OfflineSummary | null {
  return settleOfflineRun(now).summary
}

/** 应用服务端裁定的 writes(云权威链路专用):走与本地结算完全相同的写回出口 */
export function applyServerWrites(now: number, writes: OfflineWrites) {
  const input = buildOfflineInput(now)
  applyOfflineWrites(now, input, writes)
}

/**
 * 离线收益翻倍(激励视频奖励):把本趟离线产出**再加一倍**补发。
 *
 * 结算时基础产出一分不差地已入账(玩家关掉弹窗也拿得到),这里只补「多出来的那一份」——
 * 即把 OfflineSummary 里记下的量原样再加一遍,等价于本次离线收益 ×2。
 *
 * 只认已结算的账目,不重跑 settleOffline:际遇/战斗/掉落那些随机结果在结算时已经落定,
 * 再跑一遍等于让玩家用一次广告刷两轮事件,那是漏洞不是奖励。
 *
 * 寿元**不翻倍** —— 时间对谁都一样,看广告买不回寿命,加倍反而变成惩罚。
 */
export function grantOfflineBonus(summary: OfflineSummary) {
  const res = useResources()
  const inv = useInventory()

  // 修为:与 settleOffline 同源,直接喂 gainExp
  if (summary.exp.m || summary.exp.e) usePlayer().gainExp(summary.exp)
  // 打怪修为/金币:按层结算那一份同样翻倍(与闭关修为分列)
  if (summary.battleExp && (summary.battleExp.m || summary.battleExp.e)) usePlayer().gainExp(summary.battleExp)
  // 际遇修为:同一条翻倍口径。原先只补了 battleExp —— 弹窗写着「际遇修为 +X」,
  // 翻倍补发却不含这一份,玩家看到数字却没多拿。
  if (summary.eventExp && (summary.eventExp.m || summary.eventExp.e)) usePlayer().gainExp(summary.eventExp)
  if (summary.coin) res.addCurrency('jinbi', summary.coin)
  // 灵气:基础结算可能已被 qiCap 截断,补发同样受上限约束(与 settleOffline 的 setQi 一致)
  if (summary.qi > 0) res.setQi(Math.min(usePlayer().qiCapValue, res.qi + summary.qi))
  if (summary.herb) res.addHerb(summary.herb)
  if (summary.ore) res.addOre(summary.ore)
  if (summary.wudao) res.addWudao(summary.wudao)
  if (summary.yuan) res.addCurrency('xianyuanli', summary.yuan)
  if (summary.stone.m || summary.stone.e) res.addStone(summary.stone)
  // 灵材:原样再入一遍材料账
  if (summary.materials) {
    for (const [id, n] of Object.entries(summary.materials)) inv.addMaterial(id, n)
  }
  // 丹药/宝石:归来弹窗已把它们列给玩家看,翻倍就不该漏 —— 漏了等于「看得见、翻倍时又没了」。
  if (summary.pills) {
    for (const [id, n] of Object.entries(summary.pills)) inv.addPill(id, n)
  }
  if (summary.gems) {
    for (const [id, n] of Object.entries(summary.gems)) inv.addGem(id, n)
  }
  // 装备:逐件复制补发。uid 是 equipped 的匹配键,副本必须换新 uid,否则两件同 uid 会互相顶掉。
  if (summary.equipment?.length) {
    for (const eq of summary.equipment) inv.acquire({ ...eq, uid: `${eq.uid}_bonus` })
  }
}

/**
 * 启动坏档自愈总入口(engine.start 点火离线结算前必调)。
 * 各 store 的 sanitize 写好却只在单测里被调用 = 生产裸奔;凡持久化分片带 sanitize
 * 的都要在这里挂上(ui 分片例外:它走 persist 的 afterHydrate,建店即洗)。
 */
export function sanitizeOfflineInputs() {
  // §20 存档迁移入口:挂在既有启动自愈首步 —— 旧档补 v1.0 默认分片、坏档兜底(不崩)
  migrateStoredSave()
  usePlayer().sanitize()
  // 除零守卫:灵气上限为 0(坏档/初始边界)或灵气本身坏掉时,不允许 NaN 落进 qiRatio
  const cap = usePlayer().qiCapValue
  const ratio = cap > 0 ? useResources().qi / cap : 0
  useResources().qiRatio = Number.isFinite(ratio) ? Math.min(1, Math.max(0, ratio)) : 0
  useDongfu().sanitize()
  useInventory().sanitize()
  useAdventure().sanitize()
  useMarket().sanitize()
  useCompanions().sanitize()
  useLore().sanitize()
  useSect().sanitize()
  useEndgame().sanitize()
  // M6 新分片:五塔进度 / BOSS 时间次数账(与坊市同一条挂钩纪律)
  useTowers().sanitize()
  useBosses().sanitize()
  // M7 新分片:世界(地图推进 / 每日打怪次数)
  useWorld().sanitize()
  // §17 活动分片:福猪存入 / 神秘商店已售 / 节日领取日记账
  useActivities().sanitize()
  // 邮件分片:坏档逐封归一(缺字段兜底、坏附件丢弃、过期信清除)
  useMail().sanitize()
  // 运营补偿:一次性灵石以邮件投递(新老档同一条路径;旧档缺标记 → 投一次,发过即幂等)
  useMail().sendWelcomeCompensation()
}
