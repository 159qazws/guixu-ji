import { createRandom, type RandomService } from '@/utils/random'
import { gn, gnValue, type GNum } from '@/utils/gnum'
import {
  hellKey, hellLayerName, hellLayerOf,
  namedMapDef, type NamedMapDef, type NamedMapReward
} from '@/data/namedMaps'
import { mapYields } from '@/data/tables/maps'
import { enemyDef } from '@/data/enemies'
import { templateDef } from '@/data/equipment'
import { useAdventure } from '@/stores/adventure'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { useInventory } from '@/stores/inventory'
import { useUi } from '@/stores/ui'
import { makeEnemySnap, resolveCombat } from './combat'
import { buildPlayerSnap } from './playerSnap'
import { generateEquipment } from './equipGen'
import { stoneByTier } from './formulas'
import { chapterProgress } from './mainline'
import { enemyPoolForTier } from './secretRealm'

/**
 * 名场地图(§10.2)与地狱难度层。
 *
 * 两件事共用一套门槛:
 *   · 游历 —— 通关所属主线章 + 境界够,一次性发盘缠,记入「已游历」;
 *   · 地狱层 —— 必须先游历过此地,再凭境界与门票打一场加强仗,赢了记入「已破」。
 *
 * 所有入口都先判门槛、后扣门票;门槛不过时一分不扣(与秘境/组队同一顺序)。
 * 敌人、门票、装备全部复用既有尺子(stoneByTier / mapYields / generateEquipment),
 * 不另立第二套经济曲线。
 */

/** 门票(按重计价:一重 10 份、二重 20 份、三重 30 份,均走 stoneByTier) */
export function namedHellEntryCostOf(def: NamedMapDef, layer = 0): GNum {
  const hell = hellLayerOf(def, layer) ?? def.hell
  return stoneByTier(def.tier, hell.entryStoneN)
}

/** 门票文本(界面用,避免各面板自己取整) */
export function namedHellEntryCostText(def: NamedMapDef, layer = 0): string {
  return `${Math.round(gnValue(namedHellEntryCostOf(def, layer)))} 灵石`
}

/** 章节门槛判词(空串 = 已通关该章) */
function chapterGateReason(def: NamedMapDef): string {
  const { cleared, total } = chapterProgress(def.chapter, useAdventure().cleared)
  if (total <= 0) return '此章尚未开放'
  if (cleared < total) return `需先走完第 ${def.chapter} 章 · 已通 ${cleared}/${total} 关`
  return ''
}

/** 游历判词(空串 = 可游历):先章节、后境界 */
export function namedMapGateReason(def: NamedMapDef): string {
  const gate = chapterGateReason(def)
  if (gate) return gate
  if (usePlayer().major < def.minMajor) return '境界不足'
  return ''
}

/**
 * 地狱层判词(空串 = 可战):
 * 无此重 → 未游历 → 本重已破 → 上一重未破 → 章节 → 境界。
 * 重与重之间只能顺着爬:二重不破一重不放行,三重不破二重不放行。
 */
export function namedHellGateReason(
  def: NamedMapDef,
  layer = 0,
  visited?: boolean,
  hellCleared?: readonly string[]
): string {
  const hell = hellLayerOf(def, layer)
  if (!hell) return '无此地狱层'
  const adv = useAdventure()
  const seen = visited ?? adv.namedMaps.visited.includes(def.id)
  const done = hellCleared ?? adv.namedMaps.hellCleared
  if (!seen) return '先游历此地,再探地狱层'
  if (done.includes(hellKey(def.id, layer))) return '此地地狱层已破'
  if (layer > 0 && !done.includes(hellKey(def.id, layer - 1))) {
    return `先破地狱${hellLayerName(layer - 1)}`
  }
  const gate = chapterGateReason(def)
  if (gate) return gate
  if (usePlayer().major < hell.minMajor) return '境界不足'
  return ''
}

