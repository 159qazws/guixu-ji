// 无头回合制战斗解算:整场战斗一次性推演成 log,UI 只负责逐行回放。
// 与原作同样的三条纪律:
// 1) 解算不落 Vue —— 输入是快照,输出是 CombatResult,纯函数可测可回放;
// 2) 一切随机走注入的 RandomService —— 换 seed 即复现,存档回放不漂移;
// 3) 回合上限 = 败 —— 不许出现「杀不死也死不了」的无限对砍。

import { gnMulN, gnValue, type GNum } from '@/utils/gnum'
import type {
  CombatantSnap, CombatFoe, CombatLogEntry, CombatResult, CombatRules,
  ControlResists, ControlType, EnemyDef, StatMods
} from '@/types'
import type { RandomService } from '@/utils/random'
import {
  COMBAT_HP_BASE, CRIT_BASE, CRIT_MULT_BASE, DAMAGE_VARIANCE, EXECUTE_BASE_LINE, EXECUTE_BONUS,
  MAX_COMBAT_ROUNDS, MITIGATION_CAP, MITIGATION_K
} from '@/data/constants'
import {
  ACTION_COST, CRIT_DECAY_PER_LEVEL, CRIT_DMG_DECAY_PER_LEVEL, DEFAULT_BATTLE_YUAN, HIT_FLOOR,
  PENETRATION_BONUS, WEAKENED_DAMAGE_MULT
} from '@/data/tables/battleConst'
import { enemyGearFactor, powerScale } from './formulas'
import {
  RESIST_KEY_OF, critChanceByLevel, critDamageBonusByLevel, levelDiffOf
} from './battle/fourFormula'
import { resistsOf } from '@/data/enemyResists'
import { TIER_TO_LEVEL, monsterTemplateAt } from '@/data/tables/monsters'
import { choosePolicyAction } from './combatPolicy'
import { cycleDamageMult, cycleRecoilLoss } from './gongfaCycle'

interface SideState {
  tag: 'p' | 'e'
  snap: CombatantSnap
  mods: StatMods
  hp: number
  maxHp: number
  shield: number
  stunned: boolean
  phasesFired: Set<number>
  // ---- 规格书 §3/§2.2 战斗四公式所需状态 ----
  /** §3.1 真元:每个技能行动消耗恒定 2000,不足则只能普攻 */
  yuan: number
  /** §2.2 等级 / 除咒丹减免,用于越级衰减 */
  level: number
  levelDownPenalty: number
  /** §2.1 穿透:对高等级目标的全属性压制 */
  penetration: number
  /** §2.1 命中:命中不足则该段伤害为 0 */
  hit: number
  /** §2.1/§3.2 五种控制抗性 + 穿透/闪避抗性 */
  resists: ControlResists
  /** §3.2 被控持续到该回合(含);0 = 未受控 */
  controlledUntilRound: number
  controlledType?: ControlType
  /** §3.2 山河扇「封回血」持续到该回合(含);0 = 未封 */
  healSealedUntilRound: number
  /** 助战「替你挡一次」待命比例:>0 表示本轮下一次挨打卸去该比例伤害,用掉即归 0(仅玩家侧) */
  guardPct: number
}

function num(mods: StatMods, key: string): number {
  return (mods as Record<string, number>)[key] ?? 0
}

const fmt = (n: number) => Math.max(0, Math.round(n)).toLocaleString('en-US')

function initSide(tag: 'p' | 'e', snap: CombatantSnap): SideState {
  const maxHp = Math.max(1, gnValue(snap.maxHp))
  return {
    tag, snap,
    mods: { ...snap.mods },
    hp: maxHp, maxHp,
    shield: Math.max(0, num(snap.mods, 'shieldPower')) * maxHp,
    stunned: false,
    phasesFired: new Set(),
    // §3.1 真元:快照未提供时用单场需求(10000)兜底,既有调用方行为不变
    yuan: Math.max(0, snap.yuan ?? DEFAULT_BATTLE_YUAN),
    level: snap.level ?? 0,
    levelDownPenalty: snap.levelDownPenalty ?? 0,
    penetration: Math.max(0, snap.penetration ?? 0),
    hit: snap.hit ?? 1,
    resists: snap.resists ?? {},
    controlledUntilRound: 0,
    healSealedUntilRound: 0,
    guardPct: 0
  }
}

