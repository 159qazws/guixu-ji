import { beforeEach, describe, expect, it } from 'vitest'
import {
  VEIN_PATTERNS, VEIN_RESONANCE_AT, VEIN_RESONANCES, VEIN_TOTAL_CAPACITY,
  veinPatternMods, veinPatternsUnlocked, veinMods, veinResonanceMods, veinResonancesUnlocked
} from '@/data/veins'
import { freshStores } from '@/utils/test-setup'
import { useDongfu } from '@/stores/dongfu'

// 脉纹:总点数 30/60/90 三档路标。档位是「平的」——点亮即全额,
// 不随点数线性涨(线性涨会悄悄改写「主 70 / 副 30」的每点价值)。

describe('脉纹:结构', () => {
  it('三档阈值Ascending且都在总容量内', () => {
    expect(VEIN_PATTERNS.map((p) => p.at)).toEqual([30, 60, 90])
    expect(VEIN_PATTERNS[VEIN_PATTERNS.length - 1].at).toBeLessThanOrEqual(VEIN_TOTAL_CAPACITY)
  })

  it('脉纹只用灵脉自己那几个属性键(全域底子,不开新口子)', () => {
    const veinKeys = new Set(['cultivationSpeed', 'dropRate', 'luck', 'breakthroughRate'])
    for (const p of VEIN_PATTERNS) {
      for (const k of Object.keys(p.mods)) expect(veinKeys.has(k), `档位「${p.name}」用了脉外键 ${k}`).toBe(true)
    }
  })
})

describe('脉纹:veinPatternMods 边界', () => {
  it('0 点/空对象:无奖励', () => {
    expect(veinPatternMods({})).toEqual({})
    expect(veinPatternMods({ gather: 0, craft: 0 })).toEqual({})
    expect(veinPatternsUnlocked({})).toEqual([])
  })

  it('29 点:差一点,不亮', () => {
    expect(veinPatternMods({ gather: 29 })).toEqual({})
  })

  it('恰好 30:平价点亮第一档', () => {
    expect(veinPatternMods({ gather: 30 })).toEqual({ cultivationSpeed: 0.02 })
  })

  it('31 点:档位是平的,不随点数再涨', () => {
    expect(veinPatternMods({ gather: 31 })).toEqual({ cultivationSpeed: 0.02 })
  })

  it('总点数跨脉累计:29+1 也算点亮', () => {
    expect(veinPatternMods({ gather: 29, craft: 1 })).toEqual({ cultivationSpeed: 0.02 })
  })

  it('60 点:前两档叠加', () => {
    expect(veinPatternMods({ gather: 60 })).toEqual({
      cultivationSpeed: 0.02,
      dropRate: 0.03,
      luck: 0.03
    })
  })

  it('90 点:三档全亮', () => {
    expect(veinPatternMods({ gather: 90 })).toEqual({
      cultivationSpeed: 0.02,
      dropRate: 0.03,
      luck: 0.03,
      breakthroughRate: 0.02
    })
  })

  it('100 点(贴近真实分布 主40/副30/副30):全档', () => {
    expect(veinPatternMods({ gather: 40, craft: 30, alchemy: 30 })).toEqual({
      cultivationSpeed: 0.02,
      dropRate: 0.03,
      luck: 0.03,
      breakthroughRate: 0.02
    })
  })

  it('超过总容量(防御:纯函数不该炸,档位照常全亮)', () => {
    expect(veinPatternMods({ gather: 120 })).toEqual({
      cultivationSpeed: 0.02,
      dropRate: 0.03,
      luck: 0.03,
      breakthroughRate: 0.02
    })
  })

  it('与逐点加成互不干扰:脉纹是额外一层,不改 veinMods', () => {
    const points = { gather: 30 }
    expect(veinMods(points)).toEqual({ cultivationSpeed: 0.18 }) // 30 × 0.006
    expect(veinPatternMods(points)).toEqual({ cultivationSpeed: 0.02 })
  })
})

// 共振:两脉各自 ≥20 才通气。脉纹奖励「总量」,共振奖励「组合」——两层互不挤占。

/** 多对共振叠加是浮点连加,逐键 closeTo 才稳(单对场景仍用 toEqual 精确断言) */
function expectModsClose(actual: Record<string, number>, expected: Record<string, number>) {
  expect(Object.keys(actual).sort()).toEqual(Object.keys(expected).sort())
  for (const [k, v] of Object.entries(expected)) expect(actual[k]).toBeCloseTo(v, 12)
}

