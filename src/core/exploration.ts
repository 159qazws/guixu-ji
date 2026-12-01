import type { CombatResult, CombatRules, RegionDef } from '@/types'
import { createRandom, type RandomService } from '@/utils/random'
import { gnAdd, gnValue } from '@/utils/gnum'
import { BOSS_BOUNTY_STONE_N } from '@/data/constants'
import { encounterPoolFor, enemyDef } from '@/data/enemies'
import { regionDef, REGIONS } from '@/data/regions'
import { realmDef } from '@/data/realms'
import { mapById } from '@/data/tables/maps'
import { useAdventure } from '@/stores/adventure'
import { useWorld } from '@/stores/world'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { useInventory } from '@/stores/inventory'
import { useCultivation } from '@/stores/cultivation'
import { useGame } from '@/stores/game'
import { useUi } from '@/stores/ui'
import { useLore } from '@/stores/lore'
import { MATERIALS } from '@/data/materials'
import { makeEnemySnap, resolveCombat, resolveGroupCombat } from './combat'
import { stoneByTier } from './formulas'
import { buildPlayerSnap } from './playerSnap'
import { afterWin } from './loot'
import { festivalStoneMult } from './festivals'
import { generateEquipment } from './equipGen'
import { autoResolve, canChoose, rollOutcome, stoneFromEffect } from './eventEngine'
import { grantGongfa } from './gongfaGain'
import { applyEventProgress } from '@/core/settle/eventProgress'
import { gainPetFrom } from './petGain'

import { dangerFactorFor } from '@/core/settle/explorationPure'
import { applyDefeatPenalty } from './defeatPenalty'
import { useEndgame } from '@/stores/endgame'
import { useMeta } from '@/stores/meta'
import { useGubao } from '@/stores/gubao'
import { useShentai } from '@/stores/shentai'
import { artifactDef } from '@/data/artifacts'
import { ghostOf, ghostLeadIn, ghostTitle } from '@/core/worldMemory'
import { postgameLockReason, postgameRegionLocked } from '@/core/mainline'
import { scriptureDef } from '@/data/scriptures'
import { gubaoDef } from '@/data/gubao'
import { shentongDef } from '@/data/shentai'
import { artifactSkillName } from '@/data/artifactSkills'
import { useCompanions } from '@/stores/companions'
import { cardNameOf } from '@/data/companions'
import { eventDef } from '@/data/events'
import { checkSuppression, markAvenged, recordLoss, recordEvent, shouldTriggerAftermath, aftermathText } from './worldMemory'
import type { EventDef } from '@/types'
import type { EventEffect } from '@/types'

// 诸域主线玩法已改为「走格子探索」(见 core/gridExplore):玩家在格子间移动、踩格触发事件,
// 走到末尾应战关主。本文件保留**唯一出口**性质:战斗(runBattle)、掉落(applyLoot)、
// 际遇效果(applyEffects)、区域解锁(clearRegionAndUnlockNext)仍是全局唯一的落账点,
// 格子与离线结算都消费它们,不新造第二套数值曲线。
//
// 时间驱动的自动遭遇(encounterOne/tickExploration)与满时辰结算(maybeAutoSettle)已随
// 主线重构退役;离线挂机地图结算(core/settle/offline)保持不变,仍读 store 的 session/tally。

// dangerFactorFor 的实现收敛到 core/settle/explorationPure(纯模块,服务端复用);此处 re-export
export { dangerFactorFor } from '@/core/settle/explorationPure'

export function dangerFactor(region: RegionDef): number {
  // 区域凶名:劫眼失手累积的「世界后果」,只加本区域敌势,不改任何掉落公式。
  const pressure = useAdventure().regionPressure[region.id] ?? 0
  return dangerFactorFor(region, usePlayer().petId) * (1 + Math.max(0, Math.min(8, pressure)) * 0.03)
}

export function explorationSpeed(): number {
  return usePlayer().finalStats.mods.explorationSpeed ?? 0
}

