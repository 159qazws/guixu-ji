<script setup lang="ts">
import { computed } from 'vue'
import type {
  CombatPolicy, CombatPolicyBestBy, CombatPolicyCondition,
  CombatPolicyConditionKind, CombatPolicyRule
} from '@/types'
import {
  COMBAT_POLICY_TEMPLATES, POLICY_BEST_LABELS, POLICY_CONDITION_LABELS,
  POLICY_MAX_CONDITIONS, POLICY_MAX_RULES, clonePolicy, policyTemplate
} from '@/data/combatPolicies'
import { describePolicyRule, normalizeCombatPolicy } from '@/core/combatPolicy'
import { buildPlayerSnap } from '@/core/playerSnap'
import { useSettings } from '@/stores/settings'
import { useUi } from '@/stores/ui'

// F-11 设置页编辑器:只编辑纯数据,校验与判定全部在 core/combatPolicy。
// 不在这里写任何战斗公式,也不直接调 resolveCombat —— 避免「编辑器算一套、引擎算另一套」。

const settings = useSettings()
const ui = useUi()

/** 当前可用的招式(与 buildPlayerSnap 同一出口;换功法/换道侣后这里会跟着变) */
const skills = computed(() => buildPlayerSnap().skills)
const rules = computed<CombatPolicyRule[]>(() => settings.combatPolicy?.rules ?? [])
const enabled = computed(() => rules.value.length > 0)
/** 经过技能池校验后的实际生效条数:引用了已不存在招式的规则会被引擎忽略 */
const effective = computed(() => normalizeCombatPolicy(settings.combatPolicy, skills.value))
const staleCount = computed(() => rules.value.length - (effective.value?.rules.length ?? 0))

const conditionKinds = Object.keys(POLICY_CONDITION_LABELS) as CombatPolicyConditionKind[]
const bestKinds = Object.keys(POLICY_BEST_LABELS) as CombatPolicyBestBy[]

function isPct(kind: CombatPolicyConditionKind): boolean {
  return kind === 'hpBelow' || kind === 'enemyHpBelow'
}
function isNumber(kind: CombatPolicyConditionKind): boolean {
  return isPct(kind) || kind === 'roundAtLeast' || kind === 'yuanAtLeast'
}

function defaultCondition(kind: CombatPolicyConditionKind): CombatPolicyCondition {
  if (kind === 'hpBelow') return { kind, value: 0.4 }
  if (kind === 'enemyHpBelow') return { kind, value: 0.35 }
  if (kind === 'roundAtLeast') return { kind, value: 3 }
  if (kind === 'yuanAtLeast') return { kind, value: 2000 }
  return { kind }
}

function setConditionKind(rule: CombatPolicyRule, index: number, kind: string): void {
  rule.when[index] = defaultCondition(kind as CombatPolicyConditionKind)
}

function setConditionValue(rule: CombatPolicyRule, index: number, raw: string): void {
  const cond = rule.when[index]
  const n = Number(raw)
  if (!Number.isFinite(n)) return
  cond.value = isPct(cond.kind) ? Math.min(1, Math.max(0.01, n / 100)) : Math.max(0, Math.round(n))
}

function conditionValue(cond: CombatPolicyCondition): number {
  if (isPct(cond.kind)) return Math.round((cond.value ?? 0) * 100)
  return Math.round(cond.value ?? 0)
}

function addCondition(rule: CombatPolicyRule): void {
  if (rule.when.length >= POLICY_MAX_CONDITIONS) return
  rule.when.push(defaultCondition('roundAtLeast'))
}

function removeCondition(rule: CombatPolicyRule, index: number): void {
  if (rule.when.length <= 1) return
  rule.when.splice(index, 1)
}

function actionKey(rule: CombatPolicyRule): string {
  const a = rule.action
  if (a.kind === 'basic') return 'basic'
  if (a.kind === 'skill') return `skill:${a.name}`
  return `best:${a.by}`
}

function setActionKey(rule: CombatPolicyRule, key: string): void {
  if (key === 'basic') {
    rule.action = { kind: 'basic' }
    return
  }
  if (key.startsWith('skill:')) {
    rule.action = { kind: 'skill', name: key.slice(6) }
    return
  }
  const by = key.slice(5) as CombatPolicyBestBy
  rule.action = { kind: 'best', by: bestKinds.includes(by) ? by : 'mult' }
}

function addRule(): void {
  if (rules.value.length >= POLICY_MAX_RULES) {
    ui.toast(`最多 ${POLICY_MAX_RULES} 条规则`, 'info')
    return
  }
  const next: CombatPolicy = settings.combatPolicy ?? { rules: [] }
  next.rules.push({
    id: `r_${next.rules.length + 1}_${Date.now().toString(36)}`,
    label: '新规则',
    when: [defaultCondition('hpBelow')],
    action: { kind: 'best', by: 'heal' }
  })
  settings.combatPolicy = { rules: [...next.rules] }
}

function removeRule(index: number): void {
  const next = rules.value.filter((_, i) => i !== index)
  settings.combatPolicy = next.length ? { rules: next } : null
}

function moveRule(index: number, delta: number): void {
  const next = [...rules.value]
  const target = index + delta
  if (target < 0 || target >= next.length) return
  const [r] = next.splice(index, 1)
  next.splice(target, 0, r)
  settings.combatPolicy = { rules: next }
}

