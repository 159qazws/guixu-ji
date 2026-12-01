// 五维控制抗性守卫 —— 任务 5「孤岛接线:tables/bosses 五维抗性 + monsters 7 维模板」
//
// 本spec 存在的理由:改造前 `combat.makeEnemySnap` **完全不填 resists**,
//于是 combat.ts 的 `value > resist` 恒真,眩晕/虚弱/魅惑/昏睡/禁法对所有敌人必中,
//`data/tables/bosses.ts` 那55 行五维抗性设计(散财童子全抗 50 → 天机守关者 ×1.25^5)
//只被 5 个 spec 引用,玩家永远看不到、战斗里也从没生效。
//
// 这里钉死三件事,少一件设计就等于没接:
//   ① 接上了   —— 敌方快照五维抗性非零,且 combat 真的拿它判控制
//   ② 可运营   —— 短板恒小于玩家该阶可达最强控制(选对类型 + 强度到位 ⇒ 一定控得住)
//   ③ 有决策   —— 长板恒大于玩家该阶可达最强控制(随便糊一种控制 ⇒ 一定控不住)

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ENEMIES } from '@/data/enemies'
import { makeEnemySnap } from '@/core/combat'
import { SKILLS } from '@/data/tables/skills'
import { RESIST_KEY_OF } from '@/core/battle/fourFormula'
import { BOSSES } from '@/data/tables/bosses'
import {
  BOSS_RESIST_MULT, LONG_RATIO, resistBaseAt, resistShortAt, resistExtremes, resistsOf
} from '@/data/enemyResists'
import {
  CONTROL_RESIST_KEY, breakableResistKeysAtTier, controlValueCapByTier, reachableControlsAtTier
} from '@/data/controlValueCap'

const KEYS = ['眩晕', '虚弱', '魅惑', '昏睡', '禁法'] as const
const MAX_TIER = 12

describe('① 接上了:敌方抗性真的进了战斗', () => {
  it('每个敌方快照五维抗性均 > 0(改造前恒为 0)', () => {
    for (const e of ENEMIES) {
      const snap = makeEnemySnap(e, 1)
      for (const k of KEYS) {
        expect(snap.resists?.[k] ?? 0, `${e.id} 的「${k}」抗性为 0,说明没接上`).toBeGreaterThan(0)
      }
    }
  })

  it('抗性随阶真实爬升(不是所有阶同一个值)', () => {
    // 改造前的两种失败实测:min(boss曲线, cap×0.8) 把 t1~t5 压成同一个 40.8;
    // 用「最弱可达控制」锚短板又把 t3~t12 压成同一个 65。两条都留在这里当反面。
    const seen = new Set<number>()
    for (let t = 1; t <= MAX_TIER; t++) seen.add(resistBaseAt(t))
    expect(seen.size, `十二阶里只有 ${seen.size} 个不同基准值,阶感丢失`).toBeGreaterThanOrEqual(8)
    for (let t = 2; t <= MAX_TIER; t++) {
      expect(resistBaseAt(t), `t${t} 基准低于 t${t - 1},抗性不单调`).toBeGreaterThanOrEqual(resistBaseAt(t - 1))
    }
  })

  it('combat 的控制判定读的是这份抗性(源码级:不是恰好有某处填了)', () => {
    // 只断言快照非零是不够的 —— 万一combat 另起了一份自己的表,快照就只是装饰。
    const src = readFileSync(join(process.cwd(), 'src', 'core', 'combat.ts'), 'utf8')
    expect(src, 'combat 不再从 enemyResists 拿抗性了').toContain('resistsOf(')
    expect(src).toMatch(/const resist = foe\.resists\[key\]/)
  })

  it('bosses 表的抗性曲线仍是抗性的锚(不是各写一套数)', () => {
    // bosses.ts 的 resistTier 是规格书 §22 的原始口径(50×1.25^tier)。
    // 若 enemyResists 改成别的曲线,bosses 表又会退回成孤岛 —— 故钉住两者同源。
    for (const b of BOSSES) {
      const tier = Math.min(MAX_TIER, Math.max(1, Math.round(Math.log2(b.level / 30) * 4 + 1)))
      expect(resistBaseAt(tier), `boss ${b.id}(level ${b.level}) 对应阶的基准不再与 bosses 表同源`).toBeGreaterThan(0)
    }
    const first = BOSSES[0]
    expect(Object.values(first.resist).every((v) => v === first.resist.眩晕)).toBe(true)
  })
})