/**
 * 能不能进,以及**为什么不能** —— 理由必须可操作:
 * 「尚未解锁」等于没说;要讲清「先通关哪一处」或「还差几境」。
 */
export function canEnter(region: RegionDef): { ok: boolean; reason: string } {
  const player = usePlayer()
  const adv = useAdventure()
  const session = adv.session

  // 判定顺序有讲究:**先永久门槛,后临时状态**。
  // 反过来写的话,只要在任一处历练,所有区域都会显示「正在别处历练」,
  // 把「需先通关 XX」「需 XX 境」这些更本质的门槛全盖住 —— 十个区域同一句话,等于没说。
  if (!adv.unlocked.includes(region.id)) {
    const prev = region.requireCleared ? regionDef(region.requireCleared) : undefined
    return { ok: false, reason: prev ? `需先通关「${prev.name}」` : '尚未开启' }
  }
  // 余波章(第六章起)不是「下一章」:除了章节链,还要终局页的归墟已平定。
  // 放在境界门槛之前 —— 否则玩家看到的是「需 XX 境」,而不是真正卡住他的那道门。
  if (postgameRegionLocked(region)) {
    return { ok: false, reason: postgameLockReason(region) }
  }
  if (player.major < region.minMajor) {
    return { ok: false, reason: `需${realmDef(region.minMajor).name}境(当前${player.realm.name})` }
  }
  // 门槛都过了,才轮到「此刻正在别处」
  if (session && session.regionId !== region.id) {
    const now = regionDef(session.regionId)
    return { ok: false, reason: `正在${now?.name ?? '别处'}历练 —— 先收队或前往该处` }
  }
  return { ok: true, reason: '' }
}

/**
 * 收队即同游一次:有随行者就记一场「共历」(情谊缓涨、场次累加)。
 * 在线收队(自由退出/满时自动/败退中止)与离线结算共用这一个出口 —— 同一函数,不另写一套。
 * shareOuting 自己会校验人还在同行;这里只把「收队」这个时机接上。
 */
export function shareOutingWithFollower(): void {
  const comp = useCompanions()
  const id = comp.followingId
  if (!id) return
  const st = comp.stateOf(id)
  if (!st || !st.active) return
  comp.shareOuting(id)
}

/** 随行者摘要:给际遇引擎的旧人事件用(无人随行则不带字段,事件池照旧) */
export function companionSummary(): { id: string; sharedOutings: number; affinity: number } | undefined {
  const comp = useCompanions()
  const id = comp.followingId
  if (!id) return undefined
  const st = comp.stateOf(id)
  if (!st || !st.active) return undefined
  return { id, sharedOutings: st.sharedOutings, affinity: st.affinity }
}

/**
 * 见过的同游者 id(P1-2):个人线只对见过的人开放。
 * 缺省空表 = 全部关闭 —— 宁可「少发生」,也不让没见过的人凭空讲自己的往事。
 */
export function metCompanionIds(): string[] {
  return useCompanions().seen.map((s) => s.id)
}

/**
 * 离线结算专用的随行者切片:比 companionSummary 多带维持费与零头。
 * 离线也要扣盘缠(此前不扣 = 离线白赚),故这两项必须进 OfflineInput。
 */
export function companionUpkeepSlice():
  | { id: string; sharedOutings: number; affinity: number; upkeepPerHour: number; upkeepFrac: number }
  | undefined {
  const s = companionSummary()
  if (!s) return undefined
  const comp = useCompanions()
  return { ...s, upkeepPerHour: comp.upkeepPerHour, upkeepFrac: comp.upkeepFrac }
}

/** 剩余秒数(1 小时 - 已用);<=0 表示应结算。入参为会话起点,纯函数 —— 服务端复用 */
export { sessionRemainingFrom } from '@/core/settle/explorationPure'

/** 把一场战斗的完整结果落到各分片。rng 由调用方注入(在线每 tick 一把,离线一把带种)。
 *  `foeCount` 只用于群战:一注奖励按敌人个数放大(3 只狼 ≈ 3 场单挑的产出),
 *  与「打三个比打一个难」对得上;缺省 1,单挑路径逐位不变。 */
