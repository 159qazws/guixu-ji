import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRandom, type RandomService } from '@/utils/random'
import {
  rollLinggen, profileFromLegacy, APTITUDE_FLOOR_STEP,
  impurityOf, impurityFactor, impurityBreakthroughPenalty, growthMultOf, IMPURITY_BT_MAX
} from './linggenGen'
import {
  rootElements, gongfaAffinity, fortuneAffinity, fortuneAffinityOfTags, fortuneLine, tribulationRelief
} from './linggenAffinity'
import { ELEMENT_AFFINITY, ELEMENTS } from '@/data/linggen'
import { pickEvent, type EventContext } from './eventEngine'
import { EVENTS } from '@/data/events'
import { BT_RATE_FLOOR } from '@/data/constants'
import { breakthroughBaseRate } from './formulas'
import { breakthroughInfo } from './breakthrough'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { useGame } from '@/stores/game'
import type { LinggenProfile, SpiritRoot } from '@/types'

describe('灵根生成', () => {
  it('牌面合法:1~5 根、资质 40~100、成长倍率正且有界、有称号', () => {
    const rng = createRandom(2024)
    for (let i = 0; i < 500; i++) {
      const p = rollLinggen(rng)
      expect(p.roots.length).toBeGreaterThanOrEqual(1)
      expect(p.roots.length).toBeLessThanOrEqual(5)
      for (const r of p.roots) {
        expect(ELEMENTS[r.element]).toBeTruthy()
        expect(r.aptitude).toBeGreaterThanOrEqual(40)
        expect(r.aptitude).toBeLessThanOrEqual(100)
      }
      expect(p.growthMult).toBeGreaterThan(0.3)
      expect(p.growthMult).toBeLessThanOrEqual(5)
      expect(p.gradeName.length).toBeGreaterThan(1)
    }
  })

  it('元素不重复(一副牌里不会出现两根同样的元素根)', () => {
    const rng = createRandom(13)
    for (let i = 0; i < 300; i++) {
      const els = rollLinggen(rng).roots.map((r) => r.element)
      expect(new Set(els).size).toBe(els.length)
    }
  })

  it('转世资质保底生效', () => {
    const rng = createRandom(7)
    for (let i = 0; i < 200; i++) {
      const floor = 5 * APTITUDE_FLOOR_STEP
      for (const r of rollLinggen(rng, floor).roots) expect(r.aptitude).toBeGreaterThanOrEqual(40 + floor - 1)
    }
  })

  it('多根受惩罚:五杂的平均成长倍率低于单根', () => {
    const rng = createRandom(99)
    let one = 0, oneN = 0, five = 0, fiveN = 0
    for (let i = 0; i < 4000; i++) {
      const p = rollLinggen(rng)
      if (p.roots.length === 1) { one += p.growthMult; oneN++ }
      if (p.roots.length === 5) { five += p.growthMult; fiveN++ }
    }
    expect(one / Math.max(1, oneN)).toBeGreaterThan(five / Math.max(1, fiveN))
  })

  it('旧档兼容:单元素 id 能补成一副画像', () => {
    const p = profileFromLegacy('fire')
    expect(p.roots.length).toBe(1)
    expect(p.roots[0].element).toBe('fire')
    expect(p.gradeName.length).toBeGreaterThan(1)
  })
})