/** 发一份名场奖励;rng 只为装备保底可复现,其余数额确定 */
function grantReward(def: NamedMapDef, reward: NamedMapReward, rng: RandomService): string {
  const { expPerBattle } = mapYields(def.tier)
  const exp = expPerBattle * reward.expBattles
  usePlayer().gainExp(gn(exp))
  useResources().addStone(stoneByTier(def.tier, reward.stoneN))
  if (reward.wudao) useResources().addWudao(reward.wudao)
  let equipText = ''
  if (reward.equipRank) {
    const item = generateEquipment(def.tier, rng, reward.equipRank)
    useInventory().acquire(item)
    equipText = ` · ${templateDef(item.templateId).name}`
  }
  return `修为 +${Math.round(exp)} · 灵石 +${Math.round(gnValue(stoneByTier(def.tier, reward.stoneN)))}`
    + (reward.wudao ? ` · 道韵 +${reward.wudao}` : '') + equipText
}

/**
 * 游历名场:一次性发盘缠并记入进度。
 * 已游历的不再重发(返回判词,界面据此置灰),不吞第二次点击。
 */
export function visitNamedMap(
  id: string,
  rng: RandomService = createRandom()
): { ok: boolean; reason: string } {
  const def = namedMapDef(id)
  if (!def) return { ok: false, reason: '无此地' }

  const adv = useAdventure()
  if (adv.namedMaps.visited.includes(id)) return { ok: false, reason: '此地已游历' }
  const gate = namedMapGateReason(def)
  if (gate) return { ok: false, reason: gate }

  const text = grantReward(def, def.visit, rng)
  adv.namedMaps.visited = [...adv.namedMaps.visited, id]
  useUi().toast(`游历${def.name}:${text}`, 'good')
  return { ok: true, reason: '' }
}

export interface NamedHellResult {
  win: boolean
  /** 是否首次破层并领取了地狱层奖励 */
  cleared: boolean
  /** 失败原因(空串 = 真的打过了) */
  reason: string
}

/**
 * 打地狱难度层(默认一重):一场加强仗,胜则发一次性奖励并记入「已破」。
 * 门票在门槛之后扣;输了不退,可再来(每打一次都要重新买门票)。
 */
export function challengeNamedHell(
  id: string,
  layer = 0,
  rng: RandomService = createRandom()
): NamedHellResult {
  const def = namedMapDef(id)
  if (!def) return { win: false, cleared: false, reason: '无此地' }
  const hell = hellLayerOf(def, layer)
  if (!hell) return { win: false, cleared: false, reason: '无此地狱层' }

  const gate = namedHellGateReason(def, layer)
  if (gate) return { win: false, cleared: false, reason: gate }

  const adv = useAdventure()
  // 与历练/秘境/组队副本互斥:三处都在打,战报会串台
  if (adv.session) return { win: false, cleared: false, reason: '历练在途,先收队再战' }
  if (adv.secretRealm && !adv.secretRealm.finished) {
    return { win: false, cleared: false, reason: '秘境在途,先了却那一趟' }
  }
  if (adv.teamDungeon && !adv.teamDungeon.finished) {
    return { win: false, cleared: false, reason: '组队副本在途,先收队再战' }
  }

  const res = useResources()
  if (!res.spendStone(namedHellEntryCostOf(def, layer))) {
    return { win: false, cleared: false, reason: '灵石不足' }
  }

  const pool = enemyPoolForTier(def.tier)
  const foe = enemyDef(pool.length ? rng.pick(pool) : '')!
  const snap = makeEnemySnap(foe, hell.dangerMult)
  const result = resolveCombat(buildPlayerSnap(), snap, rng)
  adv.lastBattle = {
    enemyName: `${def.name}·地狱${hellLayerName(layer)} ${foe.name}`,
    enemyId: foe.id,
    isBoss: true,
    result,
    at: Date.now(),
    lootText: result.win ? `地狱${hellLayerName(layer)}已破` : `地狱${hellLayerName(layer)}失利`
  }

  if (!result.win) {
    usePlayer().winStreak = 0
    useUi().toast(`${def.name}地狱${hellLayerName(layer)}失利,门票不退`, 'bad')
    return { win: false, cleared: false, reason: '' }
  }

  const text = grantReward(def, hell.reward, rng)
  // 一次性:同一世每一重只记一次、只发一次
  adv.namedMaps.hellCleared = [...adv.namedMaps.hellCleared, hellKey(def.id, layer)]
  useUi().toast(`破${def.name}地狱${hellLayerName(layer)}:${text}`, 'good')
  return { win: true, cleared: true, reason: '' }
}
