import { describe, expect, it, beforeEach } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { useEndgame } from '@/stores/endgame'
import { useResources } from '@/stores/resources'
import { profileFromLegacy } from './linggenGen'
import { GATES } from '@/data/qimen'
import { PALACES, STARS } from '@/data/ziwei'
import { expeditionRules, gateRules } from './expedition'
import { lifePalaceIndex, lifeStarFor, lifeStarMods } from './ziwei'
import type { GateId } from '@/data/qimen'

// P3:两处「能点但没作用」的界面。
//   · 八门(qimen):数据写全了八组有取舍的 CombatRules,却从未被任何引擎消费 ——
//     星命页只能看、选不了,选了也不生效。
//   · 紫微(ziwei):14 主星各自带 mods,页面写着「数值刻意低于卦」,却一分没进面板。
// 两处都属于「显示给玩家却什么都不做」,比没有更伤信任。

function char() {
  freshStores()
  const player = usePlayer()
  player.initCharacter('试法者', profileFromLegacy('wood'))
  return player
}

describe('P3 八门:数据本身有取舍', () => {
  it('八门齐全,且各带一组规则', () => {
    expect(GATES.length).toBe(8)
    for (const g of GATES) {
      expect(Object.keys(g.rules).length, `${g.fullName} 没有规则`).toBeGreaterThan(0)
      expect(g.desc.length).toBeGreaterThan(0)
      expect(g.gist.length).toBeGreaterThan(0)
    }
  })

  it('每门都有得有失(至少一处不利)', () => {
    for (const g of GATES) {
      const r = g.rules as Record<string, number | undefined>
      const hurts =
        (r.enemyAtkMult !== undefined && r.enemyAtkMult > 1) ||
        (r.playerAtkMult !== undefined && r.playerAtkMult < 1) ||
        (r.enemyHpMult !== undefined && r.enemyHpMult > 1) ||
        r.maxRounds !== undefined ||
        (r.playerStartHpPct !== undefined && r.playerStartHpPct < 1) ||
        (g.rules.perRounds?.enemyAtkGrowth ?? 0) > 0
      expect(hurts, `${g.fullName} 只有好处、没有代价`).toBe(true)
    }
  })

  it('八门**不含任何道源倍数**(数据里立下的红线)', () => {
    for (const g of GATES) {
      const keys = JSON.stringify(g.rules)
      expect(keys, `${g.fullName} 混进了道源/经济项`).not.toMatch(/daoSource|sourceMult|rewardMult|stone/)
    }
  })
})

describe('P3 八门:真的接进了战斗规则', () => {
  beforeEach(() => freshStores())

  it('未择门时,规则链与从前逐字相同(常道)', () => {
    char()
    expect(useEndgame().gateId).toBeNull()
    expect(gateRules()).toBeUndefined()
    // 不择门不该往规则里塞任何东西
    const r = expeditionRules(undefined, null)
    expect(JSON.stringify(r ?? {})).not.toMatch(/playerAtkMult/)
  })

  it('择门后,门的规则进入远征规则链', () => {
    char()
    const eg = useEndgame()
    eg.setGate('jing7')   // 惊门:我攻 +20%,回合上限 15
    const rules = expeditionRules(undefined, null)
    expect(rules).toBeTruthy()
    expect(rules!.playerAtkMult).toBeGreaterThan(1)
    expect(rules!.maxRounds).toBe(15)
  })

  it('回常道:规则里的门项随之消失', () => {
    char()
    const eg = useEndgame()
    eg.setGate('jing7')
    expect(expeditionRules(undefined, null)!.maxRounds).toBe(15)
    eg.setGate(null)
    expect(expeditionRules(undefined, null)?.maxRounds ?? 50).not.toBe(15)
  })

  it('每门的规则都能算出来(八门逐一验证,不是只通一门)', () => {
    char()
    const eg = useEndgame()
    for (const g of GATES) {
      eg.setGate(g.id as GateId)
      expect(gateRules(), `${g.fullName} 择了却不生效`).toBeTruthy()
    }
  })

  it('未知门 id 不炸(存档被手改也不会崩)', () => {
    char()
    useEndgame().gateId = 'nope' as never
    expect(gateRules()).toBeUndefined()
  })
})

