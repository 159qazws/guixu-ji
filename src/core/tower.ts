import type { CombatantSnap, StatMods } from '@/types'
import type { RandomService } from '@/utils/random'
import { createRandom } from '@/utils/random'
import { gnMulN, gnIsZero, gnValue } from '@/utils/gnum'
import {
  TOWER_FIRST_STONE_N, TOWER_GUARDIAN_EQUIP_TIER_BONUS, TOWER_HEAL_BETWEEN,
  towerCheckpoint, towerFloor, towerRepeatRatio
} from '@/data/tower'
import { celestialFoeCaliber, runGauntlet, worldFoeSnap } from './gauntlet'
import { buildPlayerSnap } from './playerSnap'
import { stoneByTier } from './formulas'
import { generateEquipment, qualityForTier } from './equipGen'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { useInventory } from '@/stores/inventory'
import { useAdventure } from '@/stores/adventure'
import { useTower, type TowerFeedback } from '@/stores/tower'

// 镇虚塔战斗服务:造敌与结算全程复用 gauntlet 管线
// (celestialFoeCaliber → worldFoeSnap → runGauntlet),不碰 combat.ts,不另造战斗。
// 灵石走 resources 既有 GNum 通道,装备走 inventory.acquire —— 不开第三个发奖口。
//
// 温和口径:每层开场满血;败阵不扣任何资源、不清连胜,只退回 checkpoint 重爬。

/** 首通判定的唯一真值:层号高于历史最高才是首通(首通天然前缀闭合) */
export function isFirstClear(floor: number, topFloor: number): boolean {
  return floor > topFloor
}

/** 第 n 层敌人快照(与实战同一造敌出口,spec 的单调性断言也读它) */
export function towerFoeSnap(floor: number, playerMajor?: number, playerMods?: StatMods): CombatantSnap {
  const player = usePlayer()
  const major = playerMajor ?? player.major
  const mods = playerMods ?? player.finalStats.mods
  const def = towerFloor(major, floor)
  const { ref, judgement } = celestialFoeCaliber(major, mods, def.tier)
  return worldFoeSnap(def.shape, ref, def.escalation, judgement)
}

/** 登塔:从 checkpoint 起爬(topFloor 不足头一座则从第 1 层)。每日不限次数 */
export function beginTowerRun(): { ok: boolean; reason: string } {
  const adv = useAdventure()
  // 与历练/秘境互斥:两条战线同时打,战报与资源变动分不清是谁的
  if (adv.session) return { ok: false, reason: '历练在途,先收队再登塔' }
  if (adv.secretRealm && !adv.secretRealm.finished) return { ok: false, reason: '秘境未竟,先了本趟再登塔' }
  const t = useTower()
  if (t.currentFloor >= 1) return { ok: true, reason: '' }
  const cp = towerCheckpoint(t.topFloor)
  t.setFloor(cp >= 1 ? cp : 1)
  t.setFeedback(null)
  return { ok: true, reason: '' }
}

/** 主动收塔:零代价退出(下一次仍从 checkpoint 起) */
export function retreatTowerRun(): void {
  const t = useTower()
  t.setFloor(0)
  t.setFeedback(null)
}

/**
 * 打当前层。
 * 胜:首通发灵石(守将首通加发装备),重复层按当日衰减发账,随后上一层;
 * 负:不罚,退回 checkpoint。
 */
export function fightTowerFloor(rng: RandomService = createRandom()): TowerFeedback | null {
  const t = useTower()
  const floor = t.currentFloor
  if (floor < 1) return null
  const player = usePlayer()
  const def = towerFloor(player.major, floor)
  const { ref, judgement } = celestialFoeCaliber(player.major, player.finalStats.mods, def.tier)
  const foe = worldFoeSnap(def.shape, ref, def.escalation, judgement)
  // 每层一场;层间满血(TOWER_HEAL_BETWEEN=1)。逐场携带血量规则在单层下即开场满血
  const report = runGauntlet(buildPlayerSnap(), [foe], undefined, TOWER_HEAL_BETWEEN, rng)
  const row = report.rows[0]
  const result = row.result
  if (!result) return null

  const res = useResources()
  let gainedStone = 0
  let equipGained = false
  let retreatedTo: number | undefined
  let firstClear = false

  if (result.win) {
    firstClear = isFirstClear(floor, t.topFloor)
    if (firstClear) {
      // 首通:每层灵石 = stoneByTier(锚定阶, 3),与历练胜仗 n=3 同口径
      const s = stoneByTier(def.tier, TOWER_FIRST_STONE_N)
      res.addStone(s)
      gainedStone = Math.round(gnValue(s))
      t.markFirstClear(floor)
      // 守将首通加发一件装备:品阶随层(锚定阶 +1 的首领掉落口径)
      if (def.guardian) {
        const rank = qualityForTier(rng, def.tier + TOWER_GUARDIAN_EQUIP_TIER_BONUS).rank
        useInventory().acquire(generateEquipment(def.tier, rng, rank))
        equipGained = true
      }
    } else {
      // 重复层:首通的 ≤20%,并按当日重复场数快速衰减 —— 防当日无限印钞
      const idx = t.noteRepeat()
      const ratio = towerRepeatRatio(idx)
      if (ratio > 0) {
        const s = gnMulN(stoneByTier(def.tier, TOWER_FIRST_STONE_N), ratio)
        if (!gnIsZero(s)) {
          res.addStone(s)
          gainedStone = Math.round(gnValue(s))
        }
      }
    }
    t.setFloor(floor + 1)
  } else {
    // 败阵:不扣灵石、不清连胜、不耗次数,只退回 checkpoint(温和)
    const cp = towerCheckpoint(t.topFloor)
    const backTo = cp >= 1 ? cp : 1
    t.setFloor(backTo)
    retreatedTo = backTo
  }

  const fb: TowerFeedback = {
    at: Date.now(),
    win: result.win,
    floor,
    guardian: def.guardian,
    firstClear,
    rounds: result.rounds,
    hpLeftPct: result.playerHpPct,
    stone: gainedStone,
    equipGained,
    foeName: foe.name,
    retreatedTo
  }
  t.setFeedback(fb)
  return fb
}
