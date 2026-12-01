import { describe, expect, it } from 'vitest'
import { isValidAttachId } from '@/core/mail/attachments'
import { PETS } from '@/data/pets'
import { GONGFA } from '@/data/gongfa'
import { ARTIFACTS } from '@/data/artifacts'
import { ENDINGS } from '@/data/endings'
import { SCRIPTURES, scriptureDef, scripturesAtTier, volumeForTier, SCRIPTURE_VOLUME_MAX } from '@/data/scriptures'
import { studiedModsOf } from '@/core/scriptures'
import { MAX_MAJOR } from '@/data/realms'
import {
  COLLECTION_GOALS, COLLECTION_TARGETS, ERAS, META_LEVEL_TIERS, PRESTIGE_TIERS
} from '@/data/metagrowth'

// P3 长线成长的可达性审计:每一档/每一目标/每一纪元都必须在玩家**真能到达**的进度上限内。
// 数据表登记了条目,却把门槛设在摸不到的高度,等于没有 —— 这里把「够不着」变成红灯。

describe('长线成长:数据表可达性审计', () => {
  const maxLevelExp = META_LEVEL_TIERS[META_LEVEL_TIERS.length - 1].exp

  it('修行簿等级:门槛在可达经验上限内,逐档单调', () => {
    expect(META_LEVEL_TIERS.length).toBeGreaterThan(1)
    let prev = -1
    for (const t of META_LEVEL_TIERS) {
      expect(t.exp).toBeGreaterThan(prev)
      expect(t.exp).toBeLessThanOrEqual(maxLevelExp)
      expect(t.name.length).toBeGreaterThan(0)
      prev = t.exp
    }
  })

  it('传承阶:门槛非降且「转世 + 道果」都在玩法内可达', () => {
    let prevLives = -1, prevFruit = -1
    for (const r of PRESTIGE_TIERS) {
      expect(r.reqLives).toBeGreaterThan(prevLives)
      expect(r.reqFruit).toBeGreaterThanOrEqual(prevFruit)
      prevLives = r.reqLives; prevFruit = r.reqFruit
    }
  })

  it('收集总数取自真实表(扩表即自动更新,不硬编码漂移)', () => {
    expect(COLLECTION_TARGETS.pet).toBe(PETS.length)
    expect(COLLECTION_TARGETS.gongfa).toBe(GONGFA.length)
    expect(COLLECTION_TARGETS.artifact).toBe(ARTIFACTS.length)
    expect(COLLECTION_TARGETS.ending).toBe(ENDINGS.length)
    expect(COLLECTION_TARGETS.mark).toBeGreaterThan(0)
    expect(COLLECTION_TARGETS.scripture).toBe(SCRIPTURES.length)
    for (const total of Object.values(COLLECTION_TARGETS)) expect(total).toBeGreaterThan(0)
  })

  it('每个收集目标:分类有表、比例在 (0,1] 内、词条非空', () => {
    expect(COLLECTION_GOALS.length).toBeGreaterThan(0)
    for (const g of COLLECTION_GOALS) {
      expect(COLLECTION_TARGETS[g.category], `${g.name} 的分类无总表`).toBeGreaterThan(0)
      expect(g.ratio, `${g.name} 比例越界`).toBeGreaterThan(0)
      expect(g.ratio, `${g.name} 比例越界`).toBeLessThanOrEqual(1)
      expect(Object.keys(g.mods).length, `${g.name} 无词条`).toBeGreaterThan(0)
    }
  })

  it('每个纪元:等级门槛可达、目标比例合法、奖励附件全部在白名单内', () => {
    expect(ERAS.length).toBeGreaterThan(0)
    for (const era of ERAS) {
      expect(era.minLevel, `${era.name} 等级门槛够不着`).toBeLessThanOrEqual(META_LEVEL_TIERS[META_LEVEL_TIERS.length - 1].level)
      expect(COLLECTION_TARGETS[era.goal.category], `${era.name} 目标分类无总表`).toBeGreaterThan(0)
      expect(era.goal.ratio).toBeGreaterThan(0)
      expect(era.goal.ratio).toBeLessThanOrEqual(1)
      expect(era.reward.length, `${era.name} 无奖励`).toBeGreaterThan(0)
      for (const a of era.reward) {
        expect(isValidAttachId(a.type, a.id), `${era.name} 的附件 ${a.type}:${a.id} 不在白名单`).toBe(true)
        expect(a.n).toBeGreaterThan(0)
      }
    }
  })
})

