// 渡劫进行态:把大关渡劫从「读条满→同步一次性结算」升级为**逐道状态机**。
//
// 每一道天劫落下时,玩家当场出一个招式(硬扛/凝神守一/焚符/封韵/弃劫),状态机据此结算这一道。
// 本文件是纯数学 + 纯状态推进,**不碰任何 store、不发任何奖励/惩罚** ——
// 结算(进境、钻石、功法、劫痕)统一由 core/breakthrough 的 finalizeTribRun 落账。
//
// 避双发:advanceTribRun 只由 UI 点击驱动,core/tick 绝不自动推进(离线也不推进)。
// 同源:波伤害一律走 core/tribulation 的 tribWaveDamage —— 与面板预估、一次性回放同源。

import type { RandomService } from '@/utils/random'
import type { TribulationWave } from './tribulation'
import { rollTribNoise, tribWaveDamage, tribulationKind } from './tribulation'
import { tribulationWaves } from './formulas'
import { tribulationDef } from '@/data/tribulations'
import { tribulationAugmentDef, type TribulationAugment } from '@/data/tribulationAugments'
import { TRIB_SKILLS, tribSkillDef, type TribSkillId } from '@/data/tribSkills'

/** 一场渡劫的进行态(存于 player 分片;坏档由 sanitize 自愈) */
export interface TribRunState {
  /** 渡的是哪一境的劫:所得按「渡劫时的境界」判定 */
  fromMajor: number
  /** 劫型 id(与 tribulationKind(major) 固定对应,存档只存 id) */
  kindId: string
  /** 劫种附加层 id('' = 无附加);见 data/tribulationAugments */
  augmentId: string
  /** 道数 */
  waves: number
  // —— 冻结的面板快照:开劫即定,中途不变(面板说的池深就是这一把的池深)
  poolInit: number
  resist: number
  regenFrac: number
  /** 预掷整段噪声:开劫即掷,逐道消费(同 seed 波序列逐波对齐) */
  noise: number[]
  // —— 进行态
  /** 已结算完的道数 */
  cursor: number
  /** 当前气血池(占劫初比例) */
  pool: number
  /** 池的最深下探(结算展示用) */
  minPool: number
  /** 累计「硬扛而下」的道数(心魔劫 ramp 用) */
  idleWaves: number
  lines: string[]
  trace: TribulationWave[]
  /** 各招式的已用次数(次数上限见 data/tribSkills) */
  uses: Record<string, number>
  done: boolean
  survived: boolean
  yielded: boolean
  /** 启动时已扣的灵气 / 仙元力(弃劫或禁止路径由调用方退回) */
  qiPaid: number
  yuanPaid: number
}

export interface TribRunInit {
  fromMajor: number
  pool: number
  resist: number
  regenFrac: number
  augId: string
  /** 预掷噪声的 rng(注入以便测试可复现) */
  rng: RandomService
  qiPaid: number
  yuanPaid: number
}

/** 开劫:冻结面板快照、预掷整段噪声、cursor=0(由 core/breakthrough 在引劫读满时调用) */
export function createTribRun(init: TribRunInit): TribRunState {
  const kind = tribulationKind(init.fromMajor)
  const waves = tribulationWaves(init.fromMajor)
  return {
    fromMajor: init.fromMajor,
    kindId: kind.id,
    augmentId: init.augId,
    waves,
    poolInit: init.pool,
    resist: init.resist,
    regenFrac: init.regenFrac,
    noise: Array.from({ length: waves }, () => rollTribNoise(init.rng)),
    cursor: 0,
    pool: init.pool,
    minPool: init.pool,
    idleWaves: 0,
    lines: [],
    trace: [],
    uses: {},
    done: false,
    survived: false,
    yielded: false,
    qiPaid: init.qiPaid,
    yuanPaid: init.yuanPaid
  }
}

function augOf(run: TribRunState): TribulationAugment | null {
  return run.augmentId ? (tribulationAugmentDef(run.augmentId) ?? null) : null
}

export interface TribWaveStep {
  index: number
  dmg: number
  poolLeft: number
  line: string
  runEnded: boolean
  survived: boolean
  yielded: boolean
}

/** 预览下一道:预计伤害(画 UI 刻度用,不改状态;无噪声均值) */
export function peekTribWave(run: TribRunState): { index: number; forecast: number; fatal: boolean } {
  if (run.done) return { index: run.cursor, forecast: 0, fatal: false }
  const kind = tribulationDef(run.kindId)
  const forecast = tribWaveDamage({
    i: run.cursor, major: run.fromMajor, kind, aug: augOf(run),
    resist: run.resist, noise: 1, idleWaves: run.idleWaves
  })
  return { index: run.cursor, forecast, fatal: run.pool - forecast <= 0 }
}

