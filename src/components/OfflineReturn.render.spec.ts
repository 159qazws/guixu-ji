// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import OfflineReturn from './OfflineReturn.vue'
import { freshStores } from '@/utils/test-setup'
import { useUi } from '@/stores/ui'
import { MAPS } from '@/data/tables/maps'
import { gn } from '@/utils/gnum'
import type { OfflineSummary } from '@/types'

/**
 * 归来弹窗的渲染级守卫:这里都是「有数据却没人看见」的死内容重灾区 ——
 * 地志只在地图页出现、际遇回响混进系统提示,都是读代码看不出来的错。
 */

function mkSummary(patch: Partial<OfflineSummary> = {}): OfflineSummary {
  return {
    seconds: 3600, cappedSeconds: 3600, capped: false, exp: gn(100), qi: 0,
    herb: 0, ore: 0, wudao: 0, yuan: 0, stone: gn(0), ageYears: 0,
    battles: 0, wins: 0, events: 0, notes: [],
    ...patch
  }
}

function mountWith(summary: OfflineSummary) {
  const { pinia } = freshStores()
  useUi().offlineSummary = summary
  return mount(OfflineReturn, { global: { plugins: [pinia] } })
}

const map = MAPS[0]

describe('OfflineReturn 渲染', () => {
  it('挂机归来露出所在地图的地志(与挂机页同一句,不是只写在表里)', () => {
    const w = mountWith(mkSummary({ mapId: map.id, mapName: map.name, floor: 3, battles: 40 }))
    expect(w.text()).toContain(map.lore)
    // 不写「未知地图」:没有 mapId 的在途历练不该显示别人的地志
    expect(w.text()).not.toContain('未知')
  })

  it('在途历练归来(没有 mapId)不显示地志', () => {
    const w = mountWith(mkSummary({ battles: 40, wins: 30 }))
    expect(w.text()).not.toContain(map.lore)
  })

  it('际遇回响单独成块:最多 3 条,余下只报条数', () => {
    const w = mountWith(mkSummary({ mapId: map.id, mapName: map.name, events: 5, eventNotes: ['甲', '乙', '丙', '丁', '戊'] }))
    expect(w.text()).toContain('归途回响')
    expect(w.text()).toContain('甲')
    expect(w.text()).not.toContain('丁')
    expect(w.text()).toContain('另有 2 段际遇未列')
  })

  it('仙元力有数就有行(灵泉台凝聚的仙界货币,入账了就得看得见)', () => {
    const w = mountWith(mkSummary({ yuan: 120 }))
    const row = w.find('[data-offline-row="yuan"]')
    expect(row.exists()).toBe(true)
    expect(row.text()).toContain('仙元力')
  })

  it('仙元力为 0 → 整行不占屏', () => {
    const w = mountWith(mkSummary({ yuan: 0 }))
    expect(w.find('[data-offline-row="yuan"]').exists()).toBe(false)
    expect(w.text()).not.toContain('仙元力')
  })

  it('藏经阁通读门数照实列出(与原生浮层同一句话)', () => {
    const w = mountWith(mkSummary({ studyCompleted: 2 }))
    expect(w.find('[data-offline-row="library"]').exists()).toBe(true)
    expect(w.text()).toContain('通读 2 门')
  })

  it('藏经阁一门没通(0 门)→ 不占屏,不写「通读 0 门」', () => {
    const w = mountWith(mkSummary({ studyCompleted: 0 }))
    expect(w.find('[data-offline-row="library"]').exists()).toBe(false)
    expect(w.text()).not.toContain('通读')
  })

  it('折算每时:按承载时长给出修为/灵石/战斗速率', () => {
    const w = mountWith(mkSummary({
      seconds: 7200, cappedSeconds: 3600, capped: true,
      exp: gn(3600), stone: gn(720), battles: 60, wins: 50
    }))
    const row = w.find('[data-offline-rate]')
    expect(row.exists()).toBe(true)
    expect(row.text()).toContain('修为')
    expect(row.text()).toContain('灵石')
    expect(row.text()).toContain('60 战')
    // 超出承载的时长不参与折算(1 小时承载 → 3600/时,而不是 1800/时)
    expect(row.text()).toContain('3,600')
  })

  it('承载不足一刻(10 分钟)→ 不硬凑速率', () => {
    const w = mountWith(mkSummary({ seconds: 300, cappedSeconds: 300, exp: gn(50) }))
    expect(w.find('[data-offline-rate]').exists()).toBe(false)
  })
})
