import { MATERIALS, materialDef } from '@/data/materials'
import { daoistDef } from '@/data/companions'
import { regionDef } from '@/data/regions'
import {
  DUNGEON_LOOT_MATERIAL, MECHANISM_SLOT_CAP, claimCost, gateBlockedReason, gateSectDef,
  pointYieldPerHour, sectDef, sectTaskDef, triggeredSects, type GateSectDef
} from '@/data/sects'
import { SECT_FORBIDDEN_FOE, bossAnchorTier, bossFoeShape } from '@/data/bossFoes'
import { forbiddenFloorEscalation } from './bossTypes'
import { celestialFoeCaliber, worldFoeSnap } from './gauntlet'
import { resolveCombat, sampleWinRate } from './combat'
import { buildPlayerSnap } from './playerSnap'
import type { BossBattleFeedback } from './bossBattle'
import { useSect } from '@/stores/sect'
import { useAdventure } from '@/stores/adventure'
import { useBosses } from '@/stores/bosses'
import { useCompanions } from '@/stores/companions'
import { useCultivation } from '@/stores/cultivation'
import { useGame } from '@/stores/game'
import { useInventory } from '@/stores/inventory'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { useUi } from '@/stores/ui'
import { EVEN_WIN_RATIO, powerScore, stoneByTier } from './formulas'
import { createRandom, type RandomService } from '@/utils/random'
import { fmt } from '@/utils/format'
import { gn, gnValue } from '@/utils/gnum'

// 宗门服务层:store 判定、这里落账(与 veinService / discipleService 同一分工)。
// 每个函数返回 { ok, reason } —— reason 是给玩家看的中文,失败时要说清缺什么。

/**
 * 拜入宗门。
 * 门槛是大境界 —— 宗门不是开局就能加入的,得先有点本事人家才收。
 */
export function joinSect(id: string): { ok: boolean; reason: string } {
  const sect = useSect()
  const player = usePlayer()
  const ui = useUi()
  const def = sectDef(id)
  if (!def) return { ok: false, reason: '无此宗门' }
  if (player.major < def.minMajor) {
    return { ok: false, reason: `境界不足 —— ${def.name}只收大境界 ${def.minMajor} 以上` }
  }
  const r = sect.join(id)
  if (!r.ok) return r
  useGame().track('sectJoined')
  ui.toast(`你拜入${def.name}:${def.doctrine}`, 'good')
  return { ok: true, reason: '' }
}

/**
 * 脱离宗门。
 * 代价刻意做重:贡献清零、资源点尽失。叛门若免费,「入哪一门」就没有分量。
 */
export function leaveSect(): { ok: boolean; reason: string } {
  const sect = useSect()
  const ui = useUi()
  const name = sect.def?.name ?? '宗门'
  const r = sect.leave()
  if (!r.ok) return r
  ui.toast(`你离开了${name} —— 积攒的 ${r.lost} 点贡献尽付东流`, 'bad')
  return { ok: true, reason: '' }
}

/**
 * 捐纳:以灵石换贡献。
 *
 * 「贡献」不是白来的 —— 除了占资源点按时收,这条路让玩家能把灵石转成宗门资历。
 * 价随境界涨(与灵石掉落同一把尺),免得低境靠刷灵石快速堆满贡献。
 *
 * **每档每日各一次**(20 / 60 / 200 / 600 / 2000 五档互不影响):贡献直接决定门中阶位,
 * 若无日限,攒够灵石即可一口气把阶位顶满,按时辰收资源点那条慢路就没人走了。
 * 按档上闸,把「今天捐哪几档」压回一次取舍,而不是各档共一注、捐一次整日封盘。
 */
