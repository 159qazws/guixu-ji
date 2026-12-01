import { beforeEach, describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import type { RandomService } from '@/utils/random'
import { useLore } from '@/stores/lore'
import { useInventory } from '@/stores/inventory'
import { useResources } from '@/stores/resources'
import { useDongfu } from '@/stores/dongfu'
import { usePlayer } from '@/stores/player'
import { CRAFTS } from '@/data/materials'
import { HUNYUAN_CRYSTAL_ID } from '@/data/sign'
import { generateEquipment } from './equipGen'
import { UNSTABLE_FAIL_RATE } from './wuxingAlchemy'
import { cookWuxing, wuxingFailRate } from './pillService'
import {
  CRAFT_ID, alchemyFailRate, alchemyPurityMult, enhanceStepMult, signValueMult
} from './craft'

// 百工技艺双向锁:每门技艺都必须**同时**拥有
//   ① 产出点 —— 游戏里真有动作会把经验加到这门技艺上(涨得了)
//   ② 消耗点 —— 这门技艺的等级真会被读去改概率/产物(涨了有用)
// 只有一半就是死数据:涨了没用,或有用却涨不了。任一门少一头即红灯。
//
// 本文件用**真实动作**(照面 / 炼丹 / 强化 / 签名)取证,而不是扫描字面量 ——
// 「只有声明的来源等于没有」,这一条是可达性守卫留下的纪律。

/** 已被本文件锁住产出与消耗的技艺(新增第七门须同步加进来,否则红灯) */
const LOCKED_CRAFTS = [
  CRAFT_ID.shicai, CRAFT_ID.bianyao, CRAFT_ID.peihe,
  CRAFT_ID.ningdan, CRAFT_ID.lianqi, CRAFT_ID.mingwen
]

/** 定死的随机源:词条恒取池中第一个(a_atk),数值恒为区间中点 —— 便于比对倍率 */
function stubRng(): RandomService {
  return {
    next: () => 0.5,
    chance: () => false,
    float: (lo: number, hi: number) => (lo + hi) / 2,
    int: () => 0,
    pick: <T>(arr: readonly T[]): T => arr[0],
    weighted: <T>(arr: readonly T[]): T => arr[0]
  }
}

describe('百工技艺:覆盖锁(不漏一门)', () => {
  it('数据表里的每门技艺都被双向锁覆盖', () => {
    for (const c of CRAFTS) {
      expect(LOCKED_CRAFTS, `技艺「${c.name}」(${c.id})未纳入双向锁`).toContain(c.id)
    }
    // 反向:锁里不许出现数据表之外的悬空 id
    const ids = new Set(CRAFTS.map((c) => c.id))
    for (const id of LOCKED_CRAFTS) expect(ids.has(id), `锁里的 ${id} 不在 CRAFTS 中`).toBe(true)
  })
})

describe('百工技艺:产出点(真实动作涨得了)', () => {
  beforeEach(() => freshStores())

  it('识材/辨药 ← 灵材照面:首次照面长识材,「见过」后再照面才长辨药', () => {
    const lore = useLore()
    lore.encounter('m_herb_common', () => 0)
    expect(lore.craftLevel(CRAFT_ID.shicai)).toBe(1)
    expect(lore.craftLevel(CRAFT_ID.bianyao)).toBe(0) // 还没「见过」,辨药不计
    expect(lore.entryOf('m_herb_common').stage).toBe(1)
    lore.encounter('m_herb_common', () => 0)
    expect(lore.craftLevel(CRAFT_ID.shicai)).toBe(2)
    expect(lore.craftLevel(CRAFT_ID.bianyao)).toBe(1) // 见过了,辨药开始涨
  })

  it('配伍/凝丹 ← 五行炼丹:成丹长配伍,每炼一炉皆长凝丹', () => {
    const lore = useLore()
    useDongfu().levels.alchemy = 1
    useInventory().addMaterial('sanqiucao', 3)
    const out = cookWuxing('longhu', () => 1)
    expect(out?.failed).toBe(false)
    expect(lore.craftLevel(CRAFT_ID.peihe)).toBe(1)
    expect(lore.craftLevel(CRAFT_ID.ningdan)).toBe(1)
  })

  it('凝丹 ← 五行炼丹:炸炉也长凝丹,但不长配伍', () => {
    const lore = useLore()
    useDongfu().levels.alchemy = 1
    const inv = useInventory()
    inv.addMaterial('renshen', 2)
    inv.addMaterial('sanqiucao', 1)
    const out = cookWuxing('shenxing', () => 0) // 必炸
    expect(out?.failed).toBe(true)
    expect(lore.craftLevel(CRAFT_ID.ningdan)).toBe(1)
    expect(lore.craftLevel(CRAFT_ID.peihe)).toBe(0)
  })

  it('锻打 ← 强化:真锤一件即长', () => {
    const lore = useLore()
    const inv = useInventory()
    const res = useResources()
    const it = generateEquipment(3, stubRng(), 3, 1000)
    inv.acquire(it)
    res.addDust(9999)
    res.spiritStone = { m: 9, e: 6 }
    expect(inv.enhance(it.uid).ok).toBe(true)
    expect(lore.craftLevel(CRAFT_ID.lianqi)).toBe(1)
  })

  it('铭纹 ← 签名:真刻一次即长', () => {
    const lore = useLore()
    const inv = useInventory()
    inv.addMaterial(HUNYUAN_CRYSTAL_ID, 1)
    const it = generateEquipment(5, stubRng(), 5, 1000) // 仙品方可落签
    inv.acquire(it)
    expect(inv.sign(it.uid, '甲').ok).toBe(true)
    expect(lore.craftLevel(CRAFT_ID.mingwen)).toBe(1)
  })
})

describe('百工技艺:消耗点(涨了真有用)', () => {
  beforeEach(() => freshStores())

  it('配伍 → 丹药纯度:满级比零级高出一成', () => {
    const lore = useLore()
    const dong = useDongfu()
    const inv = useInventory()
    dong.levels.alchemy = 1

    lore.crafts = {} // 零级
    inv.addMaterial('sanqiucao', 2)
    cookWuxing('longhu', () => 1)
    const base = dong.pillBrews.longhu![0]

    lore.crafts = { [CRAFT_ID.peihe]: 100 } // 满级
    inv.addMaterial('sanqiucao', 2)
    cookWuxing('longhu', () => 1)
    const boosted = dong.pillBrews.longhu![1]

    expect(boosted).toBeCloseTo(base * 1.1, 6)
    expect(boosted).toBeGreaterThan(base)
  })

  it('凝丹 → 炸炉率:满级把必炸的一炉救回来', () => {
    const lore = useLore()
    const inv = useInventory()
    useDongfu().levels.alchemy = 1
    const rng = () => 0.25 // 介于削减后的失败率(0.20)与原失败率(0.35)之间

    lore.crafts = {}
    inv.addMaterial('renshen', 2)
    inv.addMaterial('sanqiucao', 1)
    expect(wuxingFailRate('shenxing')).toBeCloseTo(UNSTABLE_FAIL_RATE, 9)
    expect(cookWuxing('shenxing', rng)?.failed).toBe(true)

    lore.crafts = { [CRAFT_ID.ningdan]: 100 }
    inv.addMaterial('renshen', 2)
    inv.addMaterial('sanqiucao', 1)
    expect(wuxingFailRate('shenxing')).toBeCloseTo(UNSTABLE_FAIL_RATE - 100 * 0.0015, 9)
    expect(cookWuxing('shenxing', rng)?.failed).toBe(false)
  })

  it('锻打 → 强化三维增量:满级每级涨得更多', () => {
    const lore = useLore()
    const inv = useInventory()
    const res = useResources()
    res.addDust(9999)
    res.spiritStone = { m: 9, e: 6 }

    const mk = (now: number) => {
      const it = { ...generateEquipment(3, stubRng(), 3, now), attack: 1000, defense: 1000, maxHp: 1000 }
      inv.acquire(it)
      return it.uid
    }

    lore.crafts = {} // 零级:pct = 6% → 1000 → 1060
    const uidLow = mk(1000)
    inv.enhance(uidLow)
    const low = inv.items.find((x) => x.uid === uidLow)!.attack

    lore.crafts = { [CRAFT_ID.lianqi]: 100 } // 满级:pct = 6.6% → 1066
    const uidHigh = mk(2000)
    inv.enhance(uidHigh)
    const high = inv.items.find((x) => x.uid === uidHigh)!.attack

    expect(low).toBe(1060)
    expect(high).toBe(1066)
  })

  it('铭纹 → 签名属性值:同条件满级高出约一成', () => {
    const lore = useLore()
    const inv = useInventory()
    const player = usePlayer()
    player.major = 4 // tier5 装备方可穿
    inv.addMaterial(HUNYUAN_CRYSTAL_ID, 2)

    // stubRng.pick 恒取池首 → 每次都是同一槽位,后一件覆盖前一件,不叠加
    const signedMods = (level: number, now: number): number => {
      const it = generateEquipment(5, stubRng(), 5, now)
      inv.acquire(it)
      inv.sign(it.uid, '甲')
      inv.equip(it.uid)
      lore.crafts = level ? { [CRAFT_ID.mingwen]: level } : {}
      return inv.equipMods.attackPct ?? 0
    }

    const v0 = signedMods(0, 1000) // 签名 level1 = 0.01,铭纹 ×1
    const v1 = signedMods(100, 2000) // ×1.1 → 0.011
    expect(v0).toBeCloseTo(0.01, 6)
    expect(v1).toBeCloseTo(0.011, 6)
    expect(v1).toBeGreaterThan(v0)
  })
})

describe('百工技艺:变异对照(零级必须完全中性)', () => {
  beforeEach(() => freshStores())

  it('所有消耗点的零级取值 = 无技艺基线;倍率写死或技艺漏读都会立刻显形', () => {
    const lore = useLore()
    lore.crafts = {}
    expect(alchemyPurityMult()).toBe(1)
    expect(enhanceStepMult()).toBe(1)
    expect(signValueMult()).toBe(1)
    expect(alchemyFailRate(UNSTABLE_FAIL_RATE)).toBe(UNSTABLE_FAIL_RATE)
  })
})
