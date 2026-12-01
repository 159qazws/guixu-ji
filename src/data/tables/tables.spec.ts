import { describe, expect, it } from 'vitest'
import {
  ACTION_COST, CRIT_DECAY_PER_LEVEL, CRIT_DMG_DECAY_PER_LEVEL, DAILY_BATTLE_CAP, MAX_ROUNDS,
  SIGN_GUARANTEE_LING, SIGN_GUARANTEE_XIAN, SIGN_STAR_MAX, TEMPER_MAX, TREASURE_MAX_LV, WEEKLY_PILL_LIMIT,
  YUAN_PER_XIAN
} from '@/data/tables/battleConst'
import { SKILLS } from '@/data/tables/skills'
import { allResistOf, BOSSES } from '@/data/tables/bosses'
import { PILLS_SPEC, PILL_EFFECT_ROUTE, PILL_EFFECT_UNWIRED } from '@/data/tables/pillsSpec'
import { KE, refinePurity, SHENG, WUXING, type Wuxing } from '@/data/tables/wuxing'
import { MAPS } from '@/data/tables/maps'
import { REALMS_SPEC } from '@/data/tables/realmsSpec'
import { CURRENCIES } from '@/data/tables/currencies'
import { EXP_PER_BATTLE_REF, expToNext, LV_MAX, totalExpTo } from '@/data/tables/levels'

// 验收锚点 A/B/E(规格书 §21.3 / §9.4 / §22 / §9.3)