export function donateStone(stoneN: number, now = Date.now()): { ok: boolean; reason: string } {
  const sect = useSect()
  const res = useResources()
  const player = usePlayer()
  const ui = useUi()
  if (!sect.joined) return { ok: false, reason: '尚未拜入宗门' }
  if (!Number.isFinite(stoneN) || stoneN <= 0) return { ok: false, reason: '数额不对' }
  if (!sect.canDonateToday(stoneN, now)) return { ok: false, reason: `今日已捐过 ${stoneN} 这一档 —— 明日再来` }
  const tier = Math.min(12, player.major + 1)
  const cost = stoneByTier(tier, stoneN)
  if (gnValue(res.spiritStone) < gnValue(cost)) return { ok: false, reason: '灵石不足' }
  res.spendStone(cost)
  sect.addContribution(stoneN)
  sect.markDonated(stoneN, now)
  useGame().track('sectDonations')
  ui.toast(`捐纳 ${stoneN} 灵石,宗门记你一功`, 'good')
  return { ok: true, reason: '' }
}

/**
 * 兑换贡献奖励(功法或材料)。
 *
 * 每项只能换一次 —— 否则材料兑换会退化成「无限刷材料」,
 * 那既破坏经济,也让「贡献」失去取舍意味。
 */
export function redeemReward(rewardId: string): { ok: boolean; reason: string } {
  const sect = useSect()
  const inv = useInventory()
  const cult = useCultivation()
  const res = useResources()
  const ui = useUi()
  const def = sect.def
  if (!def) return { ok: false, reason: '尚未拜入宗门' }
  const reward = def.rewards.find((r) => r.id === rewardId)
  if (!reward) return { ok: false, reason: '无此兑换项' }
  if (sect.hasClaimed(rewardId)) return { ok: false, reason: '此项已换过' }
  if (sect.contribution < reward.cost) {
    return { ok: false, reason: `贡献不足(需 ${reward.cost},现有 ${sect.contribution})` }
  }
  // 先落实物,再扣贡献 —— 若实物发不出去(如功法已学),不该白扣贡献
  if (reward.kind === 'gongfa') {
    if (cult.levelOf(reward.target) > 0 && cult.isMaxed(reward.target)) {
      return { ok: false, reason: '此法你已圆满,不必再换' }
    }
    if (!cult.learn(reward.target)) {
      // 已学过则按「补层」处理:直接升一层,不吞贡献
      const cur = cult.levelOf(reward.target)
      cult.learned[reward.target] = cur + 1
    }
  } else if (reward.kind === 'soul') {
    // 道侣灵魂:按道侣 id 分开入账(souls),激活道侣时消耗
    useCompanions().addSoul(reward.target, 1)
  } else {
    inv.addMaterial(reward.target, reward.qty ?? 2)
  }
  sect.spendContribution(reward.cost)
  sect.markClaimed(rewardId)
  useGame().track('sectRedeems')
  const name = reward.kind === 'gongfa'
    ? `《${reward.desc.match(/《([^》]+)》/)?.[1] ?? '功法'}》`
    : reward.kind === 'soul'
      ? (daoistDef(reward.target)?.name ?? reward.target)
      : (materialDef(reward.target)?.name ?? reward.target)
  ui.toast(`以 ${reward.cost} 贡献换得 ${name}`, 'good')
  void res
  return { ok: true, reason: '' }
}

/**
 * 占据资源点。
 *
 * 两个门槛:① 该地**必须已通关**(没打下来的地方谈不上占有);
 *          ② 贡献够付占点费(价随区域阶涨)。
 * 产出的价值挂区域本身(tier 决定量),宗门只决定「产什么给你」。
 */
export function claimPoint(regionId: string): { ok: boolean; reason: string } {
  const sect = useSect()
  const adv = useAdventure()
  const ui = useUi()
  const def = sect.def
  if (!def) return { ok: false, reason: '尚未拜入宗门' }
  if (!def.resourcePoints.includes(regionId)) return { ok: false, reason: '此地不在本门势力范围' }
  if (sect.holds(regionId)) return { ok: false, reason: '此地已在本门手中' }
  const region = regionDef(regionId)
  if (!region) return { ok: false, reason: '无此地界' }
  // 必须通关过 —— 与历练的 canEnter 同一口径(未通关谈不上占有)
  if (!adv.cleared.includes(regionId)) {
    return { ok: false, reason: `须先通关${region.name}` }
  }
  const cost = claimCost(region.tier)
  if (sect.contribution < cost) {
    return { ok: false, reason: `贡献不足(需 ${cost},现有 ${sect.contribution})` }
  }
  sect.spendContribution(cost)
  sect.claim(regionId)
  useGame().track('sectPointsClaimed')
  ui.toast(`${region.name}并入${def.name}名下`, 'good')
  return { ok: true, reason: '' }
}

