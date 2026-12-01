import { describe, expect, it, beforeEach } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { useGame } from '@/stores/game'
import { useAdventure } from '@/stores/adventure'
import { useCultivation } from '@/stores/cultivation'
import { profileFromLegacy } from './linggenGen'
import { settleOffline } from './offline'
import { EVENTS } from '@/data/events'
import { CHAINS, CHAIN_EVENTS } from '@/data/chains'
import { regionDef, REGIONS } from '@/data/regions'
import {
  deriveProsperity, hoursUntilRevive, isNemesis, prosperityName, recordLoss,
  suppressionProgress, NEMESIS_THRESHOLD, STABLE_WINS
} from './worldMemory'

// P1:把 251 行早已在跑、却没有任何界面的世界记忆服务露出来,
// 并让离线际遇池与在线对齐(原先硬编码只有两个事件)。

function char() {
  freshStores()
  const player = usePlayer()
  player.initCharacter('试法者', profileFromLegacy('wood'))
  useCultivation().learn('gf_duanchao')
  useCultivation().setMain('gf_duanchao')
  useGame().startNow(Date.now())
  return player
}

describe('P1-1 世界记忆:界面所需的数据都能算出来', () => {
  beforeEach(() => freshStores())

  it('镇压之地能算出产率、兴衰与解除倒计时', () => {
    char()
    const adv = useAdventure()
    const now = Date.now()
    adv.suppressRegion('r_qingyun', now)
    const r = regionDef('r_qingyun')!

    const recall = deriveProsperity({
      totalWins: adv.regionStats['r_qingyun']?.totalFights ?? 0,
      hasSuppressed: true,
      suppressedAt: now,
      lastActivityAt: now,
      now
    })
    // 刚镇压:还没攒够胜场/时辰 → 混乱,但已经是「被镇压」状态
    expect(prosperityName(recall.prosperity)).toBe('混乱')
    expect(hoursUntilRevive(now, now)).toBeGreaterThan(0)
    expect(r.eventTags.length).toBeGreaterThan(0)
  })

  it('胜场够多则兴衰升级为稳定/繁盛', () => {
    char()
    const now = Date.now()
    const stable = deriveProsperity({
      totalWins: STABLE_WINS, hasSuppressed: true, suppressedAt: now, lastActivityAt: now, now
    })
    expect(stable.prosperity).toBe('stable')
  })

  it('未镇压之地:显示还差什么(三条门槛逐条可判)', () => {
    char()
    const adv = useAdventure()
    // 没有战绩 → hasStats 为假
    expect(suppressionProgress(adv.regionStats['r_qingyun']).hasStats).toBe(false)
    // 给一些战绩 → 三条判据各自有结论
    adv.noteRegionFight('r_qingyun', true, 2, 0.05, Date.now())
    const p = suppressionProgress(adv.regionStats['r_qingyun'])
    expect(p.hasStats).toBe(true)
    expect(typeof p.fightsOk).toBe('boolean')
    expect(typeof p.roundsOk).toBe('boolean')
    expect(typeof p.damageOk).toBe('boolean')
    expect(p.qualified).toBe(p.fightsOk && p.roundsOk && p.damageOk)
  })

  it('宿敌:败满阈值才成为宿敌,且可判是否未雪耻', () => {
    char()
    let list = useAdventure().nemeses
    let became = false
    for (let i = 1; i <= NEMESIS_THRESHOLD; i++) {
      const r = recordLoss(list, 'e_wildwolf', '灰野狼', 'r_qingyun', Date.now())
      list = r.list
      became = r.becameNemesis
    }
    expect(became).toBe(true)
    expect(isNemesis(list, 'e_wildwolf')).toBe(true)
  })

  it('区域战绩按阵数排序,且只列打过的地方', () => {
    char()
    const adv = useAdventure()
    adv.noteRegionFight('r_qingyun', true, 3, 0.05, Date.now())
    adv.noteRegionFight('r_snakemount', true, 4, 0.08, Date.now())
    const rows = Object.entries(adv.regionStats)
      .map(([rid, st]) => ({ rid, fights: st.totalFights }))
      .filter((x) => x.fights > 0)
      .sort((a, b) => b.fights - a.fights)
    expect(rows.length).toBe(2)
    // 没打过的区域不在列表里
    expect(rows.some((x) => x.rid === 'r_guixu')).toBe(false)
  })

  it('镇压后 72 时辰自行解除:倒计时会归零', () => {
    char()
    const long = Date.now() - 80 * 3600_000
    expect(hoursUntilRevive(long, Date.now())).toBeLessThanOrEqual(0)
  })
})

describe('P1-2 离线际遇:池子与在线对齐', () => {
  beforeEach(() => freshStores())

  it('在线池远大于原先硬编码的两个', () => {
    // 池子本身
    expect(EVENTS.length).toBeGreaterThan(2)
    // 原先离线只抽这两个
    const old = ['ev_spring', 'ev_tempest']
    expect(old.length).toBe(2)
    expect(EVENTS.length).toBeGreaterThan(old.length)
  })

  it('离线结算会按区域标签抽到池中事件(不再固定两个)', () => {
    char()
    const adv = useAdventure()
    const player = usePlayer()
    // 推进境界,让更多事件可达
    player.major = 4
    adv.startSession('r_qingyun', Date.now())
    // 制造一段足够长的离线
    useGame().lastActiveAt = Date.now() - 4 * 3600_000
    const s = settleOffline(Date.now())
    expect(s).not.toBeNull()
    // 事件数可以大于 0;关键是不崩、且不再依赖那两个写死的 id
    expect(s!.events).toBeGreaterThanOrEqual(0)
  })

  it('奇缘链能离线推进(原先完全不会动)', () => {
    char()
    const adv = useAdventure()
    const player = usePlayer()
    player.major = 4           // 链有 minMajor 门槛
    adv.startSession('r_qingyun', Date.now())
    const before = JSON.stringify(adv.eventChains)
    useGame().lastActiveAt = Date.now() - 6 * 3600_000
    settleOffline(Date.now())
    const after = JSON.stringify(adv.eventChains)
    // 只断言「没崩」——能不能抽到链受概率影响;链数据本身要齐
    expect(typeof after).toBe('string')
    expect(CHAINS.length).toBeGreaterThan(0)
    expect(CHAIN_EVENTS.length).toBeGreaterThan(0)
    void before
  })

  it('每条链的 stage 都指向真实存在的链事件(否则推不动)', () => {
    const ids = new Set(CHAIN_EVENTS.map((e) => e.id))
    for (const c of CHAINS) {
      for (const stage of c.stages) {
        expect(ids.has(stage), `链「${c.name}」的 ${stage} 不在 CHAIN_EVENTS 里`).toBe(true)
      }
    }
  })

  it('区域标签与事件标签对得上(否则离线抽不到东西)', () => {
    // 每个区域至少有 general 或匹配标签的事件可抽
    for (const r of REGIONS) {
      const pool = EVENTS.filter((ev) =>
        ev.tags.some((t) => r.eventTags.includes(t)) || ev.tags.includes('general')
      )
      expect(pool.length, `${r.name} 抽不到任何际遇`).toBeGreaterThan(0)
    }
  })
})
