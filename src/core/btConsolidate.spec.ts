import { beforeEach, describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { useGame } from '@/stores/game'
import { useMail } from '@/stores/mail'
import { CONSOLIDATE_NEED, CONSOLIDATE_RATE_PENALTY, CONSOLIDATE_TASKS } from '@/data/btConsolidate'
import { beginConsolidation, claimConsolidation, consolidationRatePenalty, readConsolidation } from './btConsolidate'
import { breakthroughInfo } from './breakthrough'
import { useResources } from '@/stores/resources'

// 境界巩固:破境成功后的那段收尾。
// 守四件事:未稳真的扣赢面 / 进度只认增量 / 差一件不发 / 发完即稳。

function char() {
  freshStores()
  useGame().startNow(0)
  const p = usePlayer()
  p.major = 0
  p.sub = 0
  return p
}

describe('境界巩固 · 立 / 清', () => {
  beforeEach(() => { char() })

  it('未立未稳时既不扣赢面,也不发犒赏', () => {
    expect(readConsolidation().unstable).toBe(false)
    expect(consolidationRatePenalty()).toBe(0)
    const r = claimConsolidation(1000)
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('本已坐稳')
    expect(useMail().localMails).toHaveLength(0)
  })

  it('立未稳后:赢面折损进面板,数值与常量同源', () => {
    const res = useResources()
    const p = usePlayer()
    // sub 8:本境最低赢面,离天花板远 —— 否则率被钳在 0.98,折损看不出来
    p.sub = 8
    p.gainExp(p.expReq)
    res.setQi(p.qiCapValue)
    const before = breakthroughInfo().rate
    beginConsolidation()
    expect(readConsolidation().unstable).toBe(true)
    expect(consolidationRatePenalty()).toBe(CONSOLIDATE_RATE_PENALTY)
    const after = breakthroughInfo().rate
    expect(after).toBeCloseTo(before - CONSOLIDATE_RATE_PENALTY, 6)
  })

  it('重复立未稳不重置进度(连破两境不该把上一境的收尾吞掉)', () => {
    const p = usePlayer()
    beginConsolidation()
    // 手工把基线按回 0,模拟「上一境已经攒下的进度」
    p.btConsolidateBase = { battleWins: 0 }
    useGame().track('battleWins', 3)
    const done = readConsolidation().rows.find((r) => r.counter === 'battleWins')!.done
    expect(done).toBe(true)
    beginConsolidation()
    expect(readConsolidation().rows.find((r) => r.counter === 'battleWins')!.done).toBe(true)
  })
})

describe('境界巩固 · 进度口径', () => {
  beforeEach(() => { char() })

  it('进度 = 当前计数 − 基线,且截到目标', () => {
    const game = useGame()
    const p = usePlayer()
    game.track('battleWins', 5)
    beginConsolidation()
    // 基线之后的增量才算数
    expect(readConsolidation().rows.find((r) => r.counter === 'battleWins')!.progress).toBe(0)
    game.track('battleWins', 9)
    expect(readConsolidation().rows.find((r) => r.counter === 'battleWins')!.progress)
      .toBe(CONSOLIDATE_TASKS.find((t) => t.counter === 'battleWins')!.target)
    // 基线之前的旧账不会被算进来(旧账已经记在本世别的关里了)
    expect(p.btConsolidateBase.battleWins).toBe(5)
  })

  it('差一件不发、不消标记;够了才发且只发一次', () => {
    const game = useGame()
    beginConsolidation()
    const need = CONSOLIDATE_TASKS[0]
    game.track(need.counter, need.target)
    expect(readConsolidation().done).toBe(1)
    if (CONSOLIDATE_NEED > 1) {
      const r = claimConsolidation(2000)
      expect(r.ok).toBe(false)
      expect(r.reason).toContain('尚差')
      expect(readConsolidation().unstable).toBe(true)
      expect(useMail().localMails).toHaveLength(0)
    }
    // 再做满一件 → 达标
    const second = CONSOLIDATE_TASKS[1]
    game.track(second.counter, second.target)
    const ok = claimConsolidation(3000)
    expect(ok.ok).toBe(true)
    expect(readConsolidation().unstable).toBe(false)
    expect(useMail().localMails).toHaveLength(1)
    // 犒赏走邮件,不在业务里直接进包
    expect(useMail().localMails[0].attachments.length).toBeGreaterThan(0)
    // 已稳之后不可再领
    expect(claimConsolidation(4000).ok).toBe(false)
    expect(useMail().localMails).toHaveLength(1)
  })
})
