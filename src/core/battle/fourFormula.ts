// 战斗四公式引擎 —— 规格书 §3「战斗完整规格」与 §2.2「伤害公式」的可执行实现。
// 结构照抄文档 01 §2「核心战斗算法」伪码:主循环 25 回合 / 恒定 2000 真元 / 速度先手 /
// 控制能力 vs 抗性的严格大于判定 / 等级差衰减。
// 数值一律从 @/data/tables 读取,本文件不出现魔法数字(规格书 §22)。

import {
  ACTION_COST, ATK_TO_DAMAGE, CRIT_DECAY_PER_LEVEL, CRIT_DMG_DECAY_PER_LEVEL, DEFENSE_COEF,
  DEFENSE_MITIGATION_CAP, HIT_FLOOR, MAX_ROUNDS, PENETRATION_BONUS
} from '@/data/tables/battleConst'
import type { ControlResistKey, ControlType } from '@/types'

// ---------- 类型(仅本模块使用,不污染 src/types/index.ts) ----------

/** 五种控制类型(§3.2)与抗性键的定义下沉到 @/types,供生产战斗链路复用 */
export type { ControlResistKey, ControlType }

/** 控制类型 → 目标抗性键(§3.2:冰冻命中「眩晕抗性」) */
export const RESIST_KEY_OF: Record<ControlType, ControlResistKey> = {
  魅惑: '魅惑', 冰冻: '眩晕', 虚弱: '虚弱', 昏睡: '昏睡', 禁法: '禁法'
}

/** 单位抗性表(§2.1):五种控制抗性 + 穿透压制抗性 + 闪避 */
export interface Resists {
  眩晕: number
  虚弱: number
  魅惑: number
  昏睡: number
  禁法: number
  /** 穿透压制抗性:穿透判定需 > 它(§2.2 穿透) */
  penetration?: number
  /** 闪避:对抗命中(§2.2 命中) */
  evade?: number
}

/** 可被本引擎消费的技能定义(子集,与 data/tables/skills.ts 的 SkillDef 兼容) */
export interface SkillLike {
  id?: string
  name: string
  /** 恒定 2000(§3.1);普攻为 0 */
  yuanCost: number
  controlType: ControlType | null
  /** 控制能力值,须 > 目标对应抗性(§3.2) */
  controlValue?: number
  /** 控制持续回合 */
  controlRounds?: number
  /** 伤害系数(对普攻系数 1 的倍率) */
  damageCoef: number
  /** 多段攻击(北冥剑气 10 级 4 段,§3.5) */
  subHits?: number
  /** 山河扇「封回血」:无视抗性,纯概率(§3.2) */
  sealHealChance?: number
}

/** 战斗单位:主角 / 道侣出战单元 或 BOSS */
export interface Actor {
  name: string
  level: number
  hp: number
  maxHp: number
  yuan: number
  atk: number
  defense: number
  speed: number
  /** 暴击率 0~1 */
  critRate: number
  /** 爆伤加成(0.5 = +50%) */
  critDamage: number
  /** 命中率 0~1 */
  hit: number
  /** 穿透压制 0~1(§2.1 中期第一优先) */
  penetration: number
  /** 最终伤害乘区加成(太玄丹 +0.001,§2.1) */
  finalDamage?: number
  /** 等级差减免(除咒丹 −1,§2.2) */
  levelDownPenalty?: number
  resist: Resists
  skills: SkillLike[]
  /** 封回血到期回合(引擎内部写) */
  healSealedUntilRound?: number
  /** 被控持续到该回合(引擎内部写) */
  controlledUntilRound?: number
  /** 当前被控类型(引擎内部写) */
  controlledType?: ControlType
}

/** 战斗配置:系数集中在 data/tables/battleConst(§2.2) */
export interface BattleCfg {
  critDecayPerLevel: number
  critDmgDecayPerLevel: number
  penetrationBonus: number
  atkToDamage: number
  hitFloor: number
  defenseCoef: number
  defenseMitigationCap?: number
  maxRounds?: number
  actionCost?: number
}

export interface BattleLogEntry {
  round: number
  actor: string
  text: string
  damage?: number
  control?: ControlType
}

export interface BattleResult {
  win: boolean
  rounds: number
  log: BattleLogEntry[]
  attackerHp: number
  defenderHp: number
  /** 25 回合未击杀 → 判负(§3.1) */
  reason?: 'ROUND_LIMIT'
}

/** 可注入的随机源(默认 Math.random);测试用固定种子保证确定性 */
export type BattleRng = () => number

/** 默认战斗配置:全部系数取自常量表 */
export const DEFAULT_BATTLE_CFG: BattleCfg = {
  critDecayPerLevel: CRIT_DECAY_PER_LEVEL,
  critDmgDecayPerLevel: CRIT_DMG_DECAY_PER_LEVEL,
  penetrationBonus: PENETRATION_BONUS,
  atkToDamage: ATK_TO_DAMAGE,
  hitFloor: HIT_FLOOR,
  defenseCoef: DEFENSE_COEF,
  defenseMitigationCap: DEFENSE_MITIGATION_CAP,
  maxRounds: MAX_ROUNDS,
  actionCost: ACTION_COST
}

