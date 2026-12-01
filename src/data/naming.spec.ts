import { describe, expect, it } from 'vitest'
import { GONGFA } from '@/data/gongfa'
import { EQUIPMENT_TEMPLATES } from '@/data/equipment'
import { PETS } from '@/data/pets'
import { ENEMIES } from '@/data/enemies'

// 跨作重名纪律:归墟纪要避开同类作品的**独创名**,免得两边的名字混在一起。
//
// 注意区分两类:
//   · 通用术语(炼气/筑基/金丹/洞府/灵田……)是全行业共用的,保留才像修仙题材;
//   · 独创名(功法名 / 装备名 / 灵兽名)必须自成一系 —— 这些是作品的辨识度所在。
//
// 本测试只锁「独创名」这一类,并把允许的通用词白名单显式写出(Epic:白名单必须可见)。

const ORIGINAL_GONGFA_NAMES = [
  '太玄一气', '木灵缠绕', '焚天火', '寒潮', '庚金剑气', '山岳压顶', '紫霄神雷', '风刃千重',
  '冰封千里', '大光明拳', '噬魂', '混沌一击', '九霄雷劫', '炼神返虚', '无量寿光', '御虚仙光',
  '神霄神雷', '混元一炁', '玄仙一气', '金阙剑气', '太乙金光', '天关神兵', '神王御极', '神帝临尘',
  '开天一击', '本源一炁'
]

/** 原作装备名里辨识度高的那批(通用词如「戒指」不算) */
const ORIGINAL_EQUIP_NAMES = [
  '青竹剑', '玄铁重剑', '黑风剑', '寒锋剑', '妖骨长刀', '战痕刀', '星辰冠', '玄武甲',
  '星罗法衣', '落霞巾', '霜纹护腕', '凝霜符', '平安符', '桃木簪', '麻布道袍'
]

/** 原作独创的灵兽 / 敌人名 */
const ORIGINAL_FORBIDDEN = ['青羽灵狐', '雪背小龟', '赤火雀', '三足金蟾', '摇光鹿', '独角妖狼', '三尾灵狐']

describe('跨作命名区分', () => {
  it('功法名不与原作重合', () => {
    const mine = GONGFA.map((g) => g.name)
    const clash = mine.filter((n) => ORIGINAL_GONGFA_NAMES.includes(n))
    expect(clash).toEqual([])
  })

  it('功法招式名也不与原作功法名重合', () => {
    const skills = GONGFA.map((g) => g.skill?.name).filter(Boolean) as string[]
    const clash = skills.filter((n) => ORIGINAL_GONGFA_NAMES.includes(n))
    expect(clash).toEqual([])
  })

  it('装备名不与原作重合', () => {
    const mine = EQUIPMENT_TEMPLATES.map((t) => t.name)
    const clash = mine.filter((n) => ORIGINAL_EQUIP_NAMES.includes(n))
    expect(clash).toEqual([])
  })

  it('灵兽 / 敌人名不与原作独创名重合', () => {
    const mine = [...PETS.map((p) => p.name), ...ENEMIES.map((e) => e.name)]
    const clash = mine.filter((n) => ORIGINAL_FORBIDDEN.includes(n))
    expect(clash).toEqual([])
  })

  it('功法名不与原作重合(含新增功法)', () => {
    // 对全表逐条比对 —— 不锁「字根白名单」(那只是把当时的命名习惯写死,
    // 一加新功法就假报警),而是锁「与原作不重名」这条真正要守的纪律。
    for (const g of GONGFA) {
      expect(ORIGINAL_GONGFA_NAMES).not.toContain(g.name)
      if (g.skill) expect(ORIGINAL_GONGFA_NAMES).not.toContain(g.skill.name)
    }
  })

  it('功法名在本作内不重复(名字要有分辨力)', () => {
    const names = GONGFA.map((g) => g.name)
    expect(new Set(names).size).toBe(names.length)
  })
})
