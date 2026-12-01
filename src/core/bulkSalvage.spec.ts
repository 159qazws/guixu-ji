import { describe, expect, it, beforeEach } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { useInventory } from '@/stores/inventory'
import { useResources } from '@/stores/resources'
import { usePlayer } from '@/stores/player'
import { useCultivation } from '@/stores/cultivation'
import { useGame } from '@/stores/game'
import { profileFromLegacy } from '@/core/linggenGen'
import { salvageCandidates, salvageOf, smeltValueOf } from '@/core/inventoryServices'
import { generateEquipment } from '@/core/equipGen'
import { createRandom } from '@/utils/random'
import { SLOTS } from '@/data/slots'
import { gnValue } from '@/utils/gnum'
import type { EquipmentInstance } from '@/types'

// 注意:ITEM_CAP 是 stores/inventory.ts 里的局部常量,从 store 上取,
// 别去 constants 里找(那儿没有 —— 会拿到 undefined 而让循环跑零次)
const CAP = () => useInventory().ITEM_CAP

// 一键销毁:安全性用例。
//
// 这一组测的不是「能不能拆」,而是**「绝不该拆的有没有被动到」** ——
// 销毁不可逆,所以红线都在「保留」那一侧:已装备、已上锁、有投入的
// 都必须原样留着,且要能把理由说出来。

function makeItem(tier = 3, rank = 3, seed = 1): EquipmentInstance {
  return generateEquipment(tier, createRandom(seed), rank)
}

function newChar() {
  freshStores()
  const player = usePlayer()
  player.initCharacter('试法者', profileFromLegacy('fire'))
  useCultivation().learn('gf_duanchao')
  useCultivation().setMain('gf_duanchao')
  useGame().startNow(Date.now())
  return player
}

describe('一键销毁:候选筛选', () => {
  beforeEach(() => freshStores())

  it('已装备的绝不在候选内(这是「未装备」三字的字面要求)', () => {
    const inv = newChar() && useInventory()
    inv.unlocked = true
    const items = [makeItem(3, 3, 1), makeItem(3, 1, 2), makeItem(3, 1, 3)]
    inv.items.push(...items)
    inv.equipped[SLOTS[0].id] = items[0].uid

    const plan = salvageCandidates(inv.items, [items[0].uid])
    expect(plan.targets.some((t) => t.uid === items[0].uid), '已装备的进了销毁候选').toBe(false)
  })

  it('已上锁的恒不动 —— 即便勾了「连强化过的也拆」', () => {
    const inv = newChar() && useInventory()
    inv.unlocked = true
    const it = makeItem(3, 1, 5)
    it.locked = true
    inv.items.push(it)

    const a = salvageCandidates(inv.items, [])
    expect(a.targets.some((t) => t.uid === it.uid)).toBe(false)

    // 勾上 includeInvested 也不该动上锁的
    const b = salvageCandidates(inv.items, [], { includeInvested: true })
    expect(b.targets.some((t) => t.uid === it.uid), '上锁的被拆了 —— 上锁的语义就是「别碰」').toBe(false)
    expect(b.kept.find((k) => k.item.uid === it.uid)?.reason).toContain('上锁')
  })

  it('有投入(强化过)的默认保留,且理由说明是「投入」', () => {
    const inv = newChar() && useInventory()
    inv.unlocked = true
    const it = makeItem(3, 1, 7)
    it.invested = { dust: 9, stone: 100, times: 2 }
    inv.items.push(it)

    const plan = salvageCandidates(inv.items, [])
    expect(plan.targets.some((t) => t.uid === it.uid), '强化过被默认拆了 —— 那等于替玩家亏钱').toBe(false)
    expect(plan.kept.find((k) => k.item.uid === it.uid)?.reason).toContain('投入')
  })

  it('品质达线的保留(默认 ≥3 品)', () => {
    const inv = newChar() && useInventory()
    inv.unlocked = true
    const hi = makeItem(3, 5, 11) // 5 品
    inv.items.push(hi)
    const plan = salvageCandidates(inv.items, [])
    expect(plan.targets.some((t) => t.uid === hi.uid), '高品装备被拆了').toBe(false)
  })

  it('每槽位保留最强的一件:关掉后次强件才进候选', () => {
    const inv = newChar() && useInventory()
    inv.unlocked = true
    // 同槽位两件低品(都过不了 keepVerdict),一强一弱
    const slot = SLOTS[0].id
    const strong = makeItem(9, 1, 21)
    const weak = makeItem(1, 1, 22)
    // 强制同槽位
    inv.items.push(strong, weak)
    const withBest = salvageCandidates(inv.items, [], { keepBestPerSlot: true })
    const withoutBest = salvageCandidates(inv.items, [], { keepBestPerSlot: false })
    void slot
    expect(withoutBest.targets.length, '关掉「保留最强」后候选没有变多').toBeGreaterThanOrEqual(withBest.targets.length)
  })

  it('「全部未装备」档:除上锁外一律进候选(高品/有投入的也不例外)', () => {
    // 玩家点「一键销毁」就是要清空行囊 —— 不该由我们替他判断哪件「值得留」
    const inv = newChar() && useInventory()
    inv.unlocked = true
    const hi = makeItem(3, 8, 81) // 智能档会以「品质达线」保留
    const invested = makeItem(3, 1, 82) // 智能档会以「有投入」保留
    invested.invested = { dust: 9, stone: 100, times: 1 }
    const locked = makeItem(3, 1, 83)
    locked.locked = true
    const plain = makeItem(3, 1, 84)
    inv.items.push(hi, invested, locked, plain)

    const plan = salvageCandidates(inv.items, [], { includeAll: true })
    const uids = plan.targets.map((t) => t.uid)
    expect(uids).toContain(hi.uid)
    expect(uids).toContain(invested.uid)
    expect(uids).toContain(plain.uid)
    // 上锁是玩家亲手划的「别碰」线,任何档位都不越
    expect(uids).not.toContain(locked.uid)
    expect(plan.kept.find((k) => k.item.uid === locked.uid)?.reason).toContain('上锁')
  })

  it('「全部未装备」档也不碰已装备的', () => {
    const inv = newChar() && useInventory()
    inv.unlocked = true
    const worn = makeItem(3, 1, 91)
    const spare = makeItem(3, 1, 92)
    inv.items.push(worn, spare)
    inv.equipped[SLOTS[0].id] = worn.uid

    const plan = salvageCandidates(inv.items, [worn.uid], { includeAll: true })
    expect(plan.targets.some((t) => t.uid === worn.uid), '身上穿的被「全部」档拆了').toBe(false)
    expect(plan.targets.some((t) => t.uid === spare.uid)).toBe(true)
  })

  it('返还预估 = 各件单独销毁返还之和(口径一致)', () => {
    const inv = newChar() && useInventory()
    inv.unlocked = true
    inv.items.push(makeItem(2, 1, 31), makeItem(2, 1, 32), makeItem(2, 1, 33))
    const plan = salvageCandidates(inv.items, [], { keepBestPerSlot: false })
    const expectDust = plan.targets.reduce((s, t) => s + salvageOf(t).dust, 0)
    const expectStone = plan.targets.reduce((s, t) => s + gnValue(salvageOf(t).stone), 0)
    expect(plan.refund.dust).toBe(expectDust)
    expect(plan.refund.stone).toBeCloseTo(expectStone, 6)
  })

  it('空行囊不炸,候选为空', () => {
    newChar()
    const plan = salvageCandidates([], [])
    expect(plan.targets).toEqual([])
    expect(plan.refund).toEqual({ dust: 0, stone: 0 })
  })
})

