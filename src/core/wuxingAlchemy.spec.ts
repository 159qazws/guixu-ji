import { beforeEach, describe, expect, it } from 'vitest'
import { PILLS_SPEC, pillSpecById, type PillSpec } from '@/data/tables/pillsSpec'
import { KE, SHENG, WUXING_REFINE } from '@/data/tables/wuxing'
import {
  autoAssign, buildStacks, canCook, combine, cook, picksToCost, PURITY_REFERENCE,
  recipePurity, refine, UNSTABLE_FAIL_RATE, weekKey, type HerbStack
} from './wuxingAlchemy'
import { HERBS, herbDef, isHerbMaterialId } from '@/data/herbs'
import { freshStores } from '@/utils/test-setup'
import { useDongfu } from '@/stores/dongfu'
import { useInventory } from '@/stores/inventory'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { cookWuxing, takeWuxingPill } from '@/core/pillService'
import { buildPlayerSnap } from '@/core/playerSnap'
import { gn, gnValue } from '@/utils/gnum'
import { WEEKLY_PILL_LIMIT } from '@/data/tables/battleConst'

// 五行炼丹(规格书 §9.3 / §9.4 / §9.5):无丹方、药草按五行配伍、相生相克提纯、每周 3 次刹车。

const fullStock = (): HerbStack[] =>
  HERBS.map((h) => ({ id: h.id, wuxing: h.wuxing, purity: h.basePurity, count: 99 }))

describe('五行炼丹:丹药全表与「同丹异草」', () => {
  it('§9.4 全表 22 张丹方齐', () => {
    expect(PILLS_SPEC.length).toBe(22)
  })

  it('满仓药草下,22 张丹方的五行灵气需求皆可被满足', () => {
    const stock = fullStock()
    for (const spec of PILLS_SPEC) {
      expect(canCook(stock, spec), `${spec.name} 不可配伍`).toBe(true)
    }
  })

  it('同一味丹可由不同药草炼出 —— 决策空间来自「用哪种草」', () => {
    const spec = pillSpecById('longhu')!
    const a = buildStacks({ sanqiucao: 1 })
    const b = buildStacks({ longdan: 1 })
    expect(canCook(a, spec)).toBe(true)
    expect(canCook(b, spec)).toBe(true)
    const oa = cook(spec, a)
    const ob = cook(spec, b)
    expect(oa.assignment[0][0].id).toBe('sanqiucao')
    expect(ob.assignment[0][0].id).toBe('longdan')
    // 品阶不同 → 纯度不同 → 药效不同(设计灵魂:草的选择影响强度)
    expect(oa.purity).not.toBe(ob.purity)
    expect(oa.effect.attackFlat).not.toBe(ob.effect.attackFlat)
  })

  it('药草不足或纯度不达门槛则不可开炼', () => {
    const spec = pillSpecById('longhu')!
    expect(canCook(buildStacks({}), spec)).toBe(false)
    // 构造一个低于门槛的存货(门槛 60,药草纯度 62 改不动,故压低 count 之外用假规格验证纯度线)
    const high: PillSpec = { ...spec, herbs: [{ wuxing: '土', count: 1, minPurity: 99 }] }
    expect(canCook(buildStacks({ sanqiucao: 1 }), high)).toBe(false)
  })
})

describe('五行炼丹:相生相克提纯三态', () => {
  it('相生(木生火):火方 = 主 + 辅×0.8', () => {
    const r = refine({ wuxing: '木', purity: 100 }, { wuxing: '火', purity: 50 })
    expect(r.wuxing).toBe('火')
    expect(r.purity).toBeCloseTo(100 + 50 * WUXING_REFINE.shengKeepSecond, 12)
  })

  it('相克(木克土):被克方 = 主×1.5', () => {
    const r = refine({ wuxing: '木', purity: 100 }, { wuxing: '土', purity: 50 })
    expect(r.wuxing).toBe('土')
    expect(r.purity).toBeCloseTo(100 * WUXING_REFINE.keKeepFirstMult, 12)
  })

  it('无关:纯度不变(×1.0)', () => {
    const r = refine({ wuxing: '木', purity: 100 }, { wuxing: '金', purity: 50 })
    expect(r.wuxing).toBe('木')
    expect(r.purity).toBeCloseTo(100 * WUXING_REFINE.unrelatedKeep, 12)
  })

  it('系数与相生相克矩阵一律读 tables/wuxing(不留魔法数字)', () => {
    expect(WUXING_REFINE.shengKeepSecond).toBe(0.8)
    expect(WUXING_REFINE.keKeepFirstMult).toBe(1.5)
    expect(WUXING_REFINE.unrelatedKeep).toBe(1.0)
    expect(SHENG['木']).toBe('火')
    expect(KE['木']).toBe('土')
  })

  it('combine 同气叠加、异气取优(相克提纯可被利用)', () => {
    expect(combine({ wuxing: '木', purity: 40 }, { wuxing: '木', purity: 30 })).toEqual({ wuxing: '木', purity: 70 })
    // 木克土:把金(高纯度)置于克方,可提纯木方
    const c = combine({ wuxing: '金', purity: 100 }, { wuxing: '木', purity: 40 })
    expect(c.wuxing).toBe('木')
    expect(c.purity).toBeCloseTo(150, 12)
  })
})

