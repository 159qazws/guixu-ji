// 天劫推演:全游戏唯一一处渡劫数学。
// 突破面板上的「预估」和点下「突破」后的结算,调的是同一个 traceTribulation ——
// 预览说了多少就是多少,不许两套口径(原作 tribulationDecision 的核心纪律)。
// 劫中抉择(standing order)同样两处同接:trace 与 estimate 在「气血池首次跌破 0 的
// 当波」兑现同一份 ResolvedTribDecision;兑现不消耗 rng,同 seed 波序列逐波对齐。

import type { FinalStats } from './statsCalc'
import { gnValue } from '@/utils/gnum'
import type { RandomService } from '@/utils/random'
import {
  COMBAT_DEFENSE_BASE, COMBAT_HP_BASE, TRIB_DEMON_RAMP_CAP, TRIB_GUARD_FOLD_CAP, TRIB_REDUCTION_BASE_CONVERT,
  TRIB_RESIST_CAP, TRIB_RESIST_FOLD_CAP,
  TRIB_WAVE_BASE_FRACTION, TRIB_WAVE_INDEX_STEP, TRIB_WAVE_MAJOR_STEP, TRIB_WAVE_NOISE
} from '@/data/constants'
import type { TribulationDef } from '@/data/tribulations'
import { TRIBULATIONS, tribulationDef } from '@/data/tribulations'
import type { TribulationRelief } from '@/data/linggen'
import type { TribulationAugment } from '@/data/tribulationAugments'
import { tribDecisionDef, type ResolvedTribDecision } from '@/data/tribulationDecisions'
import { realmScale, tribulationWaves } from './formulas'

export interface TribulationPanel {
  /** 总减免(词条+灵根+防御折算),封顶 TRIB_RESIST_CAP */
  resist: number
  /** 劫初气血池 = 1 + 护持(生命/护盾/盾值折算) */
  pool: number
  /** 每波固定回复(生机/养气),占气血池比例 */
  regenFrac: number
  /** 展示读数:面板各项来源,「为什么是现在这个数」 */
  parts: string[]
}

/** 三维折算:每超出境界基准一倍,防御换 4% 减免(≤18%),生命换 4% 护持(≤35%)。
 *  scarPool 为「劫痕」加成(大关渡劫连败累积,见 core/formulas 的 breakthroughScarBonus),
 *  直接并入劫初气血池 —— 面板是预估与结算唯一同源,加在这里两条路径都吃到同一档。 */