/** 该招式现在还能不能用(次数未耗尽) */
export function skillUsable(run: TribRunState, id: TribSkillId): boolean {
  const def = tribSkillDef(id)
  if (!def) return false
  if (def.maxUses === 0) return true
  return (run.uses[id] ?? 0) < def.maxUses
}

/** 已用招式总数(道基铭刻的「是否力战」读数) */
export function skillsUsed(run: TribRunState): number {
  return Object.values(run.uses).reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0)
}

/**
 * 道基铭刻:按「劫中池底最深下探 + 出了几招」派生的四字评语。
 * **纯身份记录,不含任何数值** —— 只折进修行簿展示这一劫是怎么渡过来的。
 * 出招越多越显力战,池底越浅越显从容;弃劫/道消各留一句,不给好坏判断。
 */
export function tribEpitaphOf(minPool: number, usedSkills: number, survived: boolean, yielded: boolean): string {
  if (yielded) return '弃劫·保身'
  if (!survived) return '劫下·余烬'
  if (minPool >= 0.5) return usedSkills === 0 ? '从容·渡劫' : '稳渡·天劫'
  if (minPool >= 0.2) return '险渡·天劫'
  return '血战·渡劫'
}

/**
 * 出招并结算一道。**只推进状态,不碰 store、不发奖罚** ——
 * 焚符/封韵的资粮扣费由调用方(core/breakthrough)在调用前完成(当场抉择,不退款)。
 */
export function advanceTribRun(run: TribRunState, skill: TribSkillId): TribWaveStep {
  if (run.done) {
    return { index: run.cursor, dmg: 0, poolLeft: run.pool, line: '', runEnded: true, survived: run.survived, yielded: run.yielded }
  }
  const def = tribSkillDef(skill) ?? TRIB_SKILLS[0]
  const kind = tribulationDef(run.kindId)
  run.uses[skill] = (run.uses[skill] ?? 0) + 1

  // 弃劫:任意一道都可用,收势即终(必败,软着陆由 finalizeTribRun 落账)
  if (skill === 'yield') {
    run.done = true; run.survived = false; run.yielded = true
    const line = `第 ${run.cursor + 1} 道${kind.name}落下,你收势弃劫——劫云自散,道基受损`
    run.lines.push(line)
    return { index: run.cursor, dmg: 0, poolLeft: run.pool, line, runEnded: true, survived: false, yielded: true }
  }

  let dmg = tribWaveDamage({
    i: run.cursor, major: run.fromMajor, kind, aug: augOf(run),
    resist: run.resist, noise: run.noise[run.cursor] ?? 1, idleWaves: run.idleWaves
  })
  if (def.cut) dmg *= 1 - def.cut
  run.pool -= dmg

  const lines: string[] = []
  // 焚符/封韵:仅在「这一道会要命」时回池(与旧 standing order 同一语义)
  if (run.pool <= 0 && def.restore) {
    run.pool += def.restore
    lines.push(run.pool > 0
      ? `气血将枯——${def.name}生效,劫云里抢回一口气`
      : `气血将枯——${def.name}燃尽,仍没能顶住这一道`)
  } else if (def.restore && run.pool > 0) {
    lines.push(`${def.name}焚于非绝境,半途熄了 —— 未至枯竭,不必烧它`)
  }

  const fatalAfterRestore = run.pool <= 0
  run.trace.push({ index: run.cursor, frac: dmg, poolLeft: run.pool })
  run.minPool = Math.min(run.minPool, run.pool)

  if (fatalAfterRestore) {
    run.done = true; run.survived = false; run.yielded = false
    lines.push(`第 ${run.cursor + 1} 道${kind.name}落下,气血池枯竭——道消`)
    run.lines.push(...lines)
    return { index: run.cursor, dmg, poolLeft: run.pool, line: lines[lines.length - 1], runEnded: true, survived: false, yielded: false }
  }

  if (!kind.noHeal) run.pool += run.regenFrac * (kind.healMult ?? 1)
  run.minPool = Math.min(run.minPool, run.pool)
  if (!lines.length) lines.push(`第 ${run.cursor + 1} 道${kind.name}:受 ${Math.round(dmg * 100)}%,余 ${(run.pool * 100).toFixed(0)}%`)
  run.lines.push(...lines)

  // 心魔劫 ramp:只有「硬扛」才累加怠战道数(主动出招即复位)
  if (skill === 'endure') run.idleWaves += 1
  run.cursor += 1
  if (run.cursor >= run.waves) {
    run.done = true; run.survived = true
    run.lines.push(`${run.waves} 道天劫尽数承下,劫云散!`)
  }
  return {
    index: run.cursor - 1, dmg, poolLeft: run.pool, line: run.lines[run.lines.length - 1],
    runEnded: run.done, survived: run.survived, yielded: false
  }
}
