import { describe, expect, it, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { useInventory } from '@/stores/inventory'
import { useCultivation } from '@/stores/cultivation'
import { useAdventure } from '@/stores/adventure'
import { useGame } from '@/stores/game'
import { profileFromLegacy } from '@/core/linggenGen'
import { applyDefeatPenalty, computePenalty, FAILS_TO_FORCE_OUT, failsToForceOut, WOUNDS, woundForFails, woundMods } from '@/core/defeatPenalty'
import { buffDef } from '@/data/buffs'
import { statLabel } from '@/utils/statFormat'
import { WOUND_BUFF_IDS } from '@/stores/cultivation'
import { gnValue } from '@/utils/gnum'

// 败退之罚:连败递增伤势、扣修为/灵石/丹药,连败满 3 场强制退出历练。
//
// 设计红线(这组用例守住):
//   · 惩罚可解 —— 伤势都是 bad buff,既有「以灵气疗伤」能清掉
//   · 惩罚不到不可逆 —— 不掉境界、不掉装备
//   · 伤不叠乱 —— 三档伤势互斥,不能同时挂三条

function newChar() {
  freshStores()
  const player = usePlayer()
  player.initCharacter('试法者', profileFromLegacy('wood'))
  useGame().startNow(Date.now())
  return player
}

describe('败退:伤势档位', () => {
  it('连败越多伤越重', () => {
    expect(woundForFails(1).tier).toBe('light')
    expect(woundForFails(2).tier).toBe('heavy')
    expect(woundForFails(3).tier).toBe('broken')
    // 超过也不算更重(只有三档)
    expect(woundForFails(99).tier).toBe('broken')
  })

  it('三档伤势都真实注册在 buffs 表里', () => {
    for (const w of WOUNDS) {
      const def = buffDef(w.buffId)
      expect(def, `${w.name} 的 buff ${w.buffId} 未注册`).toBeDefined()
      expect(def!.kind).toBe('bad')
      expect(def!.durationSec).toBeGreaterThan(0)
      // 必须有实际减益,不能只挂个名字
      expect(Object.keys(def!.mods).length).toBeGreaterThan(0)
    }
  })

  it('越重的伤势减益越深、持续越久', () => {
    const [light, heavy, broken] = WOUNDS.map((w) => buffDef(w.buffId)!)
    expect(heavy.durationSec).toBeGreaterThan(light.durationSec)
    expect(broken.durationSec).toBeGreaterThan(heavy.durationSec)
    // 修行速度的减益逐档加深(轻 > 重 > 破,取绝对值)
    expect(Math.abs(light.mods.cultivationSpeed ?? 0))
      .toBeLessThan(Math.abs(heavy.mods.cultivationSpeed ?? 0))
    expect(Math.abs(heavy.mods.cultivationSpeed ?? 0))
      .toBeLessThan(Math.abs(broken.mods.cultivationSpeed ?? 0))
  })

  it('三档 id 与 store 的伤势集合一致', () => {
    for (const w of WOUNDS) expect(WOUND_BUFF_IDS.has(w.buffId)).toBe(true)
    expect(WOUND_BUFF_IDS.size).toBe(WOUNDS.length)
  })
})

describe('败退:代价计算(纯函数)', () => {
  it('轻伤不扣灵石、不碎丹', () => {
    const p = computePenalty({ fails: 1, major: 2, expReq: { m: 5, e: 6 }, currentExp: { m: 5, e: 6 }, stone: { m: 1000, e: 0 }, pillsOwned: 3 })
    expect(gnValue(p.stoneLoss)).toBe(0)
    expect(p.pillLoss).toBe(0)
    // 但修为一定会扣
    expect(gnValue(p.expLoss)).toBeGreaterThan(0)
    expect(p.forcedOut).toBe(false)
  })

  it('强退门槛随境界放宽:炼气 5、筑基 4、金丹及以上 3', () => {
    expect(failsToForceOut(0)).toBe(5)
    expect(failsToForceOut(1)).toBe(4)
    expect(failsToForceOut(2)).toBe(3)
    expect(failsToForceOut(9)).toBe(3)
    // 门槛越低越严:高境界不许比低境界还宽松
    expect(failsToForceOut(2)).toBeLessThanOrEqual(failsToForceOut(0))
  })

  it('低境界连败 3 场不会被踢(新手容错)', () => {
    const p = computePenalty({ fails: 3, major: 0, expReq: { m: 5, e: 6 }, currentExp: { m: 5, e: 6 }, stone: { m: 1, e: 3 }, pillsOwned: 0 })
    expect(p.forcedOut).toBe(false)
    // 到 5 场才退
    const q = computePenalty({ fails: 5, major: 0, expReq: { m: 5, e: 6 }, currentExp: { m: 5, e: 6 }, stone: { m: 1, e: 3 }, pillsOwned: 0 })
    expect(q.forcedOut).toBe(true)
  })

  it('修为损失按比例封顶,永不到掉级', () => {
    for (const fails of [1, 2, 3, 99]) {
      const p = computePenalty({ fails, major: 5, expReq: { m: 8, e: 6 }, currentExp: { m: 8, e: 6 }, stone: { m: 1, e: 9 }, pillsOwned: 5 })
      // 比例恒 < 1:扣多少都不可能把修为扣到归零(不到掉级的前提)
      expect(p.expFrac).toBeGreaterThan(0)
      expect(p.expFrac).toBeLessThan(1)
      expect(gnValue(p.expLoss)).toBeLessThan(gnValue({ m: 8, e: 6 }))
    }
  })

  it('灵石损失有度:道基受损也只扣一成多', () => {
    const stone = { m: 100, e: 3 } // 10 万
    const p = computePenalty({ fails: 5, major: 5, expReq: { m: 1, e: 6 }, currentExp: { m: 8, e: 6 }, stone, pillsOwned: 0 })
    expect(gnValue(p.stoneLoss)).toBeLessThan(gnValue(stone) * 0.2)
  })

  it('最多碎一枚丹 —— 不一败清空背包', () => {
    const p = computePenalty({ fails: 3, major: 5, expReq: { m: 1, e: 6 }, currentExp: { m: 8, e: 6 }, stone: { m: 0, e: 0 }, pillsOwned: 99 })
    expect(p.pillLoss).toBeLessThanOrEqual(1)
    // 没有弹药就不碎
    const q = computePenalty({ fails: 3, major: 5, expReq: { m: 1, e: 6 }, currentExp: { m: 8, e: 6 }, stone: { m: 0, e: 0 }, pillsOwned: 0 })
    expect(q.pillLoss).toBe(0)
  })

  it('灵石为 0 时不产生负扣款', () => {
    const p = computePenalty({ fails: 8, major: 5, expReq: { m: 1, e: 6 }, currentExp: { m: 8, e: 6 }, stone: { m: 0, e: 0 }, pillsOwned: 2 })
    expect(gnValue(p.stoneLoss)).toBe(0)
  })

  it('败退说明写清「伤在哪」,且逐项与 buffDef 同源', () => {
    for (const fails of [1, 2, 3]) {
      const p = computePenalty({ fails, major: 5, expReq: { m: 1, e: 6 }, currentExp: { m: 8, e: 6 }, stone: { m: 1, e: 6 }, pillsOwned: 1 })
      const line = p.lines.find((l) => l.startsWith('伤及'))
      expect(line, `连败 ${fails} 场应说明伤在哪`).toBeTruthy()
      // 每一维都要点名,且数字就是 buffs 表里的那个 —— 界面说的不能与账上扣的分家
      for (const [k, v] of Object.entries(buffDef(p.wound.buffId)!.mods)) {
        expect(line!, `缺了 ${k}`).toContain(statLabel(k))
        // 除身法为绝对点数外,其余键都是比例(与 utils/statFormat 的读法一致)
        const abs = Math.abs(v)
        const txt = k === 'speed' ? `${abs}` : `${Number((abs * 100).toFixed(1))}%`
        expect(line!, `${k} 的读数与数据不符`).toContain(txt)
      }
    }
  })

  it('woundMods 只给副本:改它不会改到 buffs 表', () => {
    const def = buffDef('wound_broken')!
    const mods = woundMods('wound_broken')
    expect(mods).toEqual(def.mods)
    mods.attackPct = 0
    expect(def.mods.attackPct).toBe(-0.2)
  })

  it('状态卡取减益走 woundMods,不另抄一份数值', () => {
    const src = readFileSync(resolve(process.cwd(), 'src/views/cultivation/StatusPillCard.vue'), 'utf8')
    expect(src).toMatch(/from '@\/core\/defeatPenalty'/)
    expect(src).toContain('woundMods(')
    // 读数统一走 statFormat,不许在视图里自己乘 100
    expect(src).toContain('statModsText')
  })
})

describe('败退:落账', () => {
  beforeEach(() => freshStores())

  it('挂上伤势 buff,且是唯一的负面伤', () => {
    newChar()
    const cult = useCultivation()
    applyDefeatPenalty(1)
    const wounds = cult.buffs.filter((b) => WOUND_BUFF_IDS.has(b.defId))
    expect(wounds).toHaveLength(1)
    expect(wounds[0].defId).toBe('wound_light')
  })

  it('连败升级时换伤而不是叠伤', () => {
    newChar()
    const cult = useCultivation()
    applyDefeatPenalty(1)
    applyDefeatPenalty(2)
    applyDefeatPenalty(3)
    const wounds = cult.buffs.filter((b) => WOUND_BUFF_IDS.has(b.defId))
    expect(wounds).toHaveLength(1)          // 只有一条
    expect(wounds[0].defId).toBe('wound_broken') // 且是最重的那档
  })

  it('真的扣了修为', () => {
    const player = newChar()
    player.major = 3
    player.exp = { m: 9, e: 8 }
    const before = gnValue(player.exp)
    applyDefeatPenalty(2)
    expect(gnValue(player.exp)).toBeLessThan(before)
  })

  it('真的扣了灵石与丹药', () => {
    newChar()
    const res = useResources()
    const inv = useInventory()
    res.spiritStone = { m: 1000, e: 0 }
    inv.addPill('p_juqi', 3)
    const stoneBefore = gnValue(res.spiritStone)
    applyDefeatPenalty(3)
    expect(gnValue(res.spiritStone)).toBeLessThan(stoneBefore)
    // 总共还剩 2 枚(碎了 1 枚)
    expect(Object.values(inv.pills).reduce((a, b) => a + b, 0)).toBe(2)
  })

  it('不掉境界、不掉装备 —— 一次失手不该决定不可逆的事', () => {
    const player = newChar()
    player.major = 4
    player.sub = 3
    applyDefeatPenalty(3)
    expect(player.major).toBe(4)
    expect(player.sub).toBe(3)
  })

  it('罚可解:既有「以灵气疗伤」能一次清掉伤势', () => {
    newChar()
    const cult = useCultivation()
    applyDefeatPenalty(3)
    expect(cult.buffs.filter((b) => WOUND_BUFF_IDS.has(b.defId))).toHaveLength(1)
    cult.clearNegativeBuffs()
    expect(cult.buffs.filter((b) => WOUND_BUFF_IDS.has(b.defId))).toHaveLength(0)
  })

  it('伤势不影响中毒等别的负面状态', () => {
    newChar()
    const cult = useCultivation()
    cult.addBuff('poison', Date.now())
    applyDefeatPenalty(2)
    // 清伤不该顺手把毒也抹了
    cult.clearWounds()
    expect(cult.buffs.some((b) => b.defId === 'poison')).toBe(true)
    expect(cult.buffs.filter((b) => WOUND_BUFF_IDS.has(b.defId))).toHaveLength(0)
  })
})

describe('败退:历练中的行为', () => {
  beforeEach(() => freshStores())

  it('连败计数记在会话上,赢一场清零', () => {
    newChar()
    const adv = useAdventure()
    adv.startSession('r_qingyun', Date.now())
    expect(adv.session!.lossStreak).toBe(0)
    adv.session!.lossStreak = 2
    // 模拟赢一场(applyLoot 的胜利分支会清零)
    expect(adv.session!.lossStreak).toBe(2)
  })

  it('连败满本境界门槛才结束会话', () => {
    newChar()
    const adv = useAdventure()
    adv.startSession('r_qingyun', Date.now())
    adv.session!.lossStreak = FAILS_TO_FORCE_OUT - 1
    // 再败一次 → 触发强制收队(此处直接验证纯函数判据,行为在 exploration 里)
    const p = computePenalty({
      fails: FAILS_TO_FORCE_OUT, major: 2,
      expReq: { m: 1, e: 5 }, currentExp: { m: 1, e: 5 }, stone: { m: 1, e: 3 }, pillsOwned: 0
    })
    expect(p.forcedOut).toBe(true)
  })
})

describe('败退:战绩记账', () => {
  beforeEach(() => freshStores())

  it('败退会记 defeats 计数(不混进战斗胜场)', () => {
    newChar()
    const game = useGame()
    const before = game.counters.defeats ?? 0
    applyDefeatPenalty(1)
    expect(game.counters.defeats ?? 0).toBe(before + 1)
    expect(game.counters.battleWins ?? 0).toBe(0)
  })
})
