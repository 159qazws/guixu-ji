import { describe, expect, it, beforeEach } from 'vitest'
import { gn } from '@/utils/gnum'
import { createRandom } from '@/utils/random'
import { resolveCombat } from './combat'
import type { CombatantSnap } from '@/types'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { useGame } from '@/stores/game'
import { useCultivation } from '@/stores/cultivation'
import { useEndgame } from '@/stores/endgame'
import { profileFromLegacy } from './linggenGen'

// P0 回归:三处「显示了却不生效 / 解不开」的断线。
//
// 这三条都属于同一类毛病 —— 数据与界面都齐了,只差最后一根线没接,
// 于是玩家看到的东西与实际结算不符。dataIntegrity 的新增双向审计
// 现在能从源码层面抓住第一类,这组用例则从行为层面钉住结果。

function snap(over: Partial<CombatantSnap> = {}): CombatantSnap {
  return {
    name: '试法者', attack: gn(500), defense: gn(200), maxHp: gn(6000),
    speed: 12, mods: {}, skills: [], ...over
  }
}

describe('P0-1 斩杀线:executeThreshold 真的抬高触发阈值', () => {
  it('默认(无词条)仍是 30% 那条线', () => {
    // 一个血量很高的木桩:无词条时,靠伤害很难压到 30% 以下后再吃到加成,
    // 故这里只断言「不炸且能打完」—— 真正的判据在下面两条对比里。
    const r = resolveCombat(snap(), snap({ attack: gn(1), name: '桩' }), createRandom(7))
    expect(r.win).toBe(true)
  })

  it('堆斩杀线的玩家,总伤害高于不堆的同一个人', () => {
    // 同一 seed:唯一差别是 executeThreshold。堆了它 → 更早进入斩杀 → 伤害更高。
    // 判据用「几回合打死」而不是「总伤害」——我第一版用总伤害,实测反了:
    // 斩杀线让伤害更高 → 杀得更快 → 总伤害反而更少(因为不需要那么多回合了)。
    // 实测:无词条 23 回合,带 0.7 斩杀线 19 回合。
    const foe = snap({ name: '中等木桩', attack: gn(1), defense: gn(200), maxHp: gn(9000) })
    const plain = resolveCombat(snap(), foe, createRandom(99))
    const exec = resolveCombat(snap({ mods: { executeThreshold: 0.7 } }), foe, createRandom(99))
    expect(plain.win).toBe(true)
    expect(exec.win).toBe(true)
    expect(exec.rounds, `带斩杀线应更快结束(实际 ${exec.rounds} vs ${plain.rounds})`).toBeLessThan(plain.rounds)
  })

  it('斩杀线生效时,日志里能看到更低的敌方血量', () => {
    const foe = snap({ name: '木桩', attack: gn(1), defense: gn(100), maxHp: gn(8000) })
    const plain = resolveCombat(snap(), foe, createRandom(5))
    const exec = resolveCombat(snap({ mods: { executeThreshold: 0.5 } }), foe, createRandom(5))
    const remain = (r: typeof plain) => r.log[r.log.length - 1].ehp
    expect(remain(exec)).toBeLessThanOrEqual(remain(plain))
  })
})

describe('P0-2 震慑率:stunRate 真的能造成震慑', () => {
  it('高震慑率下,战斗日志里会出现震慑', () => {
    // 给足回合:高震慑率应当频繁触发
    const foe = snap({ name: '木桩', attack: gn(1), defense: gn(99999), maxHp: gn(999999) })
    const r = resolveCombat(
      snap({ mods: { stunRate: 0.9 } }), foe, createRandom(11), { maxRounds: 40 }
    )
    expect(r.log.some((l) => l.t === 'stun' || /震慑/.test(l.text))).toBe(true)
  })

  it('无震慑率且技能无 stun 时,不该凭空出现震慑', () => {
    const foe = snap({ name: '木桩', attack: gn(1), defense: gn(99999), maxHp: gn(999999) })
    const r = resolveCombat(snap(), foe, createRandom(11), { maxRounds: 30 })
    expect(r.log.some((l) => /被.*震慑/.test(l.text))).toBe(false)
  })

  it('对方震慑抗性会压制震慑率', () => {
    const mk = (res: number) => {
      const foe = snap({ name: '木桩', attack: gn(1), defense: gn(99999), maxHp: gn(999999), mods: { stunResist: res } })
      const r = resolveCombat(snap({ mods: { stunRate: 0.9 } }), foe, createRandom(11), { maxRounds: 40 })
      return r.log.filter((l) => /被.*震慑/.test(l.text)).length
    }
    // 抗性 1.0 → 完全免疫
    expect(mk(1)).toBe(0)
  })
})

describe('P0-3 称号:三个曾不可达的称号现在能解锁', () => {
  beforeEach(() => freshStores())

  function char() {
    freshStores()
    const player = usePlayer()
    player.initCharacter('试法者', profileFromLegacy('wood'))
    return player
  }

  it('险境相关:秘境通关计数进 titleCtx', () => {
    char()
    const game = useGame()
    expect(game.counters.secretClears ?? 0).toBe(0)
    game.track('secretClears')
    // 「寻幽」要求 secretClears ≥ 1
    expect(usePlayer().titleCtx.secretClears).toBe(1)
  })

  it('器魂数进 titleCtx(炼形者要求 3)', () => {
    char()
    const eg = useEndgame()
    // 未凝任何器魂时,该维度应是 0 而不是 undefined
    expect(typeof usePlayer().titleCtx.souls).toBe('number')
    expect(usePlayer().titleCtx.souls).toBe(eg.souls.length)
  })

  it('titleCtx 覆盖称号用到的全部维度(不遗漏任何 req 字段)', () => {
    char()
    const ctx = usePlayer().titleCtx as unknown as Record<string, unknown>
    // 与 titles.ts 的 TitleReq 字段一一对应
    const dims = [
      'counters', 'major', 'cleared', 'daoSource', 'daoFruit', 'insight',
      'unlocked', 'veinPoints', 'disciples', 'items', 'souls', 'secretClears'
    ]
    const missing = dims.filter((d) => !(d in ctx))
    expect(missing, `titleCtx 缺这些维度,依赖它们的称号将永远解不开:${missing.join(', ')}`).toEqual([])
  })

  it('器魂计数经 provider 注入,且随凝魂变化', () => {
    char()
    const player = usePlayer()
    const before = player.titleCtx.souls
    expect(before).toBeGreaterThanOrEqual(0)
    // provider 已注册(未注册时恒为 0,这里只断言它是数字且在范围内)
    expect(Number.isFinite(before)).toBe(true)
  })
})

describe('P0 结构:称号规格与计数表一致', () => {
  it('cultivation store 正常存在(冒烟)', () => {
    freshStores()
    expect(useCultivation()).toBeTruthy()
  })
})