describe('灵根亲和(逐项取最大,不累加)', () => {
  const roots = (...els: string[]): SpiritRoot[] =>
    els.map((element) => ({ element: element as SpiritRoot['element'], aptitude: 80 }))

  it('同源增益:元素在牌面里才给倍率,否则为 1(不惩罚)', () => {
    const r = roots('fire')
    expect(gongfaAffinity('fire', r)).toBeGreaterThan(1)
    expect(gongfaAffinity('metal', r)).toBe(1)
    expect(fortuneAffinity('fire', r)).toBeGreaterThan(1)
    expect(fortuneAffinity(undefined, r)).toBe(1)
  })

  it('不叠加:多根覆盖同一劫时取最大,而非把系数加起来', () => {
    // metal 0.5、dark 0.45:两根都解 ironbody。取最大 → 0.5;若求和则为 0.95
    const one = tribulationRelief(roots('metal'), 'ironbody')
    const many = tribulationRelief(roots('metal', 'dark'), 'ironbody')
    expect(many.shieldRestore).toBeCloseTo(one.shieldRestore, 10)
    expect(many.shieldRestore).toBeLessThan(0.5 + 0.45)
  })

  it('解法通道限定劫型:不对口的灵根在此劫下无额外通道', () => {
    // 木灵根解 backflow,不解 thunder
    expect(tribulationRelief(roots('wood'), 'backflow').healRestore).toBeGreaterThan(0)
    expect(tribulationRelief(roots('wood'), 'thunder').reductionToResist).toBe(0)
  })

  it('混沌通吃:各劫都有通道,但都不登峰', () => {
    const kinds = ['thunder', 'backflow', 'soulrend', 'ironbody', 'heavy'] as const
    for (const k of kinds) {
      const r = tribulationRelief(roots('chaos'), k)
      const sum = r.shieldRestore + r.healRestore + r.frontLoadEase + r.reductionToResist
      expect(sum).toBeGreaterThan(0)
    }
  })

  it('rootElements 去重且保留元素集合', () => {
    expect(rootElements(roots('fire', 'fire', 'metal'))).toEqual(['fire', 'metal'])
    expect(rootElements(undefined)).toEqual([])
  })
})