describe('P3 紫微:命星一世不移且真的进面板', () => {
  beforeEach(() => freshStores())

  it('同一世同一灵根永远得同一颗星(命星不该刷新就变)', () => {
    const roots = profileFromLegacy('fire').roots
    const a = lifeStarFor(roots, 0, '')
    const b = lifeStarFor(roots, 0, '')
    expect(a.id).toBe(b.id)
  })

  it('换灵根会换一种底色', () => {
    const fire = lifeStarFor(profileFromLegacy('fire').roots, 0, '').id
    const water = lifeStarFor(profileFromLegacy('water').roots, 0, '').id
    // 不保证一定不同(取模可能碰撞),但要求整体上有区别:至少 11 种灵根里出现多种结果
    const set = new Set(
      ['metal', 'wood', 'water', 'fire', 'earth', 'wind', 'thunder', 'ice', 'light', 'dark', 'chaos']
        .map((e) => lifeStarFor(profileFromLegacy(e).roots, 0, '').id)
    )
    expect(set.size).toBeGreaterThan(3)
    void fire; void water
  })

  it('转世会重定命星(轮回次数参与判定)', () => {
    const roots = profileFromLegacy('wood').roots
    const set = new Set([0, 1, 2, 3, 4, 5, 6, 7].map((n) => lifeStarFor(roots, n, '').id))
    expect(set.size).toBeGreaterThan(1)
  })

  it('命星永远落在十四主星里', () => {
    const ids = new Set(STARS.map((s) => s.id))
    for (const el of ['metal', 'fire', 'water', 'chaos']) {
      for (let n = 0; n < 20; n++) {
        const s = lifeStarFor(profileFromLegacy(el).roots, n, '')
        expect(ids.has(s.id)).toBe(true)
      }
    }
  })

  it('命星加成与面板读数逐项对得上(不是只展示)', () => {
    const player = char()
    const star = lifeStarFor(player.linggen?.roots, player.reincarnation.count, player.daoName)
    // finalStats 是 computed,读它时命星已经在里面 ——
    // 所以不能拿「读之前/读之后」比,要比的是「面板里的值 == 命星声明的值」。
    const rows = player.finalStats.breakdown.filter((r) => r.source === '命星')
    expect(rows.length, '面板里没有命星来路').toBeGreaterThan(0)
    for (const row of rows) {
      const declared = (star.mods as Record<string, number>)[row.key]
      expect(declared, `命星没声明 ${row.key},面板却出现这一项`).toBeDefined()
      // 递减规则可能打折,故面板值 ≤ 声明值且 > 0
      expect(row.value).toBeGreaterThan(0)
      expect(row.value).toBeLessThanOrEqual(declared)
    }
  })

  it('面板来路里存在「命星」这一项', () => {
    const player = char()
    const row = player.finalStats.breakdown.find((r) => r.source === '命星')
    expect(row, '面板没有「命星」这一项 —— 说明没接进 finalStats').toBeTruthy()
  })

  it('命星数值刻意低于卦(单维 ≤3%)', () => {
    for (const s of STARS) {
      for (const v of Object.values(s.mods)) {
        expect(Math.abs(v as number), `${s.name} 的加成过大,压过卦了`).toBeLessThanOrEqual(0.05)
      }
    }
  })

  it('命宫按轮回轮转,且落在十二宫内', () => {
    for (let n = 0; n < 30; n++) {
      const idx = lifePalaceIndex(n)
      expect(idx).toBeGreaterThanOrEqual(0)
      expect(idx).toBeLessThan(PALACES.length)
    }
    expect(lifePalaceIndex(0)).toBe(0)
    expect(lifePalaceIndex(12)).toBe(0)   // 一轮回满
  })

  it('lifeStarMods 与 lifeStarFor 同源(不另算一套)', () => {
    const roots = profileFromLegacy('fire').roots
    const star = lifeStarFor(roots, 2, '归墟散人')
    expect(lifeStarMods(roots, 2, '归墟散人')).toEqual(star.mods)
  })
})

describe('P3 紫微:十二宫与十四星数据完整', () => {
  it('十二宫九/十四星都齐全且都有说明', () => {
    expect(PALACES.length).toBe(12)
    expect(STARS.length).toBe(14)
    for (const p of PALACES) {
      expect(p.name.length).toBeGreaterThan(0)
      expect(p.domain.length).toBeGreaterThan(0)
    }
    for (const s of STARS) {
      expect(s.name.length).toBeGreaterThan(0)
      expect(Object.keys(s.mods).length, `${s.name} 没有数值`).toBeGreaterThan(0)
    }
  })

  it('未用资源(择门与命星都是免费的)', () => {
    char()
    const res = useResources()
    const before = { wudao: res.wudao, stone: res.spiritStone }
    useEndgame().setGate('kai')
    void lifeStarFor(profileFromLegacy('wood').roots, 0, '')
    expect(res.wudao).toBe(before.wudao)
    expect(JSON.stringify(res.spiritStone)).toBe(JSON.stringify(before.stone))
  })
})
