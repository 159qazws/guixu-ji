import { describe, expect, it } from 'vitest'
import {
  ENDINGS, ENDING_STONE_RICH, ENDING_REBIRTH_SAMSARA, ENDING_BOSS_SLAYER, ENDING_OUTING_COMPANION,
  deriveEnding, allChainsDoneOf, endingDef, sanitizeLifeSummaries, achievementNamesOf,
  type LifeSummary
} from './endings'
import { CHAINS } from './chains'
import { ACHIEVEMENTS } from './achievements'

const base = {
  stonesEarned: 0, reincarnations: 0, bossKills: 0, chainsDone: 0,
  allChainsDone: false, pureRoot: false, outings: 0
}

describe('结局表', () => {
  it('结局 4~6 个,id 与印字唯一,收束句非空', () => {
    expect(ENDINGS.length).toBeGreaterThanOrEqual(4)
    expect(ENDINGS.length).toBeLessThanOrEqual(6)
    const ids = ENDINGS.map((e) => e.id)
    expect(new Set(ids).size).toBe(ids.length)
    const seals = ENDINGS.map((e) => e.seal)
    expect(new Set(seals).size).toBe(seals.length)
    for (const e of ENDINGS) expect(e.lines.length).toBeGreaterThan(0)
  })

  it('兜底:谁都不中落「凡尘一梦」;全链但灵根杂,证道差一口气', () => {
    expect(deriveEnding(base).id).toBe('e_fanchen')
    expect(deriveEnding({ ...base, allChainsDone: true }).id).toBe('e_fanchen')
  })

  it('各分支独立成立', () => {
    expect(deriveEnding({ ...base, allChainsDone: true, pureRoot: true }).id).toBe('e_daozheng')
    expect(deriveEnding({ ...base, stonesEarned: ENDING_STONE_RICH }).id).toBe('e_jiaxian')
    expect(deriveEnding({ ...base, bossKills: ENDING_BOSS_SLAYER }).id).toBe('e_zhanjin')
    expect(deriveEnding({ ...base, reincarnations: ENDING_REBIRTH_SAMSARA }).id).toBe('e_lunhui')
    expect(deriveEnding({ ...base, outings: ENDING_OUTING_COMPANION }).id).toBe('e_tongxing')
  })

  it('优先级:证道 > 贾仙 > 斩尽 > 轮回 > 同行', () => {
    const all = {
      ...base, stonesEarned: ENDING_STONE_RICH * 10, reincarnations: 9, bossKills: 99,
      chainsDone: CHAINS.length, allChainsDone: true, pureRoot: true, outings: 99
    }
    expect(deriveEnding(all).id).toBe('e_daozheng')
    expect(deriveEnding({ ...all, pureRoot: false }).id).toBe('e_jiaxian')
    expect(deriveEnding({ ...all, pureRoot: false, stonesEarned: 0 }).id).toBe('e_zhanjin')
    expect(deriveEnding({ ...all, pureRoot: false, stonesEarned: 0, bossKills: 0 }).id).toBe('e_lunhui')
    expect(deriveEnding({ ...all, pureRoot: false, stonesEarned: 0, bossKills: 0, reincarnations: 0 }).id).toBe('e_tongxing')
  })

  it('allChainsDoneOf:走满链表全长才算全缘', () => {
    expect(allChainsDoneOf(0)).toBe(false)
    expect(allChainsDoneOf(CHAINS.length - 1)).toBe(false)
    expect(allChainsDoneOf(CHAINS.length)).toBe(true)
  })

  it('endingDef 查表:真 id 查得到,假 id 返回空', () => {
    expect(endingDef('e_daozheng')?.name).toBe('证道')
    expect(endingDef('e_ghost')).toBeUndefined()
  })
})

describe('一世总结 sanitize', () => {
  const good = (over: Partial<LifeSummary> = {}): LifeSummary => ({
    life: 1, days: 3, ageYears: 24, realmName: '筑基·圆满', bossKills: 2, chainsDone: 1,
    stonesEarned: 500, achievements: ['初阵'], highlight: '行至 筑基·圆满',
    endingId: 'e_fanchen', endingName: '凡尘一梦', ...over
  })

  it('非数组给空;不是对象的、缺关键字段的,整条丢弃', () => {
    expect(sanitizeLifeSummaries('oops')).toEqual([])
    expect(sanitizeLifeSummaries([null, 42, 'x', { garbage: true }])).toEqual([])
    expect(sanitizeLifeSummaries([{ life: 1, realmName: '筑基' }])).toEqual([])
    expect(sanitizeLifeSummaries([{ endingId: 'e_fanchen' }])).toEqual([])
  })

  it('能救的字段就地夹回;achievements 只留非空字符串', () => {
    const rows = sanitizeLifeSummaries([{
      life: 0, days: -3, ageYears: Number.NaN, realmName: '筑基·圆满', bossKills: 1.9,
      chainsDone: 'x', stonesEarned: Number.POSITIVE_INFINITY,
      achievements: ['初阵', '', 42, null], highlight: 7,
      endingId: 'e_fanchen', endingName: '凡尘一梦'
    }])
    expect(rows.length).toBe(1)
    expect(rows[0].life).toBe(1)
    expect(rows[0].days).toBe(0)
    expect(rows[0].ageYears).toBe(0)
    expect(rows[0].bossKills).toBe(1)
    expect(rows[0].chainsDone).toBe(0)
    expect(rows[0].stonesEarned).toBe(0)
    expect(rows[0].achievements).toEqual(['初阵'])
    expect(rows[0].highlight).toBe('')
  })

  it('至多留最近 5 世,更早的裁掉', () => {
    const rows = sanitizeLifeSummaries([1, 2, 3, 4, 5, 6].map((life) => good({ life })))
    expect(rows.map((r) => r.life)).toEqual([2, 3, 4, 5, 6])
  })

  it('achievementNamesOf:未知 id 静默滤掉;全表 id 都查得到名', () => {
    expect(achievementNamesOf(['ch_firstblood', 'ch_ghost'])).toEqual(['初阵'])
    for (const a of ACHIEVEMENTS) expect(achievementNamesOf([a.id])[0]).toBe(a.name)
  })
})