describe('五行炼丹:效果 = 基础值 × 纯度系数', () => {
  it('单方纯度即药草纯度,效果按纯度系数缩放', () => {
    const spec = pillSpecById('longhu')!
    const pure = herbDef('sanqiucao')!.basePurity
    const out = cook(spec, buildStocks([{ id: 'sanqiucao', count: 1 }]))
    expect(out.ok).toBe(true)
    expect(out.purity).toBeCloseTo(pure / PURITY_REFERENCE, 12)
    expect(out.effect.attackFlat).toBeCloseTo(spec.baseEffect.attackFlat * out.purity, 12)
  })

  it('纯度越高,药效越强(单调)', () => {
    const spec = pillSpecById('longhu')!
    const low = cook(spec, buildStocks([{ id: 'sanqiucao', count: 1 }]))
    const high = cook(spec, buildStocks([{ id: 'yuquan', count: 1 }]))
    expect(high.purity).toBeGreaterThan(low.purity)
    expect(high.effect.attackFlat).toBeGreaterThan(low.effect.attackFlat)
  })

  it('多方配伍走同一纯度系数出口', () => {
    const spec = pillSpecById('shuanglong')!
    const stacks = buildStocks([{ id: 'qianxing', count: 2 }, { id: 'renshen', count: 1 }])
    expect(canCook(stacks, spec)).toBe(true)
    const assign = autoAssign(stacks, spec)!
    const purity = recipePurity(spec, assign, stacks)
    const out = cook(spec, stacks, () => 1, assign)
    expect(out.purity).toBeCloseTo(purity, 12)
    expect(out.effect.attackFlat).toBeCloseTo(spec.baseEffect.attackFlat * purity, 12)
    // 扣料账:2 千星 + 1 人参
    expect(picksToCost(assign)).toEqual({ qianxing: 2, renshen: 1 })
  })
})

describe('五行炼丹:不稳定丹的炼制失败', () => {
  it('不稳定丹在失败判定命中时炸裂(药力尽散),否则成丹', () => {
    const spec = pillSpecById('shenxing')!
    expect(spec.stability).toBe('unstable')
    const stacks = buildStocks([{ id: 'renshen', count: 2 }, { id: 'sanqiucao', count: 1 }])
    expect(canCook(stacks, spec)).toBe(true)
    const fail = cook(spec, stacks, () => 0)
    expect(fail.failed).toBe(true)
    expect(fail.effect).toEqual({})
    const ok = cook(spec, stacks, () => 1)
    expect(ok.failed).toBe(false)
    expect(Object.keys(ok.effect).length).toBeGreaterThan(0)
    expect(UNSTABLE_FAIL_RATE).toBeGreaterThan(0)
  })

  it('稳定丹不掷失败(即便 rng 给 0)', () => {
    const spec = pillSpecById('longhu')!
    expect(spec.stability).toBe('stable')
    expect(cook(spec, buildStocks([{ id: 'sanqiucao', count: 1 }]), () => 0).failed).toBe(false)
  })
})