export function applyLoot(
  region: RegionDef, result: CombatResult, isBoss: boolean, rng: RandomService,
  opts?: { foeCount?: number }
): string {
  const player = usePlayer()
  const res = useResources()
  const inv = useInventory()
  const game = useGame()
  const adv = useAdventure()
  const cult = useCultivation()
  const session = adv.session
  if (!result.win) {
    player.winStreak = 0
    if (adv.tally) adv.tally.battles += 1
    // 败退之罚:连败递增伤势(轻伤 → 重伤 → 道基受损),并扣修为/灵石/丹药。
    // 连败满本境界门槛(炼气 5 / 筑基 4 / 金丹+ 3)则中止历练,按实际时长照常出账。
    const fails = (session?.lossStreak ?? 0) + 1
    const penalty = applyDefeatPenalty(fails)
    if (session) session.lossStreak = fails
    if (adv.tally) adv.tally.fails = fails
    const warn = penalty.lines.join(';')
    if (penalty.forcedOut) {
      const done = adv.endSession(Date.now())
      if (done) {
        shareOutingWithFollower()
        useUi().settlement = done
      }
    }
    useUi().toast(`败退:${warn}`, 'bad')
    return `败退 · ${warn}`
  }
  // 赢一场即洗掉连败计数(伤势本身按 buff 时长自然消退)
  if (session) session.lossStreak = 0
  player.winStreak += 1
  const loot = afterWin(region, rng, {
    petId: player.petId,
    isBoss,
    // 群战:一注奖励按敌人个数放大(见 applyLoot 注释)。缺省 1 —— 单挑逐位不变。
    rewardMult: Math.max(1, Math.floor(opts?.foeCount ?? 1)),
    dropRatePct: player.dropRate,
    // 福源值(§5.6):读面板 mods.fortune,并入掉落闸的加成乘区
    fortunePct: player.finalStats.mods.fortune ?? 0,
    // §17 节日档期:只抬灵石产出(非档期恒 1)
    festivalStoneMult: festivalStoneMult(Date.now()),
    // 功法残卷:按当前境界放行,已学的排除(见 core/gongfaRoll)
    major: player.major,
    gongfaOwned: Object.keys(cult.learned),
    cultPerSec: player.cultPerSec,
    expReq: player.expReq
  })
  res.addStone(loot.stone)
  player.gainExp(loot.exp)
  if (loot.herb) res.addHerb(loot.herb)
  if (loot.ore) res.addOre(loot.ore)
  if (loot.pill) inv.addPill(loot.pill, 1)
  // 计入本次历练账本(供 1 小时结算/退出出账)
  if (adv.tally) {
    const t = adv.tally
    t.battles += 1; t.wins += 1
    t.stone = gnAdd(t.stone, loot.stone)
    t.exp = gnAdd(t.exp, loot.exp)
    if (loot.equipment) t.equipmentCount += 1
    if (loot.pill) t.pillCount += 1
    t.herb += loot.herb; t.ore += loot.ore
    if (loot.cards) { t.cards = (t.cards ?? 0) + loot.cards.n; t.cardQuality = loot.cards.quality }
  }
  const bits: string[] = [`灵石 +${Math.round(gnValue(loot.stone))}`, '修为精进']
  if (loot.herb) bits.push(`灵草 ×${loot.herb}`)
  if (loot.ore) bits.push(`矿石 ×${loot.ore}`)
  if (loot.pill) bits.push('丹药 ×1')
  // 灵材:入背包的 materials 账(与认知层的 lore.materials 是两件事 ——
  // 那边记「见过/认得」,这边记「身上有几件」)。顺手记一次照面,让灵材谱也跟着走。
  if (loot.materials) {
    for (const [id, n] of Object.entries(loot.materials)) {
      inv.addMaterial(id, n)
      const md = MATERIALS.find((m) => m.id === id)
      bits.push(`${md?.name ?? id} ×${n}`)
      useLore().encounter(id, () => rng.float(0, 1))
    }
  }
  if (loot.equipment) {
    inv.acquire(loot.equipment)
    // 拾物记账:师承(阵修)以「贪物」为相左行为 —— 须在真捡到东西时才计一次,
    // 而不是每场胜仗都算(那样「贪」就没有分辨度了)。
    game.track('lootPicked')
    bits.push('拾得装备')
  }
  // 宝石:入背包 gems 账(在线/离线同走 afterWin 这条掉落出口)。
  if (loot.gems) {
    for (const [id, n] of Object.entries(loot.gems)) {
      inv.addGem(id, n)
      bits.push(`宝石 ×${n}`)
    }
  }
  // 法宝:从首领身上夺得。进「已获得」而**不自动装备** ——
  // 带哪三件是玩家的构筑决定(与灵兽「收服 ≠ 随行」同一条纪律)。
  // 已拥有则不重复通报(addArtifact 自己会去重)。
  if (loot.artifact) {
    const eg = useEndgame()
    const isNew = !eg.artifacts.includes(loot.artifact)
    eg.addArtifact(loot.artifact)
    if (isNew) {
      const adef = artifactDef(loot.artifact)
      bits.push(`夺得法宝「${adef?.name ?? ''}」`)
    }
  }
  // 功法残卷:打赢了才可能从对手身上或废墟里捡到(来路见 data/gongfaSource)。
  // 已学过则 learn 返回 false,不重复通报 —— 与其它掉落「已拥有不播报」同一口径。
  if (loot.gongfa) {
    const got = grantGongfa(loot.gongfa)
    if (got) bits.push(`得功法「${got.name}」`)
  }
  // 人物卡:战斗只是「顺手拾得」—— 直接入道侣账本,不必回同游页领取。
  if (loot.cards) {
    useCompanions().addCards(loot.cards.quality, loot.cards.n)
    bits.push(`${cardNameOf(loot.cards.quality)} ×${loot.cards.n}`)
  }
  // 法宝主技能(§6.1):寻获法宝即得其主技能 —— 可上主角技能位、可戴给道侣出战(§3.6)。
  // 已寻获则 grant 返回 false,不重复通报(与法宝/功法「已拥有不播报」同一口径)。
  if (loot.artifactSkill) {
    if (useCultivation().grantArtifactSkill(loot.artifactSkill)) {
      bits.push(`寻获法宝「${artifactSkillName(loot.artifactSkill)}」`)
    }
  }
  // 典籍(藏书阁):从首领身上夺得,进「已收集」而**不自动研读** ——
  // 研不研读、先读哪一部是玩家的决定(与法宝「夺得 ≠ 佩上」同一口径)。
  // 已在阁中则去重不重复通报(collectScripture 自带去重)。
  if (loot.scripture) {
    if (useMeta().collectScripture(loot.scripture)) {
      const sd = scriptureDef(loot.scripture)
      bits.push(`夺得典籍《${sd?.name ?? ''}》`)
    }
  }
  // 古宝(上古遗物):从首领身上夺得,进「已收集」而**不自动供奉** ——
  // 供奉哪几件是玩家的决定(与法宝「夺得 ≠ 佩上」、典籍「夺得 ≠ 研读」同一口径)。
  // 已在库中则去重不重复通报(obtain 自带去重)。
  if (loot.gubao) {
    if (useGubao().obtain(loot.gubao)) {
      const gd = gubaoDef(loot.gubao)
      bits.push(`夺得古宝「${gd?.name ?? ''}」`)
    }
  }
  // 神通(神台):从首领身上夺得,进「已收集」而**不自动安台** ——
  // 安哪几门、凑哪一组是玩家的决定(与法宝/典籍/古宝同一口径:夺得 ≠ 上阵)。
  if (loot.shentong) {
    if (useShentai().obtain(loot.shentong)) {
      const sd = shentongDef(loot.shentong)
      bits.push(`夺得神通「${sd?.name ?? ''}」`)
    }
  }
  game.track('battleWins')
  if (isBoss) game.track('bossKills')
  return bits.join(' · ')
}

