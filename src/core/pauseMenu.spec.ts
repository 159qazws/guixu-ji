import { describe, expect, it } from 'vitest'
import { pauseGate, type PauseBlockers } from './pauseMenu'

const NONE: PauseBlockers = {
  offline: false, breakthrough: false, story: false, death: false, reincarnation: false, guide: false
}

describe('暂停菜单闸口', () => {
  it('没有任何模态时放行', () => {
    const g = pauseGate(NONE)
    expect(g.ok).toBe(true)
    expect(g.reason).toBe('')
    expect(g.hint).toBe('')
  })

  it('每一种模态都能单独拦住,并给出对应的人话原因', () => {
    const cases: [keyof PauseBlockers, string][] = [
      ['death', '身死结算未完'],
      ['breakthrough', '破境结算未完'],
      ['offline', '离线结算未完'],
      ['reincarnation', '转世结算未完'],
      ['story', '剧情播放中'],
      ['guide', '请先关掉图例']
    ]
    for (const [key, hint] of cases) {
      const g = pauseGate({ ...NONE, [key]: true })
      expect(g.ok, key).toBe(false)
      expect(g.reason, key).toBe(key)
      expect(g.hint, key).toBe(hint)
    }
  })

  it('多个同时在场时按优先级给最靠前那条(身死 > 破境 > 离线 > 转世 > 剧情 > 图例)', () => {
    expect(pauseGate({ ...NONE, guide: true, story: true, offline: true }).reason).toBe('offline')
    expect(pauseGate({ ...NONE, guide: true, story: true, breakthrough: true }).reason).toBe('breakthrough')
    expect(pauseGate({ ...NONE, story: true, death: true }).reason).toBe('death')
    expect(pauseGate({ ...NONE, guide: true, story: true }).reason).toBe('story')
    expect(pauseGate({ ...NONE, guide: true, reincarnation: true }).reason).toBe('reincarnation')
  })

  it('闸口是纯函数:同样的输入永远同样的输出,不改入参', () => {
    const input: PauseBlockers = { ...NONE, story: true }
    const snapshot = { ...input }
    pauseGate(input)
    pauseGate(input)
    expect(input).toEqual(snapshot)
    expect(pauseGate(input)).toEqual(pauseGate(input))
  })
})
