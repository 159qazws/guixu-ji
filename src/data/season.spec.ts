import { describe, expect, it } from 'vitest'
import {
  SEASONS, seasonById, currentSeason, SEASON_EXP_BY_ACTION, SEASON_OFFLINE_HINT
} from '@/data/season'
import { validateAttachments } from '@/core/mail/attachments'

// 赛季数据表:登记层不许出现「定了赛季却没人消费 / 奖励附件非法」这类静默失效。
// 可达性口径:每一档的奖励附件都得过邮件白名单校验(否则玩家领到一封读不出的信)。

const EPOCH = SEASONS[0].startAt
const DAY = 86_400_000

describe('赛季数据表:结构与时段', () => {
  it('表非空,id 唯一', () => {
    expect(SEASONS.length).toBeGreaterThan(0)
    expect(new Set(SEASONS.map((s) => s.id)).size).toBe(SEASONS.length)
  })

  it('每季时段合法、档位自洽、主题非空', () => {
    for (const s of SEASONS) {
      expect(s.startAt, `${s.id} 起点`).toBeLessThan(s.endAt)
      expect(s.expPerTier, `${s.id} 每阶经验`).toBeGreaterThan(0)
      expect(s.maxTier, `${s.id} 最高档`).toBe(s.rewards.length)
      expect(s.theme.length, `${s.id} 主题`).toBeGreaterThan(0)
    }
  })

  it('赛季时段首尾相接(无空窗、无重叠)', () => {
    const sorted = [...SEASONS].sort((a, b) => a.startAt - b.startAt)
    for (let i = 1; i < sorted.length; i++) {
      expect(sorted[i].startAt, `${sorted[i].id} 应与上一季相接`).toBe(sorted[i - 1].endAt)
    }
  })
})

describe('赛季数据表:奖励附件全合法(可达性审计)', () => {
  it('每一档 free / paid 附件都过邮件白名单', () => {
    for (const s of SEASONS) {
      for (const r of s.rewards) {
        const f = validateAttachments(r.free)
        const p = validateAttachments(r.paid)
        expect(f.ok, `${s.id} 第 ${r.tier} 档免费轨附件非法`).toBe(true)
        expect(p.ok, `${s.id} 第 ${r.tier} 档高级轨附件非法`).toBe(true)
      }
    }
  })

  it('档位号从 1 起连续无缺口', () => {
    for (const s of SEASONS) {
      s.rewards.forEach((r, i) => expect(r.tier, `${s.id} 档位序号`).toBe(i + 1))
    }
  })
})

describe('赛季数据表:查询出口', () => {
  it('seasonById 命中与未命中', () => {
    expect(seasonById('s1')?.id).toBe('s1')
    expect(seasonById('nope')).toBeUndefined()
  })

  it('currentSeason 落在时段内 / 之外', () => {
    expect(currentSeason(EPOCH)?.id).toBe(SEASONS[0].id)
    // 时段含起不含止:s1 末尾时刻已归 s2
    expect(currentSeason(EPOCH + 28 * DAY)?.id).toBe(SEASONS[1].id)
    // 全部赛季之前的空窗
    expect(currentSeason(EPOCH - DAY)).toBeNull()
  })

  it('经验来源表全部为正数(负值会让进度倒退)', () => {
    for (const [action, gain] of Object.entries(SEASON_EXP_BY_ACTION)) {
      expect(gain, `${action} 经验`).toBeGreaterThan(0)
    }
  })

  it('离线提示非空', () => {
    expect(SEASON_OFFLINE_HINT.length).toBeGreaterThan(0)
  })
})
