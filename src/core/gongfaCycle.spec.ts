import { describe, expect, it } from 'vitest'
import {
  CYCLE_MAX_SLOTS, CYCLE_NI_DAMAGE_PCT, CYCLE_NI_RECOIL_PCT, CYCLE_SHENG_TAIL_PCT,
  GONGFA_ELEMENTS, cycleCapacity, elementOfGongfa, elementOfSkill, keOf, shengOf
} from '@/data/gongfaCycles'
import { GONGFA } from '@/data/gongfa'
import {
  cycleCandidates, cycleDamageMult, cycleRecoilLoss, describeCycle, resolveCycle, toCombatCycle
} from './gongfaCycle'

// F-01 验收:40 部功法零遗漏;相生/相克按顺序结算;层数封顶;预览与战斗乘区同源。

describe('gongfaCycles 数据', () => {
  it('每部功法都有五行归属(零遗漏)', () => {
    const missing = GONGFA.filter((g) => !elementOfGongfa(g.id))
    expect(missing.map((g) => g.id)).toEqual([])
  })

  it('每部功法的起手式与秘术都能追到元素', () => {
    for (const g of GONGFA) {
      if (g.skill) expect(elementOfSkill(g.skill.name)).toBeTruthy()
      if (g.mystic) expect(elementOfSkill(g.mystic.skill.name)).toBeTruthy()
    }
  })

  it('元素表覆盖 40 部,且五行齐全', () => {
    expect(Object.keys(GONGFA_ELEMENTS)).toHaveLength(40)
    expect(new Set(Object.values(GONGFA_ELEMENTS))).toEqual(new Set(['metal', 'wood', 'water', 'fire', 'earth']))
  })

  it('相生/相克是同一套闭环', () => {
    expect(shengOf('wood')).toBe('fire')
    expect(shengOf('fire')).toBe('earth')
    expect(shengOf('earth')).toBe('metal')
    expect(shengOf('metal')).toBe('water')
    expect(shengOf('water')).toBe('wood')
    expect(keOf('wood')).toBe('earth')
    expect(keOf('earth')).toBe('water')
    expect(keOf('water')).toBe('fire')
    expect(keOf('fire')).toBe('metal')
    expect(keOf('metal')).toBe('wood')
  })

  it('境界解锁格数:3/4/5', () => {
    expect(cycleCapacity(0)).toBe(3)
    expect(cycleCapacity(2)).toBe(4)
    expect(cycleCapacity(4)).toBe(5)
    expect(cycleCapacity(12)).toBe(CYCLE_MAX_SLOTS)
  })
})

describe('resolveCycle', () => {
  // 烬流反扑(火)→ 石壁遮身(土)是相生;烬流反扑(火)→ 铁骨冲撞(金)是相克
  const sheng = ['gf_jinliu', 'gf_cangshi']
  const ke = ['gf_jinliu', 'gf_xijin']

  it('相生:层数 +1,末端技能落链尾', () => {
    const r = resolveCycle(sheng, 3)
    expect(r.sheng).toBe(1)
    expect(r.ni).toBe(0)
    expect(r.tail).toBe('gf_cangshi')
    expect(r.links[0].kind).toBe('sheng')
  })

  it('相克:逆周天 +1,不给末端加成', () => {
    const r = resolveCycle(ke, 3)
    expect(r.sheng).toBe(0)
    expect(r.ni).toBe(1)
    expect(r.tail).toBeUndefined()
    expect(r.links[0].kind).toBe('ke')
  })

  it('重复、非字符串、未知招式、超容量一律清洗', () => {
    const r = resolveCycle(['gf_jinliu', 'gf_jinliu', 3, 'gf_missing', 'gf_cangshi', 'gf_xijin'], 2)
    expect(r.order).toEqual(['gf_jinliu', 'gf_cangshi'])
    expect(r.sheng).toBe(1)
  })

  it('available 传入时,未装备的旧招式被剔除', () => {
    const r = resolveCycle(['gf_jinliu', 'gf_cangshi'], 3, ['gf_jinliu'])
    expect(r.order).toEqual(['gf_jinliu'])
    expect(r.sheng).toBe(0)
    expect(toCombatCycle(r)).toBeUndefined()
  })

  it('层数封顶:相生最多 3、逆周天最多 2', () => {
    // 木→火→土→金→水 五格,4 条相生;层数封顶 3,但链本身仍是 4 条
    const five = ['gf_shixu', 'gf_jinliu', 'gf_cangshi', 'gf_xijin', 'gf_naxi']
    const r = resolveCycle(five, 5)
    expect(r.order).toHaveLength(5)
    expect(r.sheng).toBe(3)
    expect(r.links.filter((l) => l.kind === 'sheng').length).toBe(4)
  })

  it('不成链:返回 undefined,快照不挂字段', () => {
    const r = resolveCycle(['gf_jinliu', 'gf_lingchao'], 3) // 火→水,既非生也非克
    expect(r.sheng).toBe(0)
    expect(r.ni).toBe(0)
    expect(toCombatCycle(r)).toBeUndefined()
  })

  it('描述文本覆盖三种状态', () => {
    expect(describeCycle(resolveCycle([], 3)).length).toBeGreaterThan(0)
    expect(describeCycle(resolveCycle(sheng, 3))).toContain('相生 1')
    expect(describeCycle(resolveCycle(ke, 3))).toContain('逆周天 1')
    expect(describeCycle(resolveCycle(['gf_jinliu', 'gf_lingchao'], 3))).toContain('暂无增益')
  })
})

describe('cycleDamageMult / cycleRecoilLoss', () => {
  const cycle = { sheng: 2, ni: 1, tail: '测试招' }

  it('相生只抬链末端技能,其它技能只吃逆周天', () => {
    expect(cycleDamageMult(cycle, true, '测试招')).toBeCloseTo((1 + CYCLE_NI_DAMAGE_PCT) * (1 + CYCLE_SHENG_TAIL_PCT * 2))
    expect(cycleDamageMult(cycle, true, '别的招')).toBeCloseTo(1 + CYCLE_NI_DAMAGE_PCT)
    expect(cycleDamageMult(cycle, false, '测试招')).toBeCloseTo(1 + CYCLE_NI_DAMAGE_PCT)
  })

  it('无 cycle 时严格返回 1', () => {
    expect(cycleDamageMult(undefined, true, '任意')).toBe(1)
  })

  it('反噬按层数扣,保底 1 血', () => {
    expect(cycleRecoilLoss({ sheng: 0, ni: 2 }, 100)).toBeCloseTo(100 * CYCLE_NI_RECOIL_PCT * 2)
    expect(cycleRecoilLoss({ sheng: 0, ni: 2 }, 2)).toBeCloseTo(0.08)
    expect(cycleRecoilLoss(undefined, 100)).toBe(0)
  })
})

describe('cycleCandidates', () => {
  it('只列带五行的功法,重复定义按 id 去重', () => {
    const cands = cycleCandidates([...GONGFA, GONGFA[0]])
    expect(cands).toHaveLength(40)
    expect(cands.find((c) => c.id === 'gf_jinliu')).toEqual({
      id: 'gf_jinliu', name: '烬流吐纳法', element: 'fire'
    })
  })
})