/** 普攻:真元不足时的兜底行动,不消耗真元(§3.1) */
export const BASIC_ATTACK: SkillLike = { id: 'basic', name: '普攻', yuanCost: 0, controlType: null, damageCoef: 1 }

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v))
}

function clamp01(v: number): number {
  return clamp(v, 0, 1)
}

// ---------- 公式三:越级差值修正(§2.2 除咒丹) ----------

/** 有效等级差(纯函数版)= max(0, 攻方等级 − 守方等级 − 除咒丹减免)。
 *  生产战斗链路(combat.ts)与四公式引擎共用此一处,避免口径分裂。 */
export function levelDiffOf(atkLevel: number, defLevel: number, penalty = 0): number {
  return Math.max(0, atkLevel - defLevel - penalty)
}

/** 有效等级差 = max(0, 攻方等级 − 守方等级 − 除咒丹减免)。除咒丹是全作唯一缓解越级衰减的手段。 */
export function effectiveLevelDiff(a: Actor, d: Actor): number {
  return levelDiffOf(a.level, d.level, a.levelDownPenalty ?? 0)
}

// ---------- 公式四:等级差衰减(§2.2 暴击/爆伤) ----------

/** 暴击等级修正(纯函数版):暴击率随越级幅度衰减(§2.2「等级差越大,暴击越难触发」) */
export function critChanceByLevel(baseCritRate: number, lvDiff: number, decayPerLevel: number): number {
  return clamp01(baseCritRate * (1 - lvDiff * decayPerLevel))
}

/** 爆伤等级修正(纯函数版):爆伤加成随等级差递减。
 *  规格书红线:本函数的衰减幅度 < 暴击衰减幅度(由 CRIT_DMG_DECAY_PER_LEVEL < CRIT_DECAY_PER_LEVEL 保证)。 */
export function critDamageBonusByLevel(baseBonus: number, lvDiff: number, decayPerLevel: number): number {
  return Math.max(0, baseBonus * (1 - lvDiff * decayPerLevel))
}

/** 暴击等级修正:暴击率随越级幅度衰减(§2.2「等级差越大,暴击越难触发」) */
export function critChanceOf(a: Actor, d: Actor, cfg: BattleCfg): number {
  return critChanceByLevel(a.critRate, effectiveLevelDiff(a, d), cfg.critDecayPerLevel)
}

/** 爆伤等级修正:爆伤加成随等级差递减(§2.2「等级差越大,爆伤加成越弱」)。
 *  规格书红线:本函数的衰减幅度 < 暴击衰减幅度(由常量保证)。 */
export function critDamageBonusOf(a: Actor, d: Actor, cfg: BattleCfg): number {
  return critDamageBonusByLevel(a.critDamage, effectiveLevelDiff(a, d), cfg.critDmgDecayPerLevel)
}

/** 目标防御减免 = min(防御/(防御+K), 上限)(§2.2 末项) */
function defenseMitigation(defense: number, cfg: BattleCfg): number {
  const raw = defense / (defense + cfg.defenseCoef)
  return Math.min(raw, cfg.defenseMitigationCap ?? DEFENSE_MITIGATION_CAP)
}

// ---------- 公式二:伤害公式(§2.2) ----------

/**
 * 伤害 = 攻击 × 技能系数
 *   × (暴击 ? 1 + 爆伤 : 1)          —— 爆伤已含「爆伤等级修正」
 *   × 穿透压制系数                    —— 对高等级目标的全属性压制
 *   × 最终伤害乘区
 *   × (1 − 目标防御减免)
 * 命中不足则该段伤害为 0(§2.2「打不中一切归零」)。
 */
export function computeDamage(a: Actor, skill: SkillLike, d: Actor, cfg: BattleCfg, rng: BattleRng): number {
  const hitChance = clamp(a.hit - (d.resist.evade ?? 0), cfg.hitFloor, 1)
  const penChance = clamp(a.penetration - (d.resist.penetration ?? 0), 0, 1)
  const hits = Math.max(1, skill.subHits ?? 1)
  let total = 0
  for (let i = 0; i < hits; i++) {
    // 命中判定:命中不足 → 该段 0 伤害(§2.2)
    if (rng() > hitChance) continue
    let raw = a.atk * skill.damageCoef * cfg.atkToDamage
    // 暴击(1+爆伤)×暴击等级修正×爆伤等级修正(§2.2)
    if (rng() < critChanceOf(a, d, cfg)) raw *= 1 + critDamageBonusOf(a, d, cfg)
    // 穿透压制系数(§2.2)
    if (rng() < penChance) raw *= 1 + cfg.penetrationBonus
    // 最终伤害乘区(§2.2)
    raw *= 1 + (a.finalDamage ?? 0)
    // (1 − 目标防御减免)
    total += raw * (1 - defenseMitigation(d.defense, cfg))
  }
  return Math.max(0, Math.round(total))
}