export function runBattle(
  region: RegionDef, rng: RandomService, isBoss: boolean,
  tacticRules?: CombatRules, opts?: { forceFoeCount?: number }
): void {
  const adv = useAdventure()
  // 普通遭遇从「区域点名 + 同阶野怪」的池里抽(见 encounterPoolFor);
  // 首领固定用区域指定那一只。
  const def = isBoss
    ? enemyDef(region.boss)
    : enemyDef(rng.pick(encounterPoolFor(region.enemies, region.tier)))
  const danger = dangerFactor(region)
  // 群居妖成群出现:向 pack 掷点(1~pack),掷到几就是几个,全是同一群。
  // 无 pack 的敌人不掷、也不消耗随机数 —— 既有的逐位可复现序列因此不被打扰。
  // 首领永不进群:它的强度按「一夫当关」配的,再乘群就成了墙。
  const packSize = !isBoss && def.pack && def.pack > 1 ? rng.int(1, def.pack) : 1
  // 格子「恶战」用 opts.forceFoeCount 强制成群(不依赖敌表 pack,故不额外消耗随机数)。
  const forced = opts?.forceFoeCount
  const foeCount = forced && forced > 1 ? Math.floor(forced) : packSize
  // 战术规则只对首领战生效;普通遭遇不带规则(与原先逐字一致)
  const result = foeCount > 1
    ? resolveGroupCombat(
        buildPlayerSnap(),
        Array.from({ length: foeCount }, () => makeEnemySnap(def, danger)),
        rng, tacticRules
      )
    : resolveCombat(buildPlayerSnap(), makeEnemySnap(def, danger), rng, tacticRules)
  adv.session && (adv.session.battles += 1)
  if (result.win) adv.session && (adv.session.wins += 1)

  const lootText = applyLoot(region, result, isBoss, rng, { foeCount })
  // 已雪耻的宿敌再遇:不再算初见 —— 入场白换成残魂白,称谓加「残魂·」前缀。
  // 未雪耻(仍记着败绩)或没有宿敌记录时一律不出现,与寻常遭遇逐字一致。
  const ghost = ghostOf(adv.nemeses, def.id)
  adv.lastBattle = {
    enemyName: ghost ? ghostTitle(ghost) : (foeCount > 1 ? `${def.name} ×${foeCount}` : def.name),
    enemyId: def.id, isBoss, result, at: Date.now(), lootText,
    leadIn: ghost ? ghostLeadIn(ghost) : undefined
  }

  // 认知:交手记一笔(败北记得更牢)
  useLore().noteEnemyEncounter(def.id, result.win)
  // 世界记忆:这一场写进区域统计(镇压三判据的原料)
  adv.noteRegionFight(region.id, result.win, result.rounds, 1 - result.playerHpPct)

  if (result.win) {
    // 雪耻:打赢了记一笔(宿敌名录里标为已复仇)
    if (adv.nemeses.some((n) => n.enemyId === def.id && n.avengedAt === undefined)) {
      adv.setNemeses(markAvenged(adv.nemeses, def.id, Date.now()))
    }
  } else {
    // 败北:三败成仇
    adv.setNemeses(recordLoss(adv.nemeses, def.id, def.name, region.id, Date.now()).list)
  }

  if (isBoss && result.win) clearRegionAndUnlockNext(region)
  // 首领通关后顺手看看这片地方是否够格镇压
  trySuppress(region.id)
  // 战而伏之(ROADMAP §2.3 tame 来路):首领已伏,掷一次「它肯不肯认你」——
  // 放在最后,不扰动本场已消耗的随机序列(与 loot 的「最后一掷」同一纪律)。
  // 已收服的不入池,故反复刷首领不会重复给同一只,只会把没到手的补齐。
  if (isBoss && result.win) gainPetFrom('tame', usePlayer().major, rng)
}

