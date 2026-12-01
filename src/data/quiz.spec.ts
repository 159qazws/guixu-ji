import { describe, expect, it } from 'vitest'
import {
  QUIZ, QUIZ_PER_DAY, dailyQuiz, dailyQuizOrder, quizItem, quizReward, isCorrectAnswer
} from './quiz'
import { stoneByTier } from '@/core/formulas'
import { gnValue } from '@/utils/gnum'

/**
 * 新科试炼题库与出卷纪律:
 * 题库基于真实世界观、同日同卷、题号与选项位置双重乱序、判定按选项 key 不按位置。
 */
describe('题库本体', () => {
  it('题量不少于 30,四选齐整、id 不重、题面非空', () => {
    expect(QUIZ.length).toBeGreaterThanOrEqual(30)
    const ids = new Set<string>()
    for (const q of QUIZ) {
      expect(q.q.length).toBeGreaterThan(2)
      expect(q.options).toHaveLength(4)
      expect(new Set(q.options).size).toBe(4) // 四个选项不得互相雷同
      expect(ids.has(q.id)).toBe(false)
      ids.add(q.id)
    }
  })

  it('正解文案确实存在于乱序后的选项中,且判据是 key 与 answer 相等', () => {
    const paper = dailyQuiz(12345)
    for (const item of paper) {
      const raw = QUIZ.find((q) => q.id === item.id)!
      const correctOpt = item.options.find((o) => o.key === item.answer)
      expect(correctOpt).toBeDefined()
      // 正解对应的文案 = 原始题库的 options[0]
      expect(correctOpt!.text).toBe(raw.options[0])
      expect(isCorrectAnswer(item, item.answer)).toBe(true)
      expect(isCorrectAnswer(item, item.options.find((o) => o.key !== item.answer)!.key)).toBe(false)
    }
  })
})

describe('日种子出卷:确定性与乱序', () => {
  it('每日恰抽 QUIZ_PER_DAY 题,题号互不重复', () => {
    const order = dailyQuizOrder(888)
    expect(order).toHaveLength(QUIZ_PER_DAY)
    expect(new Set(order).size).toBe(QUIZ_PER_DAY)
    order.forEach((i) => expect(i).toBeGreaterThanOrEqual(0))
    order.forEach((i) => expect(i).toBeLessThan(QUIZ.length))
  })

  it('同一 UTC 日刷新不换卷:题号序列与每项选项排布完全一致', () => {
    expect(dailyQuiz(20261001)).toEqual(dailyQuiz(20261001))
    expect(dailyQuizOrder(20261001)).toEqual(dailyQuizOrder(20261001))
  })

  it('跨日换卷:连日抽样,卷子签名足够多样(确定性,无随机 flake)', () => {
    const sig = (day: number) =>
      dailyQuiz(day).map((i) => `${i.id}:${i.options.map((o) => o.key).join('')}=${i.answer}`).join('|')
    const sigs = new Set(Array.from({ length: 24 }, (_, d) => sig(d + 1)))
    expect(sigs.size).toBeGreaterThan(10)
  })

  it('选项位置确被打乱:多日抽样中正解不总落在首位 A(乱序按题、日种子走)', () => {
    let notAtA = 0
    let total = 0
    for (let d = 1; d <= 40; d++) {
      for (const item of dailyQuiz(d)) {
        total++
        if (item.answer !== 'A') notAtA++
      }
    }
    // 若完全没打乱,正解恒为 A,notAtA 恒为 0;打乱后应占大多数
    expect(notAtA / total).toBeGreaterThan(0.5)
  })

  it('同题同日在不同展示位:正解身份(文案)恒定,落在哪个 key 则随种子走', () => {
    // 取第一日卷首题题号,分别放在第 0、1 位成卷
    const qi = dailyQuizOrder(77)[0]
    const a = quizItem(77, qi, 0)
    const b = quizItem(77, qi, 1)
    expect(a.id).toBe(b.id)
    // 不变的是「哪条文案为正解」;展示 key 可以不同 —— 判定永远跟着 key→文案走
    const rightTextA = a.options.find((o) => o.key === a.answer)!.text
    const rightTextB = b.options.find((o) => o.key === b.answer)!.text
    expect(rightTextA).toBe(QUIZ[qi].options[0])
    expect(rightTextB).toBe(QUIZ[qi].options[0])
    expect(rightTextA).toBe(rightTextB)
    // 两份的选项集合仍是同四句
    expect(a.options.map((o) => o.text).sort()).toEqual(b.options.map((o) => o.text).sort())
  })
})

describe('结算:全对与半对', () => {
  it('半对:按答对题数给石与道韵,无全对厚赏', () => {
    const r = quizReward(2, 5, 3)
    expect(r.perfect).toBe(false)
    expect(gnValue(r.stone)).toBeCloseTo(gnValue(stoneByTier(3, 2 * 2)))
    expect(r.wudao).toBe(2)
  })

  it('全对:逐题赏之外另有厚赏', () => {
    const r = quizReward(5, 5, 3)
    expect(r.perfect).toBe(true)
    expect(gnValue(r.stone)).toBeCloseTo(gnValue(stoneByTier(3, 5 * 2 + 8)))
    expect(r.wudao).toBe(5 + 4)
  })

  it('零对无赏;越界答对题数被夹回,不发昧心钱', () => {
    expect(quizReward(0, 5, 1).wudao).toBe(0)
    expect(gnValue(quizReward(0, 5, 1).stone)).toBe(0)
    const r = quizReward(99, 5, 1)
    expect(r.perfect).toBe(true)
  })
})
