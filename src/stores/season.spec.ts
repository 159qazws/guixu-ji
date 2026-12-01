import { beforeEach, describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { freshStores } from '@/utils/test-setup'
import { flushSaveWrites } from '@/utils/storage'
import { useSeason } from '@/stores/season'
import { useGame } from '@/stores/game'
import { useMail } from '@/stores/mail'
import { SEASONS, SEASON_EXP_BY_ACTION, currentSeason } from '@/data/season'
import { seasonTaskById } from '@/data/seasonTasks'
import { dayNumberOf, dayStartOf, weekNumberOf } from '@/core/daily'

// 赛季进度分片(sanitize 自愈 + 领取经邮件投递 + 跨季对齐 + 战令任务的日/周账)。

const S1 = SEASONS[0]
const DAY = 86_400_000
const IN_S1 = S1.startAt + DAY

describe('赛季 store:经验累计', () => {
  beforeEach(() => freshStores())

  it('按动作经验表入账,非表内动作不计', () => {
    const season = useSeason()
    expect(season.accrue('player.breakthrough', IN_S1)).toBe(40)
    expect(season.exp).toBe(40)
    expect(season.seasonId).toBe(S1.id)
    expect(season.accrue('nope.action', IN_S1)).toBe(0)
    expect(season.exp).toBe(40)
  })

  it('经验封顶在 maxTier 所需经验', () => {
    const season = useSeason()
    season.accrue('player.breakthrough', IN_S1)
    season.exp = S1.expPerTier * S1.maxTier
    // 再入账不越顶
    season.accrue('player.reincarnate', IN_S1)
    expect(season.exp).toBe(S1.expPerTier * S1.maxTier)
  })
})

describe('赛季 store:领取(经邮件投递)', () => {
  beforeEach(() => freshStores())

  it('领取记已领 + 投递一封本地信', async () => {
    const season = useSeason()
    const mail = useMail()
    season.seasonId = S1.id
    season.exp = S1.expPerTier // 达第 1 档
    const r = season.claim(1, 'free', IN_S1)
    expect(r.ok).toBe(true)
    expect(season.claimedFree).toContain(1)
    expect(mail.localMails.map((m) => m.id)).toContain(`season_${S1.id}_free_1`)
    // 幂等:再领被拒
    await nextTick()
    expect(season.claim(1, 'free', IN_S1).ok).toBe(false)
  })

  it('未达档不可领', () => {
    const season = useSeason()
    expect(season.claim(5, 'free', IN_S1).ok).toBe(false)
  })

  it('高级轨未购通行证不可领', () => {
    const season = useSeason()
    season.seasonId = S1.id
    season.exp = S1.expPerTier
    expect(season.claim(1, 'paid', IN_S1).reason).toContain('通行证')
  })
})

describe('赛季 store:购通行证', () => {
  beforeEach(() => freshStores())

  it('购后高级轨可领', () => {
    const season = useSeason()
    season.seasonId = S1.id
    season.exp = S1.expPerTier
    const b = season.buyPass(IN_S1)
    expect(b.ok).toBe(true)
    expect(season.passPurchased).toBe(true)
    const r = season.claim(1, 'paid', IN_S1)
    expect(r.ok).toBe(true)
    expect(season.claimedPaid).toContain(1)
  })
})

describe('赛季 store:坏档自愈与跨季对齐', () => {
  beforeEach(() => freshStores())

  it('坏字段归一,不炸', () => {
    const season = useSeason()
    season.seasonId = 5 as never
    season.exp = -3
    season.passPurchased = 'yes' as never
    season.sanitize()
    // 非字符串的赛季 id 被归一为字符串(真值为空或对齐到当下赛季,故只断言类型)
    expect(typeof season.seasonId).toBe('string')
    expect(season.exp).toBe(0)
    expect(season.passPurchased).toBe(false)
  })

  it('已领档位的坏值被清洗(去重 + 只留正整数)', () => {
    const season = useSeason()
    // 先把赛季对齐到当前真实赛季,避免 sanitize 的跨季重置把已领一并清掉
    const cur = currentSeason(Date.now())
    if (cur) season.seasonId = cur.id
    season.claimedFree = [0, 1.5, 2, 2, 'x'] as never
    season.sanitize()
    expect(season.claimedFree).toEqual([2])
  })

  it('存档记的是别的赛季时,对齐当前季并作废旧进度', () => {
    const season = useSeason()
    season.seasonId = 's3'
    season.exp = 999
    const def = season.align(IN_S1)
    expect(def?.id).toBe(S1.id)
    expect(season.seasonId).toBe(S1.id)
    expect(season.exp).toBe(0)
  })
})

describe('赛季 store:持久化', () => {
  beforeEach(() => freshStores())

  it('进度与已领落盘,重建后读回', async () => {
    let season = useSeason()
    season.exp = S1.expPerTier * 2
    season.seasonId = S1.id
    season.claimedFree = [1]
    season.passPurchased = true
    await nextTick()
    flushSaveWrites()
    const raw = localStorage.getItem('guixu.season')!
    expect(raw).toBeTruthy()

    freshStores()
    localStorage.setItem('guixu.season', raw)
    season = useSeason()
    expect(season.seasonId).toBe(S1.id)
    expect(season.exp).toBe(S1.expPerTier * 2)
    expect(season.claimedFree).toEqual([1])
    expect(season.passPurchased).toBe(true)
  })
})

describe('赛季 store:战令任务(日/周账 + 达成即领)', () => {
  beforeEach(() => freshStores())

  // 不早于 IN_S1 的那个周一 01:00,以及同周周三、下周周一(周任务重开的边界用例)
  const D0 = dayNumberOf(IN_S1)
  const MON = D0 + ((4 - (D0 % 7) + 7) % 7)
  const T_MON = dayStartOf(MON) + 3_600_000
  const T_WED = dayStartOf(MON + 2) + 3_600_000
  const T_NEXT_MON = dayStartOf(MON + 7) + 3_600_000

  it('开账建基线:进度自开账那刻起算;未对齐当前日则按 0', () => {
    const season = useSeason()
    const game = useGame()
    season.ensureTasks(IN_S1)
    game.track('bossKills', 5)
    const def = seasonTaskById('st_d_boss')!
    expect(season.taskProgressOf(def, IN_S1)).toBe(def.target) // 截到目标封顶
    expect(season.taskProgressOf(def, IN_S1 - DAY)).toBe(0) // 前一日:未对齐 → 不虚报
  })

  it('未达不可领;达成即领,经验经 accrue(唯一出口)入账,重复领被拒', () => {
    const season = useSeason()
    const game = useGame()
    season.ensureTasks(IN_S1)
    expect(season.claimTask('st_d_boss', IN_S1).ok).toBe(false)
    expect(season.claimTask('st_d_boss', IN_S1).reason).toContain('尚未达成')
    game.track('bossKills', 2)
    const r = season.claimTask('st_d_boss', IN_S1)
    expect(r.ok).toBe(true)
    expect(r.gain).toBe(SEASON_EXP_BY_ACTION['boss.fight'])
    expect(season.exp).toBe(SEASON_EXP_BY_ACTION['boss.fight'])
    expect(season.claimTask('st_d_boss', IN_S1).reason).toContain('已领')
    expect(season.claimTask('st_nope', IN_S1).reason).toContain('无此任务')
  })

  it('每日任务跨日重开:已领作废、基线拨到跨日那刻', () => {
    const season = useSeason()
    const game = useGame()
    season.ensureTasks(T_MON)
    game.track('bossKills', 2)
    expect(season.claimTask('st_d_boss', T_MON).ok).toBe(true)
    season.ensureTasks(T_WED) // 跨北京日
    expect(season.claimedTasks).not.toContain('st_d_boss')
    const def = seasonTaskById('st_d_boss')!
    expect(season.taskProgressOf(def, T_WED)).toBe(0) // 基线拨到跨日那刻
    game.track('bossKills', 2)
    expect(season.taskProgressOf(def, T_WED)).toBe(2)
  })

  it('每周任务同周跨日不重开,跨周一 0 点重开', () => {
    const season = useSeason()
    const game = useGame()
    expect(weekNumberOf(T_WED)).toBe(weekNumberOf(T_MON))
    season.ensureTasks(T_MON)
    game.track('bossKills', 12) // st_w_boss 目标 12
    expect(season.claimTask('st_w_boss', T_MON).ok).toBe(true)
    // 同周跨日:每周已领保留,进度基线也不重拨
    season.ensureTasks(T_WED)
    expect(season.claimedTasks).toContain('st_w_boss')
    expect(season.taskProgressOf(seasonTaskById('st_w_boss')!, T_WED)).toBe(12)
    // 跨周:每周重开,已领作废
    expect(weekNumberOf(T_NEXT_MON)).not.toBe(weekNumberOf(T_MON))
    season.ensureTasks(T_NEXT_MON)
    expect(season.claimedTasks).not.toContain('st_w_boss')
    expect(season.taskProgressOf(seasonTaskById('st_w_boss')!, T_NEXT_MON)).toBe(0)
  })

  it('坏档自愈:日/周界与基线归一,已领 id 去重且只留表内项', () => {
    const season = useSeason()
    // 先对齐到当前真实赛季,避免 sanitize 的跨季重置把已领一并清掉
    const cur = currentSeason(Date.now())
    if (cur) season.seasonId = cur.id
    season.taskDay = -5 as never
    season.taskWeek = 1.7 as never
    season.taskBaselineDaily = 'oops' as never
    season.taskBaselineWeekly = { bossKills: -3, quizzes: 4.9 } as never
    season.claimedTasks = ['st_d_boss', 'st_d_boss', 'st_ghost', 7] as never
    season.sanitize()
    expect(season.taskDay).toBe(0)
    expect(season.taskWeek).toBe(0) // 非整数周号归一为 0
    expect(season.taskBaselineDaily).toEqual({})
    expect(season.taskBaselineWeekly).toEqual({ bossKills: 0, quizzes: 4 })
    expect(season.claimedTasks).toEqual(['st_d_boss'])
  })

  it('「每日归位」不依赖基线:基线吞掉本次登录也照样算达成(旧档自愈)', () => {
    const season = useSeason()
    const game = useGame()
    // 复现旧档:基线是在 daily.ensure 记过 dailyLogin **之后**建的(含当日那一次)
    game.track('dailyLogin', 1)
    season.ensureTasks(IN_S1)
    const def = seasonTaskById('st_d_login')!
    expect(season.taskProgressOf(def, IN_S1)).toBe(def.target)
    expect(season.claimTask('st_d_login', IN_S1).ok).toBe(true)
    // 跨日未对齐时仍按 0 —— 不虚报
    expect(season.taskProgressOf(def, IN_S1 + DAY)).toBe(0)
  })

  it('开账顺序:战令基线必须先于 daily.ensure(否则每日归位被基线吞掉)', () => {
    // 客户端两处入口都在 tick / App 启动时开账,顺序写反就会让「登录即达」恒 0。
    // 这条守着的是顺序本身,而不是某一次运行结果。
    const tick = readFileSync(join(process.cwd(), 'src', 'core', 'tick.ts'), 'utf8')
    const app = readFileSync(join(process.cwd(), 'src', 'App.vue'), 'utf8')
    // 只认**调用形式**(带括号),否则会被解释顺序的注释误判
    const tickSeason = tick.indexOf('useSeason().ensureTasks(')
    const tickDaily = tick.indexOf('useDaily().ensure(')
    const appSeason = app.indexOf('season.ensureTasks(')
    const appDaily = app.indexOf('daily.ensure(')
    expect(tickSeason).toBeGreaterThan(-1)
    expect(tickDaily).toBeGreaterThan(-1)
    expect(tickSeason, 'tick 里战令基线必须排在 daily.ensure 之前').toBeLessThan(tickDaily)
    expect(appSeason).toBeGreaterThan(-1)
    expect(appDaily).toBeGreaterThan(-1)
    expect(appSeason, 'App 启动时战令基线必须排在 daily.ensure 之前').toBeLessThan(appDaily)
  })

  it('新增任务账字段随分片落盘重建后读回', async () => {
    const cur = currentSeason(Date.now())
    if (!cur) return // 无进行中的赛季则跳过(避免跨季重置干扰断言)
    let season = useSeason()
    season.ensureTasks()
    useGame().track('bossKills', 2)
    expect(season.claimTask('st_d_boss').ok).toBe(true)
    await nextTick()
    flushSaveWrites()
    const raw = localStorage.getItem('guixu.season')!
    freshStores()
    localStorage.setItem('guixu.season', raw)
    season = useSeason()
    expect(season.claimedTasks).toContain('st_d_boss')
    expect(season.taskDay).toBe(dayNumberOf(Date.now()))
    expect(season.taskWeek).toBe(weekNumberOf(Date.now()))
  })
})