/** 够格就镇压:区域退出主动玩法,转为被动收益源 */
export function trySuppress(regionId: string): boolean {
  const adv = useAdventure()
  const stats = adv.regionStats[regionId]
  if (!checkSuppression(stats, adv.suppressedRegions.includes(regionId))) return false
  adv.suppressRegion(regionId, Date.now())
  useUi().toast('此地已可镇压:此后按辰入账', 'good')
  return true
}

/** 首领通关:发放一次性赏金(每区每世一次)+ 解锁下一区(原作链式解锁) */
export function clearRegionAndUnlockNext(region: RegionDef): void {
  const adv = useAdventure()
  // 首领赏金:首通才算数 —— 刷已通关区域的首领不再重复发放。
  // 一次性高额进项(BOSS_BOUNTY_STONE_N 集中在 constants),给「破关」一个摸得着的犒赏。
  if (!adv.cleared.includes(region.id)) {
    adv.cleared.push(region.id)
    const bounty = stoneByTier(region.tier, BOSS_BOUNTY_STONE_N)
    useResources().addStone(bounty)
    useGame().track('bossBounties')
    useUi().toast(`领取${region.name}首通赏金,灵石 +${Math.round(gnValue(bounty))}`, 'good')
    // §10.3 地图推进:首破首领 → 按阶开放新一批离线挂机地图(与区域链并行,各记各的进度)。
    // 只在首通时推,反复刷已通关首领不会把地图一路解锁光。
    // 口径 = mapsUpToTier(每阶四张),不再是旧「逐张 +1」(那会走到第 34 张就锁死)。
    const freshMaps = useWorld().unlockMapsUpToTier(region.tier)
    const fresh = freshMaps.map((id) => mapById(id)).filter((m): m is NonNullable<typeof m> => !!m)
    if (fresh.length) {
      for (const m of fresh) useWorld().setMaxFloor(m.id, 1)
      useUi().toast(`首领已破,离线挂机可前往「${fresh[0].name}」等 ${fresh.length} 张新图`, 'good')
    }
  }
  const next = REGIONS.find((r) => r.requireCleared === region.id)
  if (next && !adv.unlocked.includes(next.id)) {
    adv.unlocked.push(next.id)
    useUi().toast(`通关 ${region.name},前往 ${next.name} 之路已开!`, 'good')
  }
}

