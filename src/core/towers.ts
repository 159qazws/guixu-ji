import type { RandomService } from '@/utils/random'
import { createRandom } from '@/utils/random'
import { gnIsZero, gnValue } from '@/utils/gnum'
import {
  TOWER_DIFFICULTY_NOTES, TRIAL_TOWER_MAX_BATTLES, TRIAL_TOWER_TICKET_WENCAI,
  TOWERS, towerDefById, towerRewardOf, type TowerDef
} from '@/data/towers'
import { INSTANT_EXP_LAYER_CAP } from '@/data/constants'
import { towerFoeSnap } from './tower'
import { runGauntlet } from './gauntlet'
import { buildPlayerSnap } from './playerSnap'
import { expFromSecs, stoneByTier } from './formulas'
import { randomGemId } from './gems'
import { generateEquipment, qualityForTier } from './equipGen'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { useInventory } from '@/stores/inventory'
import { useTowers, type TowerFightFeedback } from '@/stores/towers'
import { useAdventure } from '@/stores/adventure'
import { useGame } from '@/stores/game'

// 五塔战斗服务 —— 与镇虚塔共用同一套造敌/结算管线:
//   towerFoeSnap(core/tower) → runGauntlet(core/gauntlet) → 发奖。
// 本文件只做「层 → 敌人 → 结果 → 按 TowerDef.rewardFn 折算奖励」,
// 不碰 combat.ts / battle/**,也不另造战斗。
//
// 温和口径:每层开场满血;败阵不扣资源,退回本塔当前最高层重整。

/** 塔的锚定阶:与坊市/卦摊同一口径(大境界 + 1,封顶 12) */
export const TOWER_ANCHOR_TIER_CAP = 12

/** 塔看的是玩家当前阶(阶 = 大境界 + 1,封顶 12) */
export function towerTierOf(major: number): number {
  return Math.min(TOWER_ANCHOR_TIER_CAP, Math.max(1, Math.floor(major) + 1))
}

/** 第 floor 层敌人(与实战同一出口,spec 的单调性断言也读它) */
export function towerFoeAt(floor: number, playerMajor?: number) {
  return towerFoeSnap(floor, playerMajor)
}

/**
 * 试剑涯门票单价(唯一真值:data/towers 的 TRIAL_TOWER_TICKET_WENCAI)。
 *
 * 已接(2026-11-01):canChallengeTower 的拒入文案读本函数,聚宝阁货架也读同一常量 ——
 * 改价只需改 data/towers 一处,界面文案自动跟上。
 */
export function trialTicketCost(): number {
  return TRIAL_TOWER_TICKET_WENCAI
}

/** 登塔起点:按重置规则给「本塔该从第几层起爬」 */
export function towerStartFloor(def: TowerDef, topFloor: number, dailyTop: number): number {
  const base = def.resetRule === 'daily-free' ? dailyTop : topFloor
  return Math.min(def.maxFloor, Math.max(1, base + 1))
}

/** 是否还能打本塔这一层(试剑涯看场次/门票,其余看层数上限) */
export function canChallengeTower(defId: string): { ok: boolean; reason: string } {
  const def = towerDefById(defId)
  if (!def) return { ok: false, reason: '无此塔' }
  const t = useTowers()
  const s = t.stateOf(defId)
  if (def.resetRule === 'battles') {
    if (s.battles >= TRIAL_TOWER_MAX_BATTLES) return { ok: false, reason: `已打满 ${TRIAL_TOWER_MAX_BATTLES} 场,试剑涯触顶` }
    if (t.trialTickets < 1) return { ok: false, reason: `需先在聚宝阁以 ${trialTicketCost()} 文采值换取门票` }
    return { ok: true, reason: '' }
  }
  return { ok: true, reason: '' }
}

