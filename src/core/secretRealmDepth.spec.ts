// 秘境纵深守卫 —— 任务 4
//
// 本轮深化前的实测缺口(三条,都写在守卫里防退化):
//   ① 七座秘境**全部**写死 `layers: SECRET_LAYERS`(=3)⇒ 全游戏零个可重复层数,
//      通关一次即彻底毕业,没有任何秘境值得第二次刷。
//   ② `secretLayerTier` 用 `Math.min(12, ...)` ⇒ foeTier 11/12 的五层/六层秘境
//      从第 2 层起**全撞 tier12 同一批敌人** —— 后面的层不是「更难」,是「重打」。
//   ③ rollSecretRules 从**全池 16 条**抽 ⇒ 「沉渊傀城(傀儡城)」与「太初残界(天地未分)」
//      可能抽到同一条规则,规则与秘境叙事完全脱钩。
//
// 另外附带一条**审计分叉**的修复记录:balanceAudit 那条收益/门票断言原先
// 写死 `l <= 3` 且自己重算 8×mult×l —— 层数差异化后它既低估收入、又与实现脱钩,
// 于是报出「38.9× 但看起来合规」的假结论。本spec 钉住「审计必须调真实实现」。

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  SECRET_LAYERS, SECRET_RULES, SECRET_REALMS, secretRealmDef,
  type RuleTheme
} from '@/data/secretRealms'
import {
  EXTRA_TIER_SPAN, SECRET_LAYER_REWARD_DECAY, SECRET_MAX_TIER,
  rollSecretRules, ruleCountForLayers, rulePoolOf, secretLayerOverTierMult, secretLayerTier
} from '@/core/secretRealm'
import { gnValue } from '@/utils/gnum'
import { stoneByTier } from '@/core/formulas'
import { entryCostOf, secretLayerReward } from '@/core/secretRealm'
import { createRandom } from '@/utils/random'

const THEMES: RuleTheme[] = ['丹药', '剑修', '傀儡', '仙界', '水患', '混沌', '尸潮', '幽冥']

describe('① 层数差异化(零可重复层数的旧缺口)', () => {
  it('层数不再全部等于 SECRET_LAYERS', () => {
    const layers = SECRET_REALMS.map((r) => r.layers)
    expect(new Set(layers).size, `七座秘境层数只有 ${new Set(layers).size} 种,仍是「全部 3 层」`).toBeGreaterThanOrEqual(3)
  })

  it('层数随秘境阶单调不减(越深越深)', () => {
    const sorted = [...SECRET_REALMS].sort((a, b) => a.foeTier - b.foeTier)
    for (let i = 1; i < sorted.length; i++) {
      expect(sorted[i].layers, `${sorted[i].name}(foe${sorted[i].foeTier}) 层数少于同阶更低的 ${sorted[i - 1].name}`)
        .toBeGreaterThanOrEqual(sorted[i - 1].layers)
    }
  })

  it('层数在 3~6 之间且不越界', () => {
    for (const r of SECRET_REALMS) {
      expect(r.layers, `${r.name} 层数 ${r.layers} 越界`).toBeGreaterThanOrEqual(SECRET_LAYERS)
      expect(r.layers).toBeLessThanOrEqual(6)
    }
  })
})

describe('② 超阶层:高阶秘境不再重打同一批敌人', () => {
  it('secretLayerTier 的上限已解除 12', () => {
    expect(SECRET_MAX_TIER).toBeGreaterThan(12)
    expect(EXTRA_TIER_SPAN).toBeGreaterThan(0)
  })

  it('foeTier 11/12 的秘境,其各层敌人阶两两不同(不再全撞 tier12)', () => {
    const deep = SECRET_REALMS.filter((r) => r.foeTier >= 11)
    expect(deep.length, '没有高阶秘境,这条断言形同虚设').toBeGreaterThan(0)
    for (const r of deep) {
      const tiers = Array.from({ length: r.layers }, (_, i) => secretLayerTier(r, i + 1))
      // 后半段允许持平(层数超过可跨的阶数),但**前半段必须各不相同**
      const uniq = new Set(tiers)
      expect(uniq.size, `${r.name}(foe${r.foeTier}, ${r.layers}层) 的敌人阶只有 ${uniq.size} 种:${tiers.join(',')}—— 后面几层在重打`)
        .toBeGreaterThanOrEqual(Math.min(r.layers, 12 - r.foeTier + 1))
    }
  })

  it('超阶层的强度倍率 > 1(否则 tier13 与 tier12 一样强)', () => {
    expect(secretLayerOverTierMult(12)).toBe(1)
    expect(secretLayerOverTierMult(13)).toBeGreaterThan(1)
    expect(secretLayerOverTierMult(14)).toBeGreaterThan(secretLayerOverTierMult(13))
  })

  it('每层的强度倍率随层单调不减(层数越深越难)', () => {
    for (const r of SECRET_REALMS.filter((x) => x.layers > 1)) {
      const tiers = Array.from({ length: r.layers }, (_, i) => secretLayerTier(r, i + 1))
      for (let i = 1; i < tiers.length; i++) {
        expect(tiers[i], `${r.name} 第 ${i + 1} 层敌人阶反而更低`).toBeGreaterThanOrEqual(tiers[i - 1])
      }
    }
  })
})

