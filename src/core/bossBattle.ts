import type { CombatResult } from '@/types'
import { createRandom, type RandomService } from '@/utils/random'
import { bossAnchorTier, bossFoeById, bossFoeShape } from '@/data/bossFoes'
import { TIANJI_FAME, TIANJI_MIN_MAJOR, WILD_BOSS_XIAYI } from '@/data/bossTypes'
import { celestialFoeCaliber, worldFoeSnap } from './gauntlet'
import { resolveCombat } from './combat'
import { damagePointsOf, playerDamageOf } from './worldBoss'
import { buildPlayerSnap } from './playerSnap'
import { useBosses } from '@/stores/bosses'
import { usePlayer } from '@/stores/player'

// BOSS 战斗服务(§12):世界 / 野外 / 天机 / 禁法 四类**可开打**的 BOSS。
//
// 三条纪律:
//   ① 造敌与解算全程复用既有管线(celestialFoeCaliber → worldFoeSnap → resolveCombat),
//      与塔/秘境同一出口,不另造战斗;
//   ② 门禁口径一律读 stores/bosses 的真值(时段/刷新日/境界/击杀递增),
//      本模块只做编排,不复制第二份时间账;
//   ③ 胜负由引擎裁定,胜才结算 —— 结算一律回 stores/bosses 的 settle* 出口,
//      不在这里直接改资源。
//
// 个人 BOSS 与门派禁地 BOSS 各有既成去处(历练战场 / 门派页),不在此列。
// 世界 BOSS 已改为**全服多人合力讨伐**(共享血条 / 伤害榜 / 次数账在服务端),
// 故不在 bossGate/settleWin 之列;本模块只提供它那**一场战斗**的造敌与解算。

export interface BossBattleFeedback {
  at: number
  bossId: string
  foeName: string
  win: boolean
  result: CombatResult
  /** 战后所得/所失的一句话小结 */
  lootText: string
}

export interface BossFightOutcome {
  ok: boolean
  reason: string
  feedback?: BossBattleFeedback
}

/**
 * 门禁:此刻能不能开这一战,以及**为什么不能**。
 * 理由必须可操作(「待 12:00 刷新」而非「不可战」);界面按钮的禁用态读它。
 */
export function bossGate(id: string, now: number = Date.now()): { ok: boolean; reason: string } {
  const b = useBosses()
  switch (id) {
    case 'wild':
      return b.wildBossReady(now)
        ? { ok: true, reason: '' }
        : { ok: false, reason: '野外首领仅在周一/周五刷新,或今日 40 次已尽' }
    case 'tianji':
      return b.tianjiUnlocked()
        ? { ok: true, reason: '' }
        : { ok: false, reason: `需金丹期(大境界 ${TIANJI_MIN_MAJOR})方可问天机` }
    case 'forbidden':
      return { ok: true, reason: '' }
    case 'sect_forbidden':
      return b.sectForbiddenReady(now)
        ? { ok: true, reason: '' }
        : { ok: false, reason: '叛门余威未消 —— 禁地闭门(叛门后 3 天)' }
    default:
      return { ok: false, reason: '此类 BOSS 另有去处' }
  }
}

/** 胜后结算:一律回 stores/bosses 的既有出口,返回一句战报 */
function settleWin(id: string, now: number): string {
  const b = useBosses()
  switch (id) {
    case 'wild': {
      const r = b.settleWildBoss(now)
      return r.ok ? `侠义 +${WILD_BOSS_XIAYI}` : r.reason
    }
    case 'tianji': {
      const r = b.settleTianji(now)
      return r.ok ? `名声 +${TIANJI_FAME}(计入天机值)` : r.reason
    }
    case 'forbidden': {
      b.defeatForbidden()
      return `禁法之影已破,其强度升至 ×${b.forbiddenPower().toFixed(1)}`
    }
    default:
      return ''
  }
}

/**
 * 打一场 BOSS。门禁不过直接返回原因;门禁过了则造敌 → 解算 → 胜则结算。
 * rng 由调用方注入(默认真随机),便于测试复现。
 */
export function fightBoss(
  id: string, rng: RandomService = createRandom(), now: number = Date.now()
): BossFightOutcome {
  const gate = bossGate(id, now)
  if (!gate.ok) return { ok: false, reason: gate.reason }
  const def = bossFoeById(id)
  if (!def) return { ok: false, reason: '未知 BOSS' }

  const player = usePlayer()
  const b = useBosses()
  const tier = bossAnchorTier(player.major)
  const { ref, judgement } = celestialFoeCaliber(player.major, player.finalStats.mods, tier)
  // 禁法:强度随击杀递增 —— 倍率读 store 的真值,不在这里另算一遍
  const escalation = id === 'forbidden' ? def.escalation * b.forbiddenPower() : def.escalation
  const foe = worldFoeSnap(bossFoeShape(def), ref, escalation, judgement)

  // 天机「每关不回血回蓝」是**关与关之间**的口径;单关开打不减伤、不回血,无需附加规则。
  const result = resolveCombat(buildPlayerSnap(), foe, rng)
  const lootText = result.win ? settleWin(id, now) : '败退 —— 此番无获,可再整旗鼓'

  return {
    ok: true,
    reason: '',
    feedback: { at: Date.now(), bossId: id, foeName: def.name, win: result.win, result, lootText }
  }
}

// ---------- 世界 BOSS:单场战斗(全服账在世界层裁定) ----------

/** 一场世界 BOSS 战斗的产物:本人输出 + 战报(结算/发奖由调用方在世界层做) */
export interface WorldBossFight {
  win: boolean
  foeName: string
  /** 与本人境界对齐的锚定阶(灵石奖励按阶折算) */
  anchorTier: number
  /** 本次打出的原始伤害 */
  damage: number
  /** 计入全服血条的伤害点数(100 点 = 打满本人一条命) */
  points: number
  result: CombatResult
}

/**
 * 打一场世界 BOSS(全服共享血条里属于**本人**的那一场)。
 *
 * 与其余 BOSS 的关键差别:这一战**不判门禁、不发奖、不记账** ——
 * 门禁(期次 / 剩余次数 / 是否已被击败)与全服伤害累计都在服务端的世界账里,
 * 本函数只负责「按本人境界造出魔神敌影 → 解算出战报与伤害点数」这一段纯过程,
 * 因而可以被服务端与客户端同源复用(服务端跑权威、客户端跑离线回放)。
 */
export function runWorldBossFight(rng: RandomService = createRandom()): WorldBossFight | null {
  const def = bossFoeById('world')
  if (!def) return null
  const player = usePlayer()
  const tier = bossAnchorTier(player.major)
  const { ref, judgement } = celestialFoeCaliber(player.major, player.finalStats.mods, tier)
  const foe = worldFoeSnap(bossFoeShape(def), ref, def.escalation, judgement)
  const result = resolveCombat(buildPlayerSnap(), foe, rng)
  const damage = playerDamageOf(result)
  const foeMaxHp = result.maxHp?.enemy ?? 0
  return {
    win: result.win,
    foeName: def.name,
    anchorTier: tier,
    damage,
    points: damagePointsOf(damage, foeMaxHp),
    result,
  }
}
