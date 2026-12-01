import { describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import { freshStores } from '@/utils/test-setup'
import { flushSaveWrites } from '@/utils/storage'
import { useDaily, type PaperAnswerResult } from './daily'
import { useResources } from './resources'
import { useInventory } from './inventory'
import { useGame } from './game'
import { dayNumberOf, rolloverDaily, DAY_MS, TZ_OFFSET_MS } from '@/core/daily'
import { dailyQuiz, dailyQuizOrder, QUIZ_WENCAI_PER_HIT } from '@/data/quiz'
import { dailyQuestById } from '@/data/questDaily'
import { RIDDLES, COUPLETS } from '@/data/loreGames'
import {
  PAPER_PER_DAY, dailyPaperOrder, paperItem, paperReward, fortuneOf,
  FORTUNE_WUDAO
} from '@/core/loreGames'
import { stoneByTier } from '@/core/formulas'
import { gnValue } from '@/utils/gnum'

/**
 * 每日循环 store:北京跨日(UTC+8)、签到幂等与七日回绕、答题结算与防作弊、持久化自愈。
 */

const DAY = 20000 // 远离 1970 的一个普通北京日编号,避免与「0 = 从未」混淆
const T0 = DAY * DAY_MS - TZ_OFFSET_MS // 第 20000 个北京日的 00:00:00.000(北京时)

/** 按 pattern 答完(或答一段)今日卷子;对错均走「找位置」的合法路径 */
function answer(pattern: boolean[], at: number, daily: ReturnType<typeof useDaily>) {
  for (const want of pattern) {
    const item = daily.quizPaper[daily.quizIndex]
    const right = item.options.findIndex((o) => o.key === item.answer)
    const wrong = item.options.findIndex((o) => o.key !== item.answer)
    daily.answerQuiz(want ? right : wrong, at)
  }
}

/**
 * 答完一份文会卷(灯谜 / 对句通用),返回每题结果。
 * wantCorrect 不传则隔题对错混着答(红点用例够用)。
 */
function answerPaper(
  paper: { options: { key: string }[]; answer: string }[],
  answer: (pos: number) => PaperAnswerResult,
  wantCorrect?: boolean
): PaperAnswerResult[] {
  const out: PaperAnswerResult[] = []
  for (let i = 0; i < paper.length; i++) {
    const item = paper[i]
    const right = item.options.findIndex((o) => o.key === item.answer)
    const wrong = item.options.findIndex((o) => o.key !== item.answer)
    const pick = wantCorrect === undefined ? (i % 2 === 0 ? right : wrong) : wantCorrect ? right : wrong
    out.push(answer(pick))
  }
  return out
}

describe('北京日界(与 challenge.todayNumber 同口径)', () => {
  it('23:59:59 仍属当日,跨过 00:00 即新一日', () => {
    expect(dayNumberOf(T0 - 1)).toBe(DAY - 1)
    expect(dayNumberOf(T0 - 1000)).toBe(DAY - 1)
    expect(dayNumberOf(T0)).toBe(DAY)
  })

  it('rolloverDaily 是纯函数:只读快照、不改入参,两侧分别给结论', () => {
    const state = { signinDay: DAY - 1, quizDay: DAY - 1 }
    const snapshot = { ...state }
    const before = rolloverDaily(state, T0 - 1000)
    expect(before.signinNewDay).toBe(false)
    expect(before.quizNewDay).toBe(false)
    const after = rolloverDaily(state, T0)
    expect(after.day).toBe(DAY)
    expect(after.signinNewDay).toBe(true)
    expect(after.quizNewDay).toBe(true)
    expect(state).toEqual(snapshot)
  })

  it('ensure 跨日重开卷子:旧卷作废,新卷按新日种子确定性抽定', () => {
    freshStores()
    const daily = useDaily()
    daily.ensure(T0 - 1000)
    expect(daily.quizDay).toBe(DAY - 1)
    expect(daily.quizOrder).toEqual(dailyQuizOrder(DAY - 1))
    const r = daily.ensure(T0)
    expect(r.quizNewDay).toBe(true)
    expect(daily.quizDay).toBe(DAY)
    expect(daily.quizOrder).toEqual(dailyQuizOrder(DAY))
    expect(daily.quizIndex).toBe(0)
    expect(daily.quizCorrect).toBe(0)
    // 同一日再 ensure 不重开(同日刷新不换题)
    expect(daily.ensure(T0 + 3600_000).quizNewDay).toBe(false)
    expect(daily.quizOrder).toEqual(dailyQuizOrder(DAY))
  })
})

describe('签到:幂等、七日循环、奖励入账', () => {
  it('同一北京日不可重复签;次日可再签,奖励累计八日走完一循环并回绕', () => {
    freshStores()
    const daily = useDaily()
    const res = useResources()
    const inv = useInventory()
    daily.ensure(T0)

    // 首日:灵石入账(幂等性:连签第二次一分不发)
    const stone0 = gnValue(res.spiritStone)
    const r1 = daily.claimSignin(T0)
    expect(r1.ok).toBe(true)
    expect(r1.reward?.slot).toBe(0)
    const afterFirst = gnValue(res.spiritStone)
    expect(afterFirst).toBeGreaterThan(stone0)
    const again = daily.claimSignin(T0)
    expect(again.ok).toBe(false)
    expect(gnValue(res.spiritStone)).toBeCloseTo(afterFirst)

    // 次日:灵草
    const r2 = daily.claimSignin(T0 + DAY_MS)
    expect(r2.ok).toBe(true)
    expect(r2.reward?.slot).toBe(1)
    expect(res.herb).toBeGreaterThan(0)

    // 一路领到第七日(中间几日把矿石/道韵都领到)
    for (let k = 2; k <= 5; k++) daily.claimSignin(T0 + k * DAY_MS)
    expect(res.ore).toBeGreaterThan(0)
    expect(res.wudao).toBeGreaterThan(0)

    // 第七日大奖:slot 6,法器必走入 inventory.acquire
    const r7 = daily.claimSignin(T0 + 6 * DAY_MS)
    expect(r7.ok).toBe(true)
    expect(r7.reward?.slot).toBe(6)
    expect(r7.reward?.equip).not.toBeNull()
    expect(inv.items.length).toBe(1)

    // 第八日:回到首位,灵石档位与首日同一格(tier 未变,数额一致)
    const r8 = daily.claimSignin(T0 + 7 * DAY_MS)
    expect(r8.ok).toBe(true)
    expect(r8.reward?.slot).toBe(0)
    expect(gnValue(r8.reward!.stone)).toBeCloseTo(gnValue(r1.reward!.stone))
    expect(daily.signinIndex).toBe(8)
  })

  it('第七日装备与灵石都随境界 tier 缩放(高一阶石更多、品质保底更高)', async () => {
    const { resolveSigninReward } = await import('@/data/signin')
    const low = resolveSigninReward(6, 1, 1)
    const high = resolveSigninReward(6, 7, 1)
    expect(gnValue(high.stone)).toBeGreaterThan(gnValue(low.stone))
    expect(high.equip?.qualityRank).toBeGreaterThan(low.equip?.qualityRank ?? 0)
  })
})

describe('新科试炼:结算、防作弊、续考', () => {
  it('五问全对:逐题赏 + 全对厚赏只发一次;交卷后不可再答', () => {
    freshStores()
    const daily = useDaily()
    const res = useResources()
    daily.ensure(T0)

    const stoneBefore = gnValue(res.spiritStone)
    const wudaoBefore = res.wudao
    answer([true, true, true, true, true], T0, daily)

    expect(daily.quizFinished).toBe(true)
    expect(daily.quizCorrect).toBe(5)
    expect(res.wudao - wudaoBefore).toBe(5 + 4)
    expect(gnValue(res.spiritStone) - stoneBefore).toBeCloseTo(gnValue(stoneByTier(1, 5 * 2 + 8)))

    // 幂等:已交卷,再答被拒、资源不动
    const stoneAfter = gnValue(res.spiritStone)
    const extra = daily.answerQuiz(0, T0)
    expect(extra.ok).toBe(false)
    expect(gnValue(res.spiritStone)).toBeCloseTo(stoneAfter)
  })

  it('半对:按答对题数结算,无全对厚赏', () => {
    freshStores()
    const daily = useDaily()
    const res = useResources()
    daily.ensure(T0)
    answer([true, false, false, false, true], T0, daily)
    expect(daily.quizCorrect).toBe(2)
    expect(res.wudao).toBe(2)
    expect(gnValue(res.spiritStone) - 20).toBeCloseTo(gnValue(stoneByTier(1, 4)))
  })

  it('交卷发「文采值」:全对按答对数入账', () => {
    freshStores()
    const daily = useDaily()
    const res = useResources()
    daily.ensure(T0)
    expect(gnValue(res.currencyOf('wencaizhi'))).toBe(0)
    answer([true, true, true, true, true], T0, daily)
    expect(gnValue(res.currencyOf('wencaizhi'))).toBe(5 * QUIZ_WENCAI_PER_HIT)
  })

  it('交卷发「文采值」:部分对按答对数入账', () => {
    freshStores()
    const daily = useDaily()
    const res = useResources()
    daily.ensure(T0)
    answer([true, false, false, false, true], T0, daily)
    expect(gnValue(res.currencyOf('wencaizhi'))).toBe(2 * QUIZ_WENCAI_PER_HIT)
  })

  it('防作弊:判定按选项 key 不按展示位 —— 死答首位 A 在正解不在 A 的日子必错', () => {
    freshStores()
    const daily = useDaily()
    // 找到一份「首题正解不在 A」的确定日卷
    const d = Array.from({ length: 80 }, (_, i) => i + 1).find((x) => dailyQuiz(x)[0].answer !== 'A')!
    expect(d).toBeGreaterThan(0)
    daily.quizDay = d
    daily.quizOrder = dailyQuizOrder(d)
    const r = daily.answerQuiz(0, d * DAY_MS)
    expect(r.ok).toBe(true)
    expect(r.correct).toBe(false)
    expect(daily.quizCorrect).toBe(0)
  })

  it('可中途退出续考:答三题后持久化进度,重建店铺仍是当日第三问之后', async () => {
    freshStores()
    let daily = useDaily()
    daily.ensure(T0)
    answer([true, false, true], T0, daily)
    expect(daily.quizIndex).toBe(3)
    expect(daily.quizCorrect).toBe(2)
    await nextTick() // persist 订阅为 pre flush,微任务后才进节流队列
    flushSaveWrites() // 节流写盘:测试不等 5 秒定时器,主动落盘
    const raw = localStorage.getItem('guixu.daily')!

    freshStores()
    localStorage.setItem('guixu.daily', raw)
    daily = useDaily()
    expect(daily.quizDay).toBe(DAY)
    expect(daily.quizIndex).toBe(3)
    expect(daily.quizCorrect).toBe(2)
    // 卷子本体不变(同日确定性),可接着考完
    expect(daily.quizPaper).toHaveLength(5)
    answer([true, true], T0, daily)
    expect(daily.quizFinished).toBe(true)
    expect(daily.quizCorrect).toBe(4)
  })
})

describe('持久化:坏档自愈与老档兼容', () => {
  it('题号越界 / 重复 / 超长 / 字段坏掉,hydrate 后一律自愈不炸', () => {
    freshStores()
    localStorage.setItem('guixu.daily', JSON.stringify({
      lastClaimDay: 'oops',
      signinIndex: -9,
      quizDay: 5,
      quizOrder: ['x', 3, 3, 99999, 0, 1, 2, 4],
      quizIndex: 8,
      quizCorrect: 9
    }))
    const daily = useDaily()
    expect(daily.lastClaimDay).toBe(0)
    expect(daily.signinIndex).toBe(0)
    expect(daily.quizDay).toBe(5)
    // 合法题号去重保序、裁到当卷 5 题:[3,0,1,2,4]
    expect(daily.quizOrder).toEqual([3, 0, 1, 2, 4])
    expect(daily.quizIndex).toBe(5)
    expect(daily.quizCorrect).toBe(5)
  })

  it('quizOrder 被改成非数组也不炸,夹成空卷', () => {
    freshStores()
    localStorage.setItem('guixu.daily', JSON.stringify({ quizDay: 9, quizOrder: { junk: 1 }, quizIndex: 2, quizCorrect: 1 }))
    const daily = useDaily()
    expect(daily.quizOrder).toEqual([])
    expect(daily.quizIndex).toBe(0)
    expect(daily.quizCorrect).toBe(0)
    // 自愈后 ensure 可正常开新卷
    daily.ensure(T0)
    expect(daily.quizOrder).toHaveLength(5)
  })

  it('老档完全没有本分片:建店即用,签到答题都不炸', () => {
    freshStores()
    const daily = useDaily()
    const res = useResources()
    daily.ensure(T0)
    expect(daily.signinIndex).toBe(0)
    expect(daily.claimSignin(T0).ok).toBe(true)
    expect(daily.quizOrder).toHaveLength(5)
    answer([true, true, true, true, true], T0, daily)
    expect(daily.quizFinished).toBe(true)
    expect(res.wudao).toBe(5 + 4)
  })

  it('红点:签到与卷子两清才熄(走真实时钟的当日闭环)', () => {
    freshStores()
    const daily = useDaily()
    daily.ensure()
    expect(daily.hasPending).toBe(true)
    daily.claimSignin()
    expect(daily.hasPending).toBe(true) // 卷未交
    answer([true, true, true, true, true], Date.now(), daily)
    // 新科试炼虽清,文会三雅仍挂着红点
    expect(daily.hasPending).toBe(true)
    answerPaper(daily.riddlePaper, (p) => daily.answerRiddle(p))
    answerPaper(daily.coupletPaper, (p) => daily.answerCouplet(p))
    expect(daily.hasPending).toBe(true) // 签未求
    daily.drawFortune()
    expect(daily.hasPending).toBe(false)
  })
})

describe('文会三雅:灯谜 / 对句 / 求签', () => {
  it('ensure 跨日各开一卷一签:旧卷作废、新卷按新日种子定,同日恒定', () => {
    freshStores()
    const daily = useDaily()
    daily.ensure(T0 - 1000)
    expect(daily.riddleDay).toBe(DAY - 1)
    expect(daily.coupletDay).toBe(DAY - 1)
    expect(daily.fortuneDay).toBe(DAY - 1)
    expect(daily.riddleOrder).toEqual(dailyPaperOrder(RIDDLES.length, DAY - 1, 0x71d3))
    expect(daily.coupletOrder).toEqual(dailyPaperOrder(COUPLETS.length, DAY - 1, 0x3c9b))
    daily.ensure(T0)
    expect(daily.riddleDay).toBe(DAY)
    expect(daily.coupletDay).toBe(DAY)
    expect(daily.fortuneDay).toBe(DAY)
    expect(daily.riddleOrder).toHaveLength(PAPER_PER_DAY)
    expect(daily.coupletOrder).toHaveLength(PAPER_PER_DAY)
    // 同日再 ensure 不重抽
    const r = daily.riddleOrder
    daily.ensure(T0 + 3600_000)
    expect(daily.riddleOrder).toEqual(r)
  })

  it('两份卷抽的题号互不重合(盐值不同,免两卷同批)', () => {
    // 遍历百来日,两份三题卷不应每题都同号
    let bothSame = 0
    for (let d = 1; d <= 120; d++) {
      const a = dailyPaperOrder(RIDDLES.length, d, 0x71d3)
      const b = dailyPaperOrder(COUPLETS.length, d, 0x3c9b)
      if (a.every((v, i) => v === b[i])) bothSame++
    }
    expect(bothSame).toBe(0)
  })

  it('灯谜:全中给满额奖赏(灵石×阶 + 道韵 + 文采),末问只结算一次', () => {
    freshStores()
    const daily = useDaily()
    const res = useResources()
    daily.ensure(T0)
    const before = gnValue(res.currencyOf('wencaizhi'))
    const hits = daily.riddleOrder.length
    const rewards = answerPaper(daily.riddlePaper, (p) => daily.answerRiddle(p, T0), true)
    expect(daily.riddleFinished).toBe(true)
    expect(daily.riddleCorrect).toBe(hits)
    // 结算只发一次(末问返回 rewarded,非末问为 null)
    expect(rewards.filter((r) => r.rewarded).length).toBe(1)
    expect(rewards[rewards.length - 1].rewarded?.perfect).toBe(true)
    const exp = paperReward(hits, hits, daily.tier)
    expect(gnValue(res.currencyOf('wencaizhi')) - before).toBe(exp.wencai)
    // 已经交卷后再作答被挡
    const again = daily.answerRiddle(0, T0)
    expect(again.ok).toBe(false)
  })

  it('对句:答错不给文采值,结算仍在末句', () => {
    freshStores()
    const daily = useDaily()
    const res = useResources()
    daily.ensure(T0)
    answerPaper(daily.coupletPaper, (p) => daily.answerCouplet(p, T0), false)
    expect(daily.coupletFinished).toBe(true)
    expect(daily.coupletCorrect).toBe(0)
    expect(gnValue(res.currencyOf('wencaizhi'))).toBe(0)
    expect(daily.answerCouplet(0, T0).ok).toBe(false)
  })

  it('防作弊:判定按选项 key 不按展示位 —— 死答首位在正解不在 A 的日子必错', () => {
    freshStores()
    const daily = useDaily()
    // 找一份「首谜正解不在 A」的确定日卷
    const d = Array.from({ length: 80 }, (_, i) => i + 1)
      .find((x) => paperItem(RIDDLES[dailyPaperOrder(RIDDLES.length, x, 0x71d3)[0]], x, dailyPaperOrder(RIDDLES.length, x, 0x71d3)[0], 0, 0x71d3).answer !== 'A')!
    expect(d).toBeGreaterThan(0)
    daily.ensure(d * DAY_MS)
    daily.riddleDay = d
    daily.riddleOrder = dailyPaperOrder(RIDDLES.length, d, 0x71d3)
    daily.riddleIndex = 0
    const r = daily.answerRiddle(0, d * DAY_MS)
    expect(r.ok).toBe(true)
    expect(r.correct).toBe(false)
    expect(daily.riddleCorrect).toBe(0)
  })

  it('求签:一日一签,重复求被挡;只给道韵与阅历,不给属性', () => {
    freshStores()
    const daily = useDaily()
    const res = useResources()
    daily.ensure(T0)
    const f = fortuneOf(DAY, 16)
    const beforeWudao = res.wudao
    const beforeYueli = gnValue(res.currencyOf('yueli'))
    const r = daily.drawFortune(T0)
    expect(r.ok).toBe(true)
    expect(r.fortune?.id).toBe(f?.id)
    expect(res.wudao - beforeWudao).toBe(FORTUNE_WUDAO[f!.level])
    expect(gnValue(res.currencyOf('yueli')) - beforeYueli).toBe(3)
    expect(daily.fortuneDrawn).toBe(true)
    expect(daily.drawFortune(T0).ok).toBe(false)
    // 次日又能求(ensure 跨日重置)
    daily.ensure(T0 + DAY_MS)
    expect(daily.fortuneDrawn).toBe(false)
    expect(daily.drawFortune(T0 + DAY_MS).ok).toBe(true)
  })

  it('文会进度可中途退出续做:答一谜后重建店铺仍是当日第二谜', async () => {
    freshStores()
    let daily = useDaily()
    daily.ensure(T0)
    const item0 = daily.riddlePaper[0]
    daily.answerRiddle(item0.options.findIndex((o) => o.key === item0.answer), T0)
    expect(daily.riddleIndex).toBe(1)
    await nextTick()
    flushSaveWrites()
    const raw = localStorage.getItem('guixu.daily')!

    freshStores()
    localStorage.setItem('guixu.daily', raw)
    daily = useDaily()
    expect(daily.riddleDay).toBe(DAY)
    expect(daily.riddleIndex).toBe(1)
    expect(daily.riddlePaper).toHaveLength(PAPER_PER_DAY)
  })

  it('坏档自愈:题号越界 / 非数组 / 求签字段坏掉,hydrate 后不炸', () => {
    freshStores()
    localStorage.setItem('guixu.daily', JSON.stringify({
      riddleDay: 7,
      riddleOrder: ['x', 2, 2, 99999, 0, 5],
      riddleIndex: 8,
      riddleCorrect: 9,
      coupletOrder: { junk: 1 },
      coupletIndex: 3,
      coupletCorrect: 4,
      fortuneDay: 'oops',
      fortuneDrawn: 'yes'
    }))
    const daily = useDaily()
    expect(daily.riddleDay).toBe(7)
    // 合法题号去重保序、裁到 3 题:[2,0,5]
    expect(daily.riddleOrder).toEqual([2, 0, 5])
    expect(daily.riddleIndex).toBe(3)
    expect(daily.riddleCorrect).toBe(3)
    expect(daily.coupletOrder).toEqual([])
    expect(daily.coupletIndex).toBe(0)
    expect(daily.coupletCorrect).toBe(0)
    expect(daily.fortuneDay).toBe(0)
    expect(daily.fortuneDrawn).toBe(false)
  })
})

describe('日常计数接线(§15.1 断链修复)', () => {
  it('ensure 每 UTC 日记一次「登录」:q_daily 当日即达(基线先快照,进度=1)', () => {
    freshStores()
    const daily = useDaily()
    const game = useGame()
    daily.ensure(T0)
    expect(game.counters.dailyLogin).toBe(1)
    expect(daily.questProgressOf(dailyQuestById('q_daily')!)).toBe(1)
    const r = daily.claimQuest('q_daily', T0)
    expect(r.ok).toBe(true)
    // §15.4「每日/成就」行:钻石随领发放
    expect(r.bonus?.zuanshi).toBe(1)
    expect(gnValue(useResources().currencyOf('zuanshi'))).toBeGreaterThan(0)
    // 同日再 ensure 不重复记
    daily.ensure(T0 + 3600_000)
    expect(game.counters.dailyLogin).toBe(1)
  })

  it('交卷记一次「新科试炼」:q_quiz 进度到 1', () => {
    freshStores()
    const daily = useDaily()
    const game = useGame()
    daily.ensure(T0)
    answer([true, true, true, true, true], T0, daily)
    expect(game.counters.quizzes).toBe(1)
    expect(daily.questProgressOf(dailyQuestById('q_quiz')!)).toBe(1)
  })

  it('组队副本已开放:未通关时不可领,通关计数写入后转为可领', () => {
    freshStores()
    const daily = useDaily()
    const game = useGame()
    daily.ensure(T0)
    // 不再是 legacy:界面上不该再出现「未开放」,领取也不该被一刀切拒绝
    expect(daily.questRows.find((r) => r.def.id === 'q_teamup')!.legacy).toBe(false)
    expect(daily.claimQuest('q_teamup', T0).ok).toBe(false)
    // 组队副本通关时由 core/teamDungeon 写这笔计数
    game.track('teamups')
    expect(daily.questProgressOf(dailyQuestById('q_teamup')!)).toBe(1)
    expect(daily.claimQuest('q_teamup', T0).ok).toBe(true)
  })
})
