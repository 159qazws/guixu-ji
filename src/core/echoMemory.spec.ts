import { describe, expect, it, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { freshStores } from '@/utils/test-setup'
import { createRandom, type RandomService } from '@/utils/random'
import { pickEvent, autoResolve, type EventContext } from './eventEngine'
import { autoResolveOffline, settleEventProgress } from './exploration'
import { abandonGridRegion, advanceGridAfterBoss, startGridRegion } from '@/core/gridExplore'
import { regionDef } from '@/data/regions'
import { settleOffline } from './offline'
import { CHAINS, chainDef, chainEventDef } from '@/data/chains'
import { EVENTS } from '@/data/events'
import { COMPANIONS, COMPANION_MEMORY_EVENTS, MEMORY_MIN_OUTINGS } from '@/data/companions'
import { useAdventure } from '@/stores/adventure'
import { useCompanions } from '@/stores/companions'
import { usePlayer } from '@/stores/player'
import { useGame } from '@/stores/game'
import { profileFromLegacy } from '@/core/linggenGen'

// 特性二「回响」与特性三「同伴记忆」:
//   回响 —— 链走到尾(含断缘)之后,专属事件才进普通池:链走完,世界改变;
//   记忆 —— shareOuting 接活,同游次数长出旧人事件;红线:情谊绝不转属性。

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')

function newChar() {
  freshStores()
  const player = usePlayer()
  player.initCharacter('试梦者', profileFromLegacy('wood'))
  useGame().startNow(Date.now())
  return player
}

/** 捕池假 rng:chance 恒 false(跳过奇缘分支),weighted 把整个候选池记下来 */
function capturingRng() {
  const pools: string[][] = []
  const rng = {
    next: () => 0,
    chance: () => false,
    float: (lo: number) => lo,
    int: (lo: number) => lo,
    pick: <T,>(arr: readonly T[]) => arr[0],
    weighted: <T,>(arr: readonly T[]) => {
      pools.push(arr.map((e) => (e as { id: string }).id))
      return arr[0]
    }
  } as unknown as RandomService
  return { rng, pools }
}

const ctxBase = (over: Partial<EventContext> = {}): EventContext => ({
  major: 9, luckPct: 0, stoneOwned: 0, seenOnceIds: [], ...over
})

describe('回响:链走完,世界改变', () => {
  it('数据自洽:每条链都有一场回响,不带链标签,且指向真链', () => {
    for (const c of CHAINS) {
      const echo = EVENTS.find((e) => e.requireChainDone === c.id)
      expect(echo, `链「${c.name}」没有回响事件`).toBeTruthy()
      expect(echo!.tags, `${echo!.id} 不该带 chain 标签(它走普通池)`).not.toContain('chain')
      expect(echo!.tags, '回响走普通池,必须有 general 兜底标签').toContain('general')
    }
  })

  it('链未走完:回响不入池', () => {
    const { rng, pools } = capturingRng()
    pickEvent(ctxBase({ eventChains: {} }), ['general'], rng)
    expect(pools).toHaveLength(1)
    expect(pools[0]).not.toContain('ev_echo_wenxin')
  })

  it('链走到一半:回响仍不入池', () => {
    const { rng, pools } = capturingRng()
    pickEvent(ctxBase({ eventChains: { ch_wenxin: chainDef('ch_wenxin')!.stages.length - 1 } }), ['general'], rng)
    expect(pools[0]).not.toContain('ev_echo_wenxin')
  })

  it('链走完:回响入池', () => {
    const { rng, pools } = capturingRng()
    pickEvent(ctxBase({ eventChains: { ch_wenxin: chainDef('ch_wenxin')!.stages.length } }), ['general'], rng)
    expect(pools[0]).toContain('ev_echo_wenxin')
  })

  it('endsChain 断缘推进到链尾,同样算完成', () => {
    newChar()
    const ev = chainEventDef('ev_wenxin_2')!
    const endsIdx = ev.choices.findIndex((c) => c.endsChain)
    expect(endsIdx).toBeGreaterThanOrEqual(0)
    // 与在线选择/离线代拍板共用的同一条收尾路径
    settleEventProgress(ev, endsIdx)
    const adv = useAdventure()
    expect(adv.eventChains['ch_wenxin']).toBe(chainDef('ch_wenxin')!.stages.length)
    const { rng, pools } = capturingRng()
    pickEvent(ctxBase({ eventChains: adv.eventChains }), ['general'], rng)
    expect(pools[0]).toContain('ev_echo_wenxin')
  })

  it('离线同源:离线代拍板能兑现回响事件(白名单效果照落)', () => {
    const echo = EVENTS.find((e) => e.id === 'ev_echo_wenxin')!
    const { applied } = autoResolve(echo, ctxBase({ stoneOwned: 0 }), createRandom(1))
    expect(applied.length).toBeGreaterThan(0)
    // 源码审计:离线结算与在线走同一个 pickEvent,且 ctx 带同一组门槛字段(链进度 + 随行者)。
    // 解耦后权威结算落在纯模块 src/core/settle/offline.ts(服务端复用同一份实现),
    // 客户端适配层 src/core/offline.ts 只负责把各 store 的状态切片喂给它。
    const pure = readFileSync(join(ROOT, 'src', 'core', 'settle', 'offline.ts'), 'utf8')
    expect(pure).toContain("from '@/core/eventEngine'")
    expect(pure).toContain('pickEvent')
    expect(pure).toContain('eventChains')
    expect(pure).toContain('companion')
    const src = readFileSync(join(ROOT, 'src', 'core', 'offline.ts'), 'utf8')
    expect(src).toContain('eventChains:')   // 深拷贝后的键名(见 buildOfflineInput 的拷贝纪律注释)
    // 随行者切片:companionUpkeepSlice 是 companionSummary 的超集(多带维持费与零头),
    // 因为离线也要扣盘缠 —— 断言锚在函数名上,别写死整个调用表达式。
    expect(src).toContain('companion: companionUpkeepSlice()')
    expect(src).toContain('shareOutingWithFollower()')
  })
})

describe('同伴记忆:同游多了,往事开口', () => {
  beforeEach(() => freshStores())

  it('门槛常量:记忆事件都引用同一门槛,且 ≥3', () => {
    expect(MEMORY_MIN_OUTINGS).toBeGreaterThanOrEqual(3)
    for (const e of COMPANION_MEMORY_EVENTS) {
      expect(e.requireCompanion?.minOutings).toBe(MEMORY_MIN_OUTINGS)
    }
  })

  it('无随行者:记忆事件不入池', () => {
    const { rng, pools } = capturingRng()
    pickEvent(ctxBase(), ['general'], rng)
    for (const e of COMPANION_MEMORY_EVENTS) expect(pools[0]).not.toContain(e.id)
  })

  it('随行但同游不足门槛:不入池', () => {
    const { rng, pools } = capturingRng()
    pickEvent(ctxBase({ companion: { id: 'c_yunlang', sharedOutings: MEMORY_MIN_OUTINGS - 1, affinity: 100 } }), ['general'], rng)
    expect(pools[0]).not.toContain('ev_mem_yunlang')
  })

  it('达标入池,且只认随行的那一位(id 不匹配不触发)', () => {
    const { rng, pools } = capturingRng()
    pickEvent(ctxBase({ companion: { id: 'c_yunlang', sharedOutings: MEMORY_MIN_OUTINGS, affinity: 0 } }), ['general'], rng)
    expect(pools[0]).toContain('ev_mem_yunlang')
    expect(pools[0]).not.toContain('ev_mem_zhaohua')
    expect(pools[0]).not.toContain('ev_mem_qingyao')
  })

  it('离线同源:会话到期自动收队时,随行者同游 +1(与在线同一出口)', () => {
    newChar()
    const comp = useCompanions()
    const game = useGame()
    const adv = useAdventure()
    comp.meet('c_yunlang')
    comp.follow('c_yunlang')
    comp.shareOuting('c_yunlang')
    comp.shareOuting('c_yunlang') // 预置 2 次(不达标):这一趟离线收队后恰好到门槛
    const startedAt = Date.now() - 7200_000 // 会话早已超时 → 离线走到「到期收队」分支
    game.startNow(startedAt)
    game.lastActiveAt = startedAt
    adv.startSession('r_qingyun', startedAt)
    const s = settleOffline(Date.now())
    expect(s).not.toBeNull()
    expect(comp.stateOf('c_yunlang')!.sharedOutings).toBe(3)
  })

  it('收队即同游:退出本关记一场', () => {
    newChar()
    const comp = useCompanions()
    comp.meet('c_yunlang')
    comp.follow('c_yunlang')
    expect(startGridRegion('r_qingyun')).toBe(true)
    abandonGridRegion()
    expect(comp.stateOf('c_yunlang')!.sharedOutings).toBe(1)
  })

  it('收队即同游:遇过但没随行,不记账', () => {
    newChar()
    const comp = useCompanions()
    comp.meet('c_yunlang')
    expect(startGridRegion('r_qingyun')).toBe(true)
    abandonGridRegion()
    expect(comp.stateOf('c_yunlang')!.sharedOutings).toBe(0)
  })

  it('收队即同游:破关推进也记一场', () => {
    newChar()
    const comp = useCompanions()
    comp.meet('c_yunlang')
    comp.follow('c_yunlang')
    expect(startGridRegion('r_qingyun')).toBe(true)
    advanceGridAfterBoss(regionDef('r_qingyun')!)
    expect(comp.stateOf('c_yunlang')!.sharedOutings).toBe(1)
  })

  it('收队即同游:离线代拍板与在线同一条路径(autoResolveOffline 照常工作)', () => {
    const mem = EVENTS.find((e) => e.id === 'ev_mem_yunlang')!
    const r = autoResolveOffline(mem.id, ctxBase({ stoneOwned: 0 }), createRandom(2))
    expect(r).not.toBeNull()
    expect(r!.text.length).toBeGreaterThan(0)
  })
})

describe('红线:情谊不转属性', () => {
  beforeEach(() => freshStores())

  it('记忆事件效果只落在叙话白名单内(exp/stone/material/buff/nothing),绝无属性', () => {
    const allowed = ['exp', 'stone', 'material', 'buff', 'nothing']
    for (const e of COMPANION_MEMORY_EVENTS) {
      for (const c of e.choices) {
        for (const o of c.outcomes) {
          for (const f of o.effects) {
            expect(allowed, `${e.id} 用了越界效果 ${f.type}`).toContain(f.type)
          }
        }
      }
    }
  })

  it('finalStats 不因 sharedOutings 变化(同游涨的是记忆,不是数值)', () => {
    const player = newChar()
    const comp = useCompanions()
    const c = COMPANIONS[0]
    comp.meet(c.id)
    comp.follow(c.id) // 随行加成来自「带谁上路」这个显式决定,与记忆无关
    const before = JSON.stringify(player.finalStats)
    for (let i = 0; i < 10; i++) comp.shareOuting(c.id) // 同游 +10 次,情谊也涨了
    expect(JSON.stringify(player.finalStats)).toBe(before)
  })

  it('sanitize:sharedOutings 的既有边界保持(负数/非有限归 0)', () => {
    newChar()
    const comp = useCompanions()
    comp.seen = [
      { id: 'c_yunlang', metAt: Date.now(), affinity: 10, active: true, sharedOutings: -7 },
      { id: 'c_zhaohua', metAt: Date.now(), affinity: 10, active: true, sharedOutings: Number.NaN }
    ] as never
    comp.sanitize()
    expect(comp.stateOf('c_yunlang')!.sharedOutings).toBe(0)
    expect(comp.stateOf('c_zhaohua')!.sharedOutings).toBe(0)
  })
})