// ---------- 公式一:主循环(§3 战斗完整规格) ----------

/** 控制判定与落控(§3.2):能力值严格大于抗性才生效,否则只掉血、控制无效并标注。 */
function applyControl(actor: Actor, skill: SkillLike, target: Actor, round: number, rng: BattleRng, log: BattleLogEntry[]): void {
  // 山河扇「封回血」:无视抗性,纯概率(§3.2)
  if (skill.sealHealChance != null) {
    if (rng() < skill.sealHealChance) {
      target.healSealedUntilRound = round + (skill.controlRounds ?? 1) - 1
      log.push({ round, actor: actor.name, text: `「${skill.name}」封回血生效(无视抗性,纯概率)` })
    }
    return
  }
  if (!skill.controlType) return
  const key = RESIST_KEY_OF[skill.controlType]
  const resist = target.resist[key]
  const value = skill.controlValue ?? 0
  if (value > resist) {
    target.controlledUntilRound = round + (skill.controlRounds ?? 1) - 1
    target.controlledType = skill.controlType
    log.push({ round, actor: actor.name, text: `「${skill.name}」控制生效(${skill.controlType} ${value} > 抗性 ${resist})`, control: skill.controlType })
  } else {
    // §3.2 控制无效:仅造成伤害
    log.push({ round, actor: actor.name, text: `「${skill.name}」抗性不足(${value} ≤ 抗性 ${resist}),控制无效` })
  }
}

/**
 * ⚠️ 当前生产未接(仅 fourFormula.spec 引用)。这是战斗规格书 §2 的**参考实现**;
 * 线上战斗走 core/combat.resolveCombat(无头解算 + 前台回放)。
 * 若要接:应让 combat 复用本实现,而非长期并存两套解算。
 *
 * 战斗主循环(照抄文档 01 §2 伪码):
 *  · 最多 25 回合(§3.1);每回合按速度定序,速度高者先手、同速攻击方先手;
 *  · 行动前真元 < 2000 则改普攻(不消耗真元),否则扣 2000 真元并选技能;
 *  · 控制判定 value > resist 才落控,否则只造成伤害;
 *  · 任一方 hp ≤ 0 立即结算;25 回合未击杀判负(reason: 'ROUND_LIMIT')。
 */
export function resolveBattle(attacker: Actor, defender: Actor, cfg: BattleCfg, rng: BattleRng = Math.random): BattleResult {
  const maxRounds = cfg.maxRounds ?? MAX_ROUNDS
  const actionCost = cfg.actionCost ?? ACTION_COST
  const log: BattleLogEntry[] = []
  /** 每个单位的技能循环计数:5 回合 = 1 个轮回(§3.1) */
  const actionCount = new Map<Actor, number>()
  const pickSkill = (actor: Actor): SkillLike => {
    const list = actor.skills.length ? actor.skills : [BASIC_ATTACK]
    const i = actionCount.get(actor) ?? 0
    actionCount.set(actor, i + 1)
    return list[i % list.length]
  }

  for (let round = 1; round <= maxRounds; round++) {
    // §3.1 行动顺序:速度高者先手;同速则攻击方(attacker)先手
    const order: Actor[] = attacker.speed >= defender.speed ? [attacker, defender] : [defender, attacker]
    for (const actor of order) {
      const target = actor === attacker ? defender : attacker
      // §3.2 被控(魅惑 = 不攻击且跳过本回合应发技能;冰冻/昏睡同理跳过行动)
      if ((actor.controlledUntilRound ?? 0) >= round) {
        log.push({ round, actor: actor.name, text: `${actor.name} 受${actor.controlledType ?? '控制'}影响,跳过行动`, control: actor.controlledType })
        continue
      }
      // §3.1 行动前真元不足 → 改普攻(不消耗真元)
      let skill: SkillLike
      if (actor.yuan < actionCost) {
        skill = BASIC_ATTACK
        log.push({ round, actor: actor.name, text: `${actor.name} 真元不足,改为普攻` })
      } else {
        actor.yuan -= actionCost
        skill = pickSkill(actor)
      }
      const dmg = computeDamage(actor, skill, target, cfg, rng)
      target.hp = Math.max(0, target.hp - dmg)
      log.push({ round, actor: actor.name, text: `${actor.name} 施展「${skill.name}」造成 ${dmg} 伤害`, damage: dmg })
      applyControl(actor, skill, target, round, rng, log)
      // §3.1 任一方 hp ≤ 0 立即结算
      if (defender.hp <= 0) return { win: true, rounds: round, log, attackerHp: attacker.hp, defenderHp: defender.hp }
      if (attacker.hp <= 0) return { win: false, rounds: round, log, attackerHp: attacker.hp, defenderHp: defender.hp }
    }
  }
  // §3.1 25 回合未击杀 → 判负
  return { win: false, rounds: maxRounds, log, attackerHp: attacker.hp, defenderHp: defender.hp, reason: 'ROUND_LIMIT' }
}
