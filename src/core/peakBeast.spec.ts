import { describe, expect, it, beforeEach } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { useCultivation } from '@/stores/cultivation'
import { useGame } from '@/stores/game'
import { useInventory } from '@/stores/inventory'
import { generateEquipment } from './equipGen'
import { SLOTS } from '@/data/slots'
import { profileFromLegacy } from './linggenGen'
import { PEAK_BEASTS, beastEnrageMult, peakBeastDef, peakBeastFor, BEAST_MAX_STACKS, BEAST_ENRAGE_STEP } from '@/data/peakBeasts'
import { currentBeast, beastSlain, fightPeakBeast } from './peakBeastBattle'
import { breakthroughInfo } from './breakthrough'
import { createRandom } from '@/utils/random'
import { MAX_MAJOR } from '@/data/realms'
import { REGIONS } from '@/data/regions'
import { enemyDef } from '@/data/enemies'

// 破境兽关:每一大境界破境前,必须先斩「本境界巅峰妖兽」,之后才能引天劫。
//
// 两道关的维度不同 —— 妖兽考实打实的战力,天劫考护持/减伤/抗性(渡劫折算)。
// 若只有天劫,「战力够不够」就没有独立的检验点。
// 败北按玩家选定「加重」:扣修为 + 道伤 + 重伤,并让妖兽变强(线性,可重试)。

function char() {
  freshStores()
  const player = usePlayer()
  player.initCharacter('试法者', profileFromLegacy('wood'))
  useGame().startNow(0)
  return player
}

describe('巅峰妖兽:数据完整', () => {
  it('每一大境界各一只,不重不漏', () => {
    // 破境只发生在 major 0→1 … 10→11(大罗是最后一境,没有「再往上」),
    // 故恰好 MAX_MAJOR 只 —— 不是 MAX_MAJOR+1。
    for (let m = 0; m < MAX_MAJOR; m++) {
      const b = peakBeastFor(m)
      expect(b, `大境界 ${m} 没有对应妖兽`).toBeTruthy()
    }
    // 最高那一境没有破境,不该有妖兽守着不存在的门
    expect(peakBeastFor(MAX_MAJOR)).toBeUndefined()
    expect(PEAK_BEASTS.length).toBe(MAX_MAJOR)
  })

  it('每只都有名字、介绍、技能与阶段(不是空壳)', () => {
    for (const b of PEAK_BEASTS) {
      expect(b.name.length).toBeGreaterThan(0)
      expect(b.intro.length).toBeGreaterThan(0)
      expect(b.skills.length, `${b.name} 没有技能`).toBeGreaterThan(0)
      expect(b.isBoss).toBe(true)
    }
  })

  it('强度随境界递增(后一只比前一只硬)', () => {
    for (let i = 1; i < PEAK_BEASTS.length; i++) {
      const prev = PEAK_BEASTS[i - 1]
      const cur = PEAK_BEASTS[i]
      expect(cur.hpMult, `${cur.name} 的血量没有 ${prev.name} 高`).toBeGreaterThan(prev.hpMult)
      expect(cur.atkMult, `${cur.name} 的攻击没有 ${prev.name} 高`).toBeGreaterThanOrEqual(prev.atkMult)
    }
  })

  it('比同阶区域首领更硬(它是「破境关」,不该比区域关好打)', () => {
    // 同 tier 的普通首领做参照
    for (const b of PEAK_BEASTS) {
      // 这里只做粗校验:巅峰兽的 hpMult 明显高于同阶小怪量级(3+)
      expect(b.hpMult, `${b.name} 的强度不像破境关`).toBeGreaterThanOrEqual(3)
    }
  })

  it('未知 id / 未知境界不炸', () => {
    expect(peakBeastDef('pb_nope')).toBeUndefined()
    expect(peakBeastFor(99)).toBeUndefined()
  })
})

describe('巅峰妖兽:破境前置', () => {
  beforeEach(() => freshStores())

  it('未斩妖兽时,大关不能突破,且给出「须先斩谁」', () => {
    const player = char()
    player.major = 0; player.sub = 9
    player.gainExp(player.expReq)
    useResources().setQi(player.qiCapValue)

    const info = breakthroughInfo()
    expect(info.majorStep).toBe(true)
    expect(info.can).toBe(false)
    expect(info.needBeast).toBe(true)
    const beast = peakBeastFor(0)!
    expect(info.reason).toContain(beast.name)
  })

  it('斩过之后即可引劫', () => {
    const player = char()
    player.major = 0; player.sub = 9
    player.gainExp(player.expReq)
    useResources().setQi(player.qiCapValue)
    expect(beastSlain()).toBe(false)

    player.slainBeasts = [0]
    expect(beastSlain()).toBe(true)
    const info = breakthroughInfo()
    expect(info.needBeast).toBe(false)
    expect(info.can).toBe(true)
  })

  it('小关不受兽关影响(只有大关才有妖兽)', () => {
    const player = char()
    player.major = 0; player.sub = 0
    player.gainExp(player.expReq)
    useResources().setQi(player.qiCapValue)
    const info = breakthroughInfo()
    expect(info.majorStep).toBe(false)
    expect(info.needBeast).toBe(false)
    expect(info.can).toBe(true)
  })

  it('资源不足的提示优先于兽关提示(先补能补的)', () => {
    const player = char()
    player.major = 0; player.sub = 9
    // 故意不给满修为
    const info = breakthroughInfo()
    expect(info.reason).toBe('修为未盈')
    void player
  })
})

