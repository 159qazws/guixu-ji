import { describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { useBosses } from '@/stores/bosses'
import { useCultivation } from '@/stores/cultivation'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { gn } from '@/utils/gnum'
import { SKILL_BOOKS, SKILL_BOOK_PHASES, bookOfSkill, skillBookById, skillBookName } from '@/data/skillBooks'
import { SKILLS, skillById, skillToCombat } from '@/data/tables/skills'
import { SKILL_SLOTS_BASE, SKILL_SLOT5_MAJOR } from '@/data/constants'
import { TIANJI_EXCHANGE_FAME_COST, TIANJI_MIN_MAJOR } from '@/data/bossTypes'

// 天机技能书(§3.4 / §12.2):换书 → 参悟 → 上技能位 → 入战斗池。
// 这一组守四件事:书表对得上技能表;读书真能学且先问后扣;
// 技能位 4–5 且同一门不占两位;坏档自愈与转世归零。

/** 北京时间某日正午附近;跨日只需 +DAY_MS */
const D0 = Date.UTC(2025, 5, 10, 4, 0, 0)
const D1 = D0 + 86_400_000

describe('技能书 · 数据表', () => {
  it('每部书对得上 skills 表,阶段与出处齐全', () => {
    const ids = SKILL_BOOKS.map((b) => b.id)
    expect(new Set(ids).size).toBe(ids.length)
    const skills = SKILL_BOOKS.map((b) => b.skillId)
    expect(new Set(skills).size).toBe(skills.length)
    for (const b of SKILL_BOOKS) {
      expect(skillById(b.skillId), `${b.id} → ${b.skillId}`).toBeTruthy()
      expect(SKILL_BOOK_PHASES[b.phase], `${b.id} 阶段`).toBeTruthy()
      expect(b.spec, `${b.id} 出处`).toMatch(/§3\.5/)
      expect(b.desc.length, `${b.id} 题解`).toBeGreaterThan(0)
      // 书名只取自 skills 表一处,不在此另抄
      expect(skillBookName(b)).toBe(skillById(b.skillId)!.name)
      expect(bookOfSkill(b.skillId)?.id).toBe(b.id)
    }
    expect(skillBookById('book_yujianshu')?.skillId).toBe('yujianshu')
    expect(skillBookById('nope')).toBeUndefined()
  })

  it('skillToCombat 是唯一换算出口:逐门与 skills 表一致', () => {
    for (const s of SKILLS) {
      const c = skillToCombat(s.id)!
      expect(c.name, s.id).toBe(s.name)
      expect(c.mult, s.id).toBe(s.damageCoef)
      expect(c.rate, s.id).toBe(s.rate)
      expect(c.hits, s.id).toBe(s.subHits)
      expect(c.controlType, s.id).toBe(s.controlType ?? undefined)
      expect(c.controlValue, s.id).toBe(s.controlValue)
      expect(c.controlRounds, s.id).toBe(s.controlRounds)
      expect(c.sealHealChance, s.id).toBe(s.sealHealChance)
    }
    expect(skillToCombat('nope')).toBeUndefined()
  })
})

describe('技能书 · 收书与读书', () => {
  it('无书拒、读入账并顺手装上、重复读不吞书', () => {
    freshStores()
    const cult = useCultivation()
    expect(cult.readSkillBook('book_yujianshu').ok).toBe(false)
    expect(cult.readSkillBook('nope').ok).toBe(false)
    expect(cult.grantSkillBook('nope')).toBe(false)

    expect(cult.grantSkillBook('book_yujianshu')).toBe(true)
    const r = cult.readSkillBook('book_yujianshu')
    expect(r.ok).toBe(true)
    expect(r.skillId).toBe('yujianshu')
    expect(cult.learnedSkills).toContain('yujianshu')
    expect(cult.skillSlots[0]).toBe('yujianshu')
    expect(cult.skillBooks['book_yujianshu']).toBeUndefined()

    // 已悟则拒,且书留着(先问后扣)
    cult.grantSkillBook('book_yujianshu')
    const again = cult.readSkillBook('book_yujianshu')
    expect(again.ok).toBe(false)
    expect(again.reason).toContain('已悟')
    expect(cult.skillBooks['book_yujianshu']).toBe(1)
  })

  it('出战技能池只含已上场的招式', () => {
    freshStores()
    const cult = useCultivation()
    cult.grantSkillBook('book_beiming')
    cult.readSkillBook('book_beiming')
    expect(cult.slotSkills.length).toBe(1)
    const def = skillById('beimingjianqi')!
    expect(cult.slotSkills[0].name).toBe(def.name)
    expect(cult.slotSkills[0].hits).toBe(def.subHits)

    cult.unequipSkill(0)
    expect(cult.slotSkills.length).toBe(0)
  })
})

describe('技能位(§3.4 主角 4–5 位)', () => {
  it('基础 4 位,化神(大境界 4)开第 5 位', () => {
    freshStores()
    const p = usePlayer()
    const cult = useCultivation()
    expect(SKILL_SLOTS_BASE).toBe(4)
    expect(SKILL_SLOT5_MAJOR).toBe(4)
    p.major = 0
    cult.alignSlots()
    expect(cult.skillSlotCount).toBe(4)
    expect(cult.skillSlots).toEqual(['', '', '', ''])

    p.major = SKILL_SLOT5_MAJOR
    expect(cult.skillSlotCount).toBe(5)
    cult.alignSlots()
    expect(cult.skillSlots.length).toBe(5)
  })

  it('未悟不许上、同一门不占两位、越界拒', () => {
    freshStores()
    const cult = useCultivation()
    usePlayer().major = 0
    expect(cult.equipSkill(0, 'yujianshu')).toBe(false)

    cult.grantSkillBook('book_yujianshu')
    cult.grantSkillBook('book_pomo')
    expect(cult.readSkillBook('book_yujianshu').ok).toBe(true)
    expect(cult.readSkillBook('book_pomo').ok).toBe(true)
    expect(cult.skillSlots).toEqual(['yujianshu', 'pomo', '', ''])

    // 把御剑术挪到 2 位:原 0 位空出,同一门只占一位
    expect(cult.equipSkill(2, 'yujianshu')).toBe(true)
    expect(cult.skillSlots).toEqual(['', 'pomo', 'yujianshu', ''])

    expect(cult.equipSkill(4, 'pomo')).toBe(false)
    expect(cult.equipSkill(-1, 'pomo')).toBe(false)

    expect(cult.unequipSkill(2)).toBe(true)
    expect(cult.skillSlots[2]).toBe('')
    expect(cult.unequipSkill(2)).toBe(false)
  })
})

describe('技能书 · 坏档自愈与转世', () => {
  it('sanitize:未知书/非法本数丢,未悟技能出位,越界技能位截断', () => {
    freshStores()
    const cult = useCultivation()
    usePlayer().major = 0
    cult.skillBooks = { book_yujianshu: 2, book_nope: 3, book_beiming: 0, book_tianwai: -1, book_foguang: 1.7 }
    cult.learnedSkills = ['yujianshu', 'yujianshu', 'not_a_skill', 'pomo']
    cult.skillSlots = ['yujianshu', 'pomo', 'pomo', 'not_a_skill', 'yujianshu', 'x', 'y']
    cult.sanitize()
    expect(cult.skillBooks).toEqual({ book_yujianshu: 2, book_foguang: 1 })
    expect(cult.learnedSkills).toEqual(['yujianshu', 'pomo'])
    expect(cult.skillSlots).toEqual(['yujianshu', 'pomo', '', ''])
  })

  it('转世归零:书、已悟、技能位一并清空', () => {
    freshStores()
    const cult = useCultivation()
    cult.grantSkillBook('book_yujianshu')
    cult.readSkillBook('book_yujianshu')
    expect(cult.learnedSkills.length).toBe(1)
    cult.resetForRebirth()
    expect(cult.skillBooks).toEqual({})
    expect(cult.learnedSkills).toEqual([])
    expect(cult.skillSlots).toEqual([])
  })
})

describe('天机兑换发技能书(§12.2)', () => {
  it('换书而非灵石;已悟/未知书不换且今日名额不作废;名声不足一步不动', () => {
    freshStores()
    const b = useBosses()
    const p = usePlayer()
    const res = useResources()
    const cult = useCultivation()
    p.major = TIANJI_MIN_MAJOR

    // 名声不足:拒,今日名额未被消耗
    expect(b.exchangeTianji(D0, 'book_yujianshu').ok).toBe(false)
    expect(b.tianjiExchanges).toBe(0)

    // 未知书:拒,名额仍未被消耗
    expect(b.exchangeTianji(D0, 'book_nope').ok).toBe(false)
    expect(b.tianjiExchanges).toBe(0)

    // 备足名声换书:书进书架
    res.addFame(gn(TIANJI_EXCHANGE_FAME_COST))
    const r = b.exchangeTianji(D0, 'book_yujianshu')
    expect(r.ok).toBe(true)
    expect(r.book).toBe('book_yujianshu')
    expect(cult.skillBooks['book_yujianshu']).toBe(1)
    expect(b.tianjiExchanges).toBe(1)

    // 当日已尽:不再发第二本
    res.addFame(gn(TIANJI_EXCHANGE_FAME_COST))
    expect(b.exchangeTianji(D0, 'book_beiming').ok).toBe(false)
    expect(cult.skillBooks['book_beiming']).toBeUndefined()

    // 跨日重开:已悟的这门不再换,且名额未因被拒而消耗
    cult.readSkillBook('book_yujianshu')
    res.addFame(gn(TIANJI_EXCHANGE_FAME_COST))
    const dup = b.exchangeTianji(D1, 'book_yujianshu')
    expect(dup.ok).toBe(false)
    expect(dup.reason).toContain('已悟')
    expect(b.tianjiExchanges).toBe(0)
  })
})
