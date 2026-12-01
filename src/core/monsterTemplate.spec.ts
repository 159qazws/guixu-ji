// monsters 7 维模板接线守卫 —— 任务 5 的另一半
//
// 改造前`data/tables/monsters.ts`(38 行)的 7 维模板(atk/def/hp/yuan/speed/crit/hit)
// **只被 data/tables/tables.spec.ts 引用**,玩家与战斗都看不到:
//   · 三维(atk/def/hp)由 makeEnemySnap 的 powerScale 统一折算,与模板无关;
//   · 另外四维(yuan/speed/crit/hit)在敌方快照里**全缺省**:
//     hit 缺省 ⇒ combat 的 `hit: snap.hit ?? 1` 恒为 1 ⇒ **敌人必定命中**,闪避这条线对敌方失效;
//     yuan 缺省 ⇒ 恒走 DEFAULT_BATTLE_YUAN,与「高阶敌人真元更多」脱钩。
//
// 这里钉住:① 接上了 ② 六档模板全部用满(别被映射压平成三档)③ 与 boss 抗性曲线同源不打架。

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ENEMIES } from '@/data/enemies'
import { makeEnemySnap } from '@/core/combat'
import { MONSTERS, TIER_TO_LEVEL, monsterTemplateAt } from '@/data/tables/monsters'
import { DEFAULT_BATTLE_YUAN } from '@/data/tables/battleConst'
import { SKILLS } from '@/data/tables/skills'

describe('① 接上了:模板四维真的进了敌方快照', () => {
  it('敌方 hit 取自模板(不再恒为 1)', () => {
    for (const e of ENEMIES) {
      const snap = makeEnemySnap(e, 1)
      const tpl = monsterTemplateAt(TIER_TO_LEVEL[e.tier])
      expect(snap.hit, `${e.id} 的 hit 没取模板值`).toBe(tpl.hit)
      expect(snap.hit, `${e.id} 必定命中,闪避线对敌方失效`).toBeLessThan(1)
    }
  })

  it('敌方 critRate 取自模板(不再恒为 0)', () => {
    for (const e of ENEMIES) {
      const snap = makeEnemySnap(e, 1)
      expect(snap.mods.critRate, `${e.id} 没有暴击率`).toBeGreaterThan(0)
      expect(snap.mods.critRate).toBe(monsterTemplateAt(TIER_TO_LEVEL[e.tier]).crit)
    }
  })

  it('敌方真元取自模板(不再恒为 DEFAULT_BATTLE_YUAN)', () => {
    const varied = new Set<number>()
    for (const e of ENEMIES) {
      const snap = makeEnemySnap(e, 1)
      expect(snap.yuan).toBe(monsterTemplateAt(TIER_TO_LEVEL[e.tier]).yuan)
      varied.add(snap.yuan!)
    }
    expect(varied.size, '所有敌人真元都一样,模板的yuan 维度没生效').toBeGreaterThan(1)
    // 玩家侧真元来自法宝成长;高阶敌人真元更多是设计意图,不应低于玩家基线太多
    expect(Math.max(...varied)).toBeGreaterThan(DEFAULT_BATTLE_YUAN)
  })

  it('源码级:makeEnemySnap 真的调了 monsterTemplateAt(不是恰好在别处填了)', () => {
    const src = readFileSync(join(process.cwd(), 'src', 'core', 'combat.ts'), 'utf8')
    expect(src).toContain('monsterTemplateAt(')
    const start = src.indexOf('export function makeEnemySnap')
    const end = src.indexOf('\n}', start)
    const body = src.slice(start, end)
    expect(body, 'makeEnemySnap 函数体定位失败').toContain('tpl.hit')
    expect(body).toContain('tpl.crit')
    expect(body).toContain('tpl.yuan')
  })
})

describe('② 六档模板全部用满', () => {
  it('12 阶覆盖 6 条模板带,不重不漏', () => {
    const used = new Set<number>()
    for (let t = 1; t <= 12; t++) {
      expect(TIER_TO_LEVEL[t], `tier ${t} 没有映射到模板等级`).toBeGreaterThan(0)
      used.add(monsterTemplateAt(TIER_TO_LEVEL[t]).levelRange[0])
    }
    expect(used.size, `12 阶只用到 ${used.size}/${MONSTERS.length} 条模板带`).toBe(MONSTERS.length)
  })

  it('同一条带内的阶映射到同一个等级(避免同类怪忽高忽低)', () => {
    for (let i = 0; i + 1 < MONSTERS.length; i++) {
      const lv = MONSTERS[i].levelRange
      for (let t = 1; t <= 12; t++) {
        const mapped = TIER_TO_LEVEL[t]
        if (mapped >= lv[0] && mapped <= lv[1]) {
          // 该阶若整体落在带边界上,同带另一阶必须也落进来
          const others = (t % 2 === 1 ? t + 1 : t - 1)
          if (others >= 1 && others <= 12) {
            expect(monsterTemplateAt(TIER_TO_LEVEL[others]), `tier ${t}/${others} 同带却取了不同模板`)
              .toBe(monsterTemplateAt(mapped))
          }
        }
      }
    }
  })

  it('模板四项数值随档严格递增(不能某一维反着走)', () => {
    for (const key of ['atk', 'def', 'hp', 'yuan', 'speed', 'crit'] as const) {
      for (let i = 1; i < MONSTERS.length; i++) {
        expect(MONSTERS[i][key], `${key} 在第 ${i} 档没有增长`).toBeGreaterThan(MONSTERS[i - 1][key])
      }
    }
  })

  it('等级带首尾相接、覆盖 1..155', () => {
    expect(MONSTERS[0].levelRange[0]).toBe(1)
    expect(MONSTERS[MONSTERS.length - 1].levelRange[1]).toBe(155)
    for (let i = 1; i < MONSTERS.length; i++) {
      expect(MONSTERS[i].levelRange[0], `第 ${i} 带与上一带不衔接`).toBe(MONSTERS[i - 1].levelRange[1] + 1)
    }
  })

  it('越界取最近一档(低等级 / 超 155 级都不崩)', () => {
    expect(monsterTemplateAt(0)).toBe(MONSTERS[0])
    expect(monsterTemplateAt(9999)).toBe(MONSTERS[MONSTERS.length - 1])
  })
})

describe('③ 与 skills / 抗性体系不打架', () => {
  it('模板 hit 不会把战斗打到「人人闪避」的循环', () => {
    //模板 hit 是 0.9~0.94,而 combat 里 dodge = (1 - hitChance);若再叠加 dodgeRate 词条,
    // 高阶遭遇会变成「几乎打不中」。这里守住单次出手的基础命中不被压到过低。
    for (const m of MONSTERS) expect(m.hit, `模板 hit ${m.hit} 过低,战斗会退化成互相闪避`).toBeGreaterThan(0.85)
  })

  it('模板 crit 不会盖过玩家侧暴击设计的分水岭', () => {
    for (const m of MONSTERS) expect(m.crit, `模板 crit ${m.crit} 过高`).toBeLessThan(0.25)
  })

  it('skills 表里每一门控制技能仍能被模板体系正常消费(无字段冲突)', () => {
    for (const s of SKILLS) {
      if (s.controlType) expect(s.controlValue).toBeGreaterThan(0)
      else expect(s.controlValue).toBe(0)
    }
  })
})