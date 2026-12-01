import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { persistConfig } from '@/utils/storage'
import { beijingWeekday, dayNumberOf, rolloverDaily } from '@/core/daily'
import {
  SIGNIN_CYCLE, SIGNIN_REWARDS, resolveSigninReward, signinSlotOf,
  type ResolvedSigninReward
} from '@/data/signin'
import {
  QUIZ, QUIZ_PER_DAY, dailyQuizOrder, quizItem, quizReward,
  type QuizPaperItem, type QuizReward
} from '@/data/quiz'
import {
  PAPER_PER_DAY, dailyPaperOrder, paperItem, paperReward, fortuneOf, fortuneReward, isPaperCorrect,
  type PaperItem, type PaperReward
} from '@/core/loreGames'
import { RIDDLES, COUPLETS, FORTUNES, type FortuneDef } from '@/data/loreGames'
import {
  DAILY_QUESTS, QUEST_CLAIM_STONE_N, dailyQuestById, memorialExpReward, sectQuestRefreshesOn,
  type DailyQuestDef
} from '@/data/questDaily'
import { stoneByTier } from '@/core/formulas'
import { cfg } from '@/core/remoteConfig'
import { AD_DAILY_LIMIT } from '@/data/constants'
import { gnValue, type GNum } from '@/utils/gnum'
import { usePlayer } from './player'
import { useResources } from './resources'
import { useInventory } from './inventory'
import { useGame } from './game'

// 每日循环分片(签到 + 新科试炼)。
//
// 日界纪律:唯一口径在 core/daily(UTC 日数,与 challenge.todayNumber 同式)。
// 持久化哲学:断签不罚 —— 签到按累计次数走,记录跨世 / 跨现实日保留
// (本店不在 reincarnation 的 reset 清单里,转世不清);
// 答卷当日有效,跨 UTC 0 点即重抽,中途退出可接着考。
// 发奖全部幂等:同一 UTC 日签到至多一次,一份卷的结算至多一次。

/** 「今日圆满」的灵石档位:与签到、广告同一把 stoneByTier 尺 */
const PERFECT_STONE_N = 8

/** 文会三雅作答结果(灯谜 / 对句共用) */
export interface PaperAnswerResult {
  ok: boolean
  reason: string
  correct?: boolean
  answerKey?: string
  finished?: boolean
  rewarded?: PaperReward | null
}