describe('共振:结构', () => {
  it('四脉两两组合共 6 对,不重不漏', () => {
    expect(VEIN_RESONANCES.length).toBe(6)
    const pairs = VEIN_RESONANCES.map((r) => [...r.pair].sort().join('+'))
    expect(new Set(pairs).size).toBe(6)
  })

  it('阈值 20 与脉纹档 30/60/90 错开(两层不共用一个刻度)', () => {
    expect(VEIN_RESONANCE_AT).toBe(20)
    expect(VEIN_PATTERNS.map((p) => p.at)).not.toContain(VEIN_RESONANCE_AT)
  })

  it('共振 mods 只用灵脉自己那几个属性键(不开新口子)', () => {
    const veinKeys = new Set(['cultivationSpeed', 'dropRate', 'luck', 'breakthroughRate'])
    for (const r of VEIN_RESONANCES) {
      for (const k of Object.keys(r.mods)) expect(veinKeys.has(k), `共振「${r.name}」用了脉外键 ${k}`).toBe(true)
    }
  })
})

describe('共振:veinResonanceMods 边界', () => {
  it('空对象/0 点:安全无奖励', () => {
    expect(veinResonanceMods({})).toEqual({})
    expect(veinResonanceMods({ gather: 0, craft: 0, alchemy: 0, insight: 0 })).toEqual({})
    expect(veinResonancesUnlocked({})).toEqual([])
  })

  it('恰达 20/20:点亮(阈值含等号)', () => {
    expect(veinResonanceMods({ gather: 20, insight: 20 })).toEqual({
      cultivationSpeed: 0.02,
      breakthroughRate: 0.002
    })
  })

  it('缺一不亮:19/20 与 20/19 都不通气', () => {
    expect(veinResonanceMods({ gather: 20, insight: 19 })).toEqual({})
    expect(veinResonanceMods({ gather: 19, insight: 20 })).toEqual({})
    expect(veinResonancesUnlocked({ gather: 20, insight: 19 })).toEqual([])
  })

  it('单脉独高不算:主脉 70 灌满、副脉全空,一对都不亮', () => {
    expect(veinResonanceMods({ gather: 70 })).toEqual({})
  })

  it('双副脉 20+20 可达(主 40 + 双副 20,总 80):三对齐亮', () => {
    expectModsClose(veinResonanceMods({ gather: 40, craft: 20, alchemy: 20 }), {
      cultivationSpeed: 0.015, // 聚灵×百炼
      dropRate: 0.035, // 百炼×药王 0.015 + 聚灵×百炼 0.01 + 聚灵×药王 0.01
      luck: 0.025 // 百炼×药王 0.015 + 聚灵×药王 0.01
    })
  })

  it('满投 100(主 40 副 20×3):六对全亮', () => {
    const points = { gather: 40, craft: 20, alchemy: 20, insight: 20 }
    expect(veinResonancesUnlocked(points).length).toBe(6)
    expectModsClose(veinResonanceMods(points), {
      cultivationSpeed: 0.045, // 0.02 + 0.015 + 0.01
      dropRate: 0.035, // 0.015 + 0.01 + 0.01
      luck: 0.035, // 0.015 + 0.01 + 0.01
      breakthroughRate: 0.0055 // 0.002 + 0.002 + 0.0015
    })
  })

  it('与脉纹/逐点叠加互不干扰:三层各算各的', () => {
    const points = { gather: 30, insight: 20 } // 总 50:脉纹只亮第一档
    expect(veinPatternMods(points)).toEqual({ cultivationSpeed: 0.02 })
    expect(veinResonanceMods(points)).toEqual({ cultivationSpeed: 0.02, breakthroughRate: 0.002 })
    expect(veinMods(points)).toEqual({ cultivationSpeed: 0.18, breakthroughRate: 0.03 }) // 30×0.006 + 20×0.0015
  })
})

describe('共振:并入 panelMods(单一出口,派生值不落盘)', () => {
  beforeEach(() => freshStores())

  it('点亮后面板拿得到,短板退回 19 后那份奖励随之消失', () => {
    const dong = useDongfu()
    dong.veinPoints = { gather: 20, insight: 20 }
    // 叩关率 = 逐点 20×0.0015(0.03) + 共振 0.002 = 0.032
    expect(dong.panelMods.breakthroughRate).toBeCloseTo(0.032, 12)
    dong.veinPoints = { gather: 20, insight: 19 }
    // 只剩逐点那份 0.0285 —— 共振不落盘,点数一退奖励即散
    expect(dong.panelMods.breakthroughRate).toBeCloseTo(0.0285, 12)
  })
})
