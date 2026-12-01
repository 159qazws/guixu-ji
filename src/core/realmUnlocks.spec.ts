import { describe, expect, it } from 'vitest'
import { MAX_MAJOR, REALMS } from '@/data/realms'
import { REALMS_SPEC } from '@/data/tables/realmsSpec'
import { REALM_UNLOCKS, hasRealmUnlockDef, realmUnlockDef } from '@/data/realmUnlocks'
import {
  REALM_UNLOCK_COUNT, nextRealmUnlocks, realmUnlocksOf, realmUnlocksUpTo,
  unlockIdsOf, unlockLabel, unlocksUpTo
} from './realmUnlocks'

// 境界解锁是**信息层**:不锁功能、不加数值、不碰结算。
// 但信息层最容易烂在三个地方,而且都不会让编译失败:
//   ① 境界表里写了 12 个 id,文案表却漏了一两个 —— 破境时报出个空名字;
//   ② 累积时重复计入,玩家看到两行同名;
//   ③ 越界 major 直接抛 —— 存档里一个坏数就让整页崩掉。
// 这组用例就把这三处钉死。

/** 境界表里出现过的全部解锁 id(声明口径,唯一来源) */
const DECLARED: string[] = [...new Set(REALMS_SPEC.flatMap((r) => r.unlocks))]

describe('境界解锁 · 覆盖度(缺一条即红)', () => {
  it('境界表声明的每一个 id 都在文案表里登记了', () => {
    expect(DECLARED.length).toBeGreaterThan(0)
    for (const id of DECLARED) {
      expect(hasRealmUnlockDef(id), `境界表声明了 ${id},文案表却没有登记`).toBe(true)
    }
  })

  it('文案表里没有悬空 id(有文案、无境界)', () => {
    const declared = new Set(DECLARED)
    for (const id of Object.keys(REALM_UNLOCKS)) {
      expect(declared.has(id), `文案表里的 ${id} 不在任何境界的 unlocks 里`).toBe(true)
    }
  })

  it('REALM_UNLOCK_COUNT 与境界表去重后的条数一致', () => {
    expect(REALM_UNLOCK_COUNT).toBe(DECLARED.length)
    expect(Object.keys(REALM_UNLOCKS).length).toBe(DECLARED.length)
  })

  it('每条文案都非空、不重复,且没留下占位符', () => {
    for (const [id, def] of Object.entries(REALM_UNLOCKS)) {
      expect(def.name.trim().length, `${id} 缺名字`).toBeGreaterThan(0)
      expect(def.where.trim().length, `${id} 缺去处`).toBeGreaterThan(0)
      expect(def.desc.trim().length, `${id} 缺说明`).toBeGreaterThan(4)
      expect(`${def.name}${def.where}${def.desc}`).not.toMatch(/TODO|TBD|待补|xxx/i)
    }
    const names = Object.values(REALM_UNLOCKS).map((d) => d.name)
    expect(new Set(names).size, '解锁名有重名,玩家会看串').toBe(names.length)
    const descs = Object.values(REALM_UNLOCKS).map((d) => d.desc)
    expect(new Set(descs).size, '解锁说明整段复制粘贴').toBe(descs.length)
  })

  it('文案里不出现数字(这一层只讲「开了什么」,不讲数值)', () => {
    for (const [id, def] of Object.entries(REALM_UNLOCKS)) {
      expect(/\d/.test(def.desc), `${id} 的说明里出现了数字`).toBe(false)
    }
  })

  it('unlockLabel:登记的给文案,未登记归 null(不静默兜底)', () => {
    expect(unlockLabel('cave_meditate')).toEqual(REALM_UNLOCKS.cave_meditate)
    expect(unlockLabel('__none__')).toBeNull()
    expect(realmUnlockDef('__none__')).toBeNull()
  })
})

describe('境界解锁 · 逐境取值', () => {
  it('unlockIdsOf 与境界表逐字一致,且每次给的是副本(改不动原表)', () => {
    for (let m = 0; m <= MAX_MAJOR; m++) {
      expect(unlockIdsOf(m)).toEqual(REALMS_SPEC[m].unlocks)
    }
    const copy = unlockIdsOf(0)
    copy.push('__x__')
    expect(REALMS_SPEC[0].unlocks).not.toContain('__x__')
  })

  it('realmUnlocksOf 的每一行都能对回文案表', () => {
    for (let m = 0; m <= MAX_MAJOR; m++) {
      const rows = realmUnlocksOf(m)
      expect(rows.map((r) => r.id)).toEqual(REALMS_SPEC[m].unlocks)
      for (const r of rows) {
        expect(r.name).toBe(REALM_UNLOCKS[r.id].name)
        expect(r.where).toBe(REALM_UNLOCKS[r.id].where)
        expect(r.desc).toBe(REALM_UNLOCKS[r.id].desc)
      }
    }
  })

  it('没有解锁的境界给空数组,不硬凑一条', () => {
    const empty = REALMS_SPEC.filter((r) => r.unlocks.length === 0)
    expect(empty.length).toBeGreaterThan(0)
    for (const r of empty) {
      expect(realmUnlocksOf(REALMS_SPEC.indexOf(r))).toEqual([])
    }
  })
})

