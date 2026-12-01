import { beforeEach, describe, expect, it } from 'vitest'
import { buildScreen, childTabs, PRIMARY_KEYS, PRIMARY_LABELS } from './screenModel'
import { discardPendingWrites } from '@/utils/storage'
import { freshStores } from '@/utils/test-setup'

/**
 * Phase 6:迁移覆盖矩阵(收口用)。
 *
 * 前面几份用例守的是「已迁的页对不对」;这一份守的是**边界本身** ——
 * 哪些二级页已经交给 Godot、哪些还留在 Vue,必须是一张写下来的表。
 * 不写死的话,重构时某个 `switch` 分支悄悄少写一个 key,页面会从
 * 「已迁」退化成「未迁」,而四道闸全绿、没人发现。
 *
 * 冻结约定:
 *  · 表里为 true 的页 → `migrated === true` 且 `missing === ''`;
 *  · 表里为 false 的页 → `migrated === false` 且 `missing` 非空(给玩家一句实话);
 *  · `childTabs()` 里出现了表外的新页签 → 直接红,逼着补一行(也就是补一条迁移决策)。
 */

/** 每页是否已交给 Godot。true = 已迁,false = 仍留在 Vue */
const EXPECTED: Record<string, Record<string, boolean>> = {
  home: {
    cultivate: true,
    character: true,
    daily: false,
    codex: true,
    rank: false,
    // 节日页签只在节日期间出现,同样是未迁状态
    festival: false,
    season: true,
    activity: false,
    meta: false
  },
  companion: {
    squad: false,
    companion: false,
    friend: false,
    mentor: false,
    pet: false,
    souls: false,
    astro: false
  },
  adventure: {
    region: false,
    secret: false,
    idle: false,
    memory: false,
    tower: false,
    boss: true,
    theme: false,
    trial: false,
    celestial: false
  },
  sect: {
    sect: true,
    gate: false,
    // 未入门时不会出现「禁地 · 任务」
    duty: false
  },
  market: {
    divine: false,
    treasure: true,
    inn: false,
    appraise: false,
    pawn: false,
    tianji: false,
    mystery: false,
    piggy: false
  },
  dongfu: {
    building: true,
    act: false,
    field: true,
    furnace: false,
    vein: true,
    disciple: false,
    alchemy: false,
    forge: false,
    dongtian: false
  },
  inventory: {
    prop: false,
    gear: true,
    artifact: true,
    gubao: false,
    material: true,
    pill: true
  }
}

const NOW = 1_700_000_000_000

beforeEach(() => {
  discardPendingWrites()
  freshStores()
})

describe('迁移覆盖矩阵', () => {
  it('一级页签顺序与文案冻结', () => {
    expect([...PRIMARY_KEYS]).toEqual([
      'home', 'companion', 'adventure', 'sect', 'market', 'dongfu', 'inventory'
    ])
    expect(PRIMARY_LABELS).toEqual(['主页', '伙伴', '战斗', '门派', '坊市', '洞府', '行囊'])
    expect(Object.keys(EXPECTED)).toEqual([...PRIMARY_KEYS])
  })

  it('每个二级页的 migrated 与表一致,且缺省文案成对出现', () => {
    for (const primary of PRIMARY_KEYS) {
      for (const tab of childTabs(primary)) {
        const key = `${primary}/${tab.key}`
        expect(EXPECTED[primary], `${primary} 缺表`).toBeTruthy()
        expect(EXPECTED[primary][tab.key], `${key} 未在覆盖矩阵里登记`).toBeTypeOf('boolean')
        const s = buildScreen([primary, tab.key], NOW)
        expect(s.migrated, `${key} 的迁移状态与矩阵不符`).toBe(EXPECTED[primary][tab.key])
        if (s.migrated) {
          expect(s.missing, `${key} 已迁就不该再有 missing`).toBe('')
        } else {
          expect(s.missing.length, `${key} 未迁必须给玩家一句实话`).toBeGreaterThan(0)
        }
      }
    }
  })

  it('未迁页不出写命令:act 一律为空、arg 为 {}', () => {
    for (const primary of PRIMARY_KEYS) {
      for (const tab of childTabs(primary)) {
        if (EXPECTED[primary][tab.key]) continue
        const s = buildScreen([primary, tab.key], NOW)
        for (const r of s.rows) {
          expect(r.act, `${primary}/${tab.key} 的 ${r.id} 不该带写命令`).toBe('')
          expect(r.arg).toBe('{}')
        }
      }
    }
  })

  it('已迁页可以给出空行(空态),不会因为没数据而掉回未迁', () => {
    for (const primary of PRIMARY_KEYS) {
      for (const tab of childTabs(primary)) {
        if (!EXPECTED[primary][tab.key]) continue
        const s = buildScreen([primary, tab.key], NOW)
        expect(s.title.length).toBeGreaterThan(0)
        expect(s.hint.length, `${primary}/${tab.key} 缺页眉说明`).toBeGreaterThan(0)
      }
    }
  })

  it('覆盖矩阵的条目总数与已迁/未迁计数(写进文档的数字)', () => {
    let migrated = 0
    let pending = 0
    for (const primary of PRIMARY_KEYS) {
      for (const ok of Object.values(EXPECTED[primary])) {
        if (ok) migrated += 1
        else pending += 1
      }
    }
    // 14 已迁 / 37 未迁,共 51 个二级页(含节日与禁地两个条件页签)
    expect(migrated).toBe(14)
    expect(pending).toBe(37)
    expect(migrated + pending).toBe(51)
  })
})