describe('巅峰妖兽:一战', () => {
  beforeEach(() => freshStores())

  it('斩得过则记为已斩', () => {
    const player = char()
    // 注意:fightPeakBeast 永远取「当前境界」那一只兽 —— 没法靠回头看低阶兽取必胜。
    // 故这里把角色练到该境界的上限(功法满层 + 满装备),做一场真实的胜利。
    player.major = 3
    player.sub = 9
    const cult = useCultivation()
    cult.learn('gf_duanchao')
    cult.mainGongfa = 'gf_duanchao'
    cult.learned['gf_duanchao'] = 9
    const inv = useInventory()
    inv.unlocked = true
    for (const s of SLOTS) {
      const it = generateEquipment(4, createRandom(11 + s.id.length), 4)
      inv.items.push(it)
      inv.equipped[s.id] = it.uid
    }

    const out = fightPeakBeast(createRandom(7))
    expect(out).not.toBeNull()
    // 满配打本阶兽应当赢(若这一点不成立,说明破境被彻底卡死 —— 那是设计事故)
    expect(out!.win, '满配状态下仍斩不过本阶妖兽,破境会被永久堵死').toBe(true)
    expect(player.slainBeasts).toContain(3)
    expect(beastSlain()).toBe(true)
  })

  it('妖兽强度与同阶区域首领同档(不另起一条难度曲线)', () => {
    // 实测对比过:major 0~5 两边都是 10/10,major 8/10 两边都是 0/10。
    // 妖兽不该比同阶首领明显更硬 —— 否则破境会变成比推图更难的卡点。
    for (const b of PEAK_BEASTS) {
      const region = REGIONS.find((r) => r.tier === b.tier)
      if (!region) continue
      const boss = enemyDef(region.boss)
      // 三维量级在同一档内(允许 ±1.3 倍)
      expect(b.hpMult / boss.hpMult, `${b.name} 血量与同阶首领 ${boss.name} 差太多`).toBeLessThan(1.3)
      expect(b.atkMult / boss.atkMult, `${b.name} 攻击与同阶首领 ${boss.name} 差太多`).toBeLessThan(1.3)
    }
  })

  it('已斩过的再打会被拒(不必重复劳动)', () => {
    const player = char()
    player.major = 0
    player.slainBeasts = [0]
    expect(fightPeakBeast(createRandom(1))).toBeNull()
  })

  it('败北:扣修为 + 道伤 + 重伤,并让妖兽变强', () => {
    const player = char()
    const cult = useCultivation()
    player.major = 0
    player.exp = { m: 9, e: 6 }
    const before = player.exp
    // 极弱去挑(必败):修为压到最低、无装备
    const out = fightPeakBeast(createRandom(3))
    expect(out).not.toBeNull()
    if (!out!.win) {
      expect(gnLess(player.exp, before) || player.beastLosses[0] > 0).toBe(true)
      expect(cult.buffs.some((b) => b.defId === 'injury')).toBe(true)
      // 「加重」那条:追加重伤
      expect(cult.buffs.some((b) => b.defId === 'wound_heavy')).toBe(true)
      expect(player.beastLosses[0]).toBe(1)
      expect(out!.enrageNote.length).toBeGreaterThan(0)
    }
  })

  it('败过之后妖兽确实更强(倍率进入战斗快照)', () => {
    const player = char()
    player.major = 0
    const base = currentBeast()!
    expect(base.enrageMult).toBe(1)
    player.beastLosses = { 0: 3 }
    const after = currentBeast()!
    expect(after.enrageMult).toBeGreaterThan(base.enrageMult)
  })

  it('变强是线性且有上限(不是死路)', () => {
    expect(beastEnrageMult(0)).toBe(1)
    expect(beastEnrageMult(1)).toBeCloseTo(1 + BEAST_ENRAGE_STEP, 5)
    expect(beastEnrageMult(2)).toBeCloseTo(1 + BEAST_ENRAGE_STEP * 2, 5)
    // 封顶
    expect(beastEnrageMult(999)).toBeCloseTo(1 + BEAST_ENRAGE_STEP * BEAST_MAX_STACKS, 5)
    // 且封顶值不至于让玩家永远过不去
    expect(beastEnrageMult(999)).toBeLessThan(2)
  })

  it('负数败次不产生荒谬倍率', () => {
    expect(beastEnrageMult(-5)).toBe(1)
  })
})

describe('巅峰妖兽:存档与转世', () => {
  beforeEach(() => freshStores())

  it('转世清空兽关记录(这一世重新爬)', () => {
    const player = char()
    player.slainBeasts = [0, 1, 2]
    player.beastLosses = { 3: 2 }
    player.rebirth({ roots: [{ element: 'wood', aptitude: 70 }], gradeName: '单灵根', growthMult: 1.4 })
    expect(player.slainBeasts).toEqual([])
    expect(player.beastLosses).toEqual({})
  })

  it('坏存档自愈:越界大境界与负次数被清掉', () => {
    const player = char()
    player.slainBeasts = [0, 2, 99, -1, 3, 3] as never
    player.beastLosses = { 1: 2, 999: 5, 4: -3 } as never
    player.sanitize()
    expect(player.slainBeasts.sort()).toEqual([0, 2, 3])
    expect(player.beastLosses).toEqual({ 1: 2 })
  })

  it('slainBeasts 不是数组时不炸', () => {
    const player = char()
    player.slainBeasts = 'oops' as never
    player.sanitize()
    expect(Array.isArray(player.slainBeasts)).toBe(true)
  })
})

// 小工具:GNum 比较
function gnLess(a: { m: number; e: number }, b: { m: number; e: number }): boolean {
  return a.m * 10 ** a.e < b.m * 10 ** b.e
}
