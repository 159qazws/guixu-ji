// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import CombatPolicyPanel from './CombatPolicyPanel.vue'
import { freshStores } from '@/utils/test-setup'
import { useSettings } from '@/stores/settings'
import { usePlayer } from '@/stores/player'
import { profileFromLegacy } from '@/core/linggenGen'

// 面板级烟测:证明「开关 → 模板 → 规则列表」真的接上了,而不是只有数据层能用。
// 具体条件判定/优先级在 core/combatPolicy.spec,这里不重复算一遍。

function boot() {
  const { pinia } = freshStores()
  usePlayer().initCharacter('试法者', profileFromLegacy('fire'))
  return pinia
}

function btn(w: ReturnType<typeof mount>, text: string) {
  return w.findAll('button').find((b) => b.text() === text)
}

describe('CombatPolicyPanel 渲染', () => {
  it('默认未启用:点开后套用稳健模板,出现两条规则', async () => {
    const pinia = boot()
    const w = mount(CombatPolicyPanel, { global: { plugins: [pinia] } })
    expect(w.find('[data-block="combat-policy"]').exists()).toBe(true)
    expect(w.text()).toContain('未启用')
    expect(useSettings().combatPolicy).toBeNull()

    await btn(w, '未启用')!.trigger('click')
    await nextTick()

    const policy = useSettings().combatPolicy
    expect(policy?.rules).toHaveLength(2)
    expect(policy?.rules[0].label).toBe('先回春')
    expect(w.text()).toContain('已启用')
    expect(w.findAll('.gx-inset')).toHaveLength(2)
  })

  it('换模板:破釜的两条规则与描述同步替换', async () => {
    const pinia = boot()
    const w = mount(CombatPolicyPanel, { global: { plugins: [pinia] } })
    await btn(w, '未启用')!.trigger('click')
    await nextTick()
    await btn(w, '破釜')!.trigger('click')
    await nextTick()

    const rules = useSettings().combatPolicy!.rules
    expect(rules.map((r) => r.label)).toEqual(['斩残', '久战'])
    expect(w.text()).toContain('敌方气血 < 35%')
    expect(w.text()).toContain('回合 ≥ 5')
  })

  it('删光规则:策略回到 null,开关显示未启用', async () => {
    const pinia = boot()
    const w = mount(CombatPolicyPanel, { global: { plugins: [pinia] } })
    await btn(w, '未启用')!.trigger('click')
    await nextTick()
    const dels = w.findAll('button').filter((b) => b.text() === '删')
    await dels[0].trigger('click')
    await nextTick()
    await w.findAll('button').filter((b) => b.text() === '删')[0].trigger('click')
    await nextTick()
    expect(useSettings().combatPolicy).toBeNull()
    expect(w.text()).toContain('未启用')
  })
})