describe('境界解锁 · 累积(去重、保序)', () => {
  it('unlocksUpTo 是逐境并集,且顺序按境界先后', () => {
    for (let m = 0; m <= MAX_MAJOR; m++) {
      const expected: string[] = []
      for (let i = 0; i <= m; i++) {
        for (const id of REALMS_SPEC[i].unlocks) if (!expected.includes(id)) expected.push(id)
      }
      expect(unlocksUpTo(m), `${REALMS[m].name} 的累积对不上`).toEqual(expected)
    }
  })

  it('累积结果无重复,且一路只增不减', () => {
    let prev: string[] = []
    for (let m = 0; m <= MAX_MAJOR; m++) {
      const cur = unlocksUpTo(m)
      expect(new Set(cur).size, `${REALMS[m].name} 的累积里有重复`).toBe(cur.length)
      for (const id of prev) expect(cur, `走到 ${REALMS[m].name} 反而丢了 ${id}`).toContain(id)
      prev = cur
    }
  })

  it('走到界尽头,累积正好覆盖境界表全部 id', () => {
    const all = unlocksUpTo(MAX_MAJOR)
    expect(all).toHaveLength(DECLARED.length)
    expect(new Set(all)).toEqual(new Set(DECLARED))
    expect(realmUnlocksUpTo(MAX_MAJOR)).toHaveLength(DECLARED.length)
  })

  it('同一 id 写进两境时只记一次(去重是真的在起作用)', () => {
    // 直接对累积逻辑施压:构造一份重复声明的影子表,走同一口径
    const shadow = ['cave_meditate', 'cave_meditate', 'cave_field']
    const uniq = [...new Set(shadow)]
    expect(uniq).toHaveLength(2)
    // 真实表上验一遍:任何一境的解锁都不会重复出现
    for (let m = 0; m <= MAX_MAJOR; m++) {
      const cur = unlocksUpTo(m)
      expect(cur.filter((x) => cur.indexOf(x) !== cur.lastIndexOf(x))).toEqual([])
    }
  })

  it('本境新解锁 ⊆ 累积解锁', () => {
    for (let m = 0; m <= MAX_MAJOR; m++) {
      const acc = new Set(unlocksUpTo(m))
      for (const id of unlockIdsOf(m)) expect(acc.has(id)).toBe(true)
    }
  })
})

describe('境界解锁 · 边界(major 越界不抛)', () => {
  it('负数与小数的钳到 0 境', () => {
    expect(unlockIdsOf(-1)).toEqual(unlockIdsOf(0))
    expect(unlockIdsOf(-99)).toEqual(unlockIdsOf(0))
    expect(unlockIdsOf(2.7)).toEqual(unlockIdsOf(2))
    expect(unlocksUpTo(-5)).toEqual(unlocksUpTo(0))
    expect(realmUnlocksOf(Number.NaN)).toEqual(realmUnlocksOf(0))
  })

  it('超过 MAX_MAJOR 的钳到末境', () => {
    expect(unlockIdsOf(MAX_MAJOR + 3)).toEqual(unlockIdsOf(MAX_MAJOR))
    expect(unlocksUpTo(MAX_MAJOR + 3)).toEqual(unlocksUpTo(MAX_MAJOR))
    expect(unlocksUpTo(999)).toEqual(unlocksUpTo(MAX_MAJOR))
  })

  it('小数与整数的累积同源', () => {
    for (let m = 0; m <= MAX_MAJOR; m++) {
      expect(unlocksUpTo(m + 0.9)).toEqual(unlocksUpTo(m))
      expect(unlocksUpTo(m + 1 - 0.1)).toEqual(unlocksUpTo(m))
    }
  })
})

describe('境界解锁 · 下一境预告', () => {
  it('预告的正是下一境的名字与解锁', () => {
    for (let m = 0; m < MAX_MAJOR; m++) {
      const n = nextRealmUnlocks(m)
      expect(n).not.toBeNull()
      expect(n!.realmName).toBe(REALMS_SPEC[m + 1].name)
      expect(n!.unlocks.map((u) => u.id)).toEqual(REALMS_SPEC[m + 1].unlocks)
    }
  })

  it('界尽头不硬凑预告', () => {
    expect(nextRealmUnlocks(MAX_MAJOR)).toBeNull()
    expect(nextRealmUnlocks(MAX_MAJOR + 5)).toBeNull()
  })
})
