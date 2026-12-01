import { describe, expect, it, beforeEach } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { gn } from '@/utils/gnum'
import { createRandom } from '@/utils/random'
import { makeEnemySnap, resolveCombat, resolveGroupCombat } from './combat'
import { enemyDef } from '@/data/enemies'
import type { CombatantSnap } from '@/types'

/**
 * 战斗场景版式要用「18.9万 / 18.9万」这种绝对血量,而日志里**只存了比例**。
 * 故引擎在结果里另交一份双方上限(`maxHp`)。
 *
 * 这组用例钉住三件事:
 *   ① 上限确实被交出来了;
 *   ② 上限是**规则生效后**的真值(不是入参原样),否则界面显示的与实打的对不上;
 *   ③ 上限 × 比例 = 界面要显示的当前量。
 */

function snap(over: Partial<CombatantSnap> = {}): CombatantSnap {
  return {
    name: '试法者', attack: gn(500), defense: gn(200), maxHp: gn(6000),
    speed: 12, mods: {}, skills: [], ...over
  }
}

describe('战斗结果带出双方血量上限', () => {
  beforeEach(() => freshStores())

  it('结果里给出双方上限', () => {
    const r = resolveCombat(snap(), snap({ name: '敌', maxHp: gn(3000) }), createRandom(1))
    expect(r.maxHp).toBeTruthy()
    expect(r.maxHp!.player).toBe(6000)
    expect(r.maxHp!.enemy).toBe(3000)
  })

  it('上限是**规则生效后**的真值,不是入参原样', () => {
    // enemyHpMult 会把敌方血量翻倍 —— 界面必须显示翻倍后的数,否则与实打的对不上
    const r = resolveCombat(snap(), snap({ name: '敌', maxHp: gn(3000) }), createRandom(1), {
      enemyHpMult: 2
    })
    expect(r.maxHp!.enemy, '上限没有反映规则加成').toBe(6000)
  })

  it('上限 × 比例 = 当前血量(可还原出绝对值)', () => {
    const r = resolveCombat(snap(), snap({ name: '敌', maxHp: gn(3000) }), createRandom(9))
    const last = r.log[r.log.length - 1]
    // 日志最后一行的比例就是此刻的读数
    const playerNow = r.maxHp!.player * last.php
    const enemyNow = r.maxHp!.enemy * last.ehp
    expect(playerNow).toBeGreaterThanOrEqual(0)
    expect(playerNow).toBeLessThanOrEqual(r.maxHp!.player)
    expect(enemyNow).toBeGreaterThanOrEqual(0)
    expect(enemyNow).toBeLessThanOrEqual(r.maxHp!.enemy)
  })

  it('赢了的话敌方当前量应为 0(比例 0)', () => {
    const strong = snap({ attack: gn(1e9) })
    const r = resolveCombat(strong, snap({ name: '弱', maxHp: gn(10) }), createRandom(3))
    expect(r.win).toBe(true)
    const last = r.log[r.log.length - 1]
    expect(last.ehp).toBe(0)
    expect(r.maxHp!.enemy * last.ehp).toBe(0)
  })

  it('首领怪也带上限(首领战同样要显示绝对值)', () => {
    const boss = enemyDef('e_snakelord')!
    const r = resolveCombat(snap(), makeEnemySnap(boss, 1), createRandom(5))
    expect(r.maxHp).toBeTruthy()
    expect(r.maxHp!.enemy).toBeGreaterThan(0)
  })

  it('上限不影响既有字段(回放逻辑不该被这次改动碰到)', () => {
    const r = resolveCombat(snap(), snap({ name: '敌' }), createRandom(11))
    // 原有字段仍在且类型未变
    expect(typeof r.win).toBe('boolean')
    expect(Array.isArray(r.log)).toBe(true)
    expect(typeof r.rounds).toBe('number')
    expect(typeof r.playerHpPct).toBe('number')
    expect(typeof r.firstMove.playerFirst).toBe('boolean')
  })
})

/**
 * php / ehp 是**阵营**语义(我方 / 敌方),不是**动作**语义(出手方 / 受击方)。
 *
 * 界面把这两个比例直接铺成左「我方」右「敌方」两条血条。早先 strike / applyDamage
 * 按 source / target 位置填这两个字段,于是敌方出手时把敌方的血量写进了「我方」那一条
 * —— 回放里两条血条随出手方一来一回地对调,读起来就是「血量在左右反复横跳」。
 */