/** 弃守:不退款,但也不罚 —— 让玩家能把贡献挪去别处 */
export function abandonPoint(regionId: string): { ok: boolean; reason: string } {
  const sect = useSect()
  const ui = useUi()
  if (!sect.holds(regionId)) return { ok: false, reason: '此地本就不在你手中' }
  const region = regionDef(regionId)
  sect.abandon(regionId)
  ui.toast(`弃守${region?.name ?? '此地'}`, 'info')
  return { ok: true, reason: '' }
}

/** 区域阶查询:资源点结算与 UI 都要用,收在一处免得两处各查一次 */
export function tierOfRegion(regionId: string): number {
  return regionDef(regionId)?.tier ?? 1
}

/**
 * 资源点按时结算 → 贡献。
 *
 * **在线 engine.tick 与离线 settleOffline 都调这一个函数** ——
 * 唯一出口。(对比:镇压之地那段只写了离线,于是「开着页面挂机」与「关掉页面」
 * 收益不同,那是一处真实的非对称。宗门不重复它。)
 */
export function settleSectPoints(dtSec: number): number {
  const sect = useSect()
  if (!sect.joined) return 0
  return sect.settlePoints(dtSec, tierOfRegion)
}

/** 每时贡献收益(供 UI 显示) */
export function sectYieldPerHour(): number {
  const sect = useSect()
  if (!sect.joined) return 0
  return sect.yieldPerHour(tierOfRegion)
}

/** 占据一点每小时能收多少贡献(UI 用) */
export function pointYield(tier: number): number {
  return pointYieldPerHour(tier)
}

/** 一项兑换是否付得起(UI 用,不改状态) */
export function canRedeem(rewardId: string): { ok: boolean; reason: string } {
  const sect = useSect()
  const def = sect.def
  if (!def) return { ok: false, reason: '尚未拜入宗门' }
  const r = def.rewards.find((x) => x.id === rewardId)
  if (!r) return { ok: false, reason: '无此兑换项' }
  if (sect.hasClaimed(rewardId)) return { ok: false, reason: '已换过' }
  if (sect.contribution < r.cost) return { ok: false, reason: `还差 ${r.cost - sect.contribution} 贡献` }
  return { ok: true, reason: '' }
}

/** 材料名查询(UI 用):兑换项 desc 里写的是人话,这里给个 id→名的兜底 */
export function materialNameOf(id: string): string {
  return MATERIALS.find((m) => m.id === id)?.name ?? id
}

// ============================================================
// §8.4 门派:名声双阈值 / 机缘 8 槽 / 禁地 / 叛门冷却 / 门派任务
// ============================================================

/** 当前名声(门槛判定用整数口径;名声后期量级大,阈值是 1000~10000) */
export function currentFame(): number {
  return Math.floor(gnValue(useResources().fame))
}

/** 当前名声可触发的**机缘**门派(UI 直读;名声双阈值分支的唯一出口) */
export function fameTriggeredSects(): GateSectDef[] {
  return triggeredSects(currentFame())
}

/** 某机缘门派此刻进不去的原因(空串 = 可进) */
export function mechanismBlockedReason(id: string): string {
  const def = gateSectDef(id)
  if (!def) return '无此门派'
  if (def.slotType !== '机缘') return '固定门派不占机缘位'
  return gateBlockedReason(def, currentFame(), usePlayer().major)
}

