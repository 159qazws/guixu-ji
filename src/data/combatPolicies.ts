import type {
  CombatPolicy,
  CombatPolicyAction,
  CombatPolicyBestBy,
  CombatPolicyConditionKind,
  CombatPolicyRule
} from '@/types'

// 条件式战斗策略(F-11)的**唯一数据出口**。
//
// 纪律:
//   · 只描述「何时出哪一手」,不写任何伤害/倍率数字 —— 数值仍在 core/combat 与 data/constants;
//   · 模板只用 best 类动作,不绑定具体技能名 —— 玩家换功法后模板仍然可用;
//   · 规则最多 5 条、每条最多 3 个条件,由 core/combatPolicy 的 normalize 收口。

export const POLICY_MAX_RULES = 5
export const POLICY_MAX_CONDITIONS = 3

export const POLICY_CONDITION_LABELS: Record<CombatPolicyConditionKind, string> = {
  hpBelow: '己方气血低于',
  enemyHpBelow: '敌方气血低于',
  roundAtLeast: '回合达到',
  yuanAtLeast: '真元不低于',
  enemyControlled: '敌方被控制',
  allyPresent: '有随行助战'
}

export const POLICY_BEST_LABELS: Record<CombatPolicyBestBy, string> = {
  mult: '最高伤害',
  heal: '最强回春',
  shield: '最强护盾',
  control: '最强控制',
  stun: '最高震慑'
}

export interface CombatPolicyTemplate {
  id: string
  name: string
  desc: string
  policy: CombatPolicy
}

function rule(
  id: string,
  label: string,
  when: CombatPolicyRule['when'],
  action: CombatPolicyAction
): CombatPolicyRule {
  return { id, label, when, action }
}

/** 内置模板:四套都只做「条件命中」,不设无条件兜底 —— 没命中时仍走旧加权随机 */
export const COMBAT_POLICY_TEMPLATES: CombatPolicyTemplate[] = [
  {
    id: 'steady',
    name: '稳健',
    desc: '气血见底先保命:五成以下回春,三成以下结盾。',
    policy: {
      rules: [
        rule('steady_1', '先回春', [{ kind: 'hpBelow', value: 0.5 }], { kind: 'best', by: 'heal' }),
        rule('steady_2', '再结盾', [{ kind: 'hpBelow', value: 0.3 }], { kind: 'best', by: 'shield' })
      ]
    }
  },
  {
    id: 'burst',
    name: '破釜',
    desc: '敌手残血或拖到五回合后,改用最高伤害招式收束。',
    policy: {
      rules: [
        rule('burst_1', '斩残', [{ kind: 'enemyHpBelow', value: 0.35 }], { kind: 'best', by: 'mult' }),
        rule('burst_2', '久战', [{ kind: 'roundAtLeast', value: 5 }], { kind: 'best', by: 'mult' })
      ]
    }
  },
  {
    id: 'control',
    name: '控场',
    desc: '第二回合起优先出控制,压住对手的节奏。',
    policy: {
      rules: [
        rule('control_1', '压阵', [{ kind: 'roundAtLeast', value: 2 }], { kind: 'best', by: 'control' })
      ]
    }
  },
  {
    id: 'tribulation',
    name: '渡劫',
    desc: '劫中先护后治:三成半结盾,两成回春。',
    policy: {
      rules: [
        rule('trib_1', '劫中结盾', [{ kind: 'hpBelow', value: 0.35 }], { kind: 'best', by: 'shield' }),
        rule('trib_2', '劫中回春', [{ kind: 'hpBelow', value: 0.2 }], { kind: 'best', by: 'heal' })
      ]
    }
  }
]

export function policyTemplate(id: string): CombatPolicy | null {
  const t = COMBAT_POLICY_TEMPLATES.find((x) => x.id === id)
  return t ? clonePolicy(t.policy) : null
}

/** 深拷贝:模板是常量,编辑层绝不能直接改到它 */
export function clonePolicy(p: CombatPolicy): CombatPolicy {
  return {
    rules: p.rules.map((r) => ({
      id: r.id,
      label: r.label,
      when: r.when.map((c) => ({ ...c })),
      action: { ...r.action }
    }))
  }
}