describe('灵根杂度:根数 × 质差', () => {
  const apt = (element: string, a: number): SpiritRoot => ({ element: element as SpiritRoot['element'], aptitude: a })
  const FIVE = ['metal', 'wood', 'water', 'fire', 'earth']
  const evenRoots = (n: number, a = 70): SpiritRoot[] => FIVE.slice(0, n).map((el) => apt(el, a))

  it('单根杂度恒为最低档(混沌与旧档补全画像也一样),不吃任何惩罚', () => {
    expect(impurityOf([apt('metal', 40)])).toBe(0)
    expect(impurityOf([apt('metal', 100)])).toBe(0)
    expect(impurityOf([apt('chaos', 90)])).toBe(0)
    expect(impurityOf(profileFromLegacy('fire').roots)).toBe(0)
    expect(impurityFactor(0)).toBe(1)
    expect(impurityBreakthroughPenalty(profileFromLegacy('wood').roots)).toBe(0)
  })

  it('根数越杂杂度越高:修炼倍率单调走低,全 70 的「整齐」五杂被压到单根一半以下', () => {
    for (let n = 1; n < 5; n++) {
      expect(impurityOf(evenRoots(n + 1))).toBeGreaterThan(impurityOf(evenRoots(n)))
      expect(growthMultOf(evenRoots(n + 1))).toBeLessThan(growthMultOf(evenRoots(n)))
    }
    // 数值锚:全 70 单根 ×1.98,全 70 五杂 ×0.72(旧公式约 ×1.05)—— 杂度这次真的痛
    expect(growthMultOf(evenRoots(1))).toBeCloseTo(1.98, 2)
    expect(growthMultOf(evenRoots(5))).toBeCloseTo(0.72, 2)
    expect(growthMultOf(evenRoots(5))).toBeLessThan(growthMultOf(evenRoots(1)) * 0.55)
  })

  it('质差也算杂:两根 95/45 比两根 70/70 更杂、倍率更低(均值相同)', () => {
    const even = evenRoots(2)
    const uneven = [apt('metal', 95), apt('wood', 45)]
    expect(impurityOf(uneven)).toBeGreaterThan(impurityOf(even))
    expect(growthMultOf(uneven)).toBeLessThan(growthMultOf(even))
  })

  it('变异根:质差减半缓解但不免疫,×1.2 奖励不被质差吃掉', () => {
    const plain = [apt('metal', 95), apt('wood', 45)]
    const mutant = [apt('thunder', 95), apt('wood', 45)]
    expect(impurityOf(mutant)).toBeGreaterThan(0) // 缓解 ≠ 豁免
    expect(impurityOf(mutant)).toBeLessThan(impurityOf(plain)) // 质差减半
    expect(growthMultOf(mutant)).toBeGreaterThan(growthMultOf(plain)) // 稀有奖励仍在
  })

  it('混沌单根不吃杂度惩罚:rollLinggen 的混沌分支倍率保持万法母源价', () => {
    let chaos: LinggenProfile | null = null
    for (let seed = 1; seed < 4000 && !chaos; seed++) {
      const p = rollLinggen(createRandom(seed))
      if (p.roots[0]?.element === 'chaos') chaos = p
    }
    expect(chaos).not.toBeNull()
    const r = chaos!.roots[0]
    expect(r.aptitude).toBeGreaterThanOrEqual(85)
    // 万法母源价:1.6 × (apt/60) × 1.5,不引入任何杂度折减
    expect(chaos!.growthMult).toBeCloseTo(1.6 * 1.5 * (r.aptitude / 60), 2)
    expect(impurityOf(chaos!.roots)).toBe(0)
    expect(impurityBreakthroughPenalty(chaos!.roots)).toBe(0)
  })

  it('突破削减随杂度单调、有上界,纯削减扣不穿 BT_RATE_FLOOR', () => {
    expect(impurityBreakthroughPenalty(evenRoots(1))).toBe(0)
    for (let n = 1; n < 5; n++) {
      expect(impurityBreakthroughPenalty(evenRoots(n + 1))).toBeGreaterThan(impurityBreakthroughPenalty(evenRoots(n)))
    }
    expect(impurityBreakthroughPenalty(evenRoots(5))).toBeLessThanOrEqual(IMPURITY_BT_MAX)
    // 任何合法基础率都经得起满档杂度削减,地板由突破侧钳制兜底
    expect(breakthroughBaseRate(false, 9) - impurityBreakthroughPenalty(evenRoots(5))).toBeGreaterThan(BT_RATE_FLOOR)
  })

  it('突破率经真实结算口随杂度下降(与 UI 预估同一行代码)', () => {
    freshStores()
    useGame().startNow(0)
    const player = usePlayer()
    player.major = 0
    player.sub = 8
    player.initCharacter('试法者', { roots: evenRoots(1), gradeName: '天灵根', growthMult: growthMultOf(evenRoots(1)) })
    const pure = breakthroughInfo().rate
    player.initCharacter('试法者', { roots: evenRoots(5), gradeName: '杂灵根', growthMult: growthMultOf(evenRoots(5)) })
    const impure = breakthroughInfo().rate
    expect(impure).toBeLessThan(pure)
    expect(impure).toBeCloseTo(pure - impurityBreakthroughPenalty(evenRoots(5)), 10)
    expect(impure).toBeGreaterThanOrEqual(BT_RATE_FLOOR)
  })
})

/** 仓库根:下面那条接线守卫要直接读生产调用点,不靠 self-report */
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')