/** 敌人快照:倍率表 × 共享成长曲线 —— 与玩家/装备同一把尺(powerScale) */
export function makeEnemySnap(def: EnemyDef, dangerMult = 1): CombatantSnap {
  const scale = powerScale(def.tier) * enemyGearFactor(def.tier) * dangerMult
  // §19 等级 →模板:用 tier 折一个「模板等级」。模板带是按等级区间给的,
  // 而敌人表只有 tier,故取该阶对应的模板带中点(越界取最近一档,由表自己兜)。
  const tpl = monsterTemplateAt(TIER_TO_LEVEL[Math.min(12, Math.max(1, def.tier))])
  return {
    name: def.name,
    icon: def.icon,
    attack: { m: def.atkMult * scale * 12, e: 0 } as GNum,
    defense: { m: def.defMult * scale * 7, e: 0 } as GNum,
    maxHp: { m: def.hpMult * scale * COMBAT_HP_BASE, e: 0 } as GNum,
    speed: 8 + def.tier * 0.6 * def.speed,
    // ---- monsters 7 维模板(§19)接线 ----
    // 此前敌方快照的 hit/crit/yuan/穿透全缺省:
    //   · hit 缺省 ⇒ combat 的 `hit: snap.hit ?? 1` 恒为 1 ⇒ 敌人**必定命中**,闪避这条线对敌方失效
    //   · yuan 缺省 ⇒ 恒走DEFAULT_BATTLE_YUAN,与「高阶敌人真元更多」的模板设计脱钩
    // 于是 data/tables/monsters.ts 的 7 维模板(atk/def/hp/yuan/speed/crit/hit)此前只是死表。
    // 三维(atk/def/hp)已由 powerScale 统一折算,这里补的是它管不到的另外四维。
    mods: { critRate: tpl.crit },
    hit: tpl.hit,
    yuan: tpl.yuan,
    // §2.1 五维控制抗性:此前此处**不填 resists**,于是 combat 里的
    // `value > resist` 恒真 —— 眩晕/虚弱/魅惑/昏睡/禁法对所有敌人必中,
    // data/tables/bosses.ts 配的抗性曲线从未参与任何一场战斗。
    // 现在按 enemyId + 阶 + 是否首领派生(见 data/enemyResists.ts 的封顶口径)。
    resists: resistsOf(def.id, def.tier, def.isBoss === true),
    skills: def.skills,
    phases: def.phases
  }
}

/**
 * 战报里 php / ehp 的取数口。
 *
 * 这两个字段是**阵营**语义(我方 / 敌方),不是**动作**语义(出手方 / 受击方)
 * —— 界面把它们直接铺成左「我方」右「敌方」两条血条,所以不管谁在出手,
 * 填进去的都必须恒为我方与敌方的比例。
 *
 * 早先 strike / applyDamage 是按 source / target 位置填的:敌方出手时 php 收到的是
 * 敌方的血量、ehp 收到的是我方的,于是回放里两条血条随出手方一来一回地对调,
 * 看起来就是「血条在左右反复横跳」。
 */
type HpPairFn = () => { php: number; ehp: number; shp?: number[] }

/** 护盾吸收 → 扣血 → 攻方吸血 → 受击方反震。返回实际落体伤害。 */
function applyDamage(
  target: SideState, source: SideState, dmg: number, rng: RandomService, log: CombatLogEntry[],
  pair: HpPairFn
): number {
  if (dmg <= 0) return 0
  // 助战「替你挡一次」:本轮头一记落在守方身上的伤害,先被随行者卸去一部分(一次性,用掉即归 0)
  if (target.guardPct > 0) {
    const blocked = dmg * Math.min(1, target.guardPct)
    dmg -= blocked
    target.guardPct = 0
    if (blocked > 0) {
      log.push({ t: 'proc', side: target.tag, text: `${target.snap.name}身侧有人横挡,卸去 ${fmt(blocked)}`,
        ...pair() })
    }
  }
  if (target.shield > 0) {
    const absorb = Math.min(target.shield, dmg)
    target.shield -= absorb
    dmg -= absorb
    if (absorb > 0) {
      log.push({ t: 'shield', side: target.tag, text: `${target.snap.name}护体灵光吞下 ${fmt(absorb)}`,
        ...pair() })
    }
  }
  const dealt = dmg
  target.hp -= dmg
  const ls = num(source.mods, 'lifesteal')
  if (ls > 0) {
    const heal = Math.min(dealt * ls, source.maxHp - source.hp)
    if (heal > 0) source.hp += heal
  }
  if (target.hp > 0 && rng.chance(num(target.mods, 'counterRate'))) {
    const back = gnValue(target.snap.attack) * (0.7 + num(target.mods, 'counterDamage'))
    source.hp -= back
    log.push({ t: 'proc', side: target.tag, text: `${target.snap.name}反震,${fmt(back)} 点伤害回流`,
      ...pair() })
  }
  return dealt
}

function mitigation(attacker: SideState, defender: SideState): number {
  const atkV = gnValue(attacker.snap.attack)
  const defV = gnValue(defender.snap.defense) * (1 - Math.min(0.9, num(attacker.mods, 'armorPen')))
  return Math.min(MITIGATION_CAP, defV / (defV + atkV * MITIGATION_K))
}

/** 一次出手:闪避→浮动→斩杀加成→暴击→减免→护盾→连击。
 *  规格书 §2.2/§2.3:命中不足归零、暴击随越级衰减、穿透压制、虚弱减攻。 */