/** 玩家在际遇弹窗里做选择 */
export function resolveAdventureEvent(choiceIndex: number): string | null {
  const adv = useAdventure()
  const ev = eventDef(adv.pendingEventId)
  if (!ev) {
    adv.pendingEventId = ''
    return null
  }
  const player = usePlayer()
  const ctx = { major: player.major, luckPct: player.luckPct, stoneOwned: Math.floor(gnValue(useResources().spiritStone)), seenOnceIds: adv.seenOnceEvents, eventChains: adv.eventChains, companion: companionSummary() }
  const choice = ev.choices[choiceIndex]
  if (choice && !canChoose(choice, ctx)) return null
  const { outcome } = rollOutcome(ev, choiceIndex, ctx, createRandom())
  const texts = applyEffects(outcome.effects)
  settleEventProgress(ev, choiceIndex)
  if (choice?.cost) useResources().spendStone({ m: choice.cost.stone, e: 0 })
  return `${outcome.text}${texts.length ? `(${texts.join(',')})` : ''}`
}

/** 结算一条选择后的收尾:推进奇缘链、记录 once、清待决。在线选择与自动确认共用。 */
export function settleEventProgress(ev: EventDef, choiceIndex: number) {
  const adv = useAdventure()
  // 推进逻辑收敛到 core/settle/eventProgress.applyEventProgress(离线纯结算共用)。
  const r = applyEventProgress(ev, choiceIndex, adv.seenOnceEvents, adv.eventChains)
  adv.seenOnceEvents = r.seenOnceEvents
  if (r.chainStage) adv.setChainStage(r.chainStage.id, r.chainStage.stage)
  // 回响事件照面:图鉴收录。在线选择与离线代拍板都从这里过 —— 单点收录,不漏离线。
  if (r.echoId) adv.recordEchoSeen(r.echoId)
  // 事件余波:重遇旧事 → 按 20% 掷一行「旧事余波」叙事(同一场只演一次)。
  // 随机数独立新建,不取自战斗/掉落的 rng 序列 —— 离线 parity 不受扰动。
  if (shouldTriggerAftermath(adv.eventMemories, ev.id, createRandom().float(0, 1))) {
    useUi().toast(aftermathText(ev.title, 'echo'), 'info')
    adv.markAftermathSeen(ev.id)
  }
  // 事件余波记账:这一场做了什么、选了哪一项 —— 日后重遇同场际遇才有「余波」可现。
  // 单点落账(在线选择与自动确认同走此处),与回响收录同一纪律。
  adv.setEventMemory(recordEvent(adv.eventMemories, ev.id, choiceIndex, Date.now()))
  adv.pendingEventId = ''
}

