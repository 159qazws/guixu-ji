import type {
  CombatPolicy,
  CombatPolicyAction,
  CombatPolicyBestBy,
  CombatPolicyCondition,
  CombatPolicyConditionKind,
  CombatPolicyRule,
  CombatSkill
} from '@/types'
import { POLICY_BEST_LABELS, POLICY_MAX_CONDITIONS, POLICY_MAX_RULES } from '@/data/combatPolicies'

// 条件式战斗策略的判定层(F-11)。
//
// 只做两件事:
//   ① normalize —— 把设置页/旧档里的任意 JSON 收成可安全消费的策略;
//   ② choosePolicyAction —— 按优先级找第一条命中的规则,返回「这一手出什么」。
//
// 红线:本模块不认识 store、不取随机数、不改伤害公式。没命中规则时返回 null,
// 引擎照旧走原来的加权随机 —— 无策略路径的随机序列逐字不变。

export interface PolicyContext {
  /** 己方气血比例 0~1 */
  hpPct: number
  /** 敌方气血比例 0~1 */
  enemyHpPct: number
  /** 当前回合(从 1 起) */
  round: number
  /** 当前真元 */
  yuan: number
  /** 敌方此刻是否被控制 */
  enemyControlled: boolean
  /** 是否有随行助战(仅玩家侧有意义) */
  allyPresent: boolean
}

export interface PolicyDecision {
  rule: CombatPolicyRule
  /** null = 本回合按普攻(基础 1.0 倍) */
  skill: CombatSkill | null
}

const CONDITION_KINDS: readonly CombatPolicyConditionKind[] = [
  'hpBelow', 'enemyHpBelow', 'roundAtLeast', 'yuanAtLeast', 'enemyControlled', 'allyPresent'
]
const BEST_KINDS: readonly CombatPolicyBestBy[] = ['mult', 'heal', 'shield', 'control', 'stun']

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function finite(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v))
}

function normPct(v: unknown): number | null {
  const n = finite(v)
  if (n === null) return null
  // 兼容编辑层直接传 40(百分比)与内部 0.4 两种写法
  const pct = n > 1 && n <= 100 ? n / 100 : n
  return clamp(pct, 0.01, 1)
}

function sanitizeCondition(raw: unknown): CombatPolicyCondition | null {
  if (!isRecord(raw)) return null
  const kind = raw.kind
  if (typeof kind !== 'string' || !CONDITION_KINDS.includes(kind as CombatPolicyConditionKind)) return null
  const k = kind as CombatPolicyConditionKind
  if (k === 'enemyControlled' || k === 'allyPresent') return { kind: k }
  if (k === 'hpBelow' || k === 'enemyHpBelow') {
    const value = normPct(raw.value)
    return value === null ? null : { kind: k, value }
  }
  // 回合 / 真元:整数;回合上限沿用战斗上限 50,真元只做非负保护
  const n = finite(raw.value)
  if (n === null) return null
  if (k === 'roundAtLeast') return { kind: k, value: Math.round(clamp(n, 1, 50)) }
  return { kind: k, value: Math.round(clamp(n, 0, 1e9)) }
}

function sanitizeAction(raw: unknown, skills?: readonly CombatSkill[]): CombatPolicyAction | null {
  if (!isRecord(raw)) return null
  const kind = raw.kind
  if (kind === 'basic') return { kind: 'basic' }
  if (kind === 'best') {
    const by = raw.by
    if (typeof by !== 'string' || !BEST_KINDS.includes(by as CombatPolicyBestBy)) {
      return { kind: 'best', by: 'mult' }
    }
    return { kind: 'best', by: by as CombatPolicyBestBy }
  }
  if (kind === 'skill') {
    const name = raw.name
    if (typeof name !== 'string' || !name.trim()) return null
    // 传了技能池就必须命中:避免设置页里存着早已换掉的旧招式,战斗中却静默失效
    if (skills && !skills.some((s) => s.name === name)) return null
    return { kind: 'skill', name }
  }
  return null
}

function sanitizeRule(raw: unknown, index: number, skills?: readonly CombatSkill[]): CombatPolicyRule | null {
  if (!isRecord(raw)) return null
  const action = sanitizeAction(raw.action, skills)
  if (!action) return null
  const rawWhen = Array.isArray(raw.when) ? raw.when.slice(0, POLICY_MAX_CONDITIONS) : []
  const when: CombatPolicyCondition[] = []
  for (const c of rawWhen) {
    const cond = sanitizeCondition(c)
    // 有一个条件不合法就整条丢弃:少一个条件 = 规则被放宽,比不生效更危险
    if (!cond) return null
    when.push(cond)
  }
  const id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim().slice(0, 32) : `rule_${index + 1}`
  const label = typeof raw.label === 'string' ? raw.label.trim().slice(0, 12) : ''
  return { id, label: label || undefined, when, action }
}

