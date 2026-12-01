import { beforeEach, describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { useGame } from '@/stores/game'
import { useResources } from '@/stores/resources'
import { useAdventure } from '@/stores/adventure'
import { useLore } from '@/stores/lore'
import { useEndgame } from '@/stores/endgame'
import { prepareReincarnation, confirmReincarnation } from './reincarnation'
import { buildLifeSummary } from './lifeSummary'
import { settleEventProgress } from './exploration'
import { codexEnemies, codexArtifacts, codexChains, codexEchoes, codexEndings } from '@/data/codex'
import { ENEMIES } from '@/data/enemies'
import { EVENTS } from '@/data/events'
import { chainDef } from '@/data/chains'
import { MAX_LIFE_SUMMARIES, type LifeSummary } from '@/data/endings'

describe('一世总结', () => {
  beforeEach(() => freshStores())

  it('转世确认先出总结再清场:账目读的是清场前的真值', () => {
    const player = usePlayer()
    const game = useGame()
    const res = useResources()
    const adv = useAdventure()
    game.startNow(0)
    player.major = 2; player.sub = 1
    const realmBefore = player.realmName
    game.track('bossKills', 2)
    res.addStone({ m: 500, e: 0 })
    adv.setChainStage('ch_lake', chainDef('ch_lake')!.stages.length)
    game.track('battleWins')
    game.collectAchievements(() => {})

    const view = prepareReincarnation()
    expect(confirmReincarnation(view.talents[0].id)).toBe(true)

    const s = game.lastSummary
    expect(s).toBeTruthy()
    expect(s!.life).toBe(1)
    expect(s!.realmName).toBe(realmBefore)
    expect(s!.days).toBe(0) // startNow(0) 起算,历时 0 日
    expect(s!.bossKills).toBe(2)
    expect(s!.stonesEarned).toBe(500)
    expect(s!.chainsDone).toBe(1)
    expect(s!.achievements).toContain('初阵')
    expect(s!.highlight).toContain('湖底古剑')
    expect(s!.endingId).toBe('e_fanchen')
    // 转世收尾:总结入册、结局进图鉴、本世账拨零
    expect(game.lifeSummaries.length).toBe(1)
    expect(game.endingsSeen).toContain('e_fanchen')
    expect(game.perLife('bossKills')).toBe(0)
    expect(game.lifeAchievements).toEqual([])
  })

  it('开新世后本世账从零起算,旧档无基线按「全是本世的」算不亏账', () => {
    const game = useGame()
    game.counters.bossKills = 7
    expect(game.perLife('bossKills')).toBe(7) // 无基线
    game.track('bossKills', 5)
    game.beginLifeAt(Date.now())
    expect(game.perLife('bossKills')).toBe(0)
    game.track('bossKills')
    expect(game.perLife('bossKills')).toBe(1)
  })

  it('总结至多留最近 5 世;重复结局只记一次图鉴', () => {
    const game = useGame()
    const fake = (life: number): LifeSummary => ({
      life, days: life, ageYears: 20 + life, realmName: '筑基·圆满', bossKills: life,
      chainsDone: 0, stonesEarned: 0, achievements: [], highlight: '',
      endingId: 'e_fanchen', endingName: '凡尘一梦'
    })
    for (let i = 1; i <= MAX_LIFE_SUMMARIES + 2; i++) game.pushSummary(fake(i))
    expect(game.lifeSummaries.length).toBe(MAX_LIFE_SUMMARIES)
    expect(game.lifeSummaries[0].life).toBe(3)
    expect(game.lastSummary?.life).toBe(MAX_LIFE_SUMMARIES + 2)
    expect(game.endingsSeen).toEqual(['e_fanchen'])
  })

  it('旧档兼容:总结字段压根不存在时 sanitize 不炸,补回默认', () => {
    const game = useGame()
    ;(game as unknown as Record<string, unknown>).lifeSummaries = undefined
    ;(game as unknown as Record<string, unknown>).lastSummary = undefined
    ;(game as unknown as Record<string, unknown>).endingsSeen = undefined
    expect(() => game.sanitize()).not.toThrow()
    expect(game.lifeSummaries).toEqual([])
    expect(game.lastSummary).toBeNull()
    expect(game.endingsSeen).toEqual([])
  })

  it('坏档自愈:坏总结整条丢、好总结字段夹回、结局收录只认注册表', () => {
    const game = useGame()
    const good: LifeSummary = {
      life: 2, days: 4, ageYears: 30, realmName: '金丹·中期', bossKills: 3, chainsDone: 1,
      stonesEarned: 800, achievements: ['斩关'], highlight: '行至 金丹·中期',
      endingId: 'e_fanchen', endingName: '凡尘一梦'
    }
    game.lifeSummaries = [{ garbage: true }, 42, good, { ...good, life: -1, days: Number.NaN }] as never
    game.lastSummary = { ...good, achievements: ['斩关', '', 7] } as never
    game.endingsSeen = ['e_fanchen', 'e_fanchen', 42, 'e_ghost', 'e_daozheng'] as never
    game.sanitize()
    expect(game.lifeSummaries.length).toBe(2)
    expect(game.lifeSummaries[0]).toMatchObject({ life: 2, endingId: 'e_fanchen' })
    expect(game.lifeSummaries[1].life).toBe(1)
    expect((game.lastSummary as LifeSummary | null)?.achievements).toEqual(['斩关'])
    expect(game.endingsSeen).toEqual(['e_fanchen', 'e_daozheng'])
  })

  it('buildLifeSummary 纯读当下:无链完成时名场面记境界', () => {
    const player = usePlayer()
    const game = useGame()
    game.startNow(0)
    player.major = 1
    const s = buildLifeSummary(Date.now())
    expect(s.highlight).toBe(`行至 ${player.realmName}`)
    expect(s.achievements).toEqual([])
  })
})

describe('图鉴 seen 记录', () => {
  beforeEach(() => freshStores())

  it('敌人图鉴派生自 lore 照面记录:交手一次即见过', () => {
    const lore = useLore()
    const e0 = ENEMIES[0]
    lore.noteEnemyEncounter(e0.id, true)
    const rows = codexEnemies(lore.enemies)
    expect(rows.length).toBe(ENEMIES.length)
    expect(rows.find((r) => r.id === e0.id)).toMatchObject({ seen: true, stage: 1 })
    expect(rows.filter((r) => !r.seen).length).toBe(ENEMIES.length - 1)
  })

  it('法宝图鉴认 endgame.artifacts:夺得即入册', () => {
    const endgame = useEndgame()
    endgame.artifacts.push('af_tongjing')
    const rows = codexArtifacts(endgame.artifacts)
    expect(rows.find((r) => r.id === 'af_tongjing')?.owned).toBe(true)
    expect(rows.find((r) => r.id === 'af_zhenhai')?.owned).toBe(false)
  })

  it('奇缘链图鉴:走到第几程就见过几程;链完成只记一次账', () => {
    const adv = useAdventure()
    const game = useGame()
    adv.setChainStage('ch_lake', 1)
    let row = codexChains(adv.eventChains).find((r) => r.id === 'ch_lake')!
    expect(row).toMatchObject({ seen: true, done: false, stage: 1, total: 2 })
    expect(game.counters.chainsDone).toBeUndefined()
    adv.setChainStage('ch_lake', 2)
    row = codexChains(adv.eventChains).find((r) => r.id === 'ch_lake')!
    expect(row.done).toBe(true)
    expect(game.counters.chainsDone).toBe(1)
    // 重复收尾不重复记账
    adv.endChain('ch_lake', 2)
    expect(game.counters.chainsDone).toBe(1)
  })

  it('回响事件:照面一次即收录;结算单点走 settleEventProgress;坏 id 被 sanitize 清掉', () => {
    const adv = useAdventure()
    const echo = EVENTS.find((e) => e.requireChainDone)!
    adv.recordEchoSeen(echo.id)
    adv.recordEchoSeen(echo.id) // 重复照面不重复记
    expect(adv.seenEchoEvents).toEqual([echo.id])
    // 在线选择/自动确认/离线代拍板共用的结算入口
    const another = EVENTS.find((e) => e.requireChainDone && e.id !== echo.id)!
    settleEventProgress(another, 0)
    expect(adv.seenEchoEvents).toContain(another.id)
    // 图鉴行与收录数对得上
    const rows = codexEchoes(adv.seenEchoEvents, adv.eventChains)
    expect(rows.length).toBe(EVENTS.filter((e) => e.requireChainDone).length)
    expect(rows.find((r) => r.id === echo.id)?.seen).toBe(true)
    expect(rows.find((r) => r.id === another.id)?.seen).toBe(true)
    // 坏档:假 id 与非字符串清掉
    ;(adv.seenEchoEvents as unknown as unknown[]).push('ev_ghost', 42)
    adv.sanitize()
    expect(adv.seenEchoEvents).toEqual([echo.id, another.id])
  })

  it('结局图鉴派生自 endingsSeen', () => {
    const game = useGame()
    game.noteEndingSeen('e_daozheng')
    game.noteEndingSeen('e_daozheng')
    const rows = codexEndings(game.endingsSeen)
    expect(rows.find((r) => r.id === 'e_daozheng')?.seen).toBe(true)
    expect(rows.filter((r) => r.seen).length).toBe(1)
  })
})