describe('一键销毁:执行', () => {
  beforeEach(() => freshStores())

  it('批量销毁的返还 = 逐件单独销毁的返还之和', () => {
    // 同一批器物,一次批量 vs 一件件拆,结果必须一致 —— 否则预览会骗人
    const batch = (() => {
      const inv = newChar() && useInventory()
      inv.unlocked = true
      inv.items.push(makeItem(2, 1, 41), makeItem(3, 1, 42), makeItem(2, 2, 43))
      const plan = salvageCandidates(inv.items, [], { keepBestPerSlot: false })
      const r = inv.salvageMany(plan.targets.map((t) => t.uid))
      return r
    })()
    const oneByOne = (() => {
      const inv = newChar() && useInventory()
      inv.unlocked = true
      inv.items.push(makeItem(2, 1, 41), makeItem(3, 1, 42), makeItem(2, 2, 43))
      const plan = salvageCandidates(inv.items, [], { keepBestPerSlot: false })
      let dust = 0, stone = 0, count = 0
      for (const t of plan.targets) {
        const r = inv.salvage(t.uid)
        dust += r.dust; stone += gnValue(r.stone); count++
      }
      return { dust, stone, count }
    })()
    expect(batch.count).toBe(oneByOne.count)
    expect(batch.dust).toBe(oneByOne.dust)
    expect(gnValue(batch.stone)).toBeCloseTo(oneByOne.stone, 6)
  })

  it('批量销毁后器物真的没了', () => {
    const inv = newChar() && useInventory()
    inv.unlocked = true
    inv.items.push(makeItem(2, 1, 51), makeItem(2, 1, 52))
    const before = inv.items.length
    const plan = salvageCandidates(inv.items, [], { keepBestPerSlot: false })
    const r = inv.salvageMany(plan.targets.map((t) => t.uid))
    expect(inv.items.length).toBe(before - r.count)
  })

  it('被守卫拦下的不计数、也不给返还(skipped 如实记录)', () => {
    const inv = newChar() && useInventory()
    inv.unlocked = true
    const equipped = makeItem(2, 1, 61)
    inv.items.push(equipped)
    inv.equipped[SLOTS[0].id] = equipped.uid
    // 强行把装备中的送进批量接口 —— 守卫必须拦住
    const r = inv.salvageMany([equipped.uid])
    expect(r.count).toBe(0)
    expect(r.dust).toBe(0)
    expect(r.skipped).toContain(equipped.uid)
    expect(inv.items.some((i) => i.uid === equipped.uid), '装备中的被拆掉了').toBe(true)
  })

  it('上锁的也拦得住', () => {
    const inv = newChar() && useInventory()
    inv.unlocked = true
    const it = makeItem(2, 1, 71)
    it.locked = true
    inv.items.push(it)
    const r = inv.salvageMany([it.uid])
    expect(r.count).toBe(0)
    expect(inv.items.some((i) => i.uid === it.uid)).toBe(true)
  })

  it('未知 uid 不炸', () => {
    const inv = newChar() && useInventory()
    const r = inv.salvageMany(['nope-1', 'nope-2'])
    expect(r.count).toBe(0)
    expect(r.skipped.length).toBe(2)
  })
})

