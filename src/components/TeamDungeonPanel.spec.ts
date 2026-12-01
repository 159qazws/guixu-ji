// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import TeamDungeonPanel from './TeamDungeonPanel.vue'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { useCompanions } from '@/stores/companions'
import { profileFromLegacy } from '@/core/linggenGen'
import { gn } from '@/utils/gnum'
import { DAOISTS, daoistDef, type DaoistState } from '@/data/companions'

// 面板级:证明「门槛判词真的显示」「入阵/撤阵真的换屏」——
// 只靠 core 单测,界面就算把按钮接错也测不出来。

function boot() {
  const { pinia } = freshStores()
  const p = usePlayer()
  p.initCharacter('试法者', profileFromLegacy('fire'))
  p.major = 12
  useResources().spiritStone = gn(1e9)
  return { pinia }
}

function deployWarrior(id: string) {
  const comp = useCompanions()
  const def = daoistDef(id)!
  comp.addCards(def.quality, def.activate.card)
  comp.addSoul(id, def.activate.soul)
  comp.activateDaoist(id)
  comp.daoists = comp.daoists.map((d: DaoistState) =>
    d.id === id ? { ...d, mode: 'warrior', active: true } : d)
  comp.deployCompanion(id, true)
}

function buttonByText(w: ReturnType<typeof mount>, text: string) {
  return w.findAll('button').find((b) => b.text() === text)
}

describe('TeamDungeonPanel 渲染', () => {
  it('无同行者时:三座副本都列出,入阵置灰并写明还差几人', () => {
    const { pinia } = boot()
    const w = mount(TeamDungeonPanel, { global: { plugins: [pinia] } })
    expect(w.findAll('[data-team-dungeon]')).toHaveLength(3)
    expect(w.text()).toContain('当前 0 位')
    expect(buttonByText(w, '入阵')!.attributes('disabled')).toBeDefined()
  })

  it('凑齐同行者后入阵 → 出现层数/余血/撤阵;撤阵后回到列表', async () => {
    const { pinia } = boot()
    const w = mount(TeamDungeonPanel, { global: { plugins: [pinia] } })
    deployWarrior(DAOISTS[0].id)
    await nextTick()

    const enter = buttonByText(w, '入阵')!
    expect(enter.attributes('disabled')).toBeUndefined()
    await enter.trigger('click')
    await nextTick()

    expect(w.find('[data-team-run]').exists()).toBe(true)
    expect(w.text()).toContain('第 1/3 层')
    expect(w.text()).toContain('同行余血')
    expect(buttonByText(w, '战此层')).toBeTruthy()

    await buttonByText(w, '撤阵')!.trigger('click')
    await nextTick()
    expect(w.find('[data-team-run]').exists()).toBe(false)
    expect(w.findAll('[data-team-dungeon]')).toHaveLength(3)
  })
})
