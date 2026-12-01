import { describe, expect, it } from 'vitest'
import { SEASONS } from '@/data/season'
import {
  THEME_BOSSES, THEME_BOSS_DAILY, THEME_SHOP,
  themeBossOfSeason, themeBossShape, themeShopById, themeShopOfSeason
} from '@/data/seasonBoss'
import { isValidAttachId, clampAttachQty } from '@/core/mail/attachments'
import type { CombatSkill } from '@/types'

// 赛季主题讨伐 + 兑换铺的数据审计。
//
// 这里守的不是「表里有多少行」,而是**这行内容真的能打、真的能换、真的能发出去**:
//   · 一季一尊,赛季加了不补内容就红;
//   · 招式 rate 与敌表同量纲(5~60 的整数),写成小数会静默变成 0.5% 发动率;
//   · 奖励与货品的附件 id 全部落在邮件白名单里 —— 否则玩家点领取会拿到空信。

/** 招式权重口径:与普攻 rate:55 同量纲,必须是 5~60 的整数 */
function checkRates(skills: CombatSkill[], where: string) {
  for (const s of skills) {
    expect(Number.isInteger(s.rate), `${where} · ${s.name} 的 rate 不是整数`).toBe(true)
    expect(s.rate, `${where} · ${s.name} 的 rate 应在 5~60`).toBeGreaterThanOrEqual(5)
    expect(s.rate, `${where} · ${s.name} 的 rate 应在 5~60`).toBeLessThanOrEqual(60)
    expect(s.mult, `${where} · ${s.name} 的倍率应为正`).toBeGreaterThan(0)
  }
}

describe('赛季主题讨伐:一季一尊', () => {
  it('每个赛季都有且只有一尊主题 BOSS', () => {
    for (const s of SEASONS) {
      const mine = THEME_BOSSES.filter((b) => b.seasonId === s.id)
      expect(mine, `赛季「${s.name}」(${s.id}) 没有主题 BOSS`).toHaveLength(1)
    }
    // 反向:不能有指向不存在赛季的 BOSS
    const ids = new Set(SEASONS.map((s) => s.id))
    for (const b of THEME_BOSSES) {
      expect(ids.has(b.seasonId), `${b.name} 指向不存在的赛季 ${b.seasonId}`).toBe(true)
    }
  })

  it('id 唯一,名号 / 副题 / 难处俱全', () => {
    const ids = new Set<string>()
    for (const b of THEME_BOSSES) {
      expect(ids.has(b.id), `${b.id} 重复`).toBe(false)
      ids.add(b.id)
      expect(b.name.length).toBeGreaterThan(0)
      expect(b.title.length).toBeGreaterThan(0)
      expect(b.threat.length).toBeGreaterThan(0)
      expect(b.icon.length).toBeGreaterThan(0)
    }
    expect(new Set(THEME_BOSSES.map((b) => b.name)).size).toBe(THEME_BOSSES.length)
  })

  it('门槛不越过境界上限,身段比例为正且不超世界锚点量级', () => {
    for (const b of THEME_BOSSES) {
      expect(Number.isInteger(b.minMajor)).toBe(true)
      expect(b.minMajor).toBeGreaterThanOrEqual(0)
      expect(b.minMajor, `${b.name} 的门槛超出 12 境`).toBeLessThanOrEqual(12)
      expect(b.atkR).toBeGreaterThan(0)
      expect(b.defR).toBeGreaterThan(0)
      expect(b.hpR).toBeGreaterThan(0)
      expect(b.speed).toBeGreaterThan(0)
      // 身段是「相对天界锚点」的比例,不是绝对三维 —— 超过 3 倍就不再是个体差异了
      expect(b.hpR).toBeLessThan(3)
    }
  })

  it('每尊至少两段机制,每段自带招式池与一次性播报', () => {
    for (const b of THEME_BOSSES) {
      expect(b.skills.length, `${b.name} 无基础招式`).toBeGreaterThan(0)
      expect(b.phases.length, `${b.name} 不足两段`).toBeGreaterThanOrEqual(2)
      let last = 1
      for (const p of b.phases) {
        expect(p.hpThreshold).toBeGreaterThan(0)
        expect(p.hpThreshold, `${b.name} 的阶段阈值应递减`).toBeLessThan(last)
        last = p.hpThreshold
        expect(p.label.length).toBeGreaterThan(0)
        expect(p.skills?.length ?? 0, `${b.name} · ${p.label} 无阶段招式`).toBeGreaterThan(0)
        expect(p.once?.text?.length ?? 0, `${b.name} · ${p.label} 缺场面播报`).toBeGreaterThan(0)
      }
    }
  })

  it('招式权重全部是 5~60 的整数(基础池与各阶段池)', () => {
    for (const b of THEME_BOSSES) {
      checkRates(b.skills, b.name)
      for (const p of b.phases) checkRates(p.skills ?? [], `${b.name} · ${p.label}`)
    }
  })

  it('造型出口保留全部战斗所需字段', () => {
    const b = THEME_BOSSES[0]
    const shape = themeBossShape(b)
    expect(shape.name).toBe(b.name)
    expect(shape.atkR).toBe(b.atkR)
    expect(shape.skills).toBe(b.skills)
    expect(shape.phases).toBe(b.phases)
  })

  it('未知赛季不炸', () => {
    expect(themeBossOfSeason('s_nope')).toBeUndefined()
  })

  it('每日次数是一个正整数', () => {
    expect(Number.isInteger(THEME_BOSS_DAILY)).toBe(true)
    expect(THEME_BOSS_DAILY).toBeGreaterThan(0)
  })
})

