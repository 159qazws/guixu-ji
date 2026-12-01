// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import RealmGateCard from './RealmGateCard.vue'
import DaojiPanel from './DaojiPanel.vue'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { useGame } from '@/stores/game'
import { REALM_GATES } from '@/data/realmGates'
import { profileFromLegacy } from '@/core/linggenGen'

function boot(layer = 9) {
  const { pinia } = freshStores()
  const player = usePlayer()
  player.initCharacter('试关者', profileFromLegacy('earth'))
  player.major = Math.floor(layer / 10)
  player.sub = layer % 10
  return { pinia, player }
}

function btn(w: ReturnType<typeof mount>, text: string) {
  return w.findAll('button').find((b) => b.text() === text)
}

describe('RealmGateCard 渲染与选择', () => {
  it('只在道关层出现,并摆出三选一与成率/代价', () => {
    const { pinia } = boot(9)
    const w = mount(RealmGateCard, { global: { plugins: [pinia] } })
    expect(w.find('[data-block="realm-gate"]').exists()).toBe(true)
    expect(w.text()).toContain('心魔关')
    expect(w.text()).toContain('直面')
    expect(w.text()).toContain('借外物')
    expect(w.text()).toContain('退让')
    expect(w.text()).toContain('58%')
  })

  it('非道关层不渲染', () => {
    const { pinia } = boot(8)
    const w = mount(RealmGateCard, { global: { plugins: [pinia] } })
    expect(w.find('[data-block="realm-gate"]').exists()).toBe(false)
  })

  it('退让:记录已了结、不刻道基,关帖留在原地显示结果', async () => {
    const { pinia } = boot(9)
    const game = useGame()
    const w = mount(RealmGateCard, { global: { plugins: [pinia] } })
    await btn(w, '退让')!.trigger('click')
    await nextTick()
    expect(game.gateCleared).toEqual([9])
    expect(game.gateMarks).toEqual([])
    expect(w.text()).toContain('退让:未取道基')
  })

  it('已刻道基在关帖内可见', () => {
    const { pinia } = boot(9)
    const game = useGame()
    const mark = REALM_GATES[0].choices[0].markId!
    game.setGateMarks([mark])
    const w = mount(RealmGateCard, { global: { plugins: [pinia] } })
    expect(w.text()).toContain('道基·定')
    expect(w.text()).toContain('突破率')
  })
})

describe('DaojiPanel 陈列', () => {
  it('空道基给出十层之数的提示', () => {
    const { pinia } = boot(0)
    const w = mount(DaojiPanel, { global: { plugins: [pinia] } })
    expect(w.find('[data-block="gate-marks"]').exists()).toBe(true)
    expect(w.text()).toContain('尚未刻下道基')
  })

  it('有道基时列出来源、词条与依赖注脚', () => {
    const { pinia } = boot(0)
    const game = useGame()
    const borrow = REALM_GATES[0].choices[1].markId!
    game.setGateMarks([borrow])
    const w = mount(DaojiPanel, { global: { plugins: [pinia] } })
    expect(w.text()).toContain('道基·借火')
    expect(w.text()).toContain('第 10 层')
    expect(w.text()).toContain('依赖')
  })
})
