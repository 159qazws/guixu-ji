import { describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { useGame } from '@/stores/game'
import { useCultivation } from '@/stores/cultivation'
import { useAdventure } from '@/stores/adventure'
import { useSettings } from '@/stores/settings'
import { profileFromLegacy } from './linggenGen'
import { buildGrid, startGridRegion, triggerCell } from '@/core/gridExplore'
import { settleEventProgress } from './exploration'
import { eventDef } from '@/data/events'

// 事件太频繁的处方:关卡化(走格子降低触发)+ 自动确认(不打断)。
// 这里锁住「自动确认开 → 永不挂起 pendingEvent」,也锁住「关 → 仍会弹、拍板即清」。

function char() {
  freshStores()
  usePlayer().initCharacter('猎者', profileFromLegacy('fire'))
  useCultivation().learn('gf_duanchao'); useCultivation().setMain('gf_duanchao')
  useGame().startNow(Date.now())
}

/**
 * 在当前诸域里踩中一个「际遇」格并触发它,返回是否真的踩到了际遇格。
 * 格子图由 (regionId, seed) 确定性生成,可能没有际遇格 —— 那就换一张新图再试。
 */
function triggerAnEvent(maxRounds = 30): boolean {
  const adv = useAdventure()
  for (let i = 0; i < maxRounds; i++) {
    const run = adv.grid
    if (!run) return false
    const ev = buildGrid(run.regionId, run.seed).find((c) => c.type === 'event')
    if (ev) {
      triggerCell(ev.idx)
      return true
    }
    // 直接步进 seed 换图,不走 resetGridRegion —— 后者以 Date.now() 派生 seed,
    // 同一毫秒内连换 30 次仍是同一张图,循环会空转(测试环境跑得快,必现)。
    adv.grid = { ...run, seed: (run.seed + 1) % 0x7fffffff, pos: 0, visited: [0] }
  }
  return false
}

describe('际遇自动确认', () => {
  it('关闭时:遇际会挂起待玩家拍板', () => {
    char()
    useSettings().autoConfirmEvent = false
    expect(startGridRegion('r_qingyun')).toBe(true)
    expect(triggerAnEvent()).toBe(true)
    expect(useAdventure().pendingEventId.length).toBeGreaterThan(0)
  })

  it('开启时:遇际一律自动按默认选项处置,从不挂起', () => {
    char()
    useSettings().autoConfirmEvent = true
    expect(startGridRegion('r_qingyun')).toBe(true)
    const adv = useAdventure()
    let triggered = 0
    for (let i = 0; i < 30 && triggered === 0; i++) {
      const run = adv.grid!
      const events = buildGrid(run.regionId, run.seed).filter((c) => c.type === 'event')
      if (events.length) {
        for (const c of events) { triggerCell(c.idx); triggered++ }
        break
      }
      // 直接步进 seed 换图,不走 resetGridRegion —— 后者以 Date.now() 派生 seed,
      // 同一毫秒内连换 30 次仍是同一张图,循环会空转(测试环境跑得快,必现)。
      adv.grid = { ...run, seed: (run.seed + 1) % 0x7fffffff, pos: 0, visited: [0] }
    }
    expect(triggered).toBeGreaterThan(0)
    expect(adv.pendingEventId).toBe('')
  })

  it('关闭时:挂起后经 settleEventProgress 拍板即清空', () => {
    char()
    useSettings().autoConfirmEvent = false
    expect(startGridRegion('r_qingyun')).toBe(true)
    expect(triggerAnEvent()).toBe(true)
    const adv = useAdventure()
    const ev = eventDef(adv.pendingEventId)
    expect(ev).toBeTruthy()
    // 拍板(在线选择与自动确认共用的收尾路径)—— 挂起随之清空
    settleEventProgress(ev!, 0)
    expect(adv.pendingEventId).toBe('')
  })
})