describe('灵根机缘:同源际遇更常找上门(已接进抽际遇)', () => {
  const roots = (...els: SpiritRoot['element'][]): SpiritRoot[] => els.map((element) => ({ element, aptitude: 80 }))

  it('tags 亲和:只有元素标签参与,多根取最大不叠加,混沌通吃', () => {
    const water = roots('water')
    expect(fortuneAffinityOfTags(['water'], water)).toBe(ELEMENT_AFFINITY.water.fortuneWeight)
    // 地形/主题标签不参与:水边 ≠ 水属性
    expect(fortuneAffinityOfTags(['general', 'waterside'], water)).toBe(1)
    // 火水双根:取最大,不是 2.5 + 2.5
    const both = roots('water', 'fire')
    expect(fortuneAffinityOfTags(['water', 'fire'], both))
      .toBe(Math.max(ELEMENT_AFFINITY.water.fortuneWeight, ELEMENT_AFFINITY.fire.fortuneWeight))
    expect(fortuneAffinityOfTags(['water'], both)).toBe(ELEMENT_AFFINITY.water.fortuneWeight)
    // 混沌万法母源:任何元素际遇都按混沌那条算,功法通道同一口径
    expect(fortuneAffinityOfTags(['water'], roots('chaos'))).toBe(ELEMENT_AFFINITY.chaos.fortuneWeight)
    expect(gongfaAffinity('water', roots('chaos'))).toBe(ELEMENT_AFFINITY.chaos.gongfaWeight)
    expect(fortuneAffinityOfTags(['water'], undefined)).toBe(1)
  })

  /** 捕权重假 rng:chance 恒 false(跳过奇缘),weighted 把每个候选的最终权重记下来 */
  function capturingWeights() {
    const runs: Array<Record<string, number>> = []
    const rng = {
      next: () => 0,
      chance: () => false,
      float: (lo: number) => lo,
      int: (lo: number) => lo,
      pick: <T,>(arr: readonly T[]) => arr[0],
      weighted: <T,>(arr: readonly T[], weightOf: (it: T) => number) => {
        const rec: Record<string, number> = {}
        for (const it of arr) rec[(it as { id: string }).id] = weightOf(it)
        runs.push(rec)
        return arr[0]
      }
    } as unknown as RandomService
    return { rng, runs }
  }

  const ctx = (rootsList?: EventContext['roots']): EventContext =>
    ({ major: 9, luckPct: 0, stoneOwned: 0, seenOnceIds: [], roots: rootsList })

  it('抽际遇真的按灵根加权:同源事件 ×亲和,无元素标签的事件原样不动', () => {
    const waterEv = EVENTS.find((e) =>
      e.tags.includes('water') && !e.tags.includes('chain') &&
      (e.minMajor ?? 0) <= 9 && !e.requireChainDone && !e.requireCompanion && !e.once
    )
    expect(waterEv, '找不到任何可入池的水系际遇,加权无从验证').toBeTruthy()

    const plain = capturingWeights()
    pickEvent(ctx(), ['water'], plain.rng)
    const aligned = capturingWeights()
    pickEvent(ctx(roots('water')), ['water'], aligned.rng)

    const w0 = plain.runs[0][waterEv!.id]
    expect(w0).toBeGreaterThan(0)
    expect(aligned.runs[0][waterEv!.id])
      .toBeCloseTo(w0 * ELEMENT_AFFINITY.water.fortuneWeight, 8)

    // 对照:同一池里没有元素标签的事件,不能被「水灵根」顺带抬高
    const plainOnly = EVENTS.find((e) =>
      plain.runs[0][e.id] !== undefined && !e.tags.some((t) => t in ELEMENTS)
    )
    expect(plainOnly, '普通池里找不到无元素标签的事件,做不了对照').toBeTruthy()
    expect(aligned.runs[0][plainOnly!.id]).toBeCloseTo(plain.runs[0][plainOnly!.id], 8)
  })

  it('机缘一句话:只说方向,不把倍率写成数字', () => {
    expect(fortuneLine(roots('water', 'fire'))).toContain('水')
    expect(fortuneLine(roots('water', 'fire'))).toContain('火')
    expect(fortuneLine(roots('chaos'))).toContain('诸道')
    expect(fortuneLine(undefined)).toBe('')
    expect(fortuneLine(roots('water'))).not.toMatch(/\d/)
  })

  it('在线与离线都传同一副 roots,且这句倾向在建号页/人物页都露出来', () => {
    const read = (p: string) => readFileSync(join(ROOT, p), 'utf8')
    expect(read('src/core/gridExplore.ts'), '在线诸域没把灵根交给际遇引擎').toContain('roots: player.linggen.roots')
    expect(read('src/core/settle/offline.ts'), '离线代拍板没把灵根交给际遇引擎').toContain('roots: player.roots')
    expect(read('src/core/offline.ts'), '离线适配层没把 roots 送进纯结算').toContain('roots: player.linggen.roots')
    expect(read('src/views/character/PanelTab.vue'), '人物页没露出灵根机缘倾向').toContain('data-linggen-fortune')
    expect(read('src/views/CreateView.vue'), '建号页没露出灵根机缘倾向').toContain('{{ fortune }}')
  })
})
