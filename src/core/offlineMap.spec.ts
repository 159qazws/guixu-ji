import { describe, expect, it } from 'vitest'
import {
  estimateBattleTime, isBattleCapExempt, floorRewardMult, effectiveBattleYield, settleMapBattlesPure,
  BATTLE_TIME_BASE_SEC, BATTLE_TIME_MIN_SEC
} from './offline'
import { pickEvent } from './eventEngine'
import { MAPS } from '@/data/tables/maps'
import { mapEncounterOf } from '@/data/tables/mapEncounters'
import { EVENTS } from '@/data/events'
import { CHAINS } from '@/data/chains'
import { createRandom } from '@/utils/random'
import { DAILY_BATTLE_CAP } from '@/data/tables/battleConst'
import { OFFLINE_EFFICIENCY } from '@/data/constants'
import { gnValue } from '@/utils/gnum'

// §2.4 伪码落点:离线按所在地图/层数逐场结算。全部为纯函数,不碰 store。

describe('离线按层结算核心(§2.4/§10.3)', () => {
  const map = MAPS[0] // 大道宗:expPerBattle 120 / coinPerBattle 800

  it('每场耗时由队伍速度推算:速度越高越快,下限 1 秒', () => {
    expect(estimateBattleTime(0)).toBe(BATTLE_TIME_BASE_SEC)
    expect(estimateBattleTime(100)).toBeLessThan(estimateBattleTime(0))
    expect(estimateBattleTime(1e9)).toBe(BATTLE_TIME_MIN_SEC)
    expect(estimateBattleTime(-5)).toBe(BATTLE_TIME_BASE_SEC) // 坏速度按 0 处理
  })

  it('场数 = floor(离线秒 / 每场耗时)', () => {
    const secs = 3600
    const per = estimateBattleTime(0)
    const r = settleMapBattlesPure(map, 1, secs, 0, 0)
    expect(r.perBattleSec).toBe(per)
    expect(r.battles).toBe(Math.floor(secs / per))
    expect(r.overflow).toBe(0)
  })

  it('收益 = 每场经验/金币 × 层数倍率 × 场数 × 离线效率(90%)', () => {
    const r = settleMapBattlesPure(map, 1, 3600, 0, 0)
    expect(r.floorMult).toBe(1)
    expect(gnValue(r.exp)).toBeCloseTo(map.expPerBattle * r.battles * OFFLINE_EFFICIENCY, 0)
    expect(r.coin).toBe(Math.round(map.coinPerBattle * r.battles * OFFLINE_EFFICIENCY))
  })

  it('层数越高收益越好,封顶 3 倍', () => {
    expect(floorRewardMult(1)).toBe(1)
    expect(floorRewardMult(2)).toBeGreaterThan(1)
    expect(floorRewardMult(1e6)).toBe(3)
    // 层数坏值按第 1 层
    expect(floorRewardMult(0)).toBe(1)
    expect(floorRewardMult(Number.NaN)).toBe(1)
  })

  it('每张图满层恰为 3 倍(20~140 层同标尺,不再 41 层后白走)', () => {
    for (const m of MAPS) {
      if (m.floors <= 1) continue
      expect(floorRewardMult(1, m.floors), m.name).toBe(1)
      expect(floorRewardMult(m.floors, m.floors), m.name).toBe(3)
      // 单调不减:深一层只会更划算
      expect(floorRewardMult(m.floors - 1, m.floors)).toBeLessThan(3)
      expect(floorRewardMult(2, m.floors)).toBeGreaterThan(1)
    }
  })

  it('结算按本图 floors 取倍率,并输出推层(每 20 场深一层)', () => {
    const shot = MAPS[0] // 大道宗:floors 30
    const per = estimateBattleTime(0)
    const r = settleMapBattlesPure(shot, 1, per * 185, 0, 0)
    expect(r.battles).toBe(185)
    expect(r.floorMult).toBe(1) // 本趟收益按出发层(第 1 层)结算
    expect(r.floorsGained).toBe(9) // floor(185 / 20)
    expect(r.floorAfter).toBe(10)
  })

  it('预览即结算:effectiveBattleYield 的每场产出 × 场数 × 效率 = 到账', () => {
    // 挂机页卡片上写「每场经验/灵石」;若这两项不带层深加成,玩家看到的就是基值,
    // 而实际到账是 ×层深倍率 —— 预览与结算两套数字。这条钉住二者同源。
    const floor = 12
    const y = effectiveBattleYield(map, floor)
    expect(y.expPerBattle).toBeCloseTo(map.expPerBattle * floorRewardMult(floor, map.floors), 6)
    expect(y.coinPerBattle).toBeCloseTo(map.coinPerBattle * floorRewardMult(floor, map.floors), 6)
    const per = estimateBattleTime(0)
    const r = settleMapBattlesPure(map, floor, per * 500, 0, 0)
    expect(gnValue(r.exp)).toBeCloseTo(y.expPerBattle * r.battles * OFFLINE_EFFICIENCY, 0)
    expect(r.coin).toBe(Math.round(y.coinPerBattle * r.battles * OFFLINE_EFFICIENCY))
  })

  it('推层封顶本图 floors,且不越过每日上限之外的空场', () => {
    const shallow = MAPS.find((m) => m.floors === 20)!
    const per = estimateBattleTime(0)
    // 远超满层所需场数:封顶在第 floors 层
    const r = settleMapBattlesPure(shallow, 1, per * (shallow.floors * 20 + 500), 0, 0)
    expect(r.floorAfter).toBe(shallow.floors)
    // 日上限用尽 → 0 场 → 不推层
    const capped = settleMapBattlesPure(shallow, 5, per * 500, 0, DAILY_BATTLE_CAP)
    expect(capped.battles).toBe(0)
    expect(capped.floorsGained).toBe(0)
    expect(capped.floorAfter).toBe(5)
  })

  it('每日上限 3000 封顶:超出部分记 overflow 且无经验', () => {
    const r = settleMapBattlesPure(map, 1, 10_000_000, 0, DAILY_BATTLE_CAP - 10)
    expect(r.battles).toBe(10)
    expect(r.overflow).toBeGreaterThan(0)
    expect(gnValue(r.exp)).toBeCloseTo(map.expPerBattle * 10 * OFFLINE_EFFICIENCY, 0)
  })

  it('豁免入口不受日上限约束(天机/禁地)', () => {
    const r = settleMapBattlesPure(map, 1, 3600, 0, DAILY_BATTLE_CAP, true)
    expect(r.battles).toBeGreaterThan(0)
    expect(r.overflow).toBe(0)
  })

  it('isBattleCapExempt:天机/禁地豁免;地图声明不计入亦豁免', () => {
    expect(isBattleCapExempt(true, 'tianji')).toBe(true)
    expect(isBattleCapExempt(true, 'jindi')).toBe(true)
    expect(isBattleCapExempt(false, 'map')).toBe(true)
    expect(isBattleCapExempt(true, 'map')).toBe(false)
  })
})