describe('五行炼丹:每周服用上限与跨周重置', () => {
  const week1 = Date.UTC(2026, 0, 5, 12) // 2026-01-05 周一
  const week2 = Date.UTC(2026, 0, 12, 12) // 2026-01-12 周一

  beforeEach(() => freshStores())

  it('周 key 按 ISO 周生成,跨周不同', () => {
    expect(weekKey(week1)).not.toBe(weekKey(week2))
    expect(weekKey(week1)).toMatch(/^2026-W\d{2}$/)
  })

  it('每周至多 3 次,达上限不再记数;跨周自动清零', () => {
    const dong = useDongfu()
    for (let i = 0; i < WEEKLY_PILL_LIMIT; i++) {
      expect(dong.recordPillTaken(week1)).toBe(true)
    }
    expect(dong.pillTaken).toBe(WEEKLY_PILL_LIMIT)
    expect(dong.recordPillTaken(week1)).toBe(false)
    expect(dong.canTakePill(week1)).toBe(false)
    // 跨周:周 key 变 → 清零
    expect(dong.canTakePill(week2)).toBe(true)
    expect(dong.pillTaken).toBe(0)
    expect(dong.recordPillTaken(week2)).toBe(true)
  })
})

describe('灵田:按时间戳离线生长', () => {
  beforeEach(() => freshStores())

  it('灵土开拓 → 买种子 → 播种记成熟时刻 → 到点收获', () => {
    const dong = useDongfu()
    const res = useResources()
    const inv = useInventory()
    res.addStone(gn(1000))

    // 灵土来自奇遇兑换,再开拓
    expect(dong.exchangeSoil(1).ok).toBe(true)
    expect(inv.materialCount('lingtu')).toBe(1)
    expect(dong.openPlot().ok).toBe(true)
    expect(dong.plots.length).toBe(1)

    // 买 1 品种子并播种
    expect(dong.buySeed('seed_sanqiucao').ok).toBe(true)
    const t0 = 1_000_000_000_000
    expect(dong.plantSeed(0, 'seed_sanqiucao', t0).ok).toBe(true)
    const growMs = herbDef('sanqiucao')!.growSeconds * 1000
    expect(dong.plots[0].readyAt).toBe(t0 + growMs)

    // 未到点不可收;到点即收(期间无任何在线 tick —— 生长是时间戳的,离线同样成立)
    expect(dong.harvestPlot(0, t0 + growMs - 1).ok).toBe(false)
    expect(dong.harvestPlot(0, t0 + growMs).ok).toBe(true)
    expect(inv.materialCount('sanqiucao')).toBe(1)
    expect(dong.plots[0].herbId).toBe('')
  })
})

describe('坏档自愈与白名单', () => {
  beforeEach(() => freshStores())

  it('药草/种子/灵土 id 属合法材料键', () => {
    expect(isHerbMaterialId('sanqiucao')).toBe(true)
    expect(isHerbMaterialId('seed_sanqiucao')).toBe(true)
    expect(isHerbMaterialId('lingtu')).toBe(true)
    expect(isHerbMaterialId('not_a_thing')).toBe(false)
  })

  it('inventory 保留药草账、剔除脏 id', () => {
    const inv = useInventory()
    inv.materials = { sanqiucao: 3, not_a_thing: 5, lingtu: 2 }
    inv.sanitize()
    expect(inv.materials).toEqual({ sanqiucao: 3, lingtu: 2 })
  })

  it('dongfu 每周丹数与灵田坏档被夹正/清理', () => {
    const dong = useDongfu()
    dong.pillTaken = 999
    dong.plots = [
      { soil: '灵土', seedId: 'seed_sanqiucao', herbId: 'sanqiucao', plantedAt: 1000, readyAt: 50 },
      { soil: '灵土', seedId: 'seed_不存在', herbId: 'x', plantedAt: 1, readyAt: 2 }
    ] as never
    dong.sanitize()
    expect(dong.pillTaken).toBe(WEEKLY_PILL_LIMIT)
    expect(dong.plots.length).toBe(2)
    expect(dong.plots[0].herbId).toBe('sanqiucao')
    // 成熟时刻早于播种 → 按播种补齐
    expect(dong.plots[0].readyAt).toBe(1000 + herbDef('sanqiucao')!.growSeconds * 1000)
    // 不认的种子 → 清成空地块
    expect(dong.plots[1].seedId).toBe('')
  })
})

/** 便捷构造:从 id/count 列表构建药草条目(纯度/五行取自表) */
function buildStocks(list: { id: string; count: number }[]): HerbStack[] {
  const counts: Record<string, number> = {}
  for (const { id, count } of list) counts[id] = count
  return buildStacks(counts)
}

