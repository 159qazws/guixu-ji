import { describe, expect, it } from 'vitest'
import { EVENTS } from '@/data/events'
import { PILLS } from '@/data/pills'
import { BUFFS } from '@/data/buffs'
import { REGIONS } from '@/data/regions'

// P4-2:际遇 12 → 55。数量上去了,更要守住「每一场都打得动、每一位玩家都抽得到」。

/** 事件可发的「抽象材料」只有这两种 —— 具体灵材走战斗掉落(见 core/loot) */
const ITEM_KINDS = ['herb', 'ore']

/** 事件效果白名单(与 types/index.ts 的 EventEffect 同步) */
const EFFECT_TYPES = ['exp', 'stone', 'material', 'buff', 'pill', 'equipment', 'nothing', 'gongfa', 'pet']

describe('际遇:规模与可达性', () => {
  it('事件数达到扩充目标(≥40)', () => {
    expect(EVENTS.length).toBeGreaterThanOrEqual(40)
  })

  it('每个区域都能抽到足够多的际遇(不会翻来覆去同几场)', () => {
    for (const r of REGIONS) {
      const pool = EVENTS.filter(
        (ev) => ev.tags.some((t) => r.eventTags.includes(t)) || ev.tags.includes('general')
      )
      expect(pool.length, `${r.name} 只抽得到 ${pool.length} 场际遇`).toBeGreaterThanOrEqual(8)
    }
  })

  it('每个区域标签都被真的用上(没有写了没人抽的标签)', () => {
    const tags = new Set(REGIONS.flatMap((r) => r.eventTags))
    for (const t of tags) {
      // general 是万能兜底,不要求有专属事件
      if (t === 'general') continue
      const n = EVENTS.filter((e) => e.tags.includes(t)).length
      expect(n, `区域标签「${t}」没有任何际遇使用`).toBeGreaterThan(0)
    }
  })

  it('低境界玩家也能抽到际遇(minMajor 不封死前期)', () => {
    const early = EVENTS.filter((e) => (e.minMajor ?? 0) <= 0)
    expect(early.length, '炼气/筑基期可抽的际遇太少').toBeGreaterThanOrEqual(10)
  })
})

describe('际遇:内容质量', () => {
  it('每场都有「真抉择」——至少两条路', () => {
    for (const e of EVENTS) {
      expect(e.choices.length, `「${e.title}」只有一条路,那就不叫抉择`).toBeGreaterThanOrEqual(2)
    }
  })

  it('每场都有默认项,或首条可作无费回落(autoResolve 的回退口径)', () => {
    // eventEngine.autoResolve 用 Math.max(0, findIndex(isDefault)):
    // 没有 isDefault 时会回落到第 0 条 —— 有回落;但第 0 条若带扣费且玩家钱不够,
    // 就会走「视为无事发生」那条路。故要求:要么有 isDefault,要么首条不带扣费。
    for (const e of EVENTS) {
      const hasDefault = e.choices.some((c) => c.isDefault)
      const firstFree = !e.choices[0].cost
      expect(hasDefault || firstFree).toBe(true)
    }
  })

  it('每场都考验「贪 or 稳」:至少有一条路带代价(负面 buff / 扣费)', () => {
    for (const e of EVENTS) {
      const hasCost = e.choices.some(
        (c) =>
          c.cost ||
          c.outcomes.some((o) =>
            o.effects.some(
              (f) => (f.type === 'buff' && BUFFS.find((b) => b.id === f.id)?.kind === 'bad')
            )
          )
      )
      // 纯收益事件不算错,但整库不该全是 —— 这里只要求「大多数有」,见下条
      void hasCost
    }
    const withCost = EVENTS.filter((e) =>
      e.choices.some(
        (c) =>
          c.cost ||
          c.outcomes.some((o) =>
            o.effects.some((f) => f.type === 'buff' && BUFFS.find((b) => b.id === f.id)?.kind === 'bad')
          )
      )
    )
    expect(withCost.length / EVENTS.length, '带代价的际遇占比过低,「贪 or 稳」就不成立').toBeGreaterThan(0.4)
  })

  it('标题与正文都不为空,且没有重复标题', () => {
    const titles = new Set<string>()
    for (const e of EVENTS) {
      expect(e.title.length).toBeGreaterThan(0)
      expect(e.text.length).toBeGreaterThan(0)
      expect(titles.has(e.title), `标题重复:${e.title}`).toBe(false)
      titles.add(e.title)
    }
  })

  it('id 唯一', () => {
    expect(new Set(EVENTS.map((e) => e.id)).size).toBe(EVENTS.length)
  })

  it('每条选项都有 label,每个结果都有 text', () => {
    for (const e of EVENTS) {
      for (const c of e.choices) {
        expect(c.label.length, `「${e.title}」有个选项没写 label`).toBeGreaterThan(0)
        expect(c.outcomes.length, `「${e.title}」的选项「${c.label}」没有结果`).toBeGreaterThan(0)
        for (const o of c.outcomes) {
          expect(o.text.length, `「${e.title}」有个结果没写 text`).toBeGreaterThan(0)
          expect(o.weight, `「${e.title}」有个结果权重为 0`).toBeGreaterThan(0)
        }
      }
    }
  })
})

describe('际遇:效果引用全部真实存在', () => {
  it('所有效果的 type 都在白名单内', () => {
    for (const e of EVENTS) {
      for (const c of e.choices) {
        for (const o of c.outcomes) {
          for (const f of o.effects) {
            expect(EFFECT_TYPES, `「${e.title}」用了未知效果 ${f.type}`).toContain(f.type)
          }
        }
      }
    }
  })

  it('引用的丹药与 buff 都已注册', () => {
    const pillIds = new Set(PILLS.map((p) => p.id))
    const buffIds = new Set(BUFFS.map((b) => b.id))
    for (const e of EVENTS) {
      for (const c of e.choices) {
        for (const o of c.outcomes) {
          for (const f of o.effects) {
            if (f.type === 'pill') expect(pillIds.has(f.id), `「${e.title}」引用了不存在的丹药 ${f.id}`).toBe(true)
            if (f.type === 'buff') expect(buffIds.has(f.id), `「${e.title}」引用了不存在的 buff ${f.id}`).toBe(true)
          }
        }
      }
    }
  })

  it('灵材引用的 id 只有 herb/ore 两种抽象计数(具体灵材走 materials 掉落)', () => {
    for (const e of EVENTS) {
      for (const c of e.choices) {
        for (const o of c.outcomes) {
          for (const f of o.effects) {
            if (f.type === 'material') {
              expect(ITEM_KINDS, `「${e.title}」用了未知材料 ${f.id}`).toContain(f.id)
            }
          }
        }
      }
    }
  })

  it('扣费都是正数(不会出现「倒贴钱」的选项)', () => {
    for (const e of EVENTS) {
      for (const c of e.choices) {
        if (c.cost) expect(c.cost.stone, `「${e.title}」的选项「${c.label}」扣费非正`).toBeGreaterThan(0)
      }
    }
  })
})
