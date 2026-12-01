import { describe, expect, it } from 'vitest'
import { nextTick } from 'vue'
import { freshStores } from '@/utils/test-setup'
import { flushSaveWrites } from '@/utils/storage'
import { gn, gnValue } from '@/utils/gnum'
import { ARTIFACTS } from '@/data/artifacts'
import { dayNumberOf, DAY_MS, TZ_OFFSET_MS } from '@/core/daily'
import { ESSENCE_CAP } from '@/core/divine'
import type { RandomService } from '@/utils/random'
import { useDivine } from './divine'
import { usePlayer } from './player'
import { useResources } from './resources'
import { useEndgame } from './endgame'

/**
 * 八卦摊 store:免费日幂等与跨 UTC 日、扣石原子、重复折精(复用真实法宝获取/
 * 去重入口 endgame.addArtifact)、精华保底资格、坏档自愈。
 */

const DAY = 20000
const T0 = DAY * DAY_MS - TZ_OFFSET_MS

/** 强制 weighted 抽中指定 id 的 rng:其余方法本测试路径用不到,留桩不允许误触 */
function forcedRng(targetId: string): RandomService {
  return {
    next: () => { throw new Error('unused') },
    chance: () => { throw new Error('unused') },
    float: () => { throw new Error('unused') },
    int: () => { throw new Error('unused') },
    pick: () => { throw new Error('unused') },
    weighted: <T,>(arr: readonly T[]) => arr.find((x) => (x as { id: string }).id === targetId) ?? arr[0]
  }
}

describe('卦池随境界解锁', () => {
  it('炼气一阶摊中只有两件 q1;到大境界 11 收齐 18 件', () => {
    freshStores()
    const divine = useDivine()
    const player = usePlayer()
    expect(divine.tier).toBe(1)
    expect(divine.pool).toHaveLength(2)
    expect(divine.pool.every((a) => a.quality === 1)).toBe(true)
    player.major = 11
    expect(divine.tier).toBe(12)
    expect(divine.pool).toHaveLength(ARTIFACTS.length)
    expect(divine.pool.some((a) => a.id === 'af_zhenhai')).toBe(true)
  })
})

describe('卜卦:每日免费幂等 + 扣石原子', () => {
  it('同日首卦免费、第二卦照价扣石,跨 UTC 日又免费', () => {
    freshStores()
    const divine = useDivine()
    const res = useResources()
    res.addStone(gn(100000))
    const price = Math.round(gnValue(divine.price))
    expect(price).toBe(48)

    // 首卦免费:石一分不动,免费日落账
    const stone0 = gnValue(res.spiritStone)
    const r1 = divine.ask(T0)
    expect(r1.ok).toBe(true)
    expect(r1.free).toBe(true)
    expect(divine.lastFreeDay).toBe(DAY)
    expect(gnValue(res.spiritStone)).toBeCloseTo(stone0)

    // 同日第二卦:收费,恰好扣一卦之资;第三卦再扣一次(幂等 = 当日只免一次)
    const r2 = divine.ask(T0 + 3600_000)
    expect(r2.ok).toBe(true)
    expect(r2.free).toBe(false)
    expect(gnValue(res.spiritStone)).toBeCloseTo(stone0 - price)
    divine.ask(T0 + 7200_000)
    expect(gnValue(res.spiritStone)).toBeCloseTo(stone0 - price * 2)

    // 跨过 UTC 0 点:免费再来
    const r3 = divine.ask(T0 + DAY_MS)
    expect(r3.ok).toBe(true)
    expect(r3.free).toBe(true)
    expect(divine.lastFreeDay).toBe(DAY + 1)
    expect(gnValue(res.spiritStone)).toBeCloseTo(stone0 - price * 2)
  })

  it('灵石不足且今日已免费:扣石失败绝不出货,账上一物不增', () => {
    freshStores()
    const divine = useDivine()
    const eg = useEndgame()
    // 开局只有 20 灵石 < 48;直接把免费日记到今天,逼它走收费路径
    divine.lastFreeDay = dayNumberOf(Date.now())
    expect(divine.freeToday).toBe(false)
    const before = gnValue(useResources().spiritStone)
    const r = divine.ask()
    expect(r.ok).toBe(false)
    expect(r.id).toBeUndefined()
    expect(gnValue(useResources().spiritStone)).toBeCloseTo(before)
    expect(eg.artifacts).toHaveLength(0)
    expect(divine.essences).toBe(0)
  })
})