describe('地图专属际遇:运行时真的抽得到', () => {
  // 上一组守卫只证明「标签有图在用」;这一条让 pickEvent 亲自跑一遍 ——
  // 数据自洽 ≠ 运行时可达。第八轮实测发现:24 条地图际遇的标签
  // 经 mapToRegion 产出 eventTags 后根本没有消费方,全都抽不到。
  const LORE_TAG = /^lore_/

  it('每张可挂机图挂着的专属际遇,都能被 pickEvent 抽出', () => {
    // 把链全部走完:关掉「奇缘优先」那一支,专测区域普通池
    const allChainsDone = Object.fromEntries(CHAINS.map((c) => [c.id, c.stages.length]))
    const targets = MAPS.filter((m) => m.offlineSettle)
      .map((m) => ({ m, conf: mapEncounterOf(m.id) }))
      .filter((x): x is { m: typeof MAPS[number]; conf: NonNullable<ReturnType<typeof mapEncounterOf>> } => x.conf != null)

    for (const { m, conf } of targets) {
      const loreTags = conf.tags.filter((t) => LORE_TAG.test(t))
      if (loreTags.length === 0) continue
      const want = new Set(
        EVENTS.filter((e) => e.tags.some((t) => t.startsWith('lore_') && loreTags.includes(t))).map((e) => e.id)
      )
      if (want.size === 0) continue

      const ctx = {
        major: 12, luckPct: 0, stoneOwned: 1_000_000,
        seenOnceIds: [] as string[], eventChains: allChainsDone
      }
      const rng = createRandom(20261101)
      const seen = new Set<string>()
      for (let i = 0; i < 4000; i++) {
        const ev = pickEvent(ctx, conf.tags, rng)
        if (!ev) break
        seen.add(ev.id)
        if (ev.once && !ctx.seenOnceIds.includes(ev.id)) ctx.seenOnceIds.push(ev.id)
      }
      const missing = [...want].filter((id) => !seen.has(id))
      expect(missing, `${m.name} 的专属际遇抽不到:${missing.join(', ')}`).toEqual([])
    }
  })
})
