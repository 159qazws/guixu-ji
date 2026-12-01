import { beforeEach, describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { useGame } from '@/stores/game'
import { useDongfu } from '@/stores/dongfu'
import { useAdventure } from '@/stores/adventure'
import { useWorld } from '@/stores/world'
import { useLore } from '@/stores/lore'
import { useCultivation } from '@/stores/cultivation'
import { settleOffline, settleMapBattlesPure, grantOfflineBonus } from './offline'
import { gn, gnValue } from '@/utils/gnum'
import type { OfflineSummary } from '@/types'
import { OFFLINE_EFFICIENCY } from '@/data/constants'
import { dayNumberOf } from './daily'
import { MAPS } from '@/data/tables/maps'
import { mapEncounterOf } from '@/data/tables/mapEncounters'
import { DAILY_BATTLE_CAP } from '@/data/tables/battleConst'

describe('离线结算与在线同源', () => {
  beforeEach(() => freshStores())

  it('闭关 3600 息:修为 = cultPerSec × 有效秒(不是另一套公式)', () => {
    const player = usePlayer()
    const game = useGame()
    const dong = useDongfu()
    game.startNow(Date.now())
    game.lastActiveAt = Date.now() - 3600_000

    const perSec = player.cultPerSec
    const eff = Math.min(3600, dong.offlineCap * 3600) * (OFFLINE_EFFICIENCY + Math.max(0, player.finalStats.mods.offlineEfficiency ?? 0))
    const summary = settleOffline(Date.now())!
    // 闭关修为:仍是 cultPerSec × 有效秒(不因地图结算而换口径)
    expect(summary.exp.m * 10 ** summary.exp.e).toBeCloseTo(perSec * eff, 0)
    // 玩家总修为 = 闭关修为 + 按层打怪修为 + 际遇代拍板修为
    const battleExp = gnValue(summary.battleExp ?? { m: 0, e: 0 })
    const eventExp = gnValue(summary.eventExp ?? { m: 0, e: 0 })
    expect(gnValue(player.exp)).toBeCloseTo(perSec * eff + battleExp + eventExp, 0)
  })

  it('按层结算:离线收益 = 同场次在线收益的 90%(±10%)', () => {
    const map = MAPS[0]
    const r = settleMapBattlesPure(map, 1, 8 * 3600, 0, 0)
    // 在线同场次(不打折)为基准
    const onlineRef = map.expPerBattle * r.battles
    const ratio = gnValue(r.exp) / onlineRef
    expect(ratio).toBeCloseTo(OFFLINE_EFFICIENCY, 2)
    expect(Math.abs(ratio - 0.9)).toBeLessThan(0.1)
  })

  it('无在途历练:离线按所在地图逐场结算,经验/金币/次数落账', () => {
    const game = useGame()
    const world = useWorld()
    game.startNow(0)
    game.lastActiveAt = Date.now() - 3600_000
    const s = settleOffline(Date.now())!
    expect(s.mapId).toBe(world.currentMapId)
    expect(s.mapName).toBe(world.mapDef().name)
    expect(s.floor).toBeGreaterThanOrEqual(1)
    expect(s.battles).toBeGreaterThan(0)
    expect(gnValue(s.battleExp!)).toBeGreaterThan(0)
    expect(s.coin!).toBeGreaterThan(0)
    // 打怪次数如实落进世界分片(§10.4)
    expect(world.battleCount).toBe(s.battles)
  })

  it('无在途历练:离线深探推层并写回世界分片(只增,摘要如实报最深)', () => {
    const game = useGame()
    const world = useWorld()
    game.startNow(0)
    game.lastActiveAt = Date.now() - 3600_000
    const mapId = world.currentMapId
    const map = MAPS.find((m) => m.id === mapId)!
    expect(world.floorOf(mapId)).toBe(1)
    const s = settleOffline(Date.now())!
    const after = world.floorOf(mapId)
    expect(after).toBeGreaterThan(1)
    expect(after).toBeLessThanOrEqual(map.floors)
    expect(s.floor).toBe(after)
    expect(s.notes.some((n) => n.includes('深探至第'))).toBe(true)
    // 满层后不可能越过本图 floors
    expect(world.floorOf(mapId)).toBe(Math.min(map.floors, after))
  })

  it('际遇回响与系统提示分账:长挂机也不会把「深探至第 N 层」挤出去', () => {
    const game = useGame()
    game.startNow(0)
    game.lastActiveAt = Date.now() - 8 * 3600_000
    const s = settleOffline(Date.now())!
    // 系统提示仍留在 notes 里(不因际遇动辄几十条而被淹没)
    expect(s.notes.some((n) => n.includes('深探至第'))).toBe(true)
    // 际遇回响独立成列,条数不超过实际抽到的际遇数
    expect(s.eventNotes?.length ?? 0).toBeGreaterThan(0)
    expect(s.eventNotes!.length).toBeLessThanOrEqual(s.events)
    // 两列不重叠:同一条文案不会既算系统提示又算际遇回响
    const overlap = s.eventNotes!.filter((n) => s.notes.includes(n))
    expect(overlap.length).toBe(0)
  })


  it('日上限用尽:离线按层 0 收益并记 overflow 提示', () => {
    const game = useGame()
    const world = useWorld()
    game.startNow(0)
    game.lastActiveAt = Date.now() - 3600_000
    world.battleDay = dayNumberOf(Date.now())
    world.battleCount = DAILY_BATTLE_CAP
    const s = settleOffline(Date.now())!
    expect(s.battles).toBe(0)
    expect(s.overflow!).toBeGreaterThan(0)
    expect(s.notes.some((n) => n.includes('超日上限'))).toBe(true)
  })

  it('封顶生效:离线时长再长,产出按洞府封顶截断,寿元却按真实时间流逝', () => {
    const game = useGame()
    const dong = useDongfu()
    game.startNow(0)
    game.lastActiveAt = Date.now() - (dong.offlineCap * 3600 + 7200) * 1000
    const s = settleOffline(Date.now())!
    expect(s.capped).toBe(true)
    expect(s.cappedSeconds).toBe(dong.offlineCap * 3600)
    // 寿元按未封顶 dt:4000+2h → >1.1 载
    expect(s.ageYears).toBeGreaterThan((dong.offlineCap + 2) * 0.999)
  })

  it('历练中的会话:离线按期望推进遭遇,在途时间线被改写而非丢弃', () => {
    const game = useGame()
    const adv = useAdventure()
    game.startNow(0)
    // 离线 10 分钟(远短于会话剩余的 1 小时)→ 在途会话被续写而非到期结算
    game.lastActiveAt = Date.now() - 600_000
    // 会话刚开局(还剩完整 1 小时),离线这一小时内应能模拟出战斗
    adv.startSession('r_qingyun', Date.now())
    const s = settleOffline(Date.now())!
    expect(s.battles).toBeGreaterThan(0)
    expect(adv.session).not.toBeNull()
    expect(adv.session!.encounters).toBeGreaterThan(3)
    expect(adv.session!.lastEncounterAt).toBeGreaterThan(Date.now() - 60_000)
  })

  it('广告翻倍补发:际遇修为一并翻倍(不只看得到,也真的多拿)', () => {
    const player = usePlayer()
    const s: OfflineSummary = {
      seconds: 0, cappedSeconds: 0, capped: false, exp: gn(0), qi: 0, herb: 0, ore: 0,
      wudao: 0, yuan: 0, stone: gn(0), ageYears: 0, battles: 0, wins: 0, events: 0,
      battleExp: gn(500), eventExp: gn(1000), coin: 0, notes: []
    }
    const before = gnValue(player.exp)
    grantOfflineBonus(s)
    // exp(0) + battleExp(500) + eventExp(1000) 各再进一份
    expect(gnValue(player.exp) - before).toBeCloseTo(1500, 0)
  })

  it('身死者离线不产', () => {
    const game = useGame()
    const player = usePlayer()
    game.startNow(0)
    game.lastActiveAt = Date.now() - 3600_000
    player.dead = true
    const s = settleOffline(Date.now())!
    expect(s.exp.m).toBe(0)
  })
})

describe('离线一致性补齐(ROADMAP §3.2 / §3.3)', () => {
  beforeEach(() => freshStores())

  it('挂机胜场计入 battleWins(与在线 game.track 同键)', () => {
    const game = useGame()
    game.startNow(0)
    game.lastActiveAt = Date.now() - 3600_000
    const s = settleOffline(Date.now())!
    expect(s.battles).toBeGreaterThan(0)
    expect(game.counters.battleWins).toBe(s.wins)
  })

  it('离线末尾补跑成就检查:离线期间跨线即发奖,不等下次上线', () => {
    const game = useGame()
    game.startNow(0)
    game.lastActiveAt = Date.now() - 3600_000
    // 把「累计灵石」卡在成就线下,离线这一小时应把它推过线
    game.counters = { stonesEarned: 9999 }
    const s = settleOffline(Date.now())!
    expect(game.achieved['ch_firstblood']).toBe(true) // battleWins ≥ 1
    expect(game.achieved['ch_stone_1e4']).toBe(true) // stonesEarned 跨过一万
    expect(s.notes.some((n) => n.includes('成就达成'))).toBe(true)
  })

  it('挂机照面:本图点名的每种小怪都进图鉴(不只第一种)', () => {
    const game = useGame()
    const world = useWorld()
    const lore = useLore()
    game.startNow(0)
    game.lastActiveAt = Date.now() - 3600_000
    const conf = mapEncounterOf(world.currentMapId)
    expect(conf).toBeTruthy()
    settleOffline(Date.now())
    for (const id of conf!.enemies) {
      expect(lore.enemies[id] ?? 0, `本图点名的小怪 ${id} 没进图鉴`).toBeGreaterThan(0)
    }
  })

  it('离线认知:挂机照面按期望折算后入 lore.enemies', () => {
    const game = useGame()
    const lore = useLore()
    game.startNow(0)
    game.lastActiveAt = Date.now() - 3600_000
    settleOffline(Date.now())
    expect(Object.values(lore.enemies).some((n) => n > 0)).toBe(true)
  })

  it('离线宿敌:以强区历练时败场够数即记宿敌(与在线 recordLoss 同一出口)', () => {
    const game = useGame()
    const adv = useAdventure()
    game.startNow(0)
    game.lastActiveAt = Date.now() - 600_000
    // 高阶区 + 裸身新档 → 期望必败;离线折算后的败场应攒够宿敌门槛
    adv.startSession('r_guixu', Date.now())
    settleOffline(Date.now())
    expect(adv.nemeses.length).toBeGreaterThan(0)
    expect(adv.nemeses[0].lossCount).toBeGreaterThanOrEqual(3)
  })

  it('过期 buff 在离线结算里即被剪掉(pruneBuffs 不再只在线)', () => {
    const game = useGame()
    const cult = useCultivation()
    const now = Date.now()
    game.startNow(0)
    game.lastActiveAt = now - 3600_000
    cult.buffs = [{ defId: 'blessed', endsAt: now - 60_000 }]
    settleOffline(now)
    // 只断言「那条已过期的没了」:离线际遇代拍板可能当场又给一个新的同 id buff(endsAt 在未来),
    // 若按 defId 一刀切,会把「新得的状态」误判成「旧的没剪掉」。
    expect(cult.buffs.some((b) => b.defId === 'blessed' && b.endsAt <= now)).toBe(false)
  })

  it('未过期的 buff 离线结算后保留', () => {
    const game = useGame()
    const cult = useCultivation()
    game.startNow(0)
    game.lastActiveAt = Date.now() - 3600_000
    cult.buffs = [{ defId: 'blessed', endsAt: Date.now() + 3600_000 }]
    settleOffline(Date.now())
    expect(cult.buffs.some((b) => b.defId === 'blessed')).toBe(true)
  })
})
