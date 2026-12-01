// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import SeasonTaskPanel from './SeasonTaskPanel.vue'
import { freshStores } from '@/utils/test-setup'
import { useGame } from '@/stores/game'
import { SEASON_DAILY_TASKS, SEASON_WEEKLY_TASKS } from '@/data/seasonTasks'

/**
 * 单机 / 未开云时,战令任务只读预览:
 *   · 任务表必须照常列出(不再整页换成「需联网」);
 *   · 进度必须真读本地 counters(基线之后 track 要能看见);
 *   · 领取口一律收成「需联网」,离线不能发经验、不能开周课宝箱。
 */
async function mountOffline() {
  const { pinia } = freshStores()
  const w = mount(SeasonTaskPanel, { global: { plugins: [pinia] } })
  await nextTick()
  return w
}

describe('SeasonTaskPanel 离线只读预览', () => {
  it('离线仍列出全部每日任务,领取口改为需联网', async () => {
    const w = await mountOffline()
    expect(w.find('[data-season-task-offline]').text()).toContain('离线预览 · 只读')
    for (const def of SEASON_DAILY_TASKS) {
      expect(w.find(`[data-task-id="${def.id}"]`).exists()).toBe(true)
    }
    expect(w.find('[data-task-id="st_d_login"]').text()).toContain('1/1')
    expect(w.find('[data-task-id="st_d_login"]').text()).toContain('需联网')
    expect(w.findAll('button').some((b) => b.text().trim() === '领取')).toBe(false)
  })

  it('本地计数真的进任务进度:上香一次即 1/1', async () => {
    const w = await mountOffline()
    const game = useGame()
    game.track('gridShrineOffers', 1)
    await nextTick()
    const row = w.find('[data-task-id="st_d_shrine"]')
    expect(row.text()).toContain('1/1')
    expect(row.text()).toContain('需联网')
  })

  it('每周页同样只读,周课宝箱不开箱', async () => {
    const w = await mountOffline()
    const weekly = w.findAll('button').find((b) => b.text().includes('每周'))
    expect(weekly).toBeTruthy()
    await weekly!.trigger('click')
    await nextTick()
    for (const def of SEASON_WEEKLY_TASKS) {
      expect(w.find(`[data-task-id="${def.id}"]`).exists()).toBe(true)
    }
    expect(w.find('[data-weekly-chest]').text()).toContain(`/${SEASON_WEEKLY_TASKS.length}`)
    expect(w.find('[data-weekly-chest-claim]').exists()).toBe(false)
    expect(w.find('[data-weekly-chest]').text()).toContain('需联网')
  })
})
