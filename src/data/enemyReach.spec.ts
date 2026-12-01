import { describe, expect, it } from 'vitest'
import { ENEMIES, encounterPoolFor, enemyDef } from '@/data/enemies'
import { REGIONS } from '@/data/regions'

// 敌人变体池:原先 51 种敌人只有 32 种被区域引用,野物/遗迹禁地/化外仙界
// 三整块(19 种)无处可遇 —— 写了等于没写。
// 这里守住「没有敌人是写了没人遇见的」。

describe('敌人可达性', () => {
  it('每个非首领敌人都至少能在某个区域遇到', () => {
    const reachable = new Set<string>()
    for (const r of REGIONS) {
      for (const id of encounterPoolFor(r.enemies, r.tier)) reachable.add(id)
    }
    const orphans = ENEMIES
      .filter((e) => !e.isBoss)
      .filter((e) => !reachable.has(e.id))
      .map((e) => e.id)
    expect(orphans, `这些敌人无处可遇:${orphans.join(', ')}`).toEqual([])
  })

  it('每个首领都至少是某个区域的 boss', () => {
    const bosses = new Set(REGIONS.map((r) => r.boss))
    const orphanBosses = ENEMIES.filter((e) => e.isBoss).filter((e) => !bosses.has(e.id)).map((e) => e.id)
    // e_echo 是设计上未启用的首领,列出来但不强制(见下方单独用例)
    const unexpected = orphanBosses.filter((id) => id !== 'e_echo')
    expect(unexpected, `这些首领没被任何区域使用:${unexpected.join(', ')}`).toEqual([])
  })

  it('首领绝不进普通遭遇池', () => {
    for (const r of REGIONS) {
      const pool = encounterPoolFor(r.enemies, r.tier)
      const hasBoss = pool.some((id) => enemyDef(id).isBoss)
      expect(hasBoss, `${r.name} 的遭遇池里混入了首领`).toBe(false)
    }
  })

  it('池子只收「本区阶数 ±1」的怪,不会把高阶怪塞进新手区', () => {
    const first = REGIONS[0]
    const pool = encounterPoolFor(first.enemies, first.tier)
    for (const id of pool) {
      const e = enemyDef(id)
      expect(Math.abs(e.tier - first.tier), `${first.name} 池里有 tier ${e.tier} 的 ${e.name}`).toBeLessThanOrEqual(1)
    }
  })

  it('池子确实变大了(不再只有区域点名的 2 种)', () => {
    for (const r of REGIONS) {
      const pool = encounterPoolFor(r.enemies, r.tier)
      expect(pool.length, `${r.name} 的遭遇池没有扩充`).toBeGreaterThanOrEqual(r.enemies.length)
    }
    // 至少有一个区域明显扩了
    const grew = REGIONS.filter((r) => encounterPoolFor(r.enemies, r.tier).length > r.enemies.length)
    expect(grew.length).toBeGreaterThan(0)
  })

  it('区域点名的敌人永远在池里(不会被派生逻辑挤掉)', () => {
    for (const r of REGIONS) {
      const pool = new Set(encounterPoolFor(r.enemies, r.tier))
      for (const id of r.enemies) {
        if (!enemyDef(id).isBoss) expect(pool.has(id), `${r.name} 丢了点名的 ${id}`).toBe(true)
      }
    }
  })

  it('池里没有重复项', () => {
    for (const r of REGIONS) {
      const pool = encounterPoolFor(r.enemies, r.tier)
      expect(new Set(pool).size).toBe(pool.length)
    }
  })

  it('点名池不堆叠:同一杂兵最多被 3 张区点名', () => {
    // 归墟余域 + 余波章共 9 张区一度只点名 6 种杂兵,残灯渡客出场 4 次 ——
    // 「换区不换人」不会有任何断言变红,所以在这里把它钉住:超出 3 张区就是内容偷懒。
    const namedBy = new Map<string, string[]>()
    for (const r of REGIONS) {
      for (const id of r.enemies) namedBy.set(id, [...(namedBy.get(id) ?? []), r.id])
    }
    const heavy = [...namedBy.entries()].filter(([, rs]) => rs.length > 3)
    expect(heavy.map(([id, rs]) => `${id}×${rs.length}(${rs.join('/')})`),
      `这些杂兵被反复点名,整章都是同一张脸:${heavy.map(([id]) => id).join(', ')}`).toEqual([])
  })

  it('每个敌人都有可读名字与技能(不是空壳)', () => {
    for (const e of ENEMIES) {
      expect(e.name.length).toBeGreaterThan(0)
      // 首领与普通怪都该有招式或阶段,否则打起来只有平砍
      expect(e.skills.length + (e.phases?.length ?? 0), `${e.name} 没有任何技能/阶段`).toBeGreaterThan(0)
    }
  })
})