/**
 * 入主机缘门派:名声双阈值 + 境界 + 空槽,任一不满足给出人话原因。
 * slotIdx 省略则自动找第一个空槽。
 */
export function enterMechanismSect(id: string, slotIdx?: number): { ok: boolean; reason: string } {
  const sect = useSect()
  const ui = useUi()
  const def = gateSectDef(id)
  if (!def) return { ok: false, reason: '无此门派' }
  if (def.slotType !== '机缘') return { ok: false, reason: '固定门派不占机缘位' }
  if (sect.isMechanismSect(id)) return { ok: false, reason: `你已在${def.name}之中` }
  const blocked = mechanismBlockedReason(id)
  if (blocked) return { ok: false, reason: blocked }
  let idx = slotIdx
  if (idx === undefined) {
    for (let i = 0; i < MECHANISM_SLOT_CAP; i++) {
      if (!sect.mechanismOf(i)) { idx = i; break }
    }
  }
  if (idx === undefined || !sect.setMechanismSlot(idx, id)) {
    return { ok: false, reason: '机缘槽已满 —— 先洗去一个' }
  }
  useGame().track('gateSectJoined')
  ui.toast(`你入主${def.name}(${def.tier}机缘门派)`, 'good')
  return { ok: true, reason: '' }
}

/** 洗槽:腾出一个机缘位(「8 槽可洗」的洗) */
export function washMechanismSlot(idx: number): { ok: boolean; reason: string } {
  const sect = useSect()
  const ui = useUi()
  const id = sect.mechanismOf(idx)
  if (!id) return { ok: false, reason: '这个机缘位本是空的' }
  sect.clearMechanismSlot(idx)
  ui.toast(`洗去${gateSectDef(id)?.name ?? '此门'} —— 机缘位已腾出`, 'info')
  return { ok: true, reason: '' }
}

/** 拜入固定门派(性别/种族专属),不占机缘位 */
export function joinFixedSect(id: string): { ok: boolean; reason: string } {
  const sect = useSect()
  const ui = useUi()
  const def = gateSectDef(id)
  if (!def || def.slotType !== '固定') return { ok: false, reason: '这不是固定门派' }
  const r = sect.joinFixed(id)
  if (!r.ok) return r
  useGame().track('gateSectJoined')
  ui.toast(`你入${def.name}:${def.trigger}`, 'good')
  return { ok: true, reason: '' }
}

/**
 * 进入某门禁地。叛门 3 天冷却期内不许闯(§8.2)。
 * 须是该门中人(固定门派或机缘槽里任一)。
 *
 * 「续闯」按门各记各的层数 —— 换门不丢进度,靠的是 store 的分门存档(floorOf)。
 */
export function enterForbiddenDungeon(id: string): { ok: boolean; reason: string } {
  const sect = useSect()
  const ui = useUi()
  const def = gateSectDef(id)
  if (!def) return { ok: false, reason: '无此门派' }
  if (sect.fixedSectId !== id && !sect.isMechanismSect(id)) {
    return { ok: false, reason: `你不在${def.name},进不了它的禁地` }
  }
  if (sect.onDungeonCooldown()) {
    return { ok: false, reason: '叛门余威未消 —— 3 天内不得再闯禁地 BOSS' }
  }
  const startFloor = sect.floorOf(id)
  sect.enterForbidden(id)
  ui.toast(`你踏入${def.name}禁地第 ${startFloor + 1} 层`, 'info')
  return { ok: true, reason: '' }
}

/** 退出当前禁地:层数留着,随时可再进;不消耗每日重置次数 */
export function leaveForbiddenDungeon(): { ok: boolean; reason: string } {
  const sect = useSect()
  const ui = useUi()
  const id = sect.forbiddenSectId
  if (!id) return { ok: false, reason: '本就不在任何禁地' }
  const name = gateSectDef(id)?.name ?? '禁地'
  sect.leaveForbidden()
  ui.toast(`你退出${name}禁地 —— 已通层数留着,随时可再进`, 'info')
  return { ok: true, reason: '' }
}