function strike(
  atk: SideState, def: SideState,
  o: { mult: number; hits: number; label: string; isSkill: boolean },
  rng: RandomService, log: CombatLogEntry[], hpOf: (s: SideState) => number,
  pair: HpPairFn, round: number
): void {
  // §3.2 虚弱:属性下降 —— 被虚弱期间出手威力减半
  const weakened = atk.controlledUntilRound >= round && atk.controlledType === '虚弱'
  // §2.2 越级差值修正(除咒丹在此减免)
  const lvDiff = levelDiffOf(atk.level, def.level, atk.levelDownPenalty)
  // §2.2 穿透压制:判定需 > 目标穿透抗性,成功则全属性压制增伤
  const penChance = Math.min(1, Math.max(0, atk.penetration - (def.resists.penetration ?? 0)))
  for (let hit = 0; hit < o.hits; hit++) {
    // §2.2 命中不足 → 伤害为 0:传统闪避/命中词条之外,再并入 hit/evade 对抗(命中率有下限)
    const hitChance = Math.min(1, Math.max(HIT_FLOOR, atk.hit - (def.resists.evade ?? 0)))
    const dodge = Math.min(1, Math.max(0, num(def.mods, 'dodgeRate') - num(atk.mods, 'accuracy')) + (1 - hitChance))
    if (rng.chance(dodge)) {
      log.push({ t: 'dodge', side: def.tag, text: `${def.snap.name}身形一避,${o.label}落空`, ...pair() })
      continue
    }
    const variance = 1 + rng.float(-DAMAGE_VARIANCE, DAMAGE_VARIANCE)
    // 斩杀:对手血量低于「斩杀线」时增伤。
    //
    // 阈值原本写死 0.3,而 executeThreshold 这个词条(器魂「斩杀线」、战法流派)
    // 一直在被写入、也在界面上有标签,却从未被读过 —— 玩家堆了它却不生效。
    // 现在读它:默认仍是 0.3(不改变既有平衡),堆词条则抬高触发线。
    const executeLine = EXECUTE_BASE_LINE + num(atk.mods, 'executeThreshold')
    const execute = hpOf(def) < executeLine ? EXECUTE_BONUS : 1
    let dmg = gnValue(atk.snap.attack) * o.mult * (1 + num(atk.mods, 'damageBonus')) * variance * execute
    if (weakened) dmg *= WEAKENED_DAMAGE_MULT
    // §2.2 暴击:暴击率随越级幅度衰减;暴击时爆伤加成随等级差递减(衰减幅度 < 暴击衰减)
    // §2.1 抗暴:在衰减后的暴击率上直接扣掉守方抗暴 —— 堆够即彻底免暴。
    const critChance = Math.max(0, critChanceByLevel(CRIT_BASE + num(atk.mods, 'critRate'), lvDiff, CRIT_DECAY_PER_LEVEL) - num(def.mods, 'critResist'))
    const crit = rng.chance(critChance)
    if (crit) {
      const bonus = critDamageBonusByLevel(CRIT_MULT_BASE - 1 + num(atk.mods, 'critDamage'), lvDiff, CRIT_DMG_DECAY_PER_LEVEL)
      dmg *= 1 + bonus
    }
    // §2.2 穿透压制系数
    if (penChance > 0 && rng.chance(penChance)) dmg *= 1 + PENETRATION_BONUS
    // §2.1 致伤:提升敌方受伤 —— 攻方侧乘区,与「增伤」同路但单列,面板才答得出「我这一下为什么重」
    const wound = num(atk.mods, 'woundBonus')
    if (wound) dmg *= 1 + wound
    // §2.2 最终伤害乘区(独立乘区,太玄丹 +0.1%;词条未给时为 0,等价旧行为)
    const finalDamage = num(atk.mods, 'finalDamage')
    if (finalDamage) dmg *= 1 + finalDamage
    dmg *= 1 - mitigation(atk, def)
    dmg *= 1 - Math.min(0.75, num(def.mods, 'damageReduction'))

    applyDamage(def, atk, dmg, rng, log, pair)
    log.push({
      t: crit ? 'crit' : 'atk', side: atk.tag,
      text: `${atk.snap.name}${crit ? '致命一击——' : ''}${o.label},斩出 ${fmt(dmg)}`,
      dmg: Math.round(dmg), ...pair()
    })

    if (def.hp <= 0 || atk.hp <= 0) return

    if (o.isSkill && rng.chance(num(atk.mods, 'comboRate'))) {
      const follow = gnValue(atk.snap.attack) * o.mult * 0.6 * (1 - mitigation(atk, def))
      applyDamage(def, atk, follow, rng, log, pair)
      log.push({ t: 'atk', side: atk.tag, text: `${atk.snap.name}追击!${fmt(follow)}`, dmg: Math.round(follow), ...pair() })
    }
  }
}

/** 护盾上限:规则可把盾压到气血的一定比例(如 0.25);默认不设限 */
function shieldCapOf(maxHp: number, ratio: number | undefined): number {
  return ratio === undefined ? Number.POSITIVE_INFINITY : maxHp * ratio
}