describe('战报血线:php/ehp 恒为我方/敌方,与出手方无关', () => {
  beforeEach(() => freshStores())

  it('敌方出手那一行:php 是我方血线、ehp 是敌方血线', () => {
    // 敌先手且一击必杀我方 —— 这一行之后我方归零、敌方满血未动，
    // 若按位置填则会正好对调(php=1、ehp=0),血条看起来就是跳了。
    const me = snap({ attack: gn(1), defense: gn(0), maxHp: gn(100), speed: 1 })
    const foe = snap({ name: '魔', attack: gn(1e7), defense: gn(0), maxHp: gn(1000), speed: 99 })
    const r = resolveCombat(me, foe, createRandom(7))
    expect(r.win).toBe(false)
    const hit = r.log.find((l) => l.side === 'e' && (l.t === 'atk' || l.t === 'crit'))
    expect(hit, '没能造出敌方的一次命中').toBeTruthy()
    expect(hit!.php).toBe(0)
    expect(hit!.ehp).toBe(1)
    expect(r.log[r.log.length - 1].php).toBeLessThanOrEqual(hit!.php)
  })

  it('整条战报里两条血线各自单调不增(无回血即无回涨)', () => {
    // 双方都不带回血/吸血/反震/技能 —— 那么血线只可能往下走。
    // 只要出现一次回涨,就说明某一行把对手的血量写进了自己这一条。
    const r = resolveCombat(
      snap({ attack: gn(900) }),
      snap({ name: '敌', attack: gn(700), maxHp: gn(9000) }),
      createRandom(4)
    )
    let php = Number.POSITIVE_INFINITY
    let ehp = Number.POSITIVE_INFINITY
    r.log.forEach((l, i) => {
      expect(l.php, `第 ${i} 行我方血线回涨(阵营填反了)`).toBeLessThanOrEqual(php)
      expect(l.ehp, `第 ${i} 行敌方血线回涨(阵营填反了)`).toBeLessThanOrEqual(ehp)
      php = l.php
      ehp = l.ehp
    })
    expect(ehp, '这一场没打起来').toBeLessThan(1)
    expect(r.log.length).toBeGreaterThan(2)
  })

  it('带伤入场时开局那一行也是真实血线,不是写死的 1/1', () => {
    const r = resolveCombat(snap(), snap({ name: '敌' }), createRandom(2), { playerStartHpPct: 0.5 })
    const first = r.log[0]
    expect(first.t).toBe('info')
    expect(first.php).toBeCloseTo(0.5)
  })
})

/**
 * 群战:一场遭遇要击败多个敌人。逐个上、血量接力,全部倒下才算赢 ——
 * 「首个敌人倒下即告负」的单挑规则在这里不成立。
 *
 * 这组用例钉住四件事:
 *   ① 全歼才 win,中途败则停在当场(后面的敌人不再打);
 *   ② 名册 foes 一次铺满(含还没轮到的),界面据此「一眼看出还剩几个」;
 *   ③ 每行日志都带 foeIdx,回放据此逐个熄灭头像;
 *   ④ 血量接力:下一场开局的血线就是上一场收尾的血线。
 */
describe('群战:需击败多个敌人', () => {
  beforeEach(() => freshStores())

  /** 我方:够狠、扛得住,但挨打会掉血 —— 才看得见「接力」 */
  const hero = () => snap({ name: '我', attack: gn(3000), defense: gn(0), maxHp: gn(5000), speed: 20 })
  /** 敌方:速度快(先手)、打得疼但不致命 */
  const mob = (i: number) => snap({ name: `狼${i}`, attack: gn(600), defense: gn(0), maxHp: gn(2000), speed: 30 })

  it('击败全部敌人才算胜', () => {
    const r = resolveGroupCombat(hero(), [mob(1), mob(2), mob(3)], createRandom(11))
    expect(r.win).toBe(true)
    expect(r.foes!.length).toBe(3)
  })

  it('打不过时判负,且不再往下打', () => {
    // 我方攻击极低、气血也少 —— 第一只狼就耗死
    const weak = snap({ name: '我', attack: gn(1), defense: gn(0), maxHp: gn(200), speed: 1 })
    const r = resolveGroupCombat(weak, [mob(1), mob(2), mob(3)], createRandom(3))
    expect(r.win).toBe(false)
    // 没走到最后一个敌人:出现的 foeIdx 不该有 2
    const seen = new Set(r.log.map((l) => l.foeIdx))
    expect(seen.has(0)).toBe(true)
    expect(seen.has(2)).toBe(false)
  })

  it('名册一次铺满:还没轮到的敌人也占一格', () => {
    // 败在第一场,但名册仍应是三格 —— 界面要「一眼看出还剩几个」,
    // 名册若随逐个击破才长出,头像行就会一格一格往外冒,读不出总数。
    const weak = snap({ name: '我', attack: gn(1), defense: gn(0), maxHp: gn(200), speed: 1 })
    const r = resolveGroupCombat(weak, [mob(1), mob(2), mob(3)], createRandom(3))
    expect(r.foes!.length).toBe(3)
    expect(r.foes!.map((f) => f.name)).toEqual(['狼1', '狼2', '狼3'])
  })

  it('每行日志都带 foeIdx,且随敌人序号单调不减', () => {
    const r = resolveGroupCombat(hero(), [mob(1), mob(2), mob(3)], createRandom(11))
    expect(r.log.every((l) => typeof l.foeIdx === 'number')).toBe(true)
    let prev = -1
    for (const l of r.log) {
      expect(l.foeIdx!).toBeGreaterThanOrEqual(prev)
      prev = l.foeIdx!
    }
    // 三个敌人都打到了
    expect(prev).toBe(2)
  })

  it('血量接力:下一场开局的血线就是上一场收尾的血线', () => {
    const r = resolveGroupCombat(hero(), [mob(1), mob(2)], createRandom(11))
    expect(r.win).toBe(true)
    const endFirst = [...r.log].reverse().find((l) => l.foeIdx === 0)!
    const startSecond = r.log.find((l) => l.foeIdx === 1)!
    // 第一场后我方确已掉血(否则这条测不出接力)
    expect(endFirst.php).toBeLessThan(1)
    expect(startSecond.php).toBeCloseTo(endFirst.php, 5)
  })

  it('单挑也交一格阵位:界面同一套渲染', () => {
    const r = resolveCombat(snap(), snap({ name: '敌' }), createRandom(1))
    expect(r.foes?.length).toBe(1)
    expect(r.foes![0].name).toBe('敌')
  })
})