describe('五行炼丹:药力接线(§9.3/§9.4)—— 服下的药力真有去处', () => {
  beforeEach(() => freshStores())

  /** 直接摆一枚已炼成的丹(纯度可指定),跳过炼丹材料流程 */
  function givePill(id: string, purity = 1) {
    const dong = useDongfu()
    useInventory().addPill(id, 1)
    dong.recordBrew(id, purity)
    return dong
  }

  it('攻击绝对值(龙虎丹 +10)→ pillFlats 并抬升面板 attack', () => {
    const player = usePlayer()
    const before = gnValue(player.finalStats.attack)
    const dong = givePill('longhu')
    expect(takeWuxingPill('longhu').ok).toBe(true)
    expect(dong.pillFlats.attack).toBeCloseTo(10, 6)
    expect(gnValue(player.finalStats.attack)).toBeGreaterThan(before)
  })

  it('纯度系数缩放药力:同味丹纯度 0.5 → 半分药力(§9.3)', () => {
    const dong = givePill('longhu', 0.5)
    takeWuxingPill('longhu')
    expect(dong.pillFlats.attack).toBeCloseTo(5, 6)
  })

  it('最终伤害(太玄丹)与技能真元消耗(通玄丹)进战斗快照', () => {
    givePill('taixuan'); givePill('tongxuan')
    expect(takeWuxingPill('taixuan').ok).toBe(true)
    expect(takeWuxingPill('tongxuan').ok).toBe(true)
    const snap = buildPlayerSnap()
    const mods = snap.mods as Record<string, number>
    expect(mods.finalDamage).toBeCloseTo(0.001, 9)
    expect(mods.skillCostPct).toBeCloseTo(-0.02, 9)
  })

  it('除咒丹 → 快照 levelDownPenalty = 1(等级差减免,§2.2)', () => {
    givePill('chuzhou')
    takeWuxingPill('chuzhou')
    expect(buildPlayerSnap().levelDownPenalty).toBeCloseTo(1, 9)
  })

  it('伤魂丹「致伤 +10」:点值按 1 点 = 0.1% 换算,入 woundBonus 轴(§2.1)', () => {
    const dong = givePill('shanghun')
    const r = takeWuxingPill('shanghun')
    expect(r.ok).toBe(true)
    expect(r.pending).toEqual([])
    expect(dong.pillPowers.wound).toBeCloseTo(0.01, 9)
    expect(dong.pillPanelMods.woundBonus).toBeCloseTo(0.01, 9)
  })

  it('仍未接线的效果键不入账,并如实回报 pending(辟神丹·境界威压)', () => {
    const dong = givePill('bishen')
    const r = takeWuxingPill('bishen')
    expect(r.ok).toBe(true)
    expect(r.pending).toContain('realmPressure')
    expect(dong.pillPowers.realmPressure).toBeUndefined()
  })

  it('炼丹即存纯度、服用才入账;队列服完即清', () => {
    const dong = useDongfu(); const inv = useInventory()
    dong.levels.alchemy = 1
    inv.addMaterial('sanqiucao', 1)
    const out = cookWuxing('longhu')
    expect(out).toBeTruthy()
    expect(dong.pillBrews.longhu?.length).toBe(1)
    expect(dong.pillBrews.longhu![0]).toBeCloseTo(out!.purity, 12)
    expect(dong.pillPowers.attackFlat ?? 0).toBe(0) // 炼制不入账 —— 服用才入账
    expect(takeWuxingPill('longhu').ok).toBe(true)
    expect(dong.pillBrews.longhu).toBeUndefined()
    expect(dong.pillPowers.attackFlat).toBeCloseTo(10 * out!.purity, 9)
  })

  it('每周 3 次刹车:第 4 枚不扣药、不入账', () => {
    const dong = useDongfu(); const inv = useInventory()
    inv.addPill('longhu', 4)
    for (let i = 0; i < WEEKLY_PILL_LIMIT; i++) expect(takeWuxingPill('longhu').ok).toBe(true)
    expect(inv.pills.longhu).toBe(4 - WEEKLY_PILL_LIMIT)
    expect(takeWuxingPill('longhu').ok).toBe(false)
    expect(inv.pills.longhu).toBe(4 - WEEKLY_PILL_LIMIT) // 未扣药
    expect(dong.pillPowers.attackFlat).toBeCloseTo(30, 6) // 只入账 3 枚
  })

  it('转世随皮囊散去:待服存丹与已入账药力一并清空', () => {
    const dong = givePill('longhu', 0.5)
    takeWuxingPill('longhu')
    expect(dong.pillPowers.attackFlat).toBeCloseTo(5, 6)
    dong.resetForRebirth()
    expect(dong.pillPowers).toEqual({})
    expect(dong.pillBrews).toEqual({})
  })
})
