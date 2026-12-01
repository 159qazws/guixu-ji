import { beforeEach, describe, expect, it } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { freshStores } from '@/utils/test-setup'
import { useGame } from '@/stores/game'
import { useResources } from '@/stores/resources'
import { usePlayer } from '@/stores/player'
import { profileFromLegacy } from '@/core/linggenGen'
import { engine } from '@/core/engine'
import { gnValue } from '@/utils/gnum'
import { DIAMOND_PER_ACHIEVEMENT } from '@/data/constants'
import { ACHIEVEMENTS, DERIVED_COUNTERS } from './achievements'

/** 仓库根:审计要直接读源码,判定「计数有没有真实出处」 */
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const TYPES_SRC = readFileSync(join(ROOT, 'src', 'types', 'index.ts'), 'utf8')
/** 全部属性键,从 StatKey 联合类型解析(同 dataIntegrity 的读法,不手抄) */
const STAT_KEYS = new Set((() => {
  const m = TYPES_SRC.match(/export type StatKey =([\s\S]*?)\n\n/)
  if (!m) throw new Error('没能从 types/index.ts 解析出 StatKey 联合类型')
  return [...m[1].matchAll(/'([A-Za-z]+)'/g)].map((x) => x[1])
})())

describe('成就表自洽', () => {
  it('id 唯一,目标是正整数,名字与描述非空', () => {
    const ids = ACHIEVEMENTS.map((a) => a.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const a of ACHIEVEMENTS) {
      expect(Number.isInteger(a.target)).toBe(true)
      expect(a.target).toBeGreaterThanOrEqual(1)
      expect(a.name.length).toBeGreaterThan(0)
      expect(a.desc.length).toBeGreaterThan(0)
    }
  })

  it('req 的 counter 必须真实:要么有 track() 调用点,要么在派生白名单里', () => {
    const src = ['core', 'stores'].flatMap((d) =>
      readdirSync(join(ROOT, 'src', d), { recursive: true })
        .filter((f) => String(f).endsWith('.ts') && !String(f).endsWith('.spec.ts'))
        .map((f) => readFileSync(join(ROOT, 'src', d, String(f)), 'utf8'))
    ).join('\n')
    const KNOWN = new Set([...src.matchAll(/track\(\s*'([A-Za-z_]+)'/g)].map((m) => m[1]))
    // 至少得有若干个真实计数,否则说明正则失效了(空集会让下面的断言假通过)
    expect(KNOWN.size).toBeGreaterThan(5)
    for (const a of ACHIEVEMENTS) {
      expect(KNOWN.has(a.counter) || a.counter in DERIVED_COUNTERS, `${a.id} 的计数 ${a.counter} 无出处`).toBe(true)
    }
  })

  it('奖励词条的键全部出自 StatKey(dataIntegrity 双向审计会拦非法键)', () => {
    for (const a of ACHIEVEMENTS) {
      for (const k of Object.keys(a.rewardMods ?? {})) {
        expect(STAT_KEYS.has(k), `${a.id} 的奖励键 ${k} 不在 StatKey 里`).toBe(true)
      }
    }
  })
})

describe('达成与发奖', () => {
  beforeEach(() => freshStores())

  it('计数达标即达成;灵石奖励只发一次(重复结算不重发)', () => {
    const game = useGame()
    const granted: number[] = []
    expect(game.collectAchievements((n) => granted.push(n))).toEqual([])
    game.track('battleWins')
    expect(game.collectAchievements((n) => granted.push(n))).toEqual(['初阵'])
    expect(game.achieved.ch_firstblood).toBe(true)
    expect(granted).toEqual([3])
    // 幂等:再跑一遍,不重复入账
    expect(game.collectAchievements((n) => granted.push(n))).toEqual([])
    expect(granted).toEqual([3])
  })

  it('派生计数(引擎回写的那种)同样驱动达成,词条由集合派生天然幂等', () => {
    const game = useGame()
    game.setCounter('resonances', 3)
    game.setCounter('veinPatterns', 2)
    const newly = game.collectAchievements(() => {})
    expect(newly).toContain('脉气初通')
    expect(newly).toContain('脉脉相通')
    expect(newly).toContain('纹路成环')
    const mods = game.achievementModsOf()
    expect(mods.cultivationSpeed).toBeCloseTo(0.015)
    expect(mods.dropRate).toBeCloseTo(0.02)
    expect(mods.breakthroughRate).toBeCloseTo(0.01)
    // 派生值是查表重算的:再取一遍不翻倍
    expect(game.achievementModsOf().cultivationSpeed).toBeCloseTo(0.015)
  })

  it('灵石累计成就认 addStone 真实入口', () => {
    const game = useGame()
    const res = useResources()
    res.addStone({ m: 10000, e: 0 })
    expect(game.counters.stonesEarned).toBe(10000)
    expect(game.collectAchievements(() => {})).toContain('稍有积蓄')
    expect(game.achieved.ch_stone_1e4).toBe(true)
  })

  it('达成记入本世账;sanitize 只认注册表里的 id,坏值一律裁掉', () => {
    const game = useGame()
    game.track('battleWins')
    game.collectAchievements(() => {})
    expect(game.lifeAchievements).toContain('ch_firstblood')
    // 坏档:假 id、非布尔的达成位、负计数
    ;(game.achieved as Record<string, unknown>).ch_ghost = true
    ;(game.achieved as Record<string, unknown>).ch_boss = 'yes'
    ;(game.counters as Record<string, unknown>).stonesEarned = -5
    game.lifeAchievements = ['ch_ghost']
    game.sanitize()
    expect(game.achieved.ch_firstblood).toBe(true)
    expect(game.achieved.ch_ghost).toBeUndefined()
    expect(game.achieved.ch_boss).toBeUndefined()
    expect(game.counters.stonesEarned).toBe(0)
    expect(game.lifeAchievements).toEqual([])
  })
})

// 钻石(§13.1):成就是它的第二条收入里程碑 —— 与灵石奖同一拍、同一批发放
// (见 core/engine 的成就检查节拍)。这条用例直接驱动引擎那一拍,不走旁路。
describe('成就发钻石(§13.1)', () => {
  beforeEach(() => freshStores())

  it('达成一个成就即入账 DIAMOND_PER_ACHIEVEMENT 枚,与灵石奖同一拍', () => {
    const player = usePlayer()
    player.initCharacter('试法者', profileFromLegacy('wood'))
    // 双根 → 引擎回写的 pureRoot 派生计数为 0,本拍只该有「初阵」一条成就
    player.linggen = {
      roots: [{ element: 'wood', aptitude: 70 }, { element: 'fire', aptitude: 70 }],
      gradeName: '双灵根',
      growthMult: 1.2
    }
    const game = useGame()
    game.startNow(0)
    game.track('battleWins')
    const res = useResources()
    const before = gnValue(res.currencyOf('zuanshi'))
    engine.tick(0) // 先把 lastTickAt 归零,下一拍 dt 才是我们给的 10s
    engine.tick(10_000)
    expect(game.achieved.ch_firstblood).toBe(true)
    expect(gnValue(res.currencyOf('zuanshi'))).toBe(before + DIAMOND_PER_ACHIEVEMENT)
  })
})