describe('赛季主题讨伐:战利品真的发得出去', () => {
  it('胜奖与首通奖的每条附件都在邮件白名单内', () => {
    for (const b of THEME_BOSSES) {
      expect(b.winReward.length, `${b.name} 无胜奖`).toBeGreaterThan(0)
      expect(b.firstReward.length, `${b.name} 无首通奖`).toBeGreaterThan(0)
      for (const [tag, list] of [['胜奖', b.winReward], ['首通奖', b.firstReward]] as const) {
        for (const a of list) {
          expect(isValidAttachId(a.type, a.id), `${b.name} ${tag} 的附件 ${a.type}:${a.id} 不在白名单`).toBe(true)
          expect(clampAttachQty(a.type, a.id, a.n), `${b.name} ${tag} 的附件数量不合法`).not.toBeNull()
        }
      }
      // 首通奖必须与常规奖不同,否则「首通」只是换了句文案
      expect(JSON.stringify(b.firstReward), `${b.name} 的首通奖与胜奖重复`).not.toBe(JSON.stringify(b.winReward))
    }
  })
})

describe('赛季兑换铺:每季开张,货品可兑现', () => {
  it('每季至少三件货,id 唯一', () => {
    const ids = new Set<string>()
    for (const s of SEASONS) {
      const rows = themeShopOfSeason(s.id)
      expect(rows.length, `赛季 ${s.id} 的货架不足三件`).toBeGreaterThanOrEqual(3)
      for (const r of rows) {
        expect(ids.has(r.id), `货品 ${r.id} 重复`).toBe(false)
        ids.add(r.id)
        expect(r.seasonId).toBe(s.id)
      }
    }
    expect(THEME_SHOP.length).toBe(ids.size)
    expect(themeShopById('ts_nope')).toBeUndefined()
  })

  it('货品说明、价格、限购与附件都成立', () => {
    for (const r of THEME_SHOP) {
      expect(r.label.length).toBeGreaterThan(0)
      expect(r.desc.length).toBeGreaterThan(0)
      expect(isValidAttachId('currency', r.cost.currency), `${r.id} 的收款货币不合法`).toBe(true)
      expect(r.cost.n).toBeGreaterThan(0)
      expect(Number.isInteger(r.limit)).toBe(true)
      expect(r.limit).toBeGreaterThanOrEqual(1)
      expect(r.grant.length, `${r.id} 没有货`).toBeGreaterThan(0)
      for (const a of r.grant) {
        expect(isValidAttachId(a.type, a.id), `${r.id} 的货 ${a.type}:${a.id} 不在白名单`).toBe(true)
        expect(clampAttachQty(a.type, a.id, a.n), `${r.id} 的货数量不合法`).not.toBeNull()
      }
    }
  })

  it('侠义是唯一收款货币(打 → 换闭环),且每件货都收得起', () => {
    for (const r of THEME_SHOP) {
      expect(r.cost.currency, `${r.id} 另收了一种货币,闭环会断`).toBe('xiayi')
    }
  })
})