export const useDaily = defineStore('daily', () => {
  /** 上次签到领取的 UTC 日(0 = 从未领取) */
  const lastClaimDay = ref(0)
  /** 累计已领次数(决定下一格在七日环中的位置,断签不归零) */
  const signinIndex = ref(0)

  // —— 新科试炼 ——
  /** 当前答卷所属 UTC 日(0 = 尚未开过卷) */
  const quizDay = ref(0)
  /** 当日抽中的题号数组(QUIZ 下标;当日恒定,落盘续考) */
  const quizOrder = ref<number[]>([])
  /** 已答到第几题(0~QUIZ_PER_DAY) */
  const quizIndex = ref(0)
  /** 当日答对题数 */
  const quizCorrect = ref(0)

  // —— 文会三雅:灯谜 / 对句 / 求签 ——
  // 与「新科试炼」同一范式:日号种子确定性出卷,同日恒卷,跨日重抽,续做不打折。
  /** 灯谜卷所属日 + 题号 + 游标 + 已中 */
  const riddleDay = ref(0)
  const riddleOrder = ref<number[]>([])
  const riddleIndex = ref(0)
  const riddleCorrect = ref(0)
  /** 对句卷所属日 + 题号 + 游标 + 已中 */
  const coupletDay = ref(0)
  const coupletOrder = ref<number[]>([])
  const coupletIndex = ref(0)
  const coupletCorrect = ref(0)
  /** 求签:所属日 + 今日是否已求 */
  const fortuneDay = ref(0)
  const fortuneDrawn = ref(false)

  // —— §15.1 十八日常 ——
  /** 日常进度所属日界(UTC 日号) */
  const questDay = ref(0)
  /** 今日已领的日常 id */
  const questClaimed = ref<string[]>([])
  /** 今日起点:各计数在开日那一刻的基线(本日进度 = counters − 基线) */
  const questBaseline = ref<Record<string, number>>({})
  /** 上次膜拜的 UTC 日(0 = 未膜拜) */
  const memorialDay = ref(0)
  /** 门派任务本期周期键(周二/周六刷新;0 = 未刷) */
  const sectQuestDay = ref(0)
  /** 「看广告得灵石」的日界(0 = 从未领过) */
  const adDay = ref(0)
  /** 当日已领次数(跨日归零) */
  const adToday = ref(0)
  /** 已记过「登录」的日界(0 = 未记):q_daily「登录即达」的产出源(去重) */
  const loginDay = ref(0)
  /** 「今日圆满」上次领取的 UTC 日(0 = 未领) */
  const perfectDay = ref(0)

  /** 时钟影子:ensure 时刷新,让各 computed 在跨日推进后重算 */
  const nowDay = ref(dayNumberOf(Date.now()))

  /** 当前境界阶:与坊市同一口径(major+1,封顶 12) */
  const tier = computed(() => Math.min(12, usePlayer().major + 1))

  // ---------- 跨日推进 ----------

  /**
   * 启动 / 进面板时调用:对照 UTC 日界,必要时重开当日卷子。
   * 纯判定来自 core/daily.rolloverDaily,这里只管按结论重置自己。
   * 签到侧不重置任何字段(可领与否由 lastClaimDay 对日照账派生)。
   */
  function ensure(now: number = Date.now()) {
    const r = rolloverDaily({ signinDay: lastClaimDay.value, quizDay: quizDay.value }, now)
    nowDay.value = r.day
    if (r.quizNewDay) openPaper(r.day)
    // 文会三雅:跨日各重开一卷 / 重开一签(与 quiz 同一写法,不另造第二套每日)
    if (riddleDay.value !== r.day) openRiddlePaper(r.day)
    if (coupletDay.value !== r.day) openCoupletPaper(r.day)
    if (fortuneDay.value !== r.day) {
      fortuneDay.value = r.day
      fortuneDrawn.value = false
    }
    // 十八日常:跨日即重开一日 —— 清今日领取、把计数基线拨到当下(本日进度从 0 起算)
    if (questDay.value !== r.day) {
      questDay.value = r.day
      questClaimed.value = []
      questBaseline.value = { ...useGame().counters }
    }
    // 「登录即达」(q_daily):每 UTC 日首次 ensure 记一次。必须排在基线快照之后 ——
    // 跨日那一刻基线不含本次登录,于是本日进度即刻为 1;若排在之前就被基线吞掉了。
    if (loginDay.value !== r.day) {
      loginDay.value = r.day
      useGame().track('dailyLogin')
    }
    // 看广告的次数同样按日重开
    if (adDay.value !== r.day) {
      adDay.value = r.day
      adToday.value = 0
    }
    return r
  }

  function openPaper(day: number) {
    quizDay.value = day
    quizOrder.value = dailyQuizOrder(day)
    quizIndex.value = 0
    quizCorrect.value = 0
  }

  /** 灯谜卷:日号定题,同名日恒卷(盐值与对句错开,免两卷抽同一批题号) */
  const RIDDLE_SALT = 0x71d3
  const COUPLET_SALT = 0x3c9b

  function openRiddlePaper(day: number) {
    riddleDay.value = day
    riddleOrder.value = dailyPaperOrder(RIDDLES.length, day, RIDDLE_SALT)
    riddleIndex.value = 0
    riddleCorrect.value = 0
  }

  function openCoupletPaper(day: number) {
    coupletDay.value = day
    coupletOrder.value = dailyPaperOrder(COUPLETS.length, day, COUPLET_SALT)
    coupletIndex.value = 0
    coupletCorrect.value = 0
  }

  // ---------- 签到 ----------

  /** 今日是否可签 */
  const signinCanClaim = computed(() => lastClaimDay.value !== nowDay.value)
  /** 下一格位(0~6) */
  const signinSlot = computed(() => signinSlotOf(signinIndex.value))

  /** 七格渲染行:本轮起点 = 累计数向下取整到七日环 */
  const signinCells = computed(() => {
    const cycleStart = signinIndex.value - (signinIndex.value % SIGNIN_CYCLE)
    return SIGNIN_REWARDS.map((def, j) => {
      const cumulative = cycleStart + j
      return {
        slot: j,
        def,
        claimed: cumulative < signinIndex.value,
        isNext: cumulative === signinIndex.value
      }
    })
  })

  /**
   * 签到领奖。同一 UTC 日重复调用一分不发(幂等)。
   * 灵石走 resources.addStone(成就账本也认这笔),法器走 inventory.acquire 既有通道。
   */
  function claimSignin(now: number = Date.now()): { ok: boolean; reason: string; reward?: ResolvedSigninReward } {
    const day = dayNumberOf(now)
    nowDay.value = day
    if (lastClaimDay.value === day) return { ok: false, reason: '今日已签过,明日请早' }

    const reward = resolveSigninReward(signinIndex.value, tier.value, day * 7919 + signinIndex.value * 131)
    const res = useResources()
    if (reward.stone.m !== 0) res.addStone(reward.stone)
    if (reward.herb > 0) res.addHerb(reward.herb)
    if (reward.ore > 0) res.addOre(reward.ore)
    if (reward.wudao > 0) res.addWudao(reward.wudao)
    if (reward.equip) useInventory().acquire(reward.equip)

    lastClaimDay.value = day
    signinIndex.value += 1
    return { ok: true, reason: '', reward }
  }

  // ---------- 新科试炼 ----------

  /** 当日卷子(题号 + 每日乱序选项;quizDay 不变则整卷恒定) */
  const quizPaper = computed<QuizPaperItem[]>(() =>
    quizOrder.value.map((qi, pos) => quizItem(quizDay.value, qi, pos))
  )
  const quizFinished = computed(() => quizOrder.value.length > 0 && quizIndex.value >= quizOrder.value.length)
  const quizCurrent = computed<QuizPaperItem | null>(() =>
    quizFinished.value ? null : quizPaper.value[quizIndex.value] ?? null
  )

  /**
   * 作答一题:入参只收**展示位**,先映射成该题选项的 key 再与正解 key 比对 ——
   * 选项位置每日乱序,判据是 key(题-项身份),不是第几个。
   * 答完末问当场结算一次(整卷唯一一次发奖),重复作答不再发。
   */
  function answerQuiz(position: number, now: number = Date.now()): {
    ok: boolean
    reason: string
    correct?: boolean
    answerKey?: string
    finished?: boolean
    rewarded?: QuizReward | null
  } {
    const day = dayNumberOf(now)
    if (quizDay.value !== day) return { ok: false, reason: '旧卷已过日', rewarded: null }
    if (quizFinished.value) return { ok: false, reason: '今日已交卷', rewarded: null }
    const item = quizPaper.value[quizIndex.value]
    if (!item) return { ok: false, reason: '无题可答', rewarded: null }
    const pos = Math.floor(position)
    if (pos < 0 || pos >= item.options.length) return { ok: false, reason: '无此选项', rewarded: null }

    const chosenKey = item.options[pos].key
    const correct = chosenKey === item.answer
    if (correct) quizCorrect.value += 1
    quizIndex.value += 1

    const finished = quizIndex.value >= quizOrder.value.length
    let rewarded: QuizReward | null = null
    if (finished) {
      // 结算唯一出口:能走到这里必是末问首次答完(上一道闸已挡住重复作答),
      // 因此天然只发一次,无需另记「已领奖」标记。
      const r = quizReward(quizCorrect.value, quizOrder.value.length, tier.value)
      const res = useResources()
      res.addStone(r.stone)
      res.addWudao(r.wudao)
      res.addCurrency('wencaizhi', r.wencai)
      // 「交卷 1 次」(q_quiz)的产出源:同样只在结算这一处记,天然去重。
      useGame().track('quizzes')
      rewarded = r
    }
    return { ok: true, reason: '', correct, answerKey: item.answer, finished, rewarded }
  }

  // ---------- 文会三雅:灯谜 / 对句 / 求签 ----------
  // 三样共用一套日界与结算口径:卷与签皆由日号确定性生成,答完末题当场结算,
  // 重复结算被「已交卷」闸挡住(天然一次),求签被 drawn 闸挡住(每日一次)。
  // 奖赏只走既有三把尺(灵石 stoneByTier / 道韵 / 文采值),**不给属性**。

  /** 灯谜卷(同 quiz:题号 + 逐题乱序;riddleDay 不变则整卷恒定) */
  const riddlePaper = computed<PaperItem[]>(() =>
    riddleOrder.value.map((qi, pos) => paperItem(RIDDLES[qi], riddleDay.value, qi, pos, RIDDLE_SALT))
  )
  const riddleFinished = computed(() => riddleOrder.value.length > 0 && riddleIndex.value >= riddleOrder.value.length)
  const riddleCurrent = computed<PaperItem | null>(() =>
    riddleFinished.value ? null : riddlePaper.value[riddleIndex.value] ?? null
  )

  const coupletPaper = computed<PaperItem[]>(() =>
    coupletOrder.value.map((qi, pos) => paperItem(COUPLETS[qi], coupletDay.value, qi, pos, COUPLET_SALT))
  )
  const coupletFinished = computed(() => coupletOrder.value.length > 0 && coupletIndex.value >= coupletOrder.value.length)
  const coupletCurrent = computed<PaperItem | null>(() =>
    coupletFinished.value ? null : coupletPaper.value[coupletIndex.value] ?? null
  )

  /** 今日之签(按日号定,同日恒签) */
  const fortuneToday = computed<FortuneDef | undefined>(() => fortuneOf(fortuneDay.value, FORTUNES.length))

  /** 卷末结算唯一出口:三把尺入账 */
  function settlePaper(correct: number, total: number): PaperReward {
    const r = paperReward(correct, total, tier.value)
    const res = useResources()
    res.addStone(r.stone)
    res.addWudao(r.wudao)
    res.addCurrency('wencaizhi', r.wencai)
    return r
  }

  /**
   * 灯谜作答:入参只收展示位,映射成 key 再与正解 key 比对(与新科试炼同律)。
   * 末问答完当场结算一次;重复作答被「今日已交卷」挡住。
   */
  function answerRiddle(position: number, now: number = Date.now()): PaperAnswerResult {
    const day = dayNumberOf(now)
    if (riddleDay.value !== day) return { ok: false, reason: '旧卷已过日' }
    if (riddleFinished.value) return { ok: false, reason: '今日已交卷' }
    const item = riddlePaper.value[riddleIndex.value]
    if (!item) return { ok: false, reason: '无题可答' }
    const pos = Math.floor(position)
    if (pos < 0 || pos >= item.options.length) return { ok: false, reason: '无此选项' }
    const correct = isPaperCorrect(item, item.options[pos].key)
    if (correct) riddleCorrect.value += 1
    riddleIndex.value += 1
    const finished = riddleIndex.value >= riddleOrder.value.length
    const rewarded = finished ? settlePaper(riddleCorrect.value, riddleOrder.value.length) : null
    return { ok: true, reason: '', correct, answerKey: item.answer, finished, rewarded }
  }

  /** 对句作答(与灯谜同律,另起一份卷以免互相顶掉进度) */
  function answerCouplet(position: number, now: number = Date.now()): PaperAnswerResult {
    const day = dayNumberOf(now)
    if (coupletDay.value !== day) return { ok: false, reason: '旧卷已过日' }
    if (coupletFinished.value) return { ok: false, reason: '今日已交卷' }
    const item = coupletPaper.value[coupletIndex.value]
    if (!item) return { ok: false, reason: '无题可答' }
    const pos = Math.floor(position)
    if (pos < 0 || pos >= item.options.length) return { ok: false, reason: '无此选项' }
    const correct = isPaperCorrect(item, item.options[pos].key)
    if (correct) coupletCorrect.value += 1
    coupletIndex.value += 1
    const finished = coupletIndex.value >= coupletOrder.value.length
    const rewarded = finished ? settlePaper(coupletCorrect.value, coupletOrder.value.length) : null
    return { ok: true, reason: '', correct, answerKey: item.answer, finished, rewarded }
  }

  /**
   * 求签:一日一签。签由日号定(所见即所得,不抽两遍)。
   * 只给小额道韵与阅历 —— 签不掌命,不改任何属性,不给任何实物。
   */
  function drawFortune(now: number = Date.now()): {
    ok: boolean
    reason: string
    fortune?: FortuneDef
    wudao?: number
    yueli?: number
  } {
    const day = dayNumberOf(now)
    if (fortuneDay.value !== day) {
      fortuneDay.value = day
      fortuneDrawn.value = false
    }
    if (fortuneDrawn.value) return { ok: false, reason: '今日已求过签,明朝再来' }
    const f = fortuneOf(day, FORTUNES.length)
    if (!f) return { ok: false, reason: '签筒空空,改日再来' }
    const wudao = fortuneReward(f.level)
    const yueli = 3
    const res = useResources()
    res.addWudao(wudao)
    res.addCurrency('yueli', yueli)
    fortuneDrawn.value = true
    return { ok: true, reason: '', fortune: f, wudao, yueli }
  }

  // ---------- §15.1 十八日常 / §15.2 膜拜 ----------

  /** 某计数今日走过的量(基线在开日时全量快照;截到 target 封顶) */
  function questProgressOf(q: DailyQuestDef): number {
    const base = questBaseline.value[q.counter] ?? 0
    const cur = useGame().counters[q.counter] ?? 0
    return Math.max(0, Math.min(q.target, cur - base))
  }

  /** 十八日常渲染行(进度/达成/已领) */
  const questRows = computed(() => {
    void nowDay.value
    return DAILY_QUESTS.map((q) => {
      const progress = questProgressOf(q)
      return {
        def: q,
        progress,
        target: q.target,
        done: progress >= q.target,
        claimed: questClaimed.value.includes(q.id),
        /** 对应系统本作未开放:界面标「未开放」并置灰,不参与可领计数 */
        legacy: !!q.legacy
      }
    })
  })

  /** 今日可领数(供页签红点;未开放项不计) */
  const questClaimable = computed(() => questRows.value.filter((r) => r.done && !r.claimed && !r.legacy).length)

  /**
   * 领一项日常:达成且未领才发。
   * 基础灵石随阶(§15.4 各行皆以「灵石」起头);附加奖励按表的 `bonus` 逐项入账,
   * 未登记的项只发基础灵石(该行的其余奖励由对应玩法自行发放,避免重复计)。
   */
  function claimQuest(id: string, now: number = Date.now()): {
    ok: boolean
    reason: string
    stone?: number
    bonus?: Record<string, number>
  } {
    ensure(now)
    const def = dailyQuestById(id)
    if (!def) return { ok: false, reason: '无此任务' }
    if (def.legacy) return { ok: false, reason: '本作尚未开放该系统' }
    if (questClaimed.value.includes(id)) return { ok: false, reason: '今日已领' }
    if (questProgressOf(def) < def.target) return { ok: false, reason: '尚未达成' }
    const res = useResources()
    const s = stoneByTier(tier.value, QUEST_CLAIM_STONE_N)
    res.addStone(s)
    const bonus: Record<string, number> = {}
    for (const [cid, amount] of Object.entries(def.bonus ?? {})) {
      if (!(amount > 0)) continue
      res.addCurrency(cid, amount)
      bonus[cid] = amount
    }
    questClaimed.value = [...questClaimed.value, id]
    return { ok: true, reason: '', stone: Math.round(gnValue(s)), bonus }
  }

  /** 膜拜等级:大境界×10 + 小境界 + 1(§15.2 的 134/135 级口径在此游戏规模下的映射) */
  function memorialLevel(): number {
    const p = usePlayer()
    return p.major * 10 + p.sub + 1
  }

  /**
   * 膜拜:每日一次。≤134 级给当前升级所需经验的 20%;≥135 级不再给经验(仅法宝/装备)。
   * 经验口径走 data/questDaily.memorialExpReward 纯函数,不在此写第二套折算。
   */
  function memorialize(now: number = Date.now()): { ok: boolean; reason: string; exp: GNum; givesExp: boolean } {
    const day = dayNumberOf(now)
    if (memorialDay.value === day) return { ok: false, reason: '今日已膜拜,明日请早', exp: { m: 0, e: 0 }, givesExp: false }
    memorialDay.value = day
    const p = usePlayer()
    const g = useGame()
    g.track('memorials')
    const exp = memorialExpReward(memorialLevel(), p.expReq)
    const givesExp = exp.m !== 0
    if (givesExp) {
      p.gainExp(exp)
      g.track('memorialExpClaims')
    }
    return { ok: true, reason: '', exp, givesExp }
  }

  // ---------- 看广告得灵石(IAA) ----------

  /** 今日还剩几次可领(跨日即回满;不依赖 ensure 跑过,自己也能算对) */
  const adRemaining = computed(() => {
    void nowDay.value
    const day = dayNumberOf(Date.now())
    const limit = cfg('adDailyLimit')
    return adDay.value === day ? Math.max(0, limit - adToday.value) : limit
  })

  /**
   * 记一次「看广告得灵石」。**只记账,不播广告** ——
   * 播放要走 core/ads 那条异步出口,store 保持同步才测得住、离线也好复用。
   * 调用方务必在**播之前**先看 adRemaining:次数已满还去播,是让玩家白看一条。
   *
   * 后台可调数值 `adDailyLimit` / `adStoneN` 的**唯一接入点**。
   */
  function claimAdStone(now: number = Date.now()): { ok: boolean; reason: string; stone: GNum } {
    ensure(now)
    const day = dayNumberOf(now)
    const limit = cfg('adDailyLimit')
    if (adDay.value !== day) {
      adDay.value = day
      adToday.value = 0
    }
    if (adToday.value >= limit) {
      return { ok: false, reason: `今日已领满 ${limit} 次 —— 明日再来`, stone: { m: 0, e: 0 } }
    }
    const s = stoneByTier(tier.value, cfg('adStoneN'))
    useResources().addStone(s)
    adToday.value += 1
    return { ok: true, reason: '', stone: s }
  }

  /**
   * 今日圆满:今日待办全清后领一次。
   * 是否全清的唯一判定在 core/today.todayAllClear,此处只收结论并管发奖与日界幂等。
   */
  function claimPerfectDay(clear: boolean, now: number = Date.now()): { ok: boolean; reason: string; stone?: GNum } {
    const day = dayNumberOf(now)
    nowDay.value = day
    if (!clear) return { ok: false, reason: '尚有待办未了' }
    if (perfectDay.value === day) return { ok: false, reason: '今日已领' }
    const s = stoneByTier(tier.value, PERFECT_STONE_N)
    const res = useResources()
    res.addStone(s)
    res.addWudao(2)
    perfectDay.value = day
    return { ok: true, reason: '', stone: s }
  }

  /** 门派任务今日是否刷新(周二/周六,北京日;§15.3) */
  function sectQuestRefreshesToday(now: number = Date.now()): boolean {
    return sectQuestRefreshesOn(beijingWeekday(now))
  }

  // ---------- 红点 / 坏档自愈 ----------

  /** 洞府页签红点:签到未领,或今日卷子尚未交(含一题未答);文会三雅同参 */
  const hasPending = computed(() => {
    void nowDay.value
    const day = dayNumberOf(Date.now())
    const signinPending = lastClaimDay.value !== day
    const quizPending = !(quizDay.value === day && quizOrder.value.length > 0 && quizIndex.value >= quizOrder.value.length)
    const riddlePending = !(riddleDay.value === day && riddleOrder.value.length > 0 && riddleIndex.value >= riddleOrder.value.length)
    const coupletPending = !(coupletDay.value === day && coupletOrder.value.length > 0 && coupletIndex.value >= coupletOrder.value.length)
    const fortunePending = fortuneDay.value !== day || !fortuneDrawn.value
    return signinPending || quizPending || riddlePending || coupletPending || fortunePending
  })

  function sanitize() {
    const int0 = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0)
    lastClaimDay.value = int0(lastClaimDay.value)
    signinIndex.value = int0(signinIndex.value)
    quizDay.value = int0(quizDay.value)

    // 题号数组:只留题库范围内的非负整数,去重并裁剪到当卷题量(坏档自愈)
    if (!Array.isArray(quizOrder.value)) quizOrder.value = []
    const seen = new Set<number>()
    const order: number[] = []
    for (const raw of quizOrder.value) {
      const n = typeof raw === 'number' && Number.isFinite(raw) ? Math.floor(raw) : -1
      if (n >= 0 && n < QUIZ.length && !seen.has(n)) {
        seen.add(n)
        order.push(n)
      }
      if (order.length >= QUIZ_PER_DAY) break
    }
    quizOrder.value = order

    quizIndex.value = Math.min(int0(quizIndex.value), quizOrder.value.length)
    // 答对数不可能多于已答数,也不可能多于题量
    quizCorrect.value = Math.min(int0(quizCorrect.value), quizIndex.value)

    // 文会三雅:灯谜 / 对句两份卷与 quiz 同法自愈;求签字段夹回并归零
    const washPaper = (orderRef: typeof riddleOrder, indexRef: typeof riddleIndex, correctRef: typeof riddleCorrect, poolLen: number) => {
      if (!Array.isArray(orderRef.value)) orderRef.value = []
      const s = new Set<number>()
      const arr: number[] = []
      for (const raw of orderRef.value) {
        const n = typeof raw === 'number' && Number.isFinite(raw) ? Math.floor(raw) : -1
        if (n >= 0 && n < poolLen && !s.has(n)) { s.add(n); arr.push(n) }
        if (arr.length >= PAPER_PER_DAY) break
      }
      orderRef.value = arr
      indexRef.value = Math.min(int0(indexRef.value), arr.length)
      correctRef.value = Math.min(int0(correctRef.value), indexRef.value)
    }
    riddleDay.value = int0(riddleDay.value)
    coupletDay.value = int0(coupletDay.value)
    washPaper(riddleOrder, riddleIndex, riddleCorrect, RIDDLES.length)
    washPaper(coupletOrder, coupletIndex, coupletCorrect, COUPLETS.length)
    fortuneDay.value = int0(fortuneDay.value)
    fortuneDrawn.value = fortuneDrawn.value === true

    // 十八日常:日界/领取/基线逐字段夹回;已领只认表内 id
    questDay.value = int0(questDay.value)
    if (!Array.isArray(questClaimed.value)) questClaimed.value = []
    questClaimed.value = [...new Set(questClaimed.value.filter((id) => typeof id === 'string' && !!dailyQuestById(id)))]
    if (!questBaseline.value || typeof questBaseline.value !== 'object') questBaseline.value = {}
    questBaseline.value = Object.fromEntries(Object.entries(questBaseline.value).map(([k, v]) => [k, int0(v)]))
    memorialDay.value = int0(memorialDay.value)
    sectQuestDay.value = int0(sectQuestDay.value)
    adDay.value = int0(adDay.value)
    loginDay.value = int0(loginDay.value)
    // 次数不可能超过日上限(旧档或改坏的值一律夹回)
    adToday.value = Math.min(AD_DAILY_LIMIT, int0(adToday.value))
    perfectDay.value = int0(perfectDay.value)
  }

  return {
    lastClaimDay, signinIndex, quizDay, quizOrder, quizIndex, quizCorrect,
    tier, ensure,
    signinCanClaim, signinSlot, signinCells, claimSignin,
    quizPaper, quizFinished, quizCurrent, answerQuiz,
    riddleDay, riddleOrder, riddleIndex, riddleCorrect,
    riddlePaper, riddleFinished, riddleCurrent, answerRiddle,
    coupletDay, coupletOrder, coupletIndex, coupletCorrect,
    coupletPaper, coupletFinished, coupletCurrent, answerCouplet,
    fortuneDay, fortuneDrawn, fortuneToday, drawFortune,
    questDay, questClaimed, questBaseline, memorialDay, sectQuestDay,
    questRows, questClaimable, questProgressOf, claimQuest, memorialize, sectQuestRefreshesToday,
    adDay, adToday, adRemaining, claimAdStone, loginDay,
    perfectDay, claimPerfectDay,
    hasPending, sanitize
  }
}, {
  persist: {
    ...persistConfig('daily'),
    // 读档即洗:题号越界 / 字段被改坏不炸面板(与 ui 分片同一挂钩点)
    afterHydrate: () => { useDaily().sanitize() }
  }
})
