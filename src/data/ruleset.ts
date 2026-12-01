// 规则纪元:每次改动战斗规则的核心参数,就在这里记一笔。
// 道痕上带着「当年是哪一纪」,忆战/重写时才能说清「你那时是按什么规则打的」。
// 这是让老战录依然诚实、而不是装作知道一切的唯一办法。

export const RULESET_VERSION = '1.0'

export const RULESET_CHANGELOG: { version: string; note: string }[] = [
  { version: '0.9', note: '超时判负 · 同词条多来源 100/75/50/25 递减' },
  { version: '1.0', note: '规则注入层:道途 / 天界 / 契约 / 变数 / 八门(CombatRules)' }
]

/** 点号分段比较:19.0 < 19.5 < 20.0;补零不影响(25 == 25.0)。不依赖 semver。 */
export function rulesetBefore(a: string, b: string): boolean {
  const pa = a.split('.').map((n) => Number.parseInt(n, 10) || 0)
  const pb = b.split('.').map((n) => Number.parseInt(n, 10) || 0)
  const len = Math.max(pa.length, pb.length)
  for (let i = 0; i < len; i++) {
    const x = pa[i] ?? 0
    const y = pb[i] ?? 0
    if (x !== y) return x < y
  }
  return false
}

/** 是否为旧纪(与当前版本不同) */
export function isStaleRuleset(v: string | undefined): boolean {
  return v !== undefined && v !== RULESET_VERSION
}

/** 自 v 之后发生过的规则变更;v 未记录时返回空数组(不装作知道) */
export function rulesetChangesSince(v: string | undefined): { version: string; note: string }[] {
  if (v === undefined) return []
  return RULESET_CHANGELOG.filter((c) => rulesetBefore(v, c.version))
}
