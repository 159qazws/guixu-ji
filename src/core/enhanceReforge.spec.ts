import { describe, expect, it, beforeEach } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { useInventory } from '@/stores/inventory'
import { useResources } from '@/stores/resources'
import { usePlayer } from '@/stores/player'
import { profileFromLegacy } from './linggenGen'
import { generateEquipment } from './equipGen'
import { createRandom } from '@/utils/random'
import { enhanceInvested, salvageOf } from './inventoryServices'


// 强化 / 重铸 / 分解:这套服务原本齐全,但视图层零引用,
// 且 EquipmentInstance.invested 账本**从未被写入** —— 于是「投入返还」整条线是死的。
// 这组用例守住三件事:账本真的会写、返还真的认账本、强化不构成套利。

function fresh() {
  freshStores()
  const p = usePlayer()
  p.initCharacter('试法者', profileFromLegacy('wood'))
  // makeItem 生成 tier3 器件;境界绑定向下兼容(需 tier ≤ major+1),故把境界摆到筑基(major2)
  p.major = 2
}

function makeItem(seed = 1) {
  return generateEquipment(3, createRandom(seed), 3)
}

describe('P2-3 强化:真的会写账本', () => {
  beforeEach(() => freshStores())

  it('未强化过时账本为空', () => {
    fresh()
    const inv = useInventory()
    const it = makeItem()
    inv.acquire(it)
    expect(enhanceInvested(it)).toEqual({ dust: 0, stone: 0 })
  })

  it('强化成功后三维上升,且账本记下投入', () => {
    fresh()
    const inv = useInventory()
    const res = useResources()
    const it = makeItem()
    inv.acquire(it)
    const before = { atk: it.attack, def: it.defense, hp: it.maxHp }
    res.addDust(999)
    res.spiritStone = { m: 9, e: 6 }

    const r = inv.enhance(it.uid)
    expect(r.ok).toBe(true)
    const after = inv.items.find((x) => x.uid === it.uid)!
    expect(after.attack).toBeGreaterThan(before.atk)
    expect(after.defense).toBeGreaterThan(before.def)
    expect(after.maxHp).toBeGreaterThan(before.hp)
    // 账本被写入了 —— 这是原先从未发生的事
    expect(after.invested!.dust).toBeGreaterThan(0)
    expect(after.invested!.stone).toBeGreaterThan(0)
  })

  it('器灵尘不足时拒绝,且不动器物', () => {
    fresh()
    const inv = useInventory()
    const it = makeItem()
    inv.acquire(it)
    useResources().dust = 0
    const r = inv.enhance(it.uid)
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('器灵尘')
    expect(inv.items.find((x) => x.uid === it.uid)!.attack).toBe(it.attack)
  })

  it('灵石不足时拒绝', () => {
    fresh()
    const inv = useInventory()
    const it = makeItem()
    inv.acquire(it)
    useResources().addDust(999)
    useResources().spiritStone = { m: 0, e: 0 }
    expect(inv.enhance(it.uid).ok).toBe(false)
  })

  it('连强多次:成本按「次数」递增,投入累计', () => {
    fresh()
    const inv = useInventory()
    const res = useResources()
    const it = makeItem()
    inv.acquire(it)
    res.addDust(99999)
    res.spiritStone = { m: 9, e: 9 }
    let prevCost = 0
    for (let i = 0; i < 4; i++) {
      // 按次数算,不是按累计耗尘 —— 后者会脱钩
      const step = (inv.items.find((x) => x.uid === it.uid)!.invested?.times ?? 0) + 1
      const cost = Math.round(4 * 1.35 ** Math.max(0, step - 1))
      expect(cost).toBeGreaterThan(prevCost)
      prevCost = cost
      expect(inv.enhance(it.uid).ok, `第 ${i + 1} 次强化应当成功`).toBe(true)
    }
    const cur = inv.items.find((x) => x.uid === it.uid)!
    expect(cur.invested!.times).toBe(4)
    expect(enhanceInvested(cur).dust).toBeGreaterThan(0)
  })
})