describe('藏书阁:典籍可达性审计', () => {
  const ALLOWED: Record<string, true> = {
    attackPct: true, defensePct: true, hpPct: true, critRate: true, luck: true,
    cultivationSpeed: true, dropRate: true, damageReduction: true, armorPen: true
  }

  it('每部典籍:门槛在可达境界内、词条键合法且幅度小', () => {
    expect(SCRIPTURES.length).toBeGreaterThan(0)
    for (const s of SCRIPTURES) {
      expect(s.name.length, `${s.id} 缺名`).toBeGreaterThan(0)
      expect(s.volume).toBeGreaterThanOrEqual(1)
      expect(s.volume, `${s.name} 卷次越界`).toBeLessThanOrEqual(SCRIPTURE_VOLUME_MAX)
      expect(s.minMajor, `${s.name} 门槛够不着(>${MAX_MAJOR})`).toBeLessThanOrEqual(MAX_MAJOR)
      expect(s.minMajor).toBeGreaterThanOrEqual(0)
      expect(Object.keys(s.mods).length, `${s.name} 无词条`).toBeGreaterThan(0)
      for (const [k, v] of Object.entries(s.mods)) {
        expect(ALLOWED[k], `${s.name} 非法词条键 ${k}`).toBe(true)
        expect(Math.abs(v as number), `${s.name} 的 ${k} 过大`).toBeLessThanOrEqual(0.05)
      }
    }
  })

  it('前置典存在且不成环(逐层深入,不悬空)', () => {
    const ids = new Set(SCRIPTURES.map((s) => s.id))
    for (const s of SCRIPTURES) {
      if (!s.prereq) continue
      expect(ids.has(s.prereq), `${s.name} 的前置 ${s.prereq} 不存在`).toBe(true)
      // 沿前置链上溯,不得回到自身
      const seen = new Set<string>([s.id])
      let cur: string | undefined = s.prereq
      let guard = 0
      while (cur && guard++ < 64) {
        expect(seen.has(cur), `${s.name} 的前置链成环`).toBe(false)
        seen.add(cur)
        cur = scriptureDef(cur)?.prereq
      }
    }
  })

  it('出处闸:区域阶越高可拾卷次越多,最高阶可拾全部', () => {
    expect(volumeForTier(1)).toBe(1)
    let prev = 0
    for (let t = 1; t <= MAX_MAJOR + 2; t++) {
      const v = volumeForTier(t)
      expect(v).toBeGreaterThanOrEqual(prev)
      expect(v).toBeLessThanOrEqual(SCRIPTURE_VOLUME_MAX)
      prev = v
    }
    expect(scripturesAtTier(1).length).toBeGreaterThan(0)
    expect(scripturesAtTier(1).length).toBeLessThan(SCRIPTURES.length)
    expect(scripturesAtTier(MAX_MAJOR + 2).length).toBe(SCRIPTURES.length)
  })

  it('研读合计词条:每一键幅度有界(不破长线红线)', () => {
    const all = SCRIPTURES.map((s) => s.id)
    const merged = studiedModsOf(all)
    for (const [k, v] of Object.entries(merged)) {
      expect(ALLOWED[k]).toBe(true)
      expect(Math.abs(v as number), `研读合计 ${k} 过大`).toBeLessThanOrEqual(0.1)
    }
    // 空 / 未知 id 不白送
    expect(studiedModsOf([])).toEqual({})
    expect(studiedModsOf(['sc_nope'])).toEqual({})
  })
})