/**
 * 任意输入 → 可消费策略。
 * 返回 null 表示「没有可用规则」;引擎据此走旧路径,不把空策略当成「永远普攻」。
 */
export function normalizeCombatPolicy(raw: unknown, skills?: readonly CombatSkill[]): CombatPolicy | null {
  if (!isRecord(raw) || !Array.isArray(raw.rules)) return null
  const rules: CombatPolicyRule[] = []
  const seen = new Set<string>()
  for (let i = 0; i < raw.rules.length && rules.length < POLICY_MAX_RULES; i++) {
    const r = sanitizeRule(raw.rules[i], i, skills)
    if (!r) continue
    let id = r.id
    let n = 2
    while (seen.has(id)) id = `${r.id}_${n++}`
    seen.add(id)
    rules.push({ ...r, id })
  }
  return rules.length ? { rules } : null
}

/** 单条条件是否成立;未知/缺值一律不成立(宁可回落到旧路径) */
export function conditionMatches(cond: CombatPolicyCondition, ctx: PolicyContext): boolean {
  switch (cond.kind) {
    case 'hpBelow': return cond.value !== undefined && ctx.hpPct < cond.value
    case 'enemyHpBelow': return cond.value !== undefined && ctx.enemyHpPct < cond.value
    case 'roundAtLeast': return cond.value !== undefined && ctx.round >= cond.value
    case 'yuanAtLeast': return cond.value !== undefined && ctx.yuan >= cond.value
    case 'enemyControlled': return ctx.enemyControlled
    case 'allyPresent': return ctx.allyPresent
  }
}

export function policyRuleMatches(rule: CombatPolicyRule, ctx: PolicyContext): boolean {
  return rule.when.every((c) => conditionMatches(c, ctx))
}

/** 按 best.by 从技能池里挑一个;没有可用项返回 null(让下一条规则接上) */
function pickBest(skills: readonly CombatSkill[], by: CombatPolicyBestBy): CombatSkill | null {
  const usable = skills.filter((s) => {
    if (by === 'heal') return (s.heal ?? 0) > 0
    if (by === 'shield') return (s.shield ?? 0) > 0
    if (by === 'control') return !!s.controlType || (s.sealHealChance ?? 0) > 0
    if (by === 'stun') return (s.stun ?? 0) > 0
    return true
  })
  if (!usable.length) return null
  let best = usable[0]
  for (const s of usable) {
    if (by === 'heal' && (s.heal ?? 0) > (best.heal ?? 0)) best = s
    else if (by === 'shield' && (s.shield ?? 0) > (best.shield ?? 0)) best = s
    else if (by === 'stun' && (s.stun ?? 0) > (best.stun ?? 0)) best = s
    else if (by === 'control') {
      const a = (s.controlValue ?? 0) + (s.sealHealChance ?? 0) * 100
      const b = (best.controlValue ?? 0) + (best.sealHealChance ?? 0) * 100
      if (a > b) best = s
    } else if (by === 'mult' && s.mult > best.mult) best = s
  }
  return best
}

/**
 * 返回本回合的策略裁决。
 * null = 一条规则都没命中;引擎应回落到旧的加权随机路径。
 */
export function choosePolicyAction(
  skills: readonly CombatSkill[],
  ctx: PolicyContext,
  policy: CombatPolicy | null | undefined
): PolicyDecision | null {
  if (!policy) return null
  for (const rule of policy.rules) {
    if (!policyRuleMatches(rule, ctx)) continue
    if (rule.action.kind === 'basic') return { rule, skill: null }
    if (rule.action.kind === 'skill') {
      const name = rule.action.name
      const s = skills.find((x) => x.name === name)
      if (s) return { rule, skill: s }
      continue
    }
    const s = pickBest(skills, rule.action.by)
    if (s) return { rule, skill: s }
    // 本规则命中但技能池里没有对应手段:让下一条规则接手
  }
  return null
}

/** 给设置页/推演用的一句话描述;不参与战斗判定 */
export function describePolicyRule(rule: CombatPolicyRule): string {
  const when = rule.when.length ? rule.when.map(conditionText).join(' 且 ') : '每回合'
  return `${when} → ${actionText(rule.action)}`
}

function actionText(action: CombatPolicyAction): string {
  switch (action.kind) {
    case 'basic': return '普攻'
    case 'skill': return `用「${action.name}」`
    case 'best': return `用${POLICY_BEST_LABELS[action.by]}`
  }
}

function conditionText(c: CombatPolicyCondition): string {
  switch (c.kind) {
    case 'hpBelow': return `己方气血 < ${Math.round((c.value ?? 0) * 100)}%`
    case 'enemyHpBelow': return `敌方气血 < ${Math.round((c.value ?? 0) * 100)}%`
    case 'roundAtLeast': return `回合 ≥ ${c.value ?? 1}`
    case 'yuanAtLeast': return `真元 ≥ ${c.value ?? 0}`
    case 'enemyControlled': return '敌方被控制'
    case 'allyPresent': return '有随行助战'
  }
}