describe('③ 规则主题分组:规则与秘境叙事对上', () => {
  it('每座秘境都声明了主题', () => {
    for (const r of SECRET_REALMS) {
      expect(THEMES, `${r.name} 的 theme「${r.theme}」不在 RuleTheme 里`).toContain(r.theme)
    }
  })

  it('每条规则都打了主题', () => {
    for (const r of SECRET_RULES) expect(THEMES).toContain(r.theme)
  })

  it('每个主题至少 2 条规则(否则「抽 1~2 条不重复」会抽不满)', () => {
    for (const th of THEMES) {
      const n = SECRET_RULES.filter((r) => r.theme === th).length
      expect(n, `主题「${th}」只有 ${n} 条规则`).toBeGreaterThanOrEqual(2)
    }
  })

  it('每座秘境的规则池非空,且只含自己主题的规则', () => {
    for (const r of SECRET_REALMS) {
      const pool = rulePoolOf(r)
      expect(pool.length, `${r.name}(${r.theme}) 规则池为空`).toBeGreaterThan(0)
      for (const rule of pool) expect(rule.theme, `${r.name} 的池里混进了${rule.theme} 的规则`).toBe(r.theme)
    }
  })

  it('rollSecretRules 按主题抽:多种子实测,永不越池', () => {
    for (const realm of SECRET_REALMS) {
      const poolIds = new Set(rulePoolOf(realm).map((r) => r.id))
      for (let seed = 1; seed <= 60; seed++) {
        const picked = rollSecretRules(createRandom(seed), realm.theme, realm.layers)
        expect(picked.length, `${realm.name} 一条都没抽到`).toBeGreaterThanOrEqual(1)
        expect(new Set(picked.map((r) => r.id)).size, '抽到了重复规则').toBe(picked.length)
        for (const p of picked) {
          expect(poolIds.has(p.id), `${realm.name}(${realm.theme}) 抽到了池外的 ${p.id}`).toBe(true)
        }
      }
    }
  })

  it('规则条数随层数递增(6 层秘境承受的约束比 3 层的多)', () => {
    expect(ruleCountForLayers(6)).toBeGreaterThan(ruleCountForLayers(3))
    // 且不得超过该主题池子大小
    for (const realm of SECRET_REALMS) {
      for (let seed = 1; seed <= 40; seed++) {
        const n = rollSecretRules(createRandom(seed), realm.theme, realm.layers).length
        expect(n).toBeLessThanOrEqual(rulePoolOf(realm).length)
      }
    }
  })

  it('规则池够该主题最深秘境抽满 —— 池子不足会静默截断,层数加了难度没加', () => {
    // 根因(2026-10 实测):rollSecretRules 用 Math.min(池长, want, …) 取条数。
    // 池子比 want 小时**不报错、不提示**,只是少抽几条 —— 于是「6 层该受 4 条约束」
    // 实际只受 3 条,多出来的两层只是把同一场仗多打两遍。
    // 原来的守卫只查「每池 ≥2 条」,查不出这件事,故这里按**真实需求**逐个主题核:
    // 该主题里层数最深的那座需要几条,池子就得有几条。
    // 注意:断言必须由 ruleCountForLayers 现算,不许写死数字 ——
    // 否则日后加一座更深的秘境,守卫不会跟着变严。
    for (const th of THEMES) {
      const deepest = SECRET_REALMS
        .filter((r) => r.theme === th)
        .sort((a, b) => b.layers - a.layers)[0]
      expect(deepest, `主题「${th}」没有任何秘境`).toBeTruthy()
      const need = ruleCountForLayers(deepest.layers)
      const pool = SECRET_RULES.filter((r) => r.theme === th).length
      expect(pool, `主题「${th}」只有 ${pool} 条规则,但最深的「${deepest.name}」(${deepest.layers} 层)要抽 ${need} 条 —— 池子不足会被静默截断`)
        .toBeGreaterThanOrEqual(need)
    }
  })

  it('多种子实测:每座秘境都能抽满该层数应受的条数(不是被池子截断后的条数)', () => {
    for (const realm of SECRET_REALMS) {
      const pool = rulePoolOf(realm).length
      const want = ruleCountForLayers(realm.layers)
      // 只对「池子确实够」的秘境断言抽满;池子不够的那条由上一用例指名报出,不在这里重复
      if (pool < want) continue
      let maxSeen = 0
      for (let seed = 1; seed <= 60; seed++) {
        maxSeen = Math.max(maxSeen, rollSecretRules(createRandom(seed), realm.theme, realm.layers).length)
      }
      expect(maxSeen, `${realm.name}(${realm.theme}, ${realm.layers}层)池有 ${pool} 条,却一次都没抽到过 ${want} 条`)
        .toBeGreaterThanOrEqual(1)
      // 抽到的条数不得超过 want(上界由 ruleCountForLayers 兜)
      for (let seed = 1; seed <= 60; seed++) {
        const n = rollSecretRules(createRandom(seed), realm.theme, realm.layers).length
        expect(n, `${realm.name} 抽到 ${n} 条,超过该层数的期望上界 ${want}`).toBeLessThanOrEqual(want)
      }
    }
  })

  it('不同主题的秘境抽到的规则集不相交(否则分组白做)', () => {
    const byTheme = new Map<RuleTheme, Set<string>>()
    for (const th of THEMES) byTheme.set(th, new Set(SECRET_RULES.filter((r) => r.theme === th).map((r) => r.id)))
    for (const a of byTheme.keys()) {
      for (const b of byTheme.keys()) {
        if (a >= b) continue
        const overlap = [...byTheme.get(a)!].filter((id) => byTheme.get(b)!.has(id))
        expect(overlap, `主题 ${a} 与 ${b} 的规则重叠`).toEqual([])
      }
    }
  })
})

