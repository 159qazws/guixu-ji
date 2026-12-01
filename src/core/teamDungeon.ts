import { createRandom, type RandomService } from '@/utils/random'
import { gnValue, type GNum } from '@/utils/gnum'
import {
  TEAM_ENTRY_STONE_N, teamDungeonDef,
  type TeamDungeonDef
} from '@/data/teamDungeons'
import { enemyDef } from '@/data/enemies'
import { useAdventure } from '@/stores/adventure'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { useInventory } from '@/stores/inventory'
import { useGame } from '@/stores/game'
import { useUi } from '@/stores/ui'
import { makeEnemySnap, resolveCombat } from './combat'
import { buildPlayerSnap } from './playerSnap'
import { generateEquipment } from './equipGen'
import { stoneByTier } from './formulas'
import {
  enemyPoolForTier, layeredRules, secretLayerOverTierMult,
  secretLayerReward, secretLayerTier
} from './secretRealm'

/**
 * 组队副本:进阵 → 逐层打 → 通关或连败被逐。
 *
 * 与秘境的差别只在**门槛与账本**:
 *   · 门槛多一条「同行人数」—— 上阵道侣 + 随行灵兽不足 minSquad 就进不去;
 *   · 账本多一条队友气血接力(carriedSquadHpPct),逐层推进时队友也会掉血、也会被治;
 *   · 其余(层阶、收益、超阶倍率)全部复用秘境函数,不另立一套数值。
 *
 * 所有对外函数都返回 `{ ok, reason }` 或明示 null —— 界面只负责展示判词,
 * 不自己再猜一遍能不能进、能不能打。
 */

export function teamEntryCostOf(def: TeamDungeonDef): GNum {
  return stoneByTier(def.foeTier, TEAM_ENTRY_STONE_N)
}

export function teamEntryCostText(def: TeamDungeonDef): string {
  return `${Math.round(gnValue(teamEntryCostOf(def)))} 灵石`
}

/**
 * 入阵判词(空串 = 可入)。
 *
 * 顺序有意如此:先看境界,再看同行人数,最后才让界面去问灵石 ——
 * 凑不齐人与境界不够时,门票不该成为玩家第一眼看到的理由。
 */
export function teamGateReason(def: TeamDungeonDef, squadLen?: number): string {
  const player = usePlayer()
  if (player.major < def.minMajor) return '境界不足'
  // 面板一次渲染要问三座副本;调用方可把已算好的同行人数传进来,免去反复取快照
  const n = squadLen ?? (buildPlayerSnap().squad ?? []).length
  if (n < def.minSquad) {
    return `需 ${def.minSquad} 位道侣/灵兽同行(当前 ${n} 位)`
  }
  return ''
}

export function startTeamDungeon(dungeonId: string): { ok: boolean; reason: string } {
  const def = teamDungeonDef(dungeonId)
  if (!def) return { ok: false, reason: '无此副本' }

  const adv = useAdventure()
  const res = useResources()
  if (adv.teamDungeon && !adv.teamDungeon.finished) return { ok: false, reason: '已在阵中' }
  // 与秘境/历练互斥:三处都在打,战报会分不清是谁的
  if (adv.secretRealm && !adv.secretRealm.finished) return { ok: false, reason: '秘境在途,先了却那一趟' }
  if (adv.session) return { ok: false, reason: '历练在途,先收队再入阵' }

  const gate = teamGateReason(def)
  if (gate) return { ok: false, reason: gate }

  if (!res.spendStone(teamEntryCostOf(def))) return { ok: false, reason: '灵石不足' }

  const squadSize = (buildPlayerSnap().squad ?? []).length
  adv.teamDungeon = {
    dungeonId,
    enteredAt: Date.now(),
    layer: 1,
    wins: 0,
    losses: 0,
    carriedHpPct: 1,
    // 开局满载:与 rules.squadStartHpPct 的缺省语义一致,不必给引擎传 undefined
    carriedSquadHpPct: Array.from({ length: squadSize }, () => 1),
    spoils: [],
    finished: false
  }
  useUi().toast(`结伴踏入${def.name};同行 ${squadSize} 位`, 'info')
  return { ok: true, reason: '' }
}

/**
 * 打本层:胜进一层,败计一次失手;通关或连败则收阵。
 *
 * rng 可注入(测试用),默认每次现取 —— 与秘境同一手法。
 */
export function fightTeamLayer(
  rng: RandomService = createRandom()
): { win: boolean; cleared: boolean; out: boolean } | null {
  const adv = useAdventure()
  const state = adv.teamDungeon
  if (!state || state.finished) return null
  const def = teamDungeonDef(state.dungeonId)
  if (!def) return null

  // 中途撤走队友会让「组队」名存实亡:先请玩家重编阵容,不扣任何资源
  if (teamGateReason(def)) {
    useUi().toast(`同行之人不足,先重编阵容再战`, 'bad')
    return null
  }

  const tier = secretLayerTier(def, state.layer)
  const foe = enemyDef(rng.pick(enemyPoolForTier(tier)))
  // 1.2 = 组队副本整体略高于常规秘境(门票与收益同尺,难度只体现在敌人)
  const snap = makeEnemySnap(foe, 1.2 * secretLayerOverTierMult(tier))
  const rules = {
    ...layeredRules(state.layer),
    playerStartHpPct: state.carriedHpPct,
    squadStartHpPct: state.carriedSquadHpPct
  }
  const result = resolveCombat(buildPlayerSnap(), snap, rng, rules)
  adv.lastBattle = {
    enemyName: `${def.name}·第${state.layer}层 ${foe.name}`,
    enemyId: foe.id,
    isBoss: state.layer >= def.layers,
    result,
    at: Date.now(),
    lootText: result.win ? '此层已破' : '此层失利'
  }

  if (result.win) {
    state.wins += 1
    state.carriedHpPct = Math.min(1, result.playerHpPct + def.healBetweenPct)
    if (result.squadHpPct) {
      state.carriedSquadHpPct = result.squadHpPct.map(
        (p) => Math.min(1, Math.max(0, p + def.healBetweenPct))
      )
    }

    const reward = secretLayerReward(tier, state.layer, def.rewardMult)
    useResources().addStone(reward.stone)
    useResources().addWudao(reward.wudao)
    state.spoils.push(`第 ${state.layer} 层扬威:灵石 +${Math.round(gnValue(reward.stone))} · 道韵 +${reward.wudao}`)

    if (state.layer >= def.layers) {
      state.finished = true
      useInventory().acquire(generateEquipment(def.foeTier + def.layers, rng, 2))
      state.spoils.push('通关:拾得一件保底装备')
      // 每日「组队副本」认这笔真实计数(此前系统未做,该日常一直挂 legacy)
      useGame().track('teamups')
      useUi().toast(`通关${def.name}!`, 'good')
      return { win: true, cleared: true, out: false }
    }

    state.layer += 1
    return { win: true, cleared: false, out: false }
  }

  state.losses += 1
  usePlayer().winStreak = 0
  if (state.losses >= def.maxLosses) {
    state.finished = true
    useUi().toast(`在${def.name}中连败 ${state.losses} 阵,阵门闭而不纳`, 'bad')
    return { win: false, cleared: false, out: true }
  }
  return { win: false, cleared: false, out: false }
}

/** 主动撤阵:零收获退出(已领的逐层收益不退) */
export function abandonTeamDungeon(): void {
  const adv = useAdventure()
  if (adv.teamDungeon && !adv.teamDungeon.finished) {
    adv.teamDungeon.finished = true
    useUi().toast('撤出阵外,本趟不再续行', 'info')
  }
}