export function buildTribulationPanel(
  stats: FinalStats, relief: TribulationRelief, major: number, scarPool = 0,
  trialPool = 0, trialResist = 0
): TribulationPanel {
  const scale = realmScale(major, 0)
  const defSurplus = gnValue(stats.defense) / (scale * COMBAT_DEFENSE_BASE) - 1
  const hpSurplus = gnValue(stats.maxHp) / (scale * COMBAT_HP_BASE) - 1

  const kind = tribulationKind(major)
  const foldResist = Math.min(TRIB_RESIST_FOLD_CAP, Math.max(0, defSurplus) * 0.04)
  const foldGuard = Math.min(TRIB_GUARD_FOLD_CAP, Math.max(0, hpSurplus) * 0.04)

  const m = stats.mods as Record<string, number>
  // 灵根不直给「渡劫成功率」,只回拉被劫型关掉的解法通道:
  // 护体被破盾类劫碾到 ×0.3,黑暗灵根把它往常态回拉 45%;
  // 减免原本不折算成抗性,土/雷/火灵根让它多折算一截 —— 「有构筑才值钱」。
  const shieldRestore = 1 + (1 - kind.shieldMult) * (relief.shieldRestore ?? 0)
  const healRestore = kind.noHeal ? (relief.healRestore ?? 0) : 0
  // 减伤化劫:所有灵根都有一条基础通道(TRIB_REDUCTION_BASE_CONVERT),
  // 灵根带 reductionToResist 时取更高者 —— 破除「堆了减伤却一分不进渡劫面板」的旧死角。
  const convertRate = Math.max(TRIB_REDUCTION_BASE_CONVERT, relief.reductionToResist ?? 0)
  const reductionResist = (m.damageReduction ?? 0) * convertRate
  const rawResist = (m.tribulationResist ?? 0) + foldResist + reductionResist
  // 护体(tribulationShield)折算的气血池份额按劫型缩放:雷鸣破盾 ×0.3,铁躯吃盾 ×1.4 ——
  // 「同一池子对不同劫不一样厚」就是劫型克制的设计出口
  //
  // 渡劫护体 tribulationShield / 渡劫生机 tribulationHeal:这两个键曾「有读无源」——
  // 引擎取用、statFormat 有中文名,但全项目没有出处,那两行恒为 0。现已补齐来源:
  // 「渡劫丹」`p_dujie` → buff `tribguard`(data/buffs.ts)给这两个键赋值,劫前服下即入面板。
  // 数值口径:护体折进劫初气血池(按劫型缩放),生机按波回血(封顶 0.08)。
  const shieldPool = Math.max(0, m.tribulationShield ?? 0) * kind.shieldMult * shieldRestore
  const regen = Math.max(0, m.tribulationHeal ?? 0) + (m.regenPerRound ?? 0) * 0.5 + healRestore * 0.05

  const parts: string[] = []
  if (m.tribulationResist) parts.push(`避劫 ${((m.tribulationResist) * 100).toFixed(0)}%`)
  // 减伤这一行「有就写」:哪怕灵根不带加成,也走基础通道化为渡劫减免 ——
  // 玩家堆了减伤,面板必须看得见它折了多少,否则又是一次「我明明堆了却没反应」。
  if (m.damageReduction) {
    const rooted = (relief.reductionToResist ?? 0) > TRIB_REDUCTION_BASE_CONVERT
    parts.push(`减伤 ${((m.damageReduction) * 100).toFixed(0)}% → 化劫 ${(reductionResist * 100).toFixed(1)}%${rooted ? '(灵根增算)' : ''}`)
  }
  if (foldResist) parts.push(`玄甲余威 ${(foldResist * 100).toFixed(1)}%`)
  if (foldGuard) parts.push(`气血护持 ${(foldGuard * 100).toFixed(1)}%`)
  if (shieldPool) parts.push(`渡劫护体 ${(shieldPool * 100).toFixed(0)}%`)
  if (regen) parts.push(`生机 ${(regen * 100).toFixed(1)}%/波`)
  if (scarPool > 0) parts.push(`劫痕淬体 ${(scarPool * 100).toFixed(0)}%`)
  if (trialPool > 0) parts.push(`劫前试炼 ${(trialPool * 100).toFixed(0)}%`)
  if (trialResist > 0) parts.push(`试炼定神 ${(trialResist * 100).toFixed(0)}%`)

  return {
    resist: Math.min(TRIB_RESIST_CAP, rawResist + trialResist),
    pool: 1 + foldGuard + shieldPool + scarPool + trialPool,
    regenFrac: Math.min(0.08, regen),
    parts
  }
}

/** 劫型固定于境界:seed = major×31 —— 预览能写出「此行是雷鸣劫」,
 *  结算就一定是雷鸣劫;下一境是什么劫,提前可查(原作「UI 说的话=数据做的事」)。 */
export function tribulationKind(major: number): TribulationDef {
  const idx = (major * 31 + 7) % TRIBULATIONS.length
  return TRIBULATIONS[idx]
}

export interface TribulationWave {
  index: number
  /** 该波占气血池原始比例(未计减免前) */
  frac: number
  poolLeft: number
}

export interface TribulationTrace {
  kind: TribulationDef
  waves: number
  survived: boolean
  minPool: number
  lines: string[]
  trace: TribulationWave[]
  /** 弃劫保身:致命当波主动收劫(必败,但软着陆由调用方落账) */
  yielded: boolean
  /** 焚符/封韵在致命当波真的兑现过(调用方据此扣费) */
  decisionFired: boolean
}