describe('M1 数值表 · 硬数字与数据完整性', () => {
  it('A. 八个硬数字与规格书 §21.3 完全一致', () => {
    expect([
      MAX_ROUNDS, ACTION_COST, DAILY_BATTLE_CAP, WEEKLY_PILL_LIMIT,
      SIGN_GUARANTEE_LING, SIGN_GUARANTEE_XIAN, SIGN_STAR_MAX, TREASURE_MAX_LV, TEMPER_MAX, YUAN_PER_XIAN
    ]).toEqual([25, 2000, 3000, 3, 101, 501, 25, 35, 40, 100000])
  })

  it('A. 暴击等级衰减幅度 > 爆伤等级衰减幅度(§2.2 红线)', () => {
    expect(CRIT_DECAY_PER_LEVEL).toBeGreaterThan(CRIT_DMG_DECAY_PER_LEVEL)
  })

  it('B. 22 张丹方齐,含除咒丹/玄叱丹/太玄丹/升仙丹四味关键丹', () => {
    expect(PILLS_SPEC.length).toBe(22)
    const ids = PILLS_SPEC.map((p) => p.id)
    for (const id of ['chuzhou', 'xuanchi', 'taixuan', 'shengxian']) expect(ids).toContain(id)
    expect(PILLS_SPEC.find((p) => p.id === 'chuzhou')!.baseEffect.levelDiff).toBe(-1)
    expect(PILLS_SPEC.find((p) => p.id === 'xuanchi')!.baseEffect.armorPen).toBe(0.006)
    expect(PILLS_SPEC.find((p) => p.id === 'taixuan')!.baseEffect.finalDamage).toBe(0.001)
    expect(PILLS_SPEC.find((p) => p.id === 'shengxian')!.baseEffect.allAbilityFlat).toBe(1)
    // 每张丹方都有五行需求;至少有一味「不稳定」丹(§9.4)
    for (const p of PILLS_SPEC) expect(p.herbs.length).toBeGreaterThan(0)
    expect(PILLS_SPEC.some((p) => p.stability === 'unstable')).toBe(true)
    expect(WEEKLY_PILL_LIMIT).toBe(3)
  })

  it('B. 每个技能 yuanCost 恒为 2000(§3.1)', () => {
    expect(SKILLS.length).toBeGreaterThan(10)
    for (const s of SKILLS) expect(s.yuanCost).toBe(ACTION_COST)
  })

  /**
   * 丹药可信度红线:「有数据、没去处」不许悄悄存在。
   * 每个效果键要么在接线表里(有真实消费端),要么在待接登记里(界面会标出);
   * 且 pendingWiring 必须与「实际未接线的键」逐字一致 —— 接好了不摘、没接却标了,都算骗人。
   */
  it('B. 丹药效果键非"已接线"即"待接",pendingWiring 与实际一致', () => {
    for (const p of PILLS_SPEC) {
      const keys = Object.keys(p.baseEffect)
      for (const k of keys) {
        expect(!!PILL_EFFECT_ROUTE[k] || PILL_EFFECT_UNWIRED.has(k),
          `${p.name} 的效果键 ${k} 既未接线、也未登记待接`).toBe(true)
      }
      const expected = keys.filter((k) => PILL_EFFECT_UNWIRED.has(k)).sort()
      expect((p.pendingWiring ?? []).slice().sort(), `${p.name} 的 pendingWiring 与实际待接键不一致`).toEqual(expected)
    }
    // 每个待接键都得真有丹方在用,否则是死登记
    for (const k of PILL_EFFECT_UNWIRED) {
      expect(PILLS_SPEC.some((p) => k in p.baseEffect), `待接键 ${k} 没有任何丹方使用`).toBe(true)
    }
    // 接线表里的键也必须有出处,否则是死接线
    for (const k of Object.keys(PILL_EFFECT_ROUTE)) {
      expect(PILLS_SPEC.some((p) => k in p.baseEffect), `接线键 ${k} 没有任何丹方使用`).toBe(true)
    }
  })

  it('B. 散财童子 speed=1 且魅惑抗性=50(§3.3/§12.1)', () => {
    const boss = BOSSES.find((b) => b.id === 'sancaitongzi')!
    expect(boss.speed).toBe(1)
    expect(boss.resist.魅惑).toBe(50)
    expect(boss.level).toBe(30)
    expect(boss.unlocksAt).toBe(15)
    expect(boss.roundLimit).toBe(MAX_ROUNDS)
    expect(allResistOf(boss).全抗性).toBe(50)
  })

  it('B. BOSS 抗性按「每阶 +25%」严格递增(§22)', () => {
    expect(BOSSES.length).toBeGreaterThanOrEqual(5)
    for (let i = 1; i < BOSSES.length; i++) {
      expect(BOSSES[i].resist.魅惑).toBeGreaterThan(BOSSES[i - 1].resist.魅惑)
    }
  })

  it('B. 48 张地图:凡界 32 + 仙界 16(§10.2,按 12 阶 × 每阶 4 张扩表)', () => {
    expect(MAPS.length).toBe(48)
    expect(MAPS.filter((m) => m.realm === '凡界').length).toBe(32)
    expect(MAPS.filter((m) => m.realm === '仙界').length).toBe(16)
    for (const m of MAPS) {
      expect(m.floors).toBeGreaterThan(0)
      expect(m.tier).toBeGreaterThanOrEqual(1)
      expect(m.tier).toBeLessThanOrEqual(12)
    }
  })

  it('B. 12 段境界;真仙未开放;仙界数值照抄 §4.2', () => {
    expect(REALMS_SPEC.length).toBe(12)
    expect(REALMS_SPEC.find((r) => r.id === 'zhenxian')!.open).toBe(false)
    expect(REALMS_SPEC.find((r) => r.id === 'dujie')!.stageCount).toBe(9)
    const xianren = REALMS_SPEC.find((r) => r.id === 'xianren')!
    expect(xianren.world).toBe('仙界')
    expect(xianren.cultivationNeeded).toBe(10_000_000) // 仙人 1→2 阶需 1000 万修为
    expect(REALMS_SPEC.find((r) => r.id === 'tianxian')!.cultivationNeeded).toBe(50_000_000) // 天仙 1→2 阶 5000 万
  })

  it('B. 11 种货币(§13.1)', () => {
    expect(CURRENCIES.length).toBe(11)
  })

  it('B. 155 级经验曲线终点约束 = 每日 3000 次打怪到顶(§4.3/§22)', () => {
    expect(LV_MAX).toBe(155)
    for (let lv = 1; lv < LV_MAX - 1; lv++) {
      expect(expToNext(lv + 1)).toBeGreaterThanOrEqual(expToNext(lv))
    }
    const target = DAILY_BATTLE_CAP * EXP_PER_BATTLE_REF
    expect(Math.abs(totalExpTo(LV_MAX) - target) / target).toBeLessThan(0.01)
    expect(expToNext(LV_MAX)).toBe(0)
  })

  it('E. 五行相生环 5 边闭合(木→火→土→金→水→木)', () => {
    let cur: Wuxing = '木'
    const seen = new Set<Wuxing>([cur])
    for (let i = 0; i < 5; i++) { cur = SHENG[cur]; seen.add(cur) }
    expect(cur).toBe('木')
    expect(seen.size).toBe(WUXING.length)
  })

  it('E. 五行相克环 5 边闭合(木克土→土克水→水克火→火克金→金克木)', () => {
    let cur: Wuxing = '木'
    const seen = new Set<Wuxing>([cur])
    for (let i = 0; i < 5; i++) { cur = KE[cur]; seen.add(cur) }
    expect(cur).toBe('木')
    expect(seen.size).toBe(WUXING.length)
  })

  it('E. 相生 木生火 → 火方纯度 = 主 + 辅 × 0.8(§9.3)', () => {
    const r = refinePurity({ wuxing: '木', purity: 100 }, { wuxing: '火', purity: 50 })
    expect(r.wuxing).toBe('火')
    expect(r.purity).toBeCloseTo(100 + 50 * 0.8, 6)
  })

  it('E. 相克 木克土 → 土方纯度 = 主 × 1.5(§9.3)', () => {
    const r = refinePurity({ wuxing: '木', purity: 100 }, { wuxing: '土', purity: 50 })
    expect(r.wuxing).toBe('土')
    expect(r.purity).toBeCloseTo(100 * 1.5, 6)
  })

  it('E. 无关配伍 → 纯度不变(§22 补齐值 1.0)', () => {
    const r = refinePurity({ wuxing: '木', purity: 100 }, { wuxing: '水', purity: 50 })
    expect(r.purity).toBeCloseTo(100, 6)
  })
})