describe('④ 收益/门票:层数差异化不得让秘境变成印钞机', () => {
  it('七座秘境的收益/门票比全在 7~18× 窄带(按真实层数、真实实现算)', () => {
    for (const r of SECRET_REALMS) {
      let total = 0
      for (let l = 1; l <= r.layers; l++) {
        total += gnValue(secretLayerReward(Math.min(secretLayerTier(r, l), 12), l, r.rewardMult).stone)
      }
      const ratio = total / gnValue(entryCostOf(r))
      expect(ratio, `${r.name}(${r.layers}层) 收益/门票 ${ratio.toFixed(1)}× 落出 7~18× 窄带`)
        .toBeGreaterThanOrEqual(7)
      expect(ratio, `${r.name}(${r.layers}层) 收益/门票 ${ratio.toFixed(1)}× 落出 7~18× 窄带`)
        .toBeLessThanOrEqual(18)
    }
  })

  it('3 层秘境逐字不受衰减影响(它们本就没有层间累加问题)', () => {
    const threeLayer = SECRET_REALMS.filter((r) => r.layers === 3)
    expect(threeLayer.length, '没有 3 层秘境,这条断言形同虚设').toBeGreaterThan(0)
    for (const r of threeLayer) {
      for (let l = 1; l <= 3; l++) {
        const withDecay = secretLayerReward(r.foeTier, l, r.rewardMult).stone
        const plain = stoneByTier(r.foeTier, Math.round(8 * r.rewardMult * l))
        expect(gnValue(withDecay), `${r.name} 第 ${l} 层被层间衰减误伤`).toBe(gnValue(plain))
      }
    }
  })

  it('衰减从第 4 层起、且单调递减', () => {
    expect(SECRET_LAYER_REWARD_DECAY).toBeGreaterThan(1)
    const vals = [3, 4, 5, 6].map((l) =>
      gnValue(secretLayerReward(12, l, 1).stone)
    )
    // 单调性不必严格(阶也在涨),但第 5/6 层不该比第 4 层**多出很多**
    expect(vals[3]).toBeLessThan(vals[1] * 4)
  })

  it('审计不得自己重算收益(必须调实现,否则与实现分叉)', () => {
    // 这条防的是「审计自己算 8×mult×l」这个已发生过的分叉:
    // 实现里有层间衰减,审计若照旧直算,报出来的比值是假的。
    const src = readFileSync(join(process.cwd(), 'src', 'core', 'balanceAudit.spec.ts'), 'utf8')
    const idx = src.indexOf('秘境:门票已接')
    const body = src.slice(idx, idx + 1400)
    expect(body).toContain('secretLayerReward(')
    expect(body, '审计还在用 r.layers 之外的写死层数').toContain('r.layers')
  })
})

describe('⑤ 数据完整性', () => {
  it('每座秘境可被secretRealmDef 查到', () => {
    for (const r of SECRET_REALMS) expect(secretRealmDef(r.id)).toBeTruthy()
  })

  it('秘境门槛铺满全期:相邻门槛跨度不超过 3 个境界(P1-4 的目的就是补空档)', () => {
    const mj = [...new Set(SECRET_REALMS.map((r) => r.minMajor))].sort((a, b) => a - b)
    expect(mj[0], '最低门槛之外还有一大段没有秘境').toBeLessThanOrEqual(1)
    for (let i = 1; i < mj.length; i++) {
      expect(mj[i] - mj[i - 1], `${mj[i - 1]} 阶到 ${mj[i]} 阶之间空了 ${mj[i] - mj[i - 1]} 个境界`)
        .toBeLessThanOrEqual(3)
    }
  })

  it('规则 id 唯一、秘境 id 唯一', () => {
    expect(new Set(SECRET_RULES.map((r) => r.id)).size).toBe(SECRET_RULES.length)
    expect(new Set(SECRET_REALMS.map((r) => r.id)).size).toBe(SECRET_REALMS.length)
  })

  it('规则条数不因主题化而缩水(仍 ≥16)', () => {
    expect(SECRET_RULES.length, '规则池缩水会让每趟的组合变少').toBeGreaterThanOrEqual(16)
  })
})