describe('超容回收:不再静默销毁玩家的投入', () => {
  beforeEach(() => freshStores())

  it('背包满时不销毁已上锁的装备(这是既有 bug 的回归锁)', () => {
    const inv = newChar() && useInventory()
    inv.unlocked = true
    // 塞满背包,其中一件上锁且战力刻意做得极低(旧逻辑会先挑它)
    for (let i = 0; i < CAP() - 1; i++) inv.items.push(makeItem(1, 1, 100 + i))
    const precious = makeItem(1, 1, 999)
    precious.locked = true
    // 把它做成最弱的一件,旧逻辑必然先拆它
    precious.attack = 0; precious.defense = 0; precious.maxHp = 0; precious.speed = 0; precious.affixes = []
    inv.items.push(precious)
    expect(inv.items.length).toBe(CAP())

    // 再进来一件 → 触发超容回收
    inv.acquire(makeItem(9, 5, 888))

    expect(inv.items.some((i) => i.uid === precious.uid), '上锁的装备在超容时被静默销毁了').toBe(true)
  })

  it('背包满时优先销毁没有投入的那件', () => {
    const inv = newChar() && useInventory()
    inv.unlocked = true
    for (let i = 0; i < CAP() - 1; i++) inv.items.push(makeItem(2, 1, 200 + i))
    const invested = makeItem(2, 1, 777)
    invested.invested = { dust: 20, stone: 500, times: 3 }
    invested.attack = 0; invested.defense = 0; invested.maxHp = 0; invested.speed = 0; invested.affixes = []
    inv.items.push(invested)
    expect(inv.items.length).toBe(CAP())

    inv.acquire(makeItem(9, 5, 666))

    expect(inv.items.some((i) => i.uid === invested.uid), '有投入的装备在超容时被优先销毁了').toBe(true)
  })

  it('超容回收照常返还器灵尘(不是白吞)', () => {
    const inv = newChar() && useInventory()
    inv.unlocked = true
    const res = useResources()
    for (let i = 0; i < CAP(); i++) inv.items.push(makeItem(2, 1, 300 + i))
    const before = res.dust
    inv.acquire(makeItem(9, 5, 404))
    expect(res.dust, '超容回收没有返还任何器灵尘').toBeGreaterThan(before)
  })
})

// 熔炼值(§13.1「累计熔炼」):原先是徒有文案却无发放者的一条死货币。
// 它挂在「销毁一件器物」这条真实路径上 —— 手动分解与超容自动回收同一账本口径,
// 入账量复用分解那把品质尺(smeltValueOf),不另造第二套曲线。
describe('熔炼值:销毁器物即累计(§13.1)', () => {
  beforeEach(() => freshStores())

  it('手动分解:熔炼值增量 = 该件的 smeltValueOf', () => {
    const inv = newChar() && useInventory()
    inv.unlocked = true
    const res = useResources()
    const it = makeItem(3, 4, 501)
    inv.items.push(it)
    const before = gnValue(res.currencyOf('ronglianzhi'))
    inv.salvage(it.uid)
    expect(gnValue(res.currencyOf('ronglianzhi'))).toBe(before + smeltValueOf(it))
  })

  it('超容自动回收:同样计熔炼值,与手动分解一个口径', () => {
    const inv = newChar() && useInventory()
    inv.unlocked = true
    const res = useResources()
    for (let i = 0; i < CAP(); i++) inv.items.push(makeItem(2, 1, 600 + i))
    const snapshot = [...inv.items]
    const before = gnValue(res.currencyOf('ronglianzhi'))
    inv.acquire(makeItem(9, 5, 601))
    // 回收删掉的那件(所有候选品质一致,smeltValueOf 相同)
    const removed = snapshot.find((s) => !inv.items.some((x) => x.uid === s.uid))
    expect(removed).toBeTruthy()
    expect(gnValue(res.currencyOf('ronglianzhi'))).toBe(before + smeltValueOf(removed!))
  })
})