/**
 * 重置禁地进度:退回第一层,重头再闯。**每个禁地各自每日一次**(北京日界)。
 *
 * 与 enterForbiddenDungeon 的分工:进禁地是「续闯」—— 同门再进接着上次的层数;
 * 本函数是玩家主动把这一门的层数打回起点。旧按钮写着「重置」却调的续闯口,
 * 于是按下去只会在原地喊一句「踏入第 N 层」,进度一动不动 —— 这里补上真重置。
 *
 * 上「每日一次」的死理:每层都给威望与掉落,重置若能连点,「重置 → 刷第 1 层」
 * 就是一条无限提威望的路。按门各记一次,既堵住刷子,又留住「今天重置哪一门」的取舍。
 */
export function resetForbiddenDungeon(id: string, now = Date.now()): { ok: boolean; reason: string } {
  const sect = useSect()
  const ui = useUi()
  const def = gateSectDef(id)
  if (!def) return { ok: false, reason: '无此门派' }
  if (sect.fixedSectId !== id && !sect.isMechanismSect(id)) {
    return { ok: false, reason: `你不在${def.name},进不了它的禁地` }
  }
  if (sect.onDungeonCooldown()) {
    return { ok: false, reason: '叛门余威未消 —— 3 天内不得再闯禁地 BOSS' }
  }
  if (!sect.canResetForbiddenToday(id, now)) {
    return { ok: false, reason: `${def.name}禁地今日已重置过一次 —— 明日再来` }
  }
  sect.enterForbidden(id, 0)
  sect.markForbiddenReset(id, now)
  ui.toast(`${def.name}禁地重头再闯 —— 自第 1 层起`, 'info')
  return { ok: true, reason: '' }
}

/** 当前禁地一层的门禁状态:`ready` 方可开打 */
export type ForbiddenFloorState = 'ready' | 'weak' | 'bottom' | 'closed' | 'outside'

export interface ForbiddenFloorPreview {
  state: ForbiddenFloorState
  /** 门禁是否放行(仅 state === 'ready' 为真) */
  ok: boolean
  /** 不放行时给玩家看的人话 */
  reason: string
  foeName: string
  /** 守层者战力(powerScore 口径) */
  foePower: number
  /** 你的战力(含出战道侣,与面板同一读数) */
  playerPower: number
  /** 实测胜率(真跑同一条解算取样)—— 只作参考,真值仍由这一场 resolveCombat 裁定 */
  winChance: number
  /** 还差多少战力才抵均势点(已够则为 0) */
  shortfall: number
}

/**
 * 造出禁地当前一层的守层者快照。
 *
 * **预览与实战共用这一条出口** —— 沿用既有造敌管线
 * (celestialFoeCaliber → worldFoeSnap),不另造战斗;强度只比其它 BOSS
 * 多一维:按层深加码(见 bossTypes.forbiddenFloorEscalation)。
 * 因此界面上写的战力,就是这一场真要打的那个数。
 */
function buildFloorFoe(def: GateSectDef, floorIdx: number) {
  const player = usePlayer()
  const tier = bossAnchorTier(player.major)
  const { ref, judgement } = celestialFoeCaliber(player.major, player.finalStats.mods, tier)
  const escalation = forbiddenFloorEscalation(floorIdx, def.dungeon.maxFloor, def.tier)
  return worldFoeSnap(bossFoeShape(SECT_FORBIDDEN_FOE), ref, escalation, judgement)
}

/**
 * 预览用的取样口径:定种 + 定场数 —— 同一层两次重绘看到的胜率不会乱跳。
 * 胜率一律**真跑解算**取得(见 combat.sampleWinRate),不用公式估:
 * 禁地战力比与胜负是陡坡(0.96 近乎必败、1.05 近乎稳赢),
 * 拿一条平滑曲线去猜,只会写出「显示五成、实则场场输」的假数。
 */
const PREVIEW_SEED = 20261006
const PREVIEW_SAMPLES = 12

