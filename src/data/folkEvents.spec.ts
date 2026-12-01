import { describe, expect, it } from 'vitest'
import { FOLK_EVENTS } from './folkEvents'
import { EVENTS, eventDef } from './events'

/**
 * 风土际遇的守卫:
 *   · 12 场全部进 EVENT 池,id 不撞;
 *   · 每场两选一,带代价的选项占比够高,仍是「贪 or 稳」;
 *   · 不出现 gongfa / once 这种会破坏离线结算的写法;
 *   · tag 必须落在既有池里,才能被任意地域抽到。
 */

const KNOWN_TAGS = new Set(['general', 'mountain', 'water', 'ghost', 'town', 'karma', 'fortune', 'battle', 'void'])

describe('山野风土际遇', () => {
  it('12 场全部并入事件池,id 唯一', () => {
    expect(FOLK_EVENTS).toHaveLength(12)
    expect(new Set(EVENTS.map((e) => e.id)).size).toBe(EVENTS.length)
    for (const e of FOLK_EVENTS) {
      expect(eventDef(e.id), `${e.id} 没进事件池`).toBe(e)
    }
  })

  it('每场两个选择,且都带可读的结局文本', () => {
    for (const e of FOLK_EVENTS) {
      expect(e.choices.length, `${e.id} 选项数不对`).toBe(2)
      for (const c of e.choices) {
        expect(c.label.length).toBeGreaterThan(0)
        expect(c.outcomes.length).toBeGreaterThan(0)
        for (const o of c.outcomes) {
          expect(o.text.length).toBeGreaterThan(10)
          expect(o.effects.length).toBeGreaterThan(0)
        }
      }
    }
  })

  it('带代价的场次超过一半,且不进离线不结算的 gongfa', () => {
    const withCost = FOLK_EVENTS.filter((e) =>
      e.choices.some((c) => c.cost || c.outcomes.some((o) => o.effects.some((f) => f.type === 'buff' && /injury|poison|wound/.test(f.id))))
    )
    expect(withCost.length / FOLK_EVENTS.length).toBeGreaterThan(0.5)
    for (const e of FOLK_EVENTS) {
      expect(e.once).toBeUndefined()
      for (const c of e.choices) for (const o of c.outcomes)
        for (const f of o.effects) expect(f.type).not.toBe('gongfa')
    }
  })

  it('tag 全在既有事件池,不另造地域', () => {
    for (const e of FOLK_EVENTS) {
      expect(e.tags.length).toBeGreaterThan(0)
      for (const t of e.tags) expect(KNOWN_TAGS.has(t), `${e.id} 用了未知 tag ${t}`).toBe(true)
    }
  })
})