/** 把规则里的乘区与额外 mods 折进快照(不改原始快照) */
function applyRulesToSnap(snap: CombatantSnap, rules: CombatRules | undefined, side: 'p' | 'e'): CombatantSnap {
  if (!rules) return snap
  const atkMult = side === 'p' ? (rules.playerAtkMult ?? 1) : (rules.enemyAtkMult ?? 1)
  const hpMult = side === 'e' ? (rules.enemyHpMult ?? 1) : 1
  const extra = side === 'p' ? rules.playerExtraMods : rules.enemyExtraMods
  const mods: StatMods = { ...snap.mods }
  if (extra) for (const [k, v] of Object.entries(extra)) (mods as Record<string, number>)[k] = num(mods, k) + (v as number)
  return {
    ...snap,
    attack: gnMulN(snap.attack, atkMult),
    maxHp: gnMulN(snap.maxHp, hpMult),
    mods
  }
}

export function resolveCombat(
  pSnap: CombatantSnap, eSnap: CombatantSnap, rng: RandomService, rules?: CombatRules
): CombatResult {
  const p = initSide('p', applyRulesToSnap(pSnap, rules, 'p'))
  const e = initSide('e', applyRulesToSnap(eSnap, rules, 'e'))
  if (rules?.playerStartHpPct !== undefined) {
    p.hp = Math.max(1, p.maxHp * Math.min(1, Math.max(0.01, rules.playerStartHpPct)))
  }
  // ---- 我方编队(主角之外):上阵的战神道侣 + 随行灵兽,各成一格独立单位 ----
  // 空编队时下面整块短路 —— 不取任何随机数,既有战斗的逐位序列逐字不变。
  const squadUnits: SideState[] = (pSnap.squad ?? [])
    .filter((u) => !!u)
    .map((u) => initSide('p', { ...u, skills: u.skills ?? [] }))
  // 连战接力:上一场打剩多少血带进这一场(与 playerStartHpPct 同一路数)。
  // 比例为 0 表示该员仍倒着,本场不复活。
  const squadStart = rules?.squadStartHpPct
  if (squadStart && squadUnits.length) {
    for (let i = 0; i < squadUnits.length; i++) {
      const pct = squadStart[i]
      if (pct === undefined) continue
      const clamped = Math.min(1, Math.max(0, pct))
      squadUnits[i].hp = clamped <= 0 ? 0 : Math.max(1, squadUnits[i].maxHp * clamped)
    }
  }
  const shieldCap = shieldCapOf(p.maxHp, rules?.shieldCapRatio)
  const maxRounds = rules?.maxRounds ?? MAX_COMBAT_ROUNDS
  const log: CombatLogEntry[] = []
  const hpOf = (s: SideState) => Math.max(0, s.hp / s.maxHp)
  /** 战报 php/ehp 的唯一取数口:恒为「我方 / 敌方」,与谁在出手无关(见 HpPairFn)。
   *  带编队时另附 shp(各员当下血线),战斗页据此把队友那一格推到当下。 */
  const pair: HpPairFn = () => {
    const base = { php: hpOf(p), ehp: hpOf(e) }
    return squadUnits.length ? { ...base, shp: squadUnits.map(hpOf) } : base
  }

  const pFirst = pSnap.speed >= eSnap.speed
  // 开局这一行也要用真实血线:带伤入场(如试炼续战)时 p 的血线本就不满,
  // 写死 1/1 会让回放第一帧两条血条先满一下再跳回实处。
  log.push({
    t: 'info', side: 'sys',
    text: pFirst
      ? `我方身法占先(${Math.round(pSnap.speed)} 对 ${Math.round(eSnap.speed)})`
      : `敌方身法占先(${Math.round(eSnap.speed)} 对 ${Math.round(pSnap.speed)})`,
    ...pair()
  })

  const order: [SideState, SideState] = pFirst ? [p, e] : [e, p]
  const healMult = rules?.healMult ?? 1

  // F-01 逆周天反噬:开战一次性扣,按最大气血 2%/层,保底 1 血。
  // 放在战斗开始时结算,而不是每回合 —— 盘面层数本来就是开战一次算清的。
  const recoil = cycleRecoilLoss(pSnap.cycle, p.maxHp)
  if (recoil > 0) {
    p.hp = Math.max(1, p.hp - recoil)
    log.push({ t: 'proc', side: 'p', text: `逆周天反噬,${p.snap.name}折损 ${fmt(recoil)} 气血`, ...pair() })
  }

  /** §3.2 控制对撞:控制能力值严格大于目标对应抗性才生效,否则只掉血、控制无效并标注。 */
  const resolveControl = (
    me: SideState, skill: { name: string; controlType?: ControlType; controlValue?: number; controlRounds?: number; sealHealChance?: number },
    foe: SideState, round: number
  ) => {
    // §3.2 山河扇「封回血」:无视抗性,纯概率
    if (skill.sealHealChance != null) {
      if (rng.chance(skill.sealHealChance)) {
        foe.healSealedUntilRound = round + (skill.controlRounds ?? 1) - 1
        log.push({ t: 'proc', side: me.tag, text: `「${skill.name}」封回血生效(无视抗性,纯概率)`, ...pair() })
      }
      return
    }
    if (!skill.controlType) return
    const key = RESIST_KEY_OF[skill.controlType]
    const resist = foe.resists[key] ?? 0
    const value = skill.controlValue ?? 0
    if (value > resist) {
      foe.controlledUntilRound = round + (skill.controlRounds ?? 1) - 1
      foe.controlledType = skill.controlType
      log.push({ t: 'proc', side: me.tag, text: `「${skill.name}」控制生效(${skill.controlType} ${value} > 抗性 ${resist})`, ...pair() })
    } else {
      log.push({ t: 'proc', side: me.tag, text: `「${skill.name}」抗性不足(${value} ≤ 抗性 ${resist}),控制无效`, ...pair() })
    }
  }

  let policyLogged = false

  const act = (me: SideState, foe: SideState, round: number) => {
    if (me.hp <= 0 || foe.hp <= 0) return

    // §3.2 封回血(山河扇):被封期间无法回血/回春
    const healSealed = me.healSealedUntilRound >= round

    // §3.2 魅惑(跳过攻击与技能)/ 冰冻(延迟)/ 昏睡(无法行动):整回合跳过
    const controlled = me.controlledUntilRound >= round
    if (controlled && (me.controlledType === '魅惑' || me.controlledType === '冰冻' || me.controlledType === '昏睡')) {
      log.push({ t: 'proc', side: me.tag, text: `${me.snap.name}受「${me.controlledType}」影响,跳过本回合行动`, ...pair() })
      return
    }

    const regen = num(me.mods, 'regenPerRound')
    if (regen > 0 && me.hp < me.maxHp && !healSealed) {
      const h = Math.min(me.maxHp * regen * healMult, me.maxHp - me.hp)
      me.hp += h
      log.push({ t: 'heal', side: me.tag, text: `${me.snap.name}回复 ${fmt(h)}`, ...pair() })
    }

    if (me.stunned) {
      me.stunned = false
      log.push({ t: 'stun', side: me.tag, text: `${me.snap.name}被震慑,这一回合动弹不得`, ...pair() })
      return
    }

    // §3.2 禁法:技能封锁 —— 本回合只能普攻
    const forbidden = controlled && me.controlledType === '禁法'

    // §3.1 真元门槛:技能行动消耗 ACTION_COST(通玄丹按 skillCostPct 减 §9.4);
    // 真元不足只能普攻(不耗真元)。无丹药时 skillCostPct = 0,仍是恒定的 2000。
    const skillCost = Math.max(0, ACTION_COST * (1 + num(me.mods, 'skillCostPct')))
    let chosen: { name: string; mult: number; hits?: number; shield?: number; heal?: number; stun?: number; controlType?: ControlType; controlValue?: number; controlRounds?: number; sealHealChance?: number } | null = null
    let isSkill = false
    if (!forbidden && me.yuan >= skillCost) {
      const pool = me.snap.skills
      // 条件式策略只作用于玩家主角(me === p):队友/敌人仍走旧加权随机。
      // 命中规则时跳过 rng.weighted(策略是玩家写死的意图,不该再由骰子改主意);
      // 未命中时仍走旧路径 —— 无策略与「有策略但本回合无规则命中」的随机序列都不变。
      const policy = me === p ? pSnap.policy : undefined
      const decision = policy
        ? choosePolicyAction(pool, {
            hpPct: me.hp / me.maxHp,
            enemyHpPct: foe.hp / foe.maxHp,
            round,
            yuan: me.yuan,
            enemyControlled: foe.controlledUntilRound >= round,
            allyPresent: !!pSnap.ally
          }, policy)
        : null
      if (decision) {
        chosen = decision.skill
        isSkill = !!chosen
        if (isSkill) me.yuan -= skillCost
        if (!policyLogged) {
          policyLogged = true
          const ruleName = decision.rule.label || '自定义'
          log.push({
            t: 'proc', side: 'p',
            text: decision.skill
              ? `策略「${ruleName}」生效:改用「${decision.skill.name}」`
              : `策略「${ruleName}」生效:本回合蓄势普攻`,
            ...pair()
          })
        }
      } else {
        chosen = pool.length ? rng.weighted([{ name: '', mult: 1, rate: 55, hits: 1 }, ...pool], (s) => s.rate) : null
        isSkill = !!chosen?.name
        if (isSkill) me.yuan -= skillCost
      }
    } else if (forbidden) {
      log.push({ t: 'proc', side: me.tag, text: `${me.snap.name}被禁法封锁,只能普攻`, ...pair() })
    } else {
      log.push({ t: 'proc', side: me.tag, text: `${me.snap.name}真元不足,改为普攻`, ...pair() })
    }
    const label = isSkill && chosen ? chosen.name : '出手'

    if (isSkill && chosen) {
      if (chosen.shield) {
        me.shield = Math.min(shieldCap, me.shield + me.maxHp * chosen.shield)
        log.push({ t: 'shield', side: me.tag, text: `${me.snap.name}${label}:灵光 +${fmt(me.maxHp * chosen.shield)}`, ...pair() })
      }
      if (chosen.heal && !healSealed) {
        const h = Math.min(chosen.heal * me.maxHp * healMult, me.maxHp - me.hp)
        me.hp += h
        log.push({ t: 'heal', side: me.tag, text: `${me.snap.name}${label}:回春 ${fmt(h)}`, ...pair() })
      }
    }

    // F-01 周天盘:逆周天全局增伤,相生只抬链末端技能;队友/敌人不读。
    const cycle = me === p ? pSnap.cycle : undefined
    const mult = (chosen?.mult ?? 1) * cycleDamageMult(cycle, isSkill, chosen?.name)
    strike(me, foe, { mult, hits: chosen?.hits ?? 1, label, isSkill }, rng, log, hpOf, pair, round)

    // §3.2 控制对撞(走「能力值 > 抗性」新规则)
    if (isSkill && chosen) resolveControl(me, chosen, foe, round)

    // 震慑:技能自带概率 + 「震慑率」词条。后者原先无人读取(见 types 的 stunRate),
    // 于是「摄魂」词条与三条悟道分支全是空头承诺 —— 这里把它并进同一次判定。
    const stunChance = (chosen?.stun ?? 0) + num(me.mods, 'stunRate')
    if (stunChance > 0 && foe.hp > 0 && rng.chance(stunChance * (1 - num(foe.mods, 'stunResist')))) {
      foe.stunned = true
      log.push({ t: 'proc', side: me.tag, text: `${foe.snap.name}被${label}震慑`, ...pair() })
    }
  }

  /**
   * 敌方出手前先在我方活口里挑一个下手 —— 道侣/灵兽既然上阵,就得替你分摊火力。
   * 无编队时恒挑主角且不取随机数(旧行为逐字不变);有编队则等概率抽,全走注入的 rng。
   */
  const pickPlayerTarget = (): SideState => {
    if (!squadUnits.length) return p
    const alive = [p, ...squadUnits].filter((u) => u.hp > 0)
    return alive.length ? rng.pick(alive) : p
  }

  /** 一次阵营出手:敌方先择目标,我方(主角/队友)则恒打当前敌人 */
  const actTurn = (me: SideState, round: number) => {
    act(me, me.tag === 'e' ? pickPlayerTarget() : e, round)
  }

  const applyPhases = () => {
    if (!e.snap.phases) return
    const pct = e.hp / e.maxHp
    e.snap.phases.forEach((ph, i) => {
      if (!e.phasesFired.has(i) && pct <= ph.hpThreshold) {
        e.phasesFired.add(i)
        if (ph.modChanges) {
          for (const [k, v] of Object.entries(ph.modChanges)) {
            (e.mods as Record<string, number>)[k] = num(e.mods, k) + (v as number)
          }
        }
        // 阶段技能池:进入本阶段即整套换掉(不设则沿用敌表池)。
        // 这是 P0-2 唯一的引擎改动 —— 不新开流程、不新造回合,只在这一处多换一次池。
        if (ph.skills?.length) e.snap = { ...e.snap, skills: ph.skills }
        // 一次性的场面事件:数值之外,让玩家看见「场上发生了什么」
        if (ph.once) {
          if (ph.once.heal) {
            const h = Math.min(e.maxHp * ph.once.heal, e.maxHp - e.hp)
            if (h > 0) e.hp += h
          }
          if (ph.once.shield) {
            e.shield = Math.min(shieldCap, e.shield + e.maxHp * ph.once.shield)
          }
        }
        log.push({ t: 'phase', side: 'e', text: `${e.snap.name}「${ph.label}」!`, ...pair() })
        if (ph.once) log.push({ t: 'proc', side: 'e', text: ph.once.text, ...pair() })
      }
    })
  }

  let rounds = 0
  // 随行同伴助战(见 data/companions 的 assistChanceOf):出手与否全走注入的 rng,可复现。
  // 未随行时 p.snap.ally 为 undefined —— 下面整块短路,既有战斗的取数序列逐字不变。
  const ally = p.snap.ally
  for (let round = 1; round <= maxRounds; round++) {
    rounds = round
    p.guardPct = 0 // 上一轮的「挡一次」不跨轮
    applyPhases()
    // 法宝主动:每 interval 回合响一次 —— 法宝之所以是法宝的地方
    if (p.snap.artifacts?.length && p.hp > 0 && e.hp > 0) {
      for (const art of p.snap.artifacts) {
        if (art.interval <= 0 || round % art.interval !== 0) continue
        const src = gnValue(p.snap.attack)
        if (art.effect === 'damage') {
          const dmg = src * art.power * (1 - mitigation(p, e))
          applyDamage(e, p, dmg, rng, log, pair)
          log.push({ t: 'proc', side: 'p', text: `法宝「${art.name}」发动,${fmt(dmg)} 点额外伤害`, ...pair() })
        } else if (art.effect === 'drain') {
          const dmg = src * art.power * (1 - mitigation(p, e))
          applyDamage(e, p, dmg, rng, log, pair)
          const heal = Math.min(dmg, p.maxHp - p.hp)
          if (heal > 0) p.hp += heal
          log.push({ t: 'proc', side: 'p', text: `法宝「${art.name}」汲血 ${fmt(heal)}`, ...pair() })
        } else if (art.effect === 'shield') {
          const sh = p.maxHp * art.power
          p.shield += sh
          log.push({ t: 'shield', side: 'p', text: `法宝「${art.name}」结盾 ${fmt(sh)}`, ...pair() })
        } else if (art.effect === 'heal') {
          const heal = Math.min(p.maxHp * art.power, p.maxHp - p.hp)
          if (heal > 0) p.hp += heal
          log.push({ t: 'heal', side: 'p', text: `法宝「${art.name}」回春 ${fmt(heal)}`, ...pair() })
        } else if (art.effect === 'stun') {
          if (rng.chance(art.power * (1 - num(e.mods, 'stunResist')))) {
            e.stunned = true
            log.push({ t: 'proc', side: 'p', text: `法宝「${art.name}」震慑住 ${e.snap.name}`, ...pair() })
          }
        } else if (art.effect === 'weaken') {
          (e.mods as Record<string, number>).damageBonus = num(e.mods, 'damageBonus') - art.power
          log.push({ t: 'proc', side: 'p', text: `法宝「${art.name}」削去敌手攻势`, ...pair() })
        }
        if (e.hp <= 0) break
      }
    }

    // 规则化的「每隔若干回合」:玩家回血/得盾,敌方攻势渐涨(长生印类机制)
    if (rules?.perRounds && round % rules.perRounds.interval === 0) {
      const pr = rules.perRounds
      if (pr.playerHealPct && p.hp > 0) {
        const h = Math.min(p.maxHp * pr.playerHealPct * healMult, p.maxHp - p.hp)
        p.hp += h
        log.push({ t: 'heal', side: 'p', text: `合道回春 ${fmt(h)}`, ...pair() })
      }
      if (pr.playerShieldPct && p.hp > 0) {
        p.shield = Math.min(shieldCap, p.shield + p.maxHp * pr.playerShieldPct)
        log.push({ t: 'shield', side: 'p', text: `合道灵光 +${fmt(p.maxHp * pr.playerShieldPct)}`, ...pair() })
      }
      if (pr.enemyAtkGrowth) {
        e.snap = { ...e.snap, attack: gnMulN(e.snap.attack, 1 + pr.enemyAtkGrowth) }
        log.push({ t: 'phase', side: 'e', text: `${e.snap.name}气势更盛`, ...pair() })
      }
    }
    // 助战:随行同伴在双方行动之前搭手 —— 掷中则二选一(补一记 / 替你挡一次)。
    // 与法宝主动同一路数:一段插入、走 rng、入战报,不改引擎其它环节。
    if (ally && p.hp > 0 && e.hp > 0 && rng.chance(ally.chance)) {
      if (rng.chance(0.5)) {
        const dmg = gnValue(p.snap.attack) * ally.power * (1 - mitigation(p, e))
        applyDamage(e, p, dmg, rng, log, pair)
        log.push({ t: 'proc', side: 'p', text: `${ally.name}从旁出手,补上一击,斩出 ${fmt(dmg)}`, ...pair() })
      } else {
        p.guardPct = ally.guardPct
        log.push({ t: 'proc', side: 'p', text: `${ally.name}横身挡在你身前`, ...pair() })
      }
    }
    actTurn(order[0], round)
    if (p.hp <= 0 || e.hp <= 0) break
    // 我方编队各出一手(主角之外)。空编队时这段是空转,不取任何随机数。
    for (const u of squadUnits) {
      if (u.hp <= 0) continue
      act(u, e, round)
      if (e.hp <= 0) break
    }
    if (p.hp <= 0 || e.hp <= 0) break
    actTurn(order[1], round)
    if (p.hp <= 0 || e.hp <= 0) break
  }

  const win = e.hp <= 0 && p.hp > 0
  log.push(win
    ? { t: 'win', side: 'sys', text: `历经 ${rounds} 回合,斩之!`, ...pair(), ehp: 0 }
    : {
        t: 'lose', side: 'sys',
        text: p.hp <= 0 ? '气血耗尽,败走……' : `${maxRounds} 回合未克,力竭而退`,
        ...pair()
      })

  return {
    win, log, rounds,
    playerHpPct: hpOf(p),
    firstMove: { playerFirst: pFirst, playerSpeed: pSnap.speed, enemySpeed: eSnap.speed },
    // 双方气血上限(规则生效后的真值)。
    // 日志里只有比例;界面要显示「18.9万 / 18.9万」就得有上限 —— 与其在别处
    // 再算一遍(容易与引擎口径漂移),不如由引擎把这两个数直接交出来。
    maxHp: { player: p.maxHp, enemy: e.maxHp },
    // 单挑也交一格阵位:战斗页据此把敌方剪影换成「头像 + 名字」,
    // 群战(见 resolveGroupCombat)只是把这一行铺成多格 —— 界面同一套渲染。
    foes: [{ name: eSnap.name, icon: eSnap.icon ?? '', maxHp: e.maxHp }],
    // 我方编队名册 + 收场血线(无编队时缺省)。战斗页据此铺我方队友格;
    // 群战(见 resolveGroupCombat)拿 squadHpPct 折进下一场的 squadStartHpPct。
    squad: squadUnits.length
      ? squadUnits.map((u) => ({ name: u.snap.name, icon: u.snap.icon ?? '', maxHp: u.maxHp }))
      : undefined,
    squadHpPct: squadUnits.length ? squadUnits.map(hpOf) : undefined
  }
}