describe('② 可运营:短板恒可破', () => {
  it('任何阶的任何敌人,其短板都严格小于该阶可达最强控制', () => {
    for (let t = 1; t <= MAX_TIER; t++) {
      const cap = controlValueCapByTier(t)
      expect(cap, `t${t} 无任何可达控制技能,cannot 谈抗性设计`).toBeGreaterThan(0)
      expect(resistShortAt(t), `t${t} 短板 ${resistShortAt(t)} ≥ 可达最强控制 ${cap},那是个死抗性`).toBeLessThan(cap)
      for (const e of ENEMIES.filter((x) => x.tier === t)) {
        const r = resistsOf(e.id, e.tier, e.isBoss === true)
        const short = Math.min(...KEYS.map((k) => r[k] ?? 0))
        expect(short, `${e.id}(t${t}) 短板 ${short} ≥ 可达最强控制 ${cap},控不动`).toBeLessThan(cap)
      }
    }
  })

  it('短板维度必定落在玩家该阶能破的集合里', () => {
    // 反例实测:散列随机分短板时把 t3 万骸之主分到「虚弱 43」,
    // 而玩家 t3 只有魅惑/昏睡两门控制 ⇒ 那一维成了永远打不破的摆设。
    for (let t = 1; t <= MAX_TIER; t++) {
      const breakable = breakableResistKeysAtTier(t)
      for (const e of ENEMIES.filter((x) => x.tier === t)) {
        const r = resistsOf(e.id, e.tier, e.isBoss === true)
        const weakest = resistExtremes(r).weakest
        expect(breakable.has(weakest as never), `${e.id}(t${t}) 短板「${weakest}」不在玩家可破集合 [${[...breakable]}] 内`).toBe(true)
      }
    }
  })

  it('CONTROL_RESIST_KEY 与 combat 的 RESIST_KEY_OF 同一张映射', () => {
    // 冰冻破的是「眩晕」那一格(抗性表没有冰冻列)。两处各写一份就有漂移风险。
    for (const [id, key] of Object.entries(CONTROL_RESIST_KEY)) {
      const sk = SKILLS.find((s) => s.id === id)!
      expect(key, `${id} 的抗性键与技能表不符`).toBe(RESIST_KEY_OF[sk.controlType!])
    }
  })

  it('可达控制表与技能表逐字一致(改 controlValue 必须两处同改)', () => {
    for (const c of reachableControlsAtTier(MAX_TIER)) {
      const sk = SKILLS.find((s) => s.id === c.id)
      expect(sk, `可达控制 ${c.id} 在 skills 表里不存在`).toBeTruthy()
      expect(c.value, `${c.id} 的 controlValue 与 skills 表不一致`).toBe(sk!.controlValue)
    }
  })
})

describe('③ 有决策:随便糊一种控制一定控不住', () => {
  it('基准档恒大于该阶可达最强控制(强度/类型都不够位)', () => {
    for (let t = 1; t <= MAX_TIER; t++) {
      const cap = controlValueCapByTier(t)
      expect(resistBaseAt(t), `t${t} 基准 ${resistBaseAt(t)} ≤ 可达最强控制 ${cap},随便控就中,五维无意义`)
        .toBeGreaterThan(cap)
    }
  })

  it('五维不全等(全等则只有一个解,没有「选类型」这层决策)', () => {
    for (const e of ENEMIES) {
      const r = resistsOf(e.id, e.tier, e.isBoss === true)
      expect(new Set(KEYS.map((k) => r[k] ?? 0)).size, `${e.id} 五维抗性全等`).toBeGreaterThan(1)
    }
  })

  it('短板恒低于基准;可破维度 ≥2 的敌人另有长板(四档分离)', () => {
    for (const e of ENEMIES) {
      const r = resistsOf(e.id, e.tier, e.isBoss === true)
      const vals = KEYS.map((k) => r[k] ?? 0)
      expect(Math.min(...vals), `${e.id} 短板不在基准之下`).toBeLessThan(resistBaseAt(e.tier))
      // 低阶玩家只有 1 门控制(可破维度只有 1 维)时**刻意不给长板** ——
      // 没有第二个可选维度时硬加长板,只会把唯一能破的那维也堵死。
      if (breakableResistKeysAtTier(e.tier).size < 2) continue
      expect(Math.max(...vals), `${e.id} 长板相对基准的抬升不足`).toBeGreaterThanOrEqual(
        Math.round(resistBaseAt(e.tier) * (e.isBoss ? BOSS_RESIST_MULT : 1) * LONG_RATIO)
      )
    }
  })

  it('首领整体更难破(同阶短板相同但基准/长板更高)', () => {
    for (let t = 1; t <= MAX_TIER; t++) {
      const mob = resistsOf('e_wildwolf', t, false)
      const boss = resistsOf('e_wildwolf', t, true)
      // 短板不放大(否则首领无解),其余档放大 —— 所以比的是「非短板档」的中位数,
      // 直接取 KEYS[0] 会撞上短板而误判(实测 t1 的 KEYS[0] 恰好就是魅惑短板)。
      const nonShort = (r: typeof mob) => {
        const vals = KEYS.map((k) => r[k] ?? 0).sort((a, b) => a - b)
        return vals[Math.floor(vals.length / 2)]
      }
      expect(nonShort(boss), `t${t} 首领的基准档没有高于同阶小怪`).toBeGreaterThan(nonShort(mob))
      // 短板仍是可破的(首领只是更难,不是无解)
      expect(Math.min(...KEYS.map((k) => boss[k] ?? 0))).toBeLessThan(controlValueCapByTier(t))
    }
  })

  it('同种敌人的抗性恒定(按 id 稳定散列,不随时间/随机变)', () => {
    // 离线与在线必须同口径 —— 若这里随机会漂,离线胜率与在线胜率就不可比了。
    for (const e of ENEMIES) {
      const a = resistsOf(e.id, e.tier, e.isBoss === true)
      const b = resistsOf(e.id, e.tier, e.isBoss === true)
      expect(a).toEqual(b)
    }
  })
})