/**
 * 单波伤害(占气血池)**唯一源**。面板均值预估、逐道交互结算、一次性回放三处都走它 ——
 * 任一处自算波伤害都会让「面板说的 ≠ 结算的」,故这里不设第二个口径。
 *
 * aug===null 且 idleWaves===0 时,与旧的 waveFrac(i,major,kind)×(1−resist)×noise 逐字一致
 * (既有 spec 零扰动)。aug 为「新劫种附加层」(心魔 ramp / 幻境抗性折半)。
 */
export function tribWaveDamage(opts: {
  i: number; major: number; kind: TribulationDef
  aug: TribulationAugment | null
  resist: number; noise: number
  /** 已落而未出招(硬扛)的道数:心魔劫据此加伤;默认 0 */
  idleWaves?: number
}): number {
  const { i, major, kind, aug, resist, noise, idleWaves = 0 } = opts
  const base = TRIB_WAVE_BASE_FRACTION + TRIB_WAVE_MAJOR_STEP * Math.min(major, 9) + TRIB_WAVE_INDEX_STEP * i
  let f = base * kind.dmgMult
  if (kind.frontLoaded && i === 0) f *= 1.7
  // 幻境劫:减免犹疑不定,抗性折半(仍钳在 TRIB_RESIST_CAP 之内)
  const effResist = aug?.resistFold ? resist * aug.resistFold : resist
  let dmg = f * (1 - Math.min(TRIB_RESIST_CAP, effResist)) * noise
  // 心魔劫:每多一道怠战落下,后续伤害递增(封顶 TRIB_DEMON_RAMP_CAP)
  if (aug?.rampPerIdleWave) {
    dmg *= 1 + Math.min(TRIB_DEMON_RAMP_CAP, aug.rampPerIdleWave * idleWaves)
  }
  return dmg
}

/** 预掷噪声的唯一源(与逐道结算同一分布) */
export function rollTribNoise(rng: RandomService): number {
  return 1 + rng.float(-TRIB_WAVE_NOISE, TRIB_WAVE_NOISE)
}

/** 逐道无噪声预计线(UI 画「预计伤害」刻度用;与结算同源,只是 noise=1、idleWaves=0) */
export function tribWaveForecast(
  panel: TribulationPanel, major: number, aug: TribulationAugment | null = null
): number[] {
  const kind = tribulationKind(major)
  return Array.from({ length: tribulationWaves(major) }, (_, i) =>
    tribWaveDamage({ i, major, kind, aug, resist: panel.resist, noise: 1, idleWaves: 0 }))
}

/** 致命当波的抉择报幕(兑现文案的唯一出处,trace 与 UI 同读) */
function decisionLine(decision: ResolvedTribDecision): string {
  const name = tribDecisionDef(decision.id)?.name ?? ''
  return `气血将枯——${name}生效,劫云里抢回一口气`
}

/** 纯推演:不碰任何 store,rng 注入,同 seed 同结果;decision 兑现不消耗 rng。
 *  aug 为劫种附加层(心魔/幻境;默认 null = 逐字旧行为)。自动路径每一道都视作「硬扛」,
 *  故 idleWaves 逐道累加,供心魔劫 ramp —— 与交互路径的读法一致。 */