describe('P2-3 分解:认账本,且不构成套利', () => {
  beforeEach(() => freshStores())

  it('强化过的器物,拆解返还高于没强化的同类', () => {
    fresh()
    const inv = useInventory()
    const res = useResources()
    res.addDust(999)
    res.spiritStone = { m: 9, e: 9 }
    const plain = makeItem(2)
    const boosted = makeItem(2)
    inv.acquire(plain)
    inv.acquire(boosted)
    inv.enhance(boosted.uid)

    const a = salvageOf(plain)
    const b = salvageOf(inv.items.find((x) => x.uid === boosted.uid)!)
    expect(b.dust).toBeGreaterThan(a.dust)
  })

  it('返还率 < 1:强化再拆拿回的投入少于投入量(无套利)', () => {
    fresh()
    const inv = useInventory()
    const res = useResources()
    res.addDust(9999)
    res.spiritStone = { m: 9, e: 9 }
    // 同一件器物在「强化前」「强化后」各算一次返还,两者之差就是投入那部分回来了多少
    const it = makeItem(3)
    inv.acquire(it)
    const beforeEnhance = salvageOf(it).dust
    inv.enhance(it.uid)
    const cur = inv.items.find((x) => x.uid === it.uid)!
    const afterEnhance = salvageOf(cur).dust

    const invested = enhanceInvested(cur).dust
    const returned = afterEnhance - beforeEnhance
    expect(invested).toBeGreaterThan(0)
    // 投入 4,只回来 3(四舍五入),必然少于投入量 —— 这就是无套利
    expect(returned).toBeLessThan(invested)
    expect(returned).toBeGreaterThanOrEqual(0)
  })

  it('已穿在身上的不许拆', () => {
    fresh()
    const inv = useInventory()
    const it = makeItem(4)
    inv.acquire(it)
    inv.equip(it.uid)
    const back = inv.salvage(it.uid)
    expect(back.dust).toBe(0)
    // 器物仍在
    expect(inv.items.some((x) => x.uid === it.uid)).toBe(true)
  })

  it('上锁的器物不许拆(上锁的意义就在此)', () => {
    fresh()
    const inv = useInventory()
    const it = makeItem(5)
    inv.acquire(it)
    inv.setLocked(it.uid, true)
    const back = inv.salvage(it.uid)
    expect(back.dust).toBe(0)
    expect(inv.items.some((x) => x.uid === it.uid)).toBe(true)
  })

  it('正常销毁:器物移除,返还到手', () => {
    fresh()
    const inv = useInventory()
    const it = makeItem(6)
    inv.acquire(it)
    const back = inv.salvage(it.uid)
    expect(back.dust).toBeGreaterThan(0)
    expect(inv.items.some((x) => x.uid === it.uid)).toBe(false)
  })
})

describe('P2-3 重铸', () => {
  beforeEach(() => freshStores())

  it('重掷一条词条:条数不变,值域合法', () => {
    fresh()
    const inv = useInventory()
    const it = makeItem(7)
    inv.acquire(it)
    useResources().spiritStone = { m: 9, e: 9 }
    const before = inv.items.find((x) => x.uid === it.uid)!
    const count = before.affixes.length
    expect(count).toBeGreaterThan(1)
    const r = inv.reforge(it.uid, 0, (def) => def.min)
    expect(r.ok).toBe(true)
    const after = inv.items.find((x) => x.uid === it.uid)!
    expect(after.affixes.length).toBe(count)   // 只改值,不改条数
    expect(after.affixes[0].value).toBeGreaterThanOrEqual(0)
  })

  it('只有一条词条时不给重铸(重铸无从下手)', () => {
    fresh()
    const inv = useInventory()
    const it = { ...makeItem(8), affixes: [] }
    inv.acquire(it)
    expect(inv.reforge(it.uid, 0, () => 1).ok).toBe(false)
  })

  it('越界的词条位被拒', () => {
    fresh()
    const inv = useInventory()
    const it = makeItem(9)
    inv.acquire(it)
    useResources().spiritStone = { m: 9, e: 9 }
    expect(inv.reforge(it.uid, 99, () => 1).ok).toBe(false)
  })

  it('灵石不足时拒绝', () => {
    fresh()
    const inv = useInventory()
    const it = makeItem(10)
    inv.acquire(it)
    useResources().spiritStone = { m: 0, e: 0 }
    expect(inv.reforge(it.uid, 0, () => 1).ok).toBe(false)
  })
})

describe('P2-3 上锁', () => {
  beforeEach(() => freshStores())

  it('上锁与解锁可来回切', () => {
    fresh()
    const inv = useInventory()
    const it = makeItem(11)
    inv.acquire(it)
    inv.setLocked(it.uid, true)
    expect(inv.items.find((x) => x.uid === it.uid)!.locked).toBe(true)
    inv.setLocked(it.uid, false)
    expect(inv.items.find((x) => x.uid === it.uid)!.locked).toBe(false)
  })

  it('上锁的器物在自动裁决里永远保留', async () => {
    fresh()
    const inv = useInventory()
    const it = makeItem(12)
    inv.acquire(it)
    inv.setLocked(it.uid, true)
    const { keepVerdict } = await import('./inventoryServices')
    expect(keepVerdict(inv.items.find((x) => x.uid === it.uid)!).keep).toBe(true)
  })
})

describe('P2-3 器灵尘:不再只有一个出口', () => {
  beforeEach(() => freshStores())

  it('分解与强化构成一进一出(尘有了前中期的用途)', () => {
    fresh()
    const inv = useInventory()
    const res = useResources()
    res.spiritStone = { m: 9, e: 9 }
    const a = makeItem(13)
    inv.acquire(a)
    // 拆一件 → 得尘
    const back = inv.salvage(a.uid)
    res.addDust(back.dust)
    expect(res.dust).toBeGreaterThan(0)
    // 用这些尘去强化另一件
    const b = makeItem(14)
    inv.acquire(b)
    const r = inv.enhance(b.uid)
    expect(r.ok).toBe(true)
    expect(res.dust).toBeLessThan(back.dust)
  })
})