/** 登塔:从本塔起点起爬。与历练/秘境互斥(与镇虚塔同一条纪律)。 */
export function beginTowerRunOf(defId: string, now: number = Date.now()): { ok: boolean; reason: string } {
  const def = towerDefById(defId)
  if (!def) return { ok: false, reason: '无此塔' }
  const adv = useAdventure()
  if (adv.session) return { ok: false, reason: '历练在途,先收队再登塔' }
  if (adv.secretRealm && !adv.secretRealm.finished) return { ok: false, reason: '秘境未竟,先了本趟再登塔' }
  const t = useTowers()
  t.ensureDaily(now)
  const gate = canChallengeTower(defId)
  if (!gate.ok) return gate
  const s = t.stateOf(defId)
  // 试剑涯:进场即耗一张门票(原子:消耗与进塔同一只手)
  if (def.resetRule === 'battles' && !t.spendTicket(1)) {
    return { ok: false, reason: '门票不足' }
  }
  t.setSession(defId, towerStartFloor(def, s.topFloor, s.dailyTop))
  t.setFeedback(null)
  return { ok: true, reason: '' }
}

/** 主动收塔:零代价退出 */
export function retreatTowerRunOf(): void {
  const t = useTowers()
  t.clearSession()
  t.setFeedback(null)
}

/** 打当前层:胜发奖并按 rewardFn 折算;负不罚,退回本塔最高层重整。 */
export function fightTowerFloorOf(defId: string, rng: RandomService = createRandom()): TowerFightFeedback | null {
  const def = towerDefById(defId)
  if (!def) return null
  const t = useTowers()
  const sess = t.session
  if (!sess || sess.towerId !== defId) return null
  const floor = sess.floor
  if (floor < 1 || floor > def.maxFloor) return null
  if (def.resetRule === 'battles') {
    const gate = canChallengeTower(defId)
    if (!gate.ok) return null
  }

  const player = usePlayer()
  const foe = towerFoeSnap(floor)
  const report = runGauntlet(buildPlayerSnap(), [foe], undefined, 1, rng)
  const row = report.rows[0]
  const result = row?.result
  if (!result) return null

  const res = useResources()
  const reward = towerRewardOf(def, floor)
  let gainedStone = 0
  let gemGained = ''
  let equipGained = false
  let firstClear = false
  let retreatedTo: number | undefined

  if (result.win) {
    firstClear = t.markClear(defId, floor)
    // 重复层不发(有限塔已通关的层不再重复印钞);试剑涯按场次每次照发
    const pay = firstClear || def.resetRule === 'battles'
    if (pay) {
      const tier = towerTierOf(player.major)
      if (reward.stoneN > 0) {
        const s = stoneByTier(tier, reward.stoneN)
        if (!gnIsZero(s)) {
          res.addStone(s)
          gainedStone = Math.round(gnValue(s))
        }
      }
      if (reward.expSecs > 0) {
        const exp = expFromSecs(player.expReq, reward.expSecs, player.cultPerSec, INSTANT_EXP_LAYER_CAP)
        player.gainExp(exp)
      }
      if (reward.coin > 0) res.addCurrency('jinbi', reward.coin)
      if (reward.read > 0) res.addCurrency('yueli', reward.read)
      if (reward.gemLevel > 0 && reward.gemCount > 0) {
        const gemId = randomGemId(rng, reward.gemLevel)
        useInventory().addGem(gemId, reward.gemCount)
        gemGained = gemId
      }
      // 掉落:守将层(每 10 层)首通发装备;试剑涯 noDrops,一概不发(收益已 ×6)
      if (!def.noDrops && firstClear && floor % 10 === 0) {
        const rank = qualityForTier(rng, tier + 1).rank
        useInventory().acquire(generateEquipment(tier, rng, rank))
        equipGained = true
      }
    }
    if (defId === 'heaven') useGame().track('heavenTowerClears')
    if (def.resetRule === 'battles') t.noteBattle(defId)
    t.setSession(defId, Math.min(def.maxFloor, floor + 1))
  } else {
    const backTo = Math.min(def.maxFloor, Math.max(1, t.stateOf(defId).topFloor))
    t.setSession(defId, backTo)
    retreatedTo = backTo
  }

  const fb: TowerFightFeedback = {
    at: Date.now(),
    towerId: defId,
    floor,
    win: result.win,
    firstClear,
    reward,
    stone: gainedStone,
    gemGained,
    equipGained,
    retreatedTo
  }
  t.setFeedback(fb)
  return fb
}

export { TOWERS, TOWER_DIFFICULTY_NOTES }