/**
 * 群战:一场要击败多个敌人。逐个上,血量在敌我之间**接力**(打完一个接着下一个,
 * 我方气血带到下一场),全部倒下才算赢 —— 首个敌人倒下即告负的规则在这里不成立。
 *
 * 为什么这样拼而不再造一套循环:车轮战在别处已有先例(runGauntlet 的
 * 「resolveCombat + playerStartHpPct 携带血量」),复用同一条路,群战与塔/秘境
 * 的连战口径就不会分叉。每个敌人各跑一场完整解算,日志首尾相接,
 * 并逐行打上 foeIdx —— 战斗页据此把敌方阵位上的头像逐个熄灭。
 *
 * 与单挑的差别只有两点:
 *   ① 我方血量以 playerStartHpPct 的形式带进下一场(引擎既有的续战入口);
 *   ② 结果里给一份 foes 名册,界面据此铺满整行头像(含还没轮到的那些)。
 */
export function resolveGroupCombat(
  pSnap: CombatantSnap, eSnaps: CombatantSnap[], rng: RandomService, rules?: CombatRules
): CombatResult {
  const log: CombatLogEntry[] = []
  // 名册一次铺满:还没轮到的敌人也占一格 —— 战斗页要「一眼看出还剩几个」,
  // 名册若随着逐个击破才长出,头像行就会一格一格往外冒,读不出总数。
  const foes: CombatFoe[] = eSnaps.map((s) => ({
    name: s.name,
    icon: s.icon ?? '',
    maxHp: gnValue(applyRulesToSnap(s, rules, 'e').maxHp)
  }))
  const maxRounds = rules?.maxRounds ?? MAX_COMBAT_ROUNDS
  const startCap = rules?.playerStartHpPct ?? 1
  let carried = startCap
  // 编队血线同样接力:上一场打剩多少带进下一场(与主角同一条路数)。
  let carriedSquad: number[] | undefined = rules?.squadStartHpPct
  let totalRounds = 0
  let defeated = 0
  let playerHpPct = 0
  let squad: CombatResult['squad']
  let squadHpPct: number[] | undefined
  let win = false
  let firstMove: CombatResult['firstMove'] = {
    playerFirst: pSnap.speed >= (eSnaps[0]?.speed ?? 0),
    playerSpeed: pSnap.speed,
    enemySpeed: eSnaps[0]?.speed ?? 0
  }

  for (let i = 0; i < eSnaps.length; i++) {
    const eSnap = eSnaps[i]
    // 血量接力:上一场打剩多少就带多少进这一场(引擎既有的 playerStartHpPct 入口)
    const roundRules: CombatRules = {
      ...(rules ?? {}), maxRounds,
      playerStartHpPct: Math.min(startCap, carried),
      ...(carriedSquad ? { squadStartHpPct: carriedSquad } : {})
    }
    const r = resolveCombat(pSnap, eSnap, rng, roundRules)
    if (i === 0) firstMove = r.firstMove
    totalRounds += r.rounds
    playerHpPct = r.playerHpPct
    squad = r.squad
    squadHpPct = r.squadHpPct

    // 本场产出的日志整段归到第 i 个敌人名下(回放靠它判断「打到第几个了」)
    const startIdx = log.length
    log.push(...r.log)
    for (let k = startIdx; k < log.length; k++) log[k].foeIdx = i

    if (r.win) {
      defeated += 1
      carried = r.playerHpPct
      carriedSquad = r.squadHpPct
    } else break
    // 打光气血即止 —— 即便后面还排着人,也没人替你上
    if (carried <= 0) break
  }

  win = defeated === eSnaps.length && eSnaps.length > 0
  const last = foes[foes.length - 1]
  return {
    win, log, rounds: totalRounds,
    playerHpPct,
    firstMove,
    maxHp: { player: gnValue(pSnap.maxHp), enemy: last?.maxHp ?? 0 },
    foes,
    squad,
    squadHpPct
  }
}

/** 取样胜率:真跑 N 场取比例 —— 离线预估与在线结算同一口径 */
export function sampleWinRate(
  pSnap: CombatantSnap, eSnap: CombatantSnap, rng: RandomService, samples = 3
): number {
  let win = 0
  for (let i = 0; i < samples; i++) if (resolveCombat(pSnap, eSnap, rng).win) win++
  return win / samples
}