export function traceTribulation(
  panel: TribulationPanel, major: number, rng: RandomService,
  decision?: ResolvedTribDecision, aug: TribulationAugment | null = null
): TribulationTrace {
  const kind = tribulationKind(major)
  const waves = tribulationWaves(major)
  let pool = panel.pool
  let minPool = pool
  let idleWaves = 0
  const lines: string[] = []
  const trace: TribulationWave[] = []
  const yieldOn = decision?.id === 'yield'
  let fired = false

  for (let i = 0; i < waves; i++) {
    const noise = rollTribNoise(rng)
    const dmg = tribWaveDamage({ i, major, kind, aug, resist: panel.resist, noise, idleWaves })
    pool -= dmg
    if (pool <= 0) {
      minPool = Math.min(minPool, pool)
      // 劫中抉择:只在首次跌破 0 的当波兑现一次
      if (yieldOn) {
        lines.push(`第 ${i + 1} 道${kind.name}落下,你收势弃劫——劫云自散,道基受损`)
        trace.push({ index: i, frac: dmg, poolLeft: pool })
        return { kind, waves, survived: false, minPool, lines, trace, yielded: true, decisionFired: false }
      }
      if (decision && decision.restore > 0 && !fired) {
        pool += decision.restore
        fired = true
        if (pool > 0) {
          lines.push(decisionLine(decision))
        } else {
          // 符烧了也没捞回来:照样落账,报幕说清楚
          lines.push(`气血将枯——${tribDecisionDef(decision.id)?.name ?? ''}燃尽,仍没能顶住这一道`)
          lines.push(`第 ${i + 1} 道${kind.name}落下,气血池枯竭——道消`)
          trace.push({ index: i, frac: dmg, poolLeft: pool })
          return { kind, waves, survived: false, minPool, lines, trace, yielded: false, decisionFired: fired }
        }
      } else {
        if (decision && decision.restore === 0 && (decision.id === 'burn_charm' || decision.id === 'seal_wudao')) {
          lines.push('所备之资不够,姿态未能兑现')
        }
        lines.push(`第 ${i + 1} 道${kind.name}落下,气血池枯竭——道消`)
        trace.push({ index: i, frac: dmg, poolLeft: pool })
        return { kind, waves, survived: false, minPool, lines, trace, yielded: false, decisionFired: fired }
      }
    }
    if (!kind.noHeal) pool += panel.regenFrac * (kind.healMult ?? 1)
    minPool = Math.min(minPool, pool)
    lines.push(`第 ${i + 1} 道${kind.name}:受 ${Math.round(dmg * 100)}%,余 ${(pool * 100).toFixed(0)}%`)
    trace.push({ index: i, frac: dmg, poolLeft: pool })
    idleWaves += 1 // 自动路径每一道都视作硬扛,供心魔劫 ramp
  }

  lines.push(`${waves} 道天劫尽数承下,劫云散!`)
  return { kind, waves, survived: true, minPool, lines, trace, yielded: false, decisionFired: fired }
}

/** 展示用成功率:做 40 次同 seed 序列的统计口径太贵,
 *  这里给「气血池见底深度」的函数:撑得过且越深越稳 —— 与结算同源,只是无噪声均值。
 *  decision 与 traceTribulation 同一份读数:回池在池首次跌破 0 的当波兑现一次;
 *  yield 不改承劫率(它只改失败形态),这里按不回池处理。aug 同 trace(默认 null = 旧口径)。 */
export function tribulationEstimate(
  panel: TribulationPanel, major: number, decision?: ResolvedTribDecision,
  aug: TribulationAugment | null = null
): number {
  const kind = tribulationKind(major)
  const waves = tribulationWaves(major)
  let pool = panel.pool
  let total = 0
  let fired = false
  const restore = decision && decision.id !== 'yield' ? decision.restore : 0
  for (let i = 0; i < waves; i++) {
    // idleWaves=i:与 trace 的「每道硬扛累加」一致(自动路径全硬扛)
    total += tribWaveDamage({ i, major, kind, aug, resist: panel.resist, noise: 1, idleWaves: i })
    if (restore > 0 && !fired && panel.pool + (kind.noHeal ? 0 : panel.regenFrac * i) - total <= 0) {
      fired = true
      pool += restore
    }
    pool += kind.noHeal ? 0 : panel.regenFrac
  }
  const margin = pool - total
  // margin 折成 0..1 概率:margin 0 → 五五开;±0.5 → 接近必过/必败
  return Math.min(0.98, Math.max(0.02, 1 / (1 + Math.exp(-margin * 8))))
}

// 劫型表引用导出,供 UI 展示「下一境是何劫」
export { tribulationDef }
