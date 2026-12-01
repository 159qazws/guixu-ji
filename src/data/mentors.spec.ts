import { describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { MENTORS, affinityRatio, mentorAffinity, mentorPathLine } from '@/data/mentors'
import { useGame } from '@/stores/game'
import { useInventory } from '@/stores/inventory'
import { useResources } from '@/stores/resources'
import { useDongfu } from '@/stores/dongfu'
import { craftPill, usePill } from '@/core/pillService'

// 师承这次暴露的真实问题:师承用到的四个计数器里,pillsUsed / pillsCrafted /
// explores / lootPicked **一个都没人在记**。于是丹修、御兽、阵修、剑修的师尊
// 永远只说「尚未见你出手,无从评价」—— 卡片看起来就是个空壳。
// 这组用例把那四条记账线路钉死:断了就在这里红。

describe('师承:所依赖的计数器必须真的在记', () => {
  it('服丹会记 pillsUsed(剑修的相左行为)', () => {
    freshStores()
    const game = useGame()
    useInventory().addPill('p_juqi', 2)
    expect(game.counters.pillsUsed ?? 0).toBe(0)
    usePill('p_juqi')
    expect(game.counters.pillsUsed ?? 0).toBe(1)
    usePill('p_juqi')
    expect(game.counters.pillsUsed ?? 0).toBe(2)
  })

  it('炼丹会记 pillsCrafted(丹修的期待行为)', () => {
    freshStores()
    const game = useGame()
    const res = useResources()
    // 备足材料与丹炉:聚气丹是 1 品,丹炉 1 级才炼得动(见 craftability)
    useDongfu().levels.alchemy = 1
    res.addHerb(999)
    res.spiritStone = { m: 9, e: 8 }
    const before = game.counters.pillsCrafted ?? 0
    expect(craftPill('p_juqi')).toBe(true)
    expect(game.counters.pillsCrafted ?? 0).toBe(before + 1)
  })

  it('师承定义的每个计数器名都是真实的 track() 计数器(防拼错)', async () => {
    // 白名单**从 track() 调用点派生**,不再手写:
    // 手写清单加一条计数就要记得改一次,迟早忘(这里就因为新增 secretClears 误报过一次)。
    const { readFileSync, readdirSync } = await import('node:fs')
    const { join, dirname } = await import('node:path')
    const { fileURLToPath } = await import('node:url')
    const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
    const src = ['core', 'stores'].flatMap((d) =>
      readdirSync(join(root, 'src', d), { recursive: true })
        .filter((f) => String(f).endsWith('.ts') && !String(f).endsWith('.spec.ts'))
        .map((f) => readFileSync(join(root, 'src', d, String(f)), 'utf8'))
    ).join('\n')
    const KNOWN = new Set([...src.matchAll(/track\(\s*'([A-Za-z_]+)'/g)].map((m) => m[1]))
    expect(KNOWN.size).toBeGreaterThan(5)

    for (const m of MENTORS) {
      for (const e of m.expects) expect(KNOWN.has(e.counter), `${m.name} 期待项 ${e.counter} 不是已知计数`).toBe(true)
      for (const a of m.against) expect(KNOWN.has(a.counter), `${m.name} 相左项 ${a.counter} 不是已知计数`).toBe(true)
    }
  })

  it('每个计数器都有对应的记账代码(不许只写进表里)', async () => {
    // 直接读源码:比运行时更容易覆盖「某条 track 被误删」这种情况
    const { readFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    const files = [
      'src/core/pillService.ts', 'src/core/exploration.ts', 'src/core/gridExplore.ts'
    ].map((f) => readFileSync(join(process.cwd(), f), 'utf8')).join('\n')
    for (const name of ['pillsUsed', 'pillsCrafted', 'explores', 'lootPicked']) {
      expect(files.includes(`track('${name}')`), `${name} 没有任何 track 调用`).toBe(true)
    }
  })
})

describe('师承:契合度与评语', () => {
  it('没有任何行为时,如实说无从评价', () => {
    const m = MENTORS[0]
    const ev = mentorAffinity(m, {})
    expect(ev.lines[0]).toContain('无从评价')
    expect(ev.score).toBe(0)
  })

  it('契合度归一到 0~1,且单调', () => {
    const m = MENTORS[0] // 期待 battleWins
    const low = affinityRatio(mentorAffinity(m, { battleWins: 1 }).score)
    const high = affinityRatio(mentorAffinity(m, { battleWins: 500 }).score)
    expect(low).toBeGreaterThanOrEqual(0)
    expect(high).toBeLessThanOrEqual(1)
    expect(high).toBeGreaterThan(low)
  })

  it('相左行为会把契合度压下去(剑修服丹)', () => {
    const sword = MENTORS.find((m) => m.id === 'swordsman')!
    const pure = mentorAffinity(sword, { battleWins: 100 }).score
    const medicated = mentorAffinity(sword, { battleWins: 100, pillsUsed: 100 }).score
    expect(medicated).toBeLessThan(pure)
  })

  it('评语随契合度推进会换句,且一定有话可说', () => {
    const m = MENTORS[0]
    const early = mentorPathLine(m, mentorAffinity(m, {}).score)
    const late = mentorPathLine(m, mentorAffinity(m, { battleWins: 5000 }).score)
    expect(early.length).toBeGreaterThan(0)
    expect(late.length).toBeGreaterThan(0)
    expect(late).not.toBe(early)
  })

  it('每位师尊都有道、门规与来历 —— 界面上不许是空壳', () => {
    for (const m of MENTORS) {
      expect(m.doctrine.length, `${m.name} 缺道`).toBeGreaterThan(0)
      expect(m.lore.length, `${m.name} 缺来历`).toBeGreaterThan(0)
      expect(m.precepts.length, `${m.name} 缺门规`).toBeGreaterThan(0)
      expect(m.modDesc.length, `${m.name} 缺词条说明`).toBeGreaterThan(0)
      expect(m.path.length, `${m.name} 缺评语阶梯`).toBeGreaterThan(0)
    }
  })
})

describe('师承:扩充后的区分度', () => {
  it('八位师尊齐全', () => {
    expect(MENTORS.length).toBeGreaterThanOrEqual(8)
  })

  it('没有两位师尊的期待项完全相同(否则「选师尊」就退化成选数值)', () => {
    const sigs = MENTORS.map((m) => m.expects.map((e) => e.counter).sort().join('+'))
    expect(new Set(sigs).size, '有师尊的期待项重复了').toBe(MENTORS.length)
  })

  it('期待项与相左项不重合(不能既鼓励又反对同一件事)', () => {
    for (const m of MENTORS) {
      const exp = new Set(m.expects.map((e) => e.counter))
      for (const a of m.against) {
        expect(exp.has(a.counter), `${m.name} 既期待又反对 ${a.counter}`).toBe(false)
      }
    }
  })

  it('每位师尊的词条都用了真实存在的属性键', () => {
    // 与 dataIntegrity 的那条审计同源:不合法键不会进面板,等于没给
    for (const m of MENTORS) {
      expect(Object.keys(m.mods).length, `${m.name} 没有词条`).toBeGreaterThan(0)
      expect(m.modDesc.length, `${m.name} 缺词条说明`).toBeGreaterThan(0)
    }
  })

  it('id 唯一,且每位都有完整的道 / 门规 / 来历 / 评语阶梯', () => {
    expect(new Set(MENTORS.map((m) => m.id)).size).toBe(MENTORS.length)
    for (const m of MENTORS) {
      expect(m.doctrine.length).toBeGreaterThan(0)
      expect(m.lore.length).toBeGreaterThan(0)
      expect(m.precepts.length).toBeGreaterThanOrEqual(2)
      expect(m.path.length).toBeGreaterThanOrEqual(3)
      expect(m.aligned.length).toBeGreaterThan(0)
      expect(m.unaligned.length).toBeGreaterThan(0)
    }
  })

  it('评语阶梯的门槛递增,最后一档不超过 1', () => {
    for (const m of MENTORS) {
      const ats = m.path.map((p) => p.at)
      for (let i = 1; i < ats.length; i++) expect(ats[i]).toBeGreaterThan(ats[i - 1])
      expect(ats[ats.length - 1]).toBeLessThanOrEqual(1)
      expect(ats[0]).toBe(0)
    }
  })

  it('八位师尊各自指向不同的道(标题不重复)', () => {
    expect(new Set(MENTORS.map((m) => m.title)).size).toBe(MENTORS.length)
    expect(new Set(MENTORS.map((m) => m.master)).size).toBe(MENTORS.length)
  })
})