function enable(): void {
  if (enabled.value) return
  settings.combatPolicy = policyTemplate('steady')
  ui.toast('已启用「稳健」模板,可继续改', 'good')
}

function disable(): void {
  settings.combatPolicy = null
  ui.toast('已关闭自定义策略,战斗回到默认加权出招', 'info')
}

function applyTemplate(id: string): void {
  const p = policyTemplate(id)
  if (!p) return
  settings.combatPolicy = p
  ui.toast(`已套用「${COMBAT_POLICY_TEMPLATES.find((t) => t.id === id)?.name ?? id}」`, 'good')
}

function cleanStale(): void {
  const p = effective.value
  settings.combatPolicy = p ? clonePolicy(p) : null
  ui.toast('已清理失效规则', 'good')
}

function resetAll(): void {
  settings.combatPolicy = null
  ui.toast('已清空策略', 'info')
}
</script>

<template>
  <div class="space-y-2" data-block="combat-policy">
    <div class="gx-row justify-between">
      <span class="text-mute">启用自定义策略</span>
      <button
        class="chip-ink" :aria-pressed="enabled"
        @click="enabled ? disable() : enable()"
      >{{ enabled ? '已启用' : '未启用' }}</button>
    </div>
    <p class="gx-note">
      只改「这一回合出哪一手」,不改伤害与数值。规则从上到下匹配,第一条命中的生效;
      没命中时仍按原来的加权随机出招。最多 {{ POLICY_MAX_RULES }} 条,每条最多 {{ POLICY_MAX_CONDITIONS }} 个条件。
    </p>

    <template v-if="enabled">
      <div class="flex flex-wrap gap-2">
        <button
          v-for="t in COMBAT_POLICY_TEMPLATES" :key="t.id"
          class="btn btn-xs" :title="t.desc" @click="applyTemplate(t.id)"
        >{{ t.name }}</button>
        <button class="btn btn-xs" @click="addRule">+ 规则</button>
        <button class="btn btn-xs" @click="resetAll">清空</button>
      </div>

      <p v-if="staleCount > 0" class="gx-note text-sunset-soft">
        有 {{ staleCount }} 条规则引用了当前技能池里不存在的招式,战斗中会被忽略。
        <button class="underline underline-offset-2" @click="cleanStale">清理失效规则</button>
      </p>

      <div v-for="(rule, i) in rules" :key="rule.id" class="gx-inset space-y-2">
        <div class="flex items-center gap-2">
          <span class="shrink-0 font-mono text-[10px] text-mute">{{ i + 1 }}</span>
          <input
            v-model="rule.label" class="field min-w-0 flex-1 py-1 text-xs"
            maxlength="12" placeholder="规则名(可空)"
          >
          <button class="btn btn-xs" :disabled="i === 0" @click="moveRule(i, -1)">上移</button>
          <button class="btn btn-xs" :disabled="i === rules.length - 1" @click="moveRule(i, 1)">下移</button>
          <button class="btn btn-xs btn-danger" @click="removeRule(i)">删</button>
        </div>

        <div v-for="(cond, j) in rule.when" :key="`${rule.id}_c${j}`" class="flex items-center gap-2">
          <span class="shrink-0 text-[11px] text-mute">{{ j === 0 ? '若' : '且' }}</span>
          <select
            class="field w-auto min-w-0 flex-1 py-1 text-xs"
            :value="cond.kind" @change="setConditionKind(rule, j, ($event.target as HTMLSelectElement).value)"
          >
            <option v-for="k in conditionKinds" :key="k" :value="k">{{ POLICY_CONDITION_LABELS[k] }}</option>
          </select>
          <template v-if="isNumber(cond.kind)">
            <input
              class="field w-20 py-1 text-xs" type="number" min="0"
              :max="isPct(cond.kind) ? 100 : undefined"
              :value="conditionValue(cond)"
              @input="setConditionValue(rule, j, ($event.target as HTMLInputElement).value)"
            >
            <span class="shrink-0 text-[10px] text-mute">{{ isPct(cond.kind) ? '%' : (cond.kind === 'roundAtLeast' ? '回合' : '点') }}</span>
          </template>
          <button v-if="rule.when.length > 1" class="btn btn-xs" @click="removeCondition(rule, j)">×</button>
        </div>
        <button v-if="rule.when.length < POLICY_MAX_CONDITIONS" class="btn btn-xs" @click="addCondition(rule)">+ 条件</button>

        <div class="flex items-center gap-2">
          <span class="shrink-0 text-[11px] text-mute">则</span>
          <select
            class="field min-w-0 flex-1 py-1 text-xs"
            :value="actionKey(rule)" @change="setActionKey(rule, ($event.target as HTMLSelectElement).value)"
          >
            <option value="basic">普攻(蓄势)</option>
            <option v-for="b in bestKinds" :key="b" :value="`best:${b}`">{{ POLICY_BEST_LABELS[b] }}</option>
            <option v-for="s in skills" :key="s.name" :value="`skill:${s.name}`">指定:{{ s.name }}</option>
          </select>
        </div>
        <p class="gx-note !mt-1">{{ describePolicyRule(rule) }}</p>
      </div>

      <p v-if="skills.length === 0" class="gx-note">
        当前没有可用招式(尚未装备功法/秘术);此时策略只会命中「普攻」类规则。
      </p>
    </template>
  </div>
</template>