/** 际遇效果 → 分片落账。离线 autoResolve 与在线 resolveAdventureEvent 共用 */
export function applyEffects(effects: EventEffect[]): string[] {
  const player = usePlayer()
  const res = useResources()
  const inv = useInventory()
  const cult = useCultivation()
  const out: string[] = []
  for (const ef of effects) {
    switch (ef.type) {
      case 'exp': {
        const g = { m: player.cultPerSec * ef.secs, e: 0 }
        player.gainExp(g)
        out.push('修为 +')
        break
      }
      case 'stone': {
        // tier 字段原先写进了数据与类型,却从未被消费(一律按平头数发放)——
        // 后期际遇的「灵石 +20」成了零头,通胀里更没人看得上。现在按掉落同一把尺
        // stoneByTier(tier, amount) 伸缩:数据一字不改,进项跟得住境界(在线/离线同此出口)。
        const g = stoneFromEffect(ef)!
        res.addStone(g)
        out.push(`灵石 +${Math.round(gnValue(g))}`)
        break
      }
      case 'material':
        if (ef.id === 'herb') { res.addHerb(ef.amount); out.push('灵草 +') }
        else { res.addOre(ef.amount); out.push('矿石 +') }
        break
      case 'buff': cult.addBuff(ef.id, Date.now()); out.push('状态'); break
      case 'pill': inv.addPill(ef.id, ef.amount); out.push('丹药 +'); break
      case 'equipment': {
        // 区域取自当前在途(旧历练会话 / 诸域格子),都无则回落首区 —— 保证掉落阶跟得上进度
        const adv = useAdventure()
        const region = regionDef(adv.session?.regionId ?? adv.grid?.regionId ?? REGIONS[0].id) ?? REGIONS[0]
        inv.acquire(generateEquipment(region.tier, createRandom(), ef.minQualityRank))
        out.push('装备 +')
        break
      }
      case 'gongfa': {
        // 际遇偶得:别人递来的道统,收下即算习得(来路见 data/gongfaSource)。
        // 已学过则静默 —— 事件仍照常收尾,只是不再重复通报「习得」。
        // 离线白名单里没有它(成长型收益不代拍板,见 core/eventEngine)。
        const got = grantGongfa(ef.id)
        if (got) out.push(`习得功法「${got.name}」`)
        break
      }
      case 'pet': {
        // 收服 ≠ 随行:这里只把它记进「已收服」,要不要带在身边由玩家在道途页决定。
        // 已收服过就不再重复记账(acquirePet 自带去重),文案也不谎报「新收服」。
        const isNew = player.acquirePet(ef.id)
        out.push(isNew ? '收服灵兽' : '旧识灵兽')
        break
      }
      case 'nothing': break
    }
  }
  return out
}

// re-export for offline module reuse
export function autoResolveOffline(eventId: string, ctx: Parameters<typeof autoResolve>[1], rng: RandomService) {
  const ev = eventDef(eventId)
  if (!ev) return null
  const { applied, outcome } = autoResolve(ev, ctx, rng)
  const texts = applyEffects(applied)
  return { text: outcome.text, effects: texts }
}
