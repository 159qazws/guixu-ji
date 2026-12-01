import { describe, expect, it } from 'vitest'
import { ENEMIES } from '@/data/enemies'

// 敌表技能权重的**量纲**守卫。
//
// 为什么要单独立一条:combat 里抽招是 `rng.weighted([{...普攻 rate: 55}, ...pool], s => s.rate)`,
// 也就是 rate 是「与普攻同量纲的权重」,不是概率。2026-10-19 之前全表写的是 0.3 这类小数,
// 发动率 ≈ 0.3/(55+0.3) ≈ 0.5% —— 71 种敌人的招式名两年来一次都没真正打出来过,
// 而**没有任何一条测试会因此变红**,因为「不发动」不违反任何断言。
//
// 这条守卫的作用就是让「不发动」变得刺眼:小数写法直接红。

/** 与 combat 里普攻的 55 同量纲;低于 5 就基本抽不到 */
const MIN_RATE = 5
/** 权重上限:超过普攻太多会让敌人几乎每回合都放招 */
const MAX_RATE = 60

describe('敌表技能:权重口径', () => {
  it('所有招式(基础池 + 阶段池)的 rate 都是 [5,60] 的整数', () => {
    const bad: string[] = []
    for (const e of ENEMIES) {
      const pools: { where: string; skills: typeof e.skills }[] = [{ where: '基础', skills: e.skills }]
      for (const p of e.phases ?? []) pools.push({ where: `阶段「${p.label}」`, skills: p.skills ?? [] })
      for (const pool of pools) {
        for (const s of pool.skills) {
          if (s.rate < MIN_RATE || s.rate > MAX_RATE || !Number.isInteger(s.rate)) {
            bad.push(`${e.name} ${pool.where}「${s.name}」rate=${s.rate}`)
          }
        }
      }
    }
    expect(bad, `这些技能的权重口径不对(应写 5~60 的整数,写成 0.x 就永远抽不到):${bad.slice(0, 8).join(', ')}`)
      .toEqual([])
  })

  it('至少有招式权重能压过普攻的一半 —— 否则等于没有招式', () => {
    // 55 是普攻权重;某招式权重 <27 时,单看这一手就不足 1/3 出场率。
    // 不要求每个都高(低权重的大招是设计),但全表必须有一批「主力招式」。
    const strong = ENEMIES.flatMap((e) => e.skills)
      .filter((s) => s.rate >= 27).length
    expect(strong, `全表只有 ${strong} 手招式权重 ≥27`).toBeGreaterThan(20)
  })
})
