import { describe, expect, it } from 'vitest'
import { REGIONS } from '@/data/regions'
import { EVENTS, eventDef } from '@/data/events'
import { REGION_LORE, lorePoolOf, pickRegionLore } from './regionLore'

/**
 * 异闻表(P0-1)的守卫。
 *
 * 它守的是三件最容易悄悄退化的事:
 *   ① 覆盖 —— 21 关每关 10 条,少一条就说明某关踩进去永远是空的;
 *   ② 归属 —— 每条只挂在**一个**真实存在的区域上(标签写错 = 永远抽不到);
 *   ③ 已读优先 —— 同一关反复走,前十次不该重复读到同一条。
 */

/** 每关期望条数(文档口径):主线 10 条、支线副本 5 条 */
const PER_REGION = 10
const PER_SIDE = 5

describe('异闻表:覆盖与归属', () => {
  it('主线 21 关各 10 条、支线 12 关各 5 条(少一条就说明某关踩进去永远是空的)', () => {
    const missing: string[] = []
    for (const r of REGIONS) {
      const want = r.side ? PER_SIDE : PER_REGION
      const n = lorePoolOf(r.id).length
      if (n !== want) missing.push(`${r.id} 有 ${n} 条,应为 ${want}`)
    }
    expect(missing, `这些关的异闻数不对:${missing.join(', ')}`).toEqual([])
  })

  it('总数 = 21×10 + 12×5 = 270(改条数必须同时改这句,防止悄悄漏写)', () => {
    expect(REGION_LORE.length).toBe(270)
  })

  it('每条异闻都指向一个真实存在的区域(标签不许写错)', () => {
    const ids = new Set(REGIONS.map((r) => r.id))
    const bad: string[] = []
    for (const e of REGION_LORE) {
      const tags = e.tags.filter((t) => t.startsWith('region_lore_'))
      expect(tags.length, `${e.id} 没有 region_lore_ 标签`).toBe(1)
      const regionId = tags[0].slice('region_lore_'.length)
      if (!ids.has(regionId)) bad.push(`${e.id}→${regionId}`)
    }
    expect(bad, `这些异闻挂在不存在的区域上:${bad.join(', ')}`).toEqual([])
  })

  it('id 唯一、标题不重复', () => {
    expect(new Set(REGION_LORE.map((e) => e.id)).size).toBe(REGION_LORE.length)
    expect(new Set(REGION_LORE.map((e) => e.title)).size).toBe(REGION_LORE.length)
  })

  it('全部并入 EVENTS,eventDef 能查到(否则弹窗渲染不出来)', () => {
    for (const e of REGION_LORE) {
      expect(EVENTS.includes(e), `${e.id} 不在 EVENTS 里`).toBe(true)
      expect(eventDef(e.id)?.id).toBe(e.id)
    }
  })
})

describe('异闻表:单条质量', () => {
  // 下限取 20:异闻是「一句话的怪事」,落笔多在一个短句 + 一处细节(实测 22~30 字占四成),
  // 硬凑到 30 会把句子写成灌水。真正的质量线在「有具体物件 / 不点题」,不是字数。
  it('正文 20~100 字,不含换行(弹窗里是一段,不是一块)', () => {
    for (const e of REGION_LORE) {
      const len = e.text.trim().length
      expect(len, `${e.id} 正文只有 ${len} 字,像没写完`).toBeGreaterThanOrEqual(20)
      expect(len, `${e.id} 正文 ${len} 字,弹窗放不下`).toBeLessThanOrEqual(100)
      expect(e.text.includes('\n'), `${e.id} 正文含换行`).toBe(false)
    }
  })

  it('每条恰好两个选项,且至少一个是默认项(autoConfirm 要有落点)', () => {
    for (const e of REGION_LORE) {
      expect(e.choices.length, `${e.id} 选项数不是 2`).toBe(2)
      expect(e.choices.some((c) => c.isDefault), `${e.id} 没有默认项`).toBe(true)
      for (const c of e.choices) {
        expect(c.label.length, `${e.id} 有空标签`).toBeGreaterThan(0)
        expect(c.outcomes.length, `${e.id} 的「${c.label}」没有结果`).toBeGreaterThan(0)
        for (const o of c.outcomes) {
          expect(o.text.length).toBeGreaterThan(0)
          expect(o.effects.length).toBeGreaterThan(0)
        }
      }
    }
  })

  it('两个选项的效果不同(否则「贪 or 稳」是假的)', () => {
    const same: string[] = []
    for (const e of REGION_LORE) {
      const sig = (i: number) => JSON.stringify(e.choices[i].outcomes[0].effects)
      if (sig(0) === sig(1)) same.push(e.id)
    }
    expect(same, `这些异闻的两个选项给的东西一模一样:${same.join(', ')}`).toEqual([])
  })

  it('带代价的条目占比 > 0.5(「贪」这一支必须真有可能吃亏)', () => {
    const BAD = new Set(['injury', 'poison', 'wound_light', 'wound_heavy'])
    const risky = REGION_LORE.filter((e) =>
      e.choices.some((c) => c.outcomes.some((o) => o.effects.some((f) => f.type === 'buff' && BAD.has(f.id))))
    )
    expect(risky.length / REGION_LORE.length).toBeGreaterThan(0.5)
  })
})

describe('抽池:已读优先排除', () => {
  const first = { pick: <T,>(list: readonly T[]): T => list[0] }

  it('没读过时,抽的是池里第一条', () => {
    const pool = lorePoolOf('r_qingyun')
    expect(pickRegionLore('r_qingyun', first, [])?.id).toBe(pool[0].id)
  })

  it('已读的会被跳过:读掉前 9 条后,只剩第 10 条', () => {
    const pool = lorePoolOf('r_qingyun')
    const seen = pool.slice(0, 9).map((e) => e.id)
    expect(pickRegionLore('r_qingyun', first, seen)?.id).toBe(pool[9].id)
  })

  it('全读完了才允许重复(退回整池)', () => {
    const pool = lorePoolOf('r_qingyun')
    const seen = pool.map((e) => e.id)
    expect(pickRegionLore('r_qingyun', first, seen)?.id).toBe(pool[0].id)
  })

  it('没有异闻的未知区域返回 undefined,不抛', () => {
    expect(pickRegionLore('r_not_exist', first, [])).toBeUndefined()
  })
})