describe('重复保护:复用真实法宝获取/去重入口', () => {
  it('抽中新法宝走 endgame.addArtifact:持有数 +1、id 入池', () => {
    freshStores()
    const divine = useDivine()
    const eg = useEndgame()
    const r = divine.ask(T0)
    expect(r.ok).toBe(true)
    expect(r.duplicate).toBe(false)
    expect(eg.artifacts).toHaveLength(1)
    expect(divine.pool.some((a) => a.id === r.id)).toBe(true)
  })

  it('满持有后卜卦:任何卦都化作精华,法宝不产生第二件(q1→5 精华)', () => {
    freshStores()
    const divine = useDivine()
    const eg = useEndgame()
    for (const a of divine.pool) eg.addArtifact(a.id)
    expect(eg.artifacts).toHaveLength(2)
    const r = divine.ask(T0, forcedRng('af_tongjing'))
    expect(r.ok).toBe(true)
    expect(r.duplicate).toBe(true)
    expect(r.essenceGained).toBe(5)
    expect(divine.essences).toBe(5)
    expect(eg.artifacts).toHaveLength(2)
    expect(eg.artifacts.filter((id) => id === 'af_tongjing')).toHaveLength(1)
  })

  it('满池(tier12)强制抽中 q5:重复 → 80 精华,18 件仍是 18 件', () => {
    freshStores()
    const divine = useDivine()
    const player = usePlayer()
    const eg = useEndgame()
    player.major = 11
    for (const a of ARTIFACTS) eg.addArtifact(a.id) // 同一个真实获取动作
    expect(eg.artifacts).toHaveLength(18)
    const r = divine.ask(T0, forcedRng('af_zhenhai'))
    expect(r.ok).toBe(true)
    expect(r.duplicate).toBe(true)
    expect(r.essenceGained).toBe(80)
    expect(divine.essences).toBe(80)
    expect(eg.artifacts).toHaveLength(18)
    expect(eg.artifacts.filter((id) => id === 'af_zhenhai')).toHaveLength(1)
  })
})

describe('精华保底兑换', () => {
  it('fromTier 未到拒兑且一分不扣;到阶后兑价取货,走 addArtifact', () => {
    freshStores()
    const divine = useDivine()
    const eg = useEndgame()
    divine.essences = 4000
    // 炼气一阶兑不了十阶的镇海珠
    const locked = divine.redeem('af_zhenhai')
    expect(locked.ok).toBe(false)
    expect(divine.essences).toBe(4000)
    expect(eg.artifacts).not.toContain('af_zhenhai')

    // 境界到了:4000 精华兑走,精华清零、法宝入手
    usePlayer().major = 11
    const ok = divine.redeem('af_zhenhai')
    expect(ok.ok).toBe(true)
    expect(divine.essences).toBe(0)
    expect(eg.artifacts).toContain('af_zhenhai')
  })

  it('已拥有拒兑;精华不足拒兑;非法 id 拒兑', () => {
    freshStores()
    const divine = useDivine()
    const eg = useEndgame()
    usePlayer().major = 11
    eg.addArtifact('af_zhenhai')
    divine.essences = 4000
    expect(divine.redeem('af_zhenhai').ok).toBe(false) // 已拥:不重复兑
    expect(divine.essences).toBe(4000)
    divine.essences = 3999
    expect(divine.redeem('af_tianheng').ok).toBe(false) // q5 兑价 4000,差一也不行
    expect(eg.artifacts).not.toContain('af_tianheng')
    expect(divine.redeem('af_not_exist').ok).toBe(false)
  })

  it('低阶可兑 q1:80 精华入手;兑换不消耗灵石、不记免费日', () => {
    freshStores()
    const divine = useDivine()
    const res = useResources()
    divine.essences = 80
    const stoneBefore = gnValue(res.spiritStone)
    const r = divine.redeem('af_muling')
    expect(r.ok).toBe(true)
    expect(divine.essences).toBe(0)
    expect(useEndgame().artifacts).toContain('af_muling')
    expect(gnValue(res.spiritStone)).toBeCloseTo(stoneBefore)
    expect(divine.lastFreeDay).toBe(0)
  })
})

describe('持久化:坏档自愈与读档', () => {
  it('精华负数/坏类型/超上限、日编号坏掉,hydrate 后一律自愈不炸', () => {
    freshStores()
    localStorage.setItem('guixu.divine', JSON.stringify({ lastFreeDay: -9, essences: -100 }))
    let divine = useDivine()
    expect(divine.lastFreeDay).toBe(0)
    expect(divine.essences).toBe(0)

    freshStores()
    localStorage.setItem('guixu.divine', JSON.stringify({ lastFreeDay: 'x', essences: 'junk' }))
    divine = useDivine()
    expect(divine.lastFreeDay).toBe(0)
    expect(divine.essences).toBe(0)

    freshStores()
    localStorage.setItem('guixu.divine', JSON.stringify({ lastFreeDay: 123.9, essences: 12.9 }))
    divine = useDivine()
    expect(divine.lastFreeDay).toBe(123)
    expect(divine.essences).toBe(12)

    freshStores()
    localStorage.setItem('guixu.divine', JSON.stringify({ essences: 999_999_999 }))
    divine = useDivine()
    expect(divine.essences).toBe(ESSENCE_CAP)
  })

  it('免费日落账后落盘,重建店铺仍是当日已用;次日自动重开', async () => {
    freshStores()
    let divine = useDivine()
    divine.ask(T0)
    expect(divine.lastFreeDay).toBe(DAY)
    await nextTick()
    flushSaveWrites()
    const raw = localStorage.getItem('guixu.divine')!

    freshStores()
    localStorage.setItem('guixu.divine', raw)
    divine = useDivine()
    expect(divine.lastFreeDay).toBe(DAY)
    expect(divine.freeToday).toBe(dayNumberOf(Date.now()) !== DAY) // 与真实时钟对账,不写死
    // 同一 UTC 日不重复免费:用 ask(T0 当日时刻)验收费动作已具备(石不足 → 失败而非免费出货)
    const r = divine.ask(T0 + 1000)
    expect(r.ok).toBe(false)
    expect(r.free).toBeUndefined()
  })
})