/**
 * 禁地当前一层的战力对比。
 *
 * 门禁口径:玩家战力不到守层者的**均势点**(EVEN_WIN_RATIO,实测量得 ≈ 五成胜率)
 * 就不让闯 —— 「闯过此层」由此从「点一下加层数」变成「打得过才加」。
 * 差额以 powerScore 直读,不藏门槛。
 */
export function forbiddenFloorPreview(id: string): ForbiddenFloorPreview {
  const player = usePlayer()
  const playerPower = player.power
  const stub: ForbiddenFloorPreview = {
    state: 'outside', ok: false, reason: '', foeName: SECT_FORBIDDEN_FOE.name,
    foePower: 0, playerPower, winChance: 0, shortfall: 0
  }
  const def = gateSectDef(id)
  if (!def) return { ...stub, reason: '无此门派' }
  const sect = useSect()
  if (sect.forbiddenSectId !== id) return { ...stub, reason: '尚未进入该禁地' }
  if (sect.onDungeonCooldown()) return { ...stub, state: 'closed', reason: '叛门余威未消 —— 禁地闭门' }
  if (sect.forbiddenFloor >= def.dungeon.maxFloor) {
    return { ...stub, state: 'bottom', reason: '此禁地已至底层' }
  }

  const foe = buildFloorFoe(def, sect.forbiddenFloor)
  const foePower = powerScore(gnValue(foe.attack), gnValue(foe.defense), gnValue(foe.maxHp))
  // 与实战同一条解算取样 —— 界面写的胜率,就是这一场真打的胜率
  const winChance = sampleWinRate(buildPlayerSnap(), foe, createRandom(PREVIEW_SEED), PREVIEW_SAMPLES)
  const shortfall = Math.max(0, foePower * EVEN_WIN_RATIO - playerPower)
  if (shortfall > 0) {
    return {
      state: 'weak', ok: false, foeName: foe.name, foePower, playerPower, winChance, shortfall,
      reason: `守层者战力 ${fmt(foePower)},你 ${fmt(playerPower)} —— 还差 ${fmt(shortfall)},不足者不得闯`
    }
  }
  return { state: 'ready', ok: true, reason: '', foeName: foe.name, foePower, playerPower, winChance, shortfall: 0 }
}

/**
 * 闯禁地当前一层:**真打一场**。
 *
 * ① 门禁(战力不到均势点)→ 拦下并说清还差多少,层数不动;
 * ② 门禁过了 → 造守层者 → resolveCombat 裁定;
 * ③ 胜则走原有的威望 / 掉落 / 层数 +1,并向 stores/bosses 记一笔
 *    (每日任务「门派禁地」的计数器 sectForbiddenClears 在此点亮);
 *    败则**原地不动**,只给战报 —— 「点一下就加层」到此为止。
 */
