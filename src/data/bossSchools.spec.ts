import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ENEMIES } from './enemies'
import { SECTS } from './sects'
import {
  BOSS_SCHOOL, COUNTER_RULES, SECT_COUNTER, SCHOOLS,
  auditBossSchools, schoolDef, sectCounterRules, sectCounters
} from './bossSchools'

const ROOT = process.cwd()

// 门派克制(ROADMAP §4.1 战术行欠账):首领有渊源、四门各克一路。
// 这组守住三条:渊源表全覆盖无悬空;四门克制互不重复;接线真兑现(漏接线=红灯)。

describe('门派克制:渊源表纪律', () => {
  it('auditBossSchools 零错误:全覆盖、无悬空、克制互不重复', () => {
    expect(auditBossSchools()).toEqual([])
  })

  it('历练首领全部有渊源;巅峰妖兽不在此列(它不消费 CombatRules)', () => {
    for (const e of ENEMIES.filter((x) => x.isBoss)) {
      expect(BOSS_SCHOOL[e.id], `${e.name} 缺渊源`).toBeDefined()
    }
    for (const id of Object.keys(BOSS_SCHOOL)) {
      expect(id.startsWith('e_') || ENEMIES.some((x) => x.id === id), `${id} 疑似非历练首领`).toBe(true)
    }
  })

  it('界外(yi)无门可克 —— 克制是身份红利,不是全图 buff', () => {
    for (const s of SECTS) {
      expect(sectCounters(s.id)).not.toBe('yi')
    }
    // 任意一门 vs 界外首领:都拿不到规则
    for (const s of SECTS) {
      expect(sectCounterRules(s.id, 'e_voiddevour')).toBeUndefined()
    }
  })

  it('五个流派全部注册,名字与一句话都在', () => {
    const ids = SCHOOLS.map((s) => s.id)
    expect([...ids].sort()).toEqual(['gui', 'huan', 'xiong', 'yi', 'zao'])
    for (const s of SCHOOLS) {
      expect(s.name).toBeTruthy()
      expect(s.desc).toBeTruthy()
    }
  })
})

describe('门派克制:读数', () => {
  it('四门各克一路、互不重复,且都指向注册流派', () => {
    const countered = SECTS.map((s) => sectCounters(s.id))
    expect(new Set(countered).size).toBe(4)
    for (const sid of countered) expect(schoolDef(sid ?? '')).toBeDefined()
  })

  it('克制时给规则;不克/未入门/未知首领 → undefined(mergeRules 透传)', () => {
    expect(sectCounterRules('jianzhong', 'e_wolfking')).toEqual(COUNTER_RULES)
    expect(sectCounterRules('qingxu', 'e_wolfking')).toBeUndefined()
    expect(sectCounterRules('', 'e_wolfking')).toBeUndefined()
    expect(sectCounterRules('jianzhong', 'e_ghost_nope')).toBeUndefined()
  })

  it('克制规则幅度克制:敌锋降、我刃升,且都不是大数', () => {
    expect(COUNTER_RULES.enemyAtkMult).toBeLessThan(1)
    expect(COUNTER_RULES.playerAtkMult).toBeGreaterThan(1)
    expect(COUNTER_RULES.enemyAtkMult!).toBeGreaterThan(0.85)
    expect(COUNTER_RULES.playerAtkMult!).toBeLessThan(1.15)
  })

  it('数据与宗门表对得上:SECTS 的每个 id 在 SECT_COUNTER 里都有登记', () => {
    for (const s of SECTS) expect((SECT_COUNTER as Record<string, string>)[s.id]).toBeDefined()
  })
})

describe('门派克制:接线审计(漏一个即红灯)', () => {
  it('engageGridBoss 真的合并克制规则', () => {
    const src = readFileSync(join(ROOT, 'src', 'core', 'gridExplore.ts'), 'utf8')
    expect(src).toContain('sectCounterRules')
    expect(src).toContain('mergeRules(tactic.rules, counter)')
  })

  it('关主页显示渊源与本门克制', () => {
    const src = readFileSync(join(ROOT, 'src', 'views', 'GridExploreView.vue'), 'utf8')
    expect(src).toContain('BOSS_SCHOOL')
    expect(src).toContain('渊源:')
    expect(src).toContain('counterHint')
  })

  it('宗门页签四门卡都亮克制行', () => {
    const src = readFileSync(join(ROOT, 'src', 'views', 'path', 'SectTab.vue'), 'utf8')
    expect(src).toContain('counterLine')
    expect(src).toContain('本门克制')
  })
})
