import { describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { useInventory } from '@/stores/inventory'
import { profileFromLegacy } from '@/core/linggenGen'
import { generateEquipment } from '@/core/equipGen'
import { buildPlayerSnap } from '@/core/playerSnap'
import { makeEnemySnap, resolveCombat } from '@/core/combat'
import { createRandom } from '@/utils/random'
import { gnMulN } from '@/utils/gnum'
import { regionDef } from '@/data/regions'
import { dangerFactor } from '@/core/exploration'
import { ENEMIES, enemyDef } from '@/data/enemies'
import { SLOTS } from '@/data/slots'

// 首领「多阶段 + 阶段技能池」(P0-2)的守卫。
//
// 这一段守的是「首领不是血厚的怪」:每个首领至少两段,每段有自己的招式,
// 且阶段招式必须真换掉 —— 与敌表上的基础池重名就等于没换。
//
// 数据侧全表扫;引擎侧真打一场,确认换池与场面播报确实落了地
// (写在表里没人读,是本项目最常复发的一类问题)。

const BOSSES = ENEMIES.filter((e) => e.isBoss)

describe('首领阶段:数据侧', () => {
  it('首领共 33 个:21 主线 + 12 支线(余波章新增守姓者/提灯人/空白之墙/守船人/引潮人/借名人)', () => {
    expect(BOSSES.length).toBe(33)
    expect(BOSSES.filter((b) => b.id.startsWith('e_side_')).length, '支线首领数量').toBe(12)
    expect(BOSSES.filter((b) => !b.id.startsWith('e_side_')).length, '主线首领数量').toBe(21)
  })

  it('每个首领至少 2 段,且阈值单调下压、落在 (0,1)', () => {
    for (const b of BOSSES) {
      const ph = b.phases ?? []
      expect(ph.length, `${b.name} 只有 ${ph.length} 段`).toBeGreaterThanOrEqual(2)
      let last = 1
      for (const p of ph) {
        expect(p.hpThreshold, `${b.name}「${p.label}」阈值 ${p.hpThreshold}`).toBeGreaterThan(0)
        expect(p.hpThreshold, `${b.name}「${p.label}」阈值 ${p.hpThreshold}`).toBeLessThan(last)
        last = p.hpThreshold
      }
      // 末段太晚 = 玩家还没看见就散场了
      expect(last, `${b.name} 末段阈值 ${last} —— 血快见底才换招,玩家看不到`).toBeGreaterThanOrEqual(0.15)
    }
  })

  // 每段允许留一两手「老招式」(首领的看家本事不该换个阶段就忘),
  // 但一段里**必须至少有一手新的** —— 否则就是照抄基础池,阶段等于没做。
  it('每段都有非空技能池,且至少一手新招(与基础池不重名)', () => {
    for (const b of BOSSES) {
      const base = new Set(b.skills.map((s) => s.name))
      const fresh = new Set<string>()
      for (const p of b.phases ?? []) {
        const pool = p.skills ?? []
        expect(pool.length, `${b.name}「${p.label}」阶段没有技能`).toBeGreaterThan(0)
        const novel = pool.filter((s) => !base.has(s.name))
        expect(novel.length, `${b.name}「${p.label}」整池照抄基础招式 —— 换了个寂寞`).toBeGreaterThan(0)
        for (const s of novel) fresh.add(s.name)
        // 权重/倍率为 0 或负数会让加权抽永远抽不到
        for (const s of pool) {
          expect(s.name.length, `${b.name}「${p.label}」有未命名技能`).toBeGreaterThan(0)
          expect(s.rate, `${b.name}「${p.label}」的「${s.name}」权重 ${s.rate}`).toBeGreaterThan(0)
          expect(s.mult, `${b.name}「${p.label}」的「${s.name}」倍率 ${s.mult}`).toBeGreaterThan(0)
        }
      }
      expect(fresh.size, `${b.name} 四段下来只多了 ${fresh.size} 手新招`).toBeGreaterThanOrEqual(2)
    }
  })

  it('每段都配了场面播报(once.text),数值项在安全区间', () => {
    for (const b of BOSSES) {
      for (const p of b.phases ?? []) {
        const once = p.once
        expect(once, `${b.name}「${p.label}」没有场面播报 —— 换招了玩家看不出`).toBeDefined()
        expect(once!.text.trim().length, `${b.name}「${p.label}」播报太短`).toBeGreaterThanOrEqual(8)
        expect(once!.text.includes('\n'), `${b.name}「${p.label}」播报含换行`).toBe(false)
        // 按「自身总血量的比例」,上界 0.4:再高就是打不死的墙
        if (once!.heal !== undefined) {
          expect(once!.heal, `${b.name}「${p.label}」回血 ${once!.heal}`).toBeGreaterThan(0)
          expect(once!.heal, `${b.name}「${p.label}」回血 ${once!.heal} 过高`).toBeLessThanOrEqual(0.4)
        }
        if (once!.shield !== undefined) {
          expect(once!.shield, `${b.name}「${p.label}」护盾 ${once!.shield}`).toBeGreaterThan(0)
          expect(once!.shield, `${b.name}「${p.label}」护盾 ${once!.shield} 过高`).toBeLessThanOrEqual(0.4)
        }
      }
    }
  })
})

describe('首领阶段:引擎侧真的换池了', () => {
  function equipped(major: number, tier: number, rank = 3) {
    freshStores()
    const p = usePlayer()
    p.initCharacter('x', profileFromLegacy('fire'))
    p.major = major; p.sub = 9
    const inv = useInventory(); inv.unlocked = true
    let i = 0
    for (const s of SLOTS) {
      const it = generateEquipment(tier, createRandom(11 + i * 17), rank)
      inv.items.push(it); inv.equipped[s.id] = it.uid; i++
    }
    return p
  }

  /**
   * 打一场该区首领。气血 ×5 才够走完两段 —— 原速下满装玩家四回合就了结了,
   * 阶段刚播完就散场,换池根本来不及出招(这是「写了没人看见」的第二种形态)。
   */
  function fightBoss(regionId: string, seed = 4242) {
    const region = regionDef(regionId)!
    equipped(region.minMajor, region.tier)
    const ps = buildPlayerSnap()
    const def = enemyDef(region.boss)
    const e = makeEnemySnap(def, dangerFactor(region))
    const res = resolveCombat(ps, { ...e, maxHp: gnMulN(e.maxHp, 5) }, createRandom(seed))
    return { def, res }
  }

  it('首领打到一半会播阶段标语,并用上阶段招式(断角荒狼)', () => {
    const { def, res } = fightBoss('r_qingyun')
    const text = res.log.map((l) => l.text).join('\n')
    const labels = (def.phases ?? []).map((p) => `「${p.label}」`)
    expect(labels.some((l) => text.includes(l)), `战报里没有任何阶段标语:\n${text.slice(0, 600)}`).toBe(true)
    // 阶段招式名必须真出现在战报里 —— 否则换池只写在数据里,玩家看不见
    const phaseNames = (def.phases ?? []).flatMap((p) => (p.skills ?? []).map((s) => s.name))
    expect(phaseNames.some((n) => text.includes(n)), `阶段招式一个都没用上:\n${text.slice(0, 600)}`).toBe(true)
  })

  it('场面播报(first once.text)会出现在战报里', () => {
    const { def, res } = fightBoss('r_qingyun')
    const text = res.log.map((l) => l.text).join('\n')
    const onceTexts = (def.phases ?? []).map((p) => p.once?.text).filter(Boolean) as string[]
    expect(onceTexts.length).toBeGreaterThan(0)
    expect(onceTexts.some((t) => text.includes(t)), `场面播报没进战报:\n${text.slice(0, 600)}`).toBe(true)
  })
})