export function clearForbiddenFloor(id: string, rng: RandomService = createRandom()): {
  ok: boolean; reason: string; prestige: number; loot: string[]; feedback?: BossBattleFeedback
} {
  const sect = useSect()
  const ui = useUi()
  const def = gateSectDef(id)
  const miss = (reason: string) => ({ ok: false, reason, prestige: 0, loot: [] as string[] })
  if (!def) return miss('无此门派')
  if (sect.forbiddenSectId !== id) return miss('尚未进入该禁地')
  if (sect.onDungeonCooldown()) return miss('冷却未过,不得闯禁地')
  if (sect.forbiddenFloor >= def.dungeon.maxFloor) return miss('此禁地已至底层')

  const preview = forbiddenFloorPreview(id)
  if (!preview.ok) {
    ui.toast(preview.reason, 'bad')
    return miss(preview.reason)
  }

  const floorNo = sect.forbiddenFloor + 1
  const foe = buildFloorFoe(def, sect.forbiddenFloor)
  const result = resolveCombat(buildPlayerSnap(), foe, rng)

  if (!result.win) {
    ui.toast(`禁地第 ${floorNo} 层守层者不退 —— 你败退原地,层数未动`, 'bad')
    return {
      ok: true, reason: '', prestige: 0, loot: [],
      feedback: {
        at: Date.now(), bossId: 'sect_forbidden', foeName: foe.name, win: false, result,
        lootText: '败退 —— 此番无获,可再整旗鼓'
      }
    }
  }

  const gained = def.dungeon.prestigePerFloor
  sect.addPrestige(gained)
  const inv = useInventory()
  const loot: string[] = []
  for (const item of def.dungeon.drops) {
    if (Math.random() < def.dungeon.dropRate) {
      sect.addDungeonLoot(item, 1)
      // §6.5:掉落的词若对应真实灵材,同步进行囊 —— 「掉了太一石」与「行囊多一块太一石」是同一件事。
      // 未列出的词(如「威望」)只进禁地计数,不进灵材。
      const matId = DUNGEON_LOOT_MATERIAL[item]
      if (matId) inv.addMaterial(matId, 1)
      loot.push(item)
    }
  }
  sect.setForbiddenFloor(floorNo)
  // 记一笔门派禁地通关:每日任务 q_sect_forbidden 的计数在此点亮
  useBosses().settleSectForbidden()
  const lootText = loot.length ? `(得 ${loot.join('、')})` : ''
  ui.toast(`禁地第 ${floorNo} 层破 —— 威望 +${gained}${lootText}`, 'good')
  return {
    ok: true, reason: '', prestige: gained, loot,
    feedback: {
      at: Date.now(), bossId: 'sect_forbidden', foeName: foe.name, win: true, result,
      lootText: `威望 +${gained}${lootText}`
    }
  }
}

// ---------- 门派任务:周二/周六刷新,接取 → 做行为 → 领奖 ----------

/** 刷新门派任务(周二/周六);返回是否进入了新一期 */
export function refreshSectTasks(now = Date.now()): boolean {
  return useSect().refreshTasks(now)
}

/** 接取门派任务:记录当前行为计数为基线(接取后才算数) */
export function acceptSectTask(id: string): { ok: boolean; reason: string } {
  const task = sectTaskDef(id)
  if (!task) return { ok: false, reason: '无此门派任务' }
  const sect = useSect()
  refreshSectTasks()
  if (sect.isTaskAccepted(id)) return { ok: false, reason: '本期已接取' }
  sect.acceptTask(id, useGame().counters[task.counter] ?? 0)
  useUi().toast(`接取门派任务:${task.name}`, 'info')
  return { ok: true, reason: '' }
}

/** 任务进度:本世值 = 累计计数 − 接取基线 */
export function sectTaskProgress(id: string): { done: boolean; cur: number; need: number } {
  const task = sectTaskDef(id)
  if (!task) return { done: false, cur: 0, need: 0 }
  const total = useGame().counters[task.counter] ?? 0
  const base = useSect().isTaskAccepted(id) ? useSect().taskBaselineOf(id) : total
  const cur = Math.max(0, total - base)
  return { done: cur >= task.need, cur, need: task.need }
}

/** 领奖:发威望 + 名声,并把任务移出本期 */
export function claimSectTask(id: string): { ok: boolean; reason: string } {
  const task = sectTaskDef(id)
  if (!task) return { ok: false, reason: '无此门派任务' }
  const sect = useSect()
  if (!sect.isTaskAccepted(id)) return { ok: false, reason: '尚未接取此任务' }
  const p = sectTaskProgress(id)
  if (!p.done) return { ok: false, reason: `尚未完成(${p.cur}/${p.need})` }
  sect.addPrestige(task.rewardPrestige)
  useResources().addFame(gn(task.rewardFame))
  sect.removeTask(id)
  useGame().track('sectTasksDone')
  useUi().toast(
    `门派任务「${task.name}」达成 —— 威望 +${task.rewardPrestige} · 名声 +${task.rewardFame}`, 'good'
  )
  return { ok: true, reason: '' }
}
