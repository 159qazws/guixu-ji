import { beforeEach, describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { useAdventure } from '@/stores/adventure'
import { profileFromLegacy } from '@/core/linggenGen'
import { gn, gnValue } from '@/utils/gnum'
import { createRandom } from '@/utils/random'
import {
  NAMED_MAPS, hellKey, hellLayerCount, hellLayerOf, namedMapDef
} from '@/data/namedMaps'
import { MAX_MAJOR } from '@/data/realms'
import { enemyDef } from '@/data/enemies'
import { chapterRegions } from '@/core/mainline'
import {
  challengeNamedHell, namedHellEntryCostOf, namedHellGateReason,
  namedMapGateReason, visitNamedMap
} from './namedMap'

// 名场地图 + 地狱难度层:守五条线
//   ① 数据自洽:六处名场、每地三重地狱,门槛/危险/门票/奖励逐重递增;
//   ② 门槛先于扣费:章节未通 / 境界不够 / 上一重未破时不扣一分钱;
//   ③ 游历与每重破层都只发一次(一世一次),重复点击不再发奖;
//   ④ 旧档只记 id 时等同「一重已破」,新键 `id#2`/`id#3` 坏档自愈;
//   ⑤ 进度不认假 id,转世清空(与章节同生命周期)。

function boot(major = 0) {
  freshStores()
  const p = usePlayer()
  p.initCharacter('试法者', profileFromLegacy('fire'))
  p.major = major
  useResources().spiritStone = gn(1e9)
  return p
}

function clearChapters(...ids: number[]) {
  const adv = useAdventure()
  adv.cleared = ids.flatMap((ch) => chapterRegions(ch).map((r) => r.id))
}

describe('名场地图:数据与门槛', () => {
  beforeEach(() => boot())

  it('六处名场,id 唯一,章节与品阶递增', () => {
    expect(NAMED_MAPS.length).toBe(6)
    expect(new Set(NAMED_MAPS.map((m) => m.id)).size).toBe(6)
    for (const m of NAMED_MAPS) {
      expect(m.chapter).toBeGreaterThanOrEqual(1)
      expect(m.chapter).toBeLessThanOrEqual(5)
      expect(m.desc.length).toBeGreaterThan(0)
      // 与挂机图同一写法纪律:40 字内、不空
      expect(m.lore.length).toBeGreaterThan(0)
      expect(m.lore.length).toBeLessThanOrEqual(40)
      expect(m.visit.expBattles).toBeGreaterThan(0)
      expect(m.visit.stoneN).toBeGreaterThan(0)
      expect(m.hell.dangerMult).toBeGreaterThan(1)
      expect(m.hell.minMajor).toBeGreaterThanOrEqual(m.minMajor)
      // 每地三重地狱:逐重变强、门槛不放宽、门票与奖励同步加码
      expect(hellLayerCount(m)).toBe(3)
      for (let layer = 1; layer < hellLayerCount(m); layer++) {
        const prev = hellLayerOf(m, layer - 1)!
        const cur = hellLayerOf(m, layer)!
        expect(cur.dangerMult, `${m.name} 地狱第 ${layer + 1} 重危险未递增`)
          .toBeGreaterThan(prev.dangerMult)
        expect(cur.minMajor, `${m.name} 地狱第 ${layer + 1} 重门槛放宽`)
          .toBeGreaterThanOrEqual(prev.minMajor)
        expect(cur.minMajor, `${m.name} 地狱第 ${layer + 1} 重门槛超出境界上限`)
          .toBeLessThanOrEqual(MAX_MAJOR)
        expect(cur.entryStoneN, `${m.name} 地狱第 ${layer + 1} 重门票未递增`)
          .toBeGreaterThan(prev.entryStoneN)
        expect(cur.reward.stoneN, `${m.name} 地狱第 ${layer + 1} 重灵石奖励未递增`)
          .toBeGreaterThan(prev.reward.stoneN)
        expect(cur.reward.expBattles, `${m.name} 地狱第 ${layer + 1} 重修为奖励未递增`)
          .toBeGreaterThan(prev.reward.expBattles)
        expect(cur.reward.wudao, `${m.name} 地狱第 ${layer + 1} 重道韵奖励未递增`)
          .toBeGreaterThan(prev.reward.wudao)
      }
      expect(hellLayerOf(m, 3)).toBeUndefined()

      // 可探索小图:小图而不是长图;权重总和 1;小怪与关主都必须是既有敌人
      expect(m.explore.cols).toBeGreaterThanOrEqual(3)
      expect(m.explore.rows).toBeGreaterThanOrEqual(2)
      expect(m.explore.terrain.length).toBeGreaterThan(0)
      const sum = m.explore.weights.reduce((n, w) => n + w.weight, 0)
      expect(Math.abs(sum - 1), `${m.name} 掷型权重未归一`).toBeLessThan(1e-9)
      for (const w of m.explore.weights) expect(w.weight).toBeGreaterThan(0)
      expect(m.explore.eventTags.length).toBeGreaterThan(0)
      for (const id of m.explore.enemies) {
        const foe = enemyDef(id)
        expect(foe, `${m.name} 引用了不存在的敌人 ${id}`).toBeTruthy()
        // 小怪取同阶或低一阶(12 阶只有支线首领,小怪沿用 11 阶)
        expect(foe!.tier).toBeLessThanOrEqual(m.tier)
        expect(foe!.tier).toBeGreaterThanOrEqual(m.tier - 1)
      }
      const boss = enemyDef(m.explore.boss)!
      expect(boss, `${m.name} 引用了不存在的关主 ${m.explore.boss}`).toBeTruthy()
      expect(boss.tier).toBe(m.tier)
      expect(boss.isBoss).toBe(true)
    }
    const sorted = [...NAMED_MAPS].sort((a, b) => a.chapter - b.chapter || a.tier - b.tier)
    expect(sorted).toEqual(NAMED_MAPS)
    expect(namedMapDef('ng_nope')).toBeUndefined()
  })

  it('三重地狱门票/产出比都落在秘境的 7×~18× 窄带内,不开第二套数值', () => {
    for (const m of NAMED_MAPS) {
      for (let layer = 0; layer < hellLayerCount(m); layer++) {
        const hell = hellLayerOf(m, layer)!
        const ratio = hell.reward.stoneN / hell.entryStoneN
        expect(ratio, `${m.name} 地狱${layer + 1}重产出比失衡`).toBeGreaterThanOrEqual(7)
        expect(ratio, `${m.name} 地狱${layer + 1}重产出比失衡`).toBeLessThanOrEqual(18)
      }
    }
  })

  it('进度键:一重记原名,二重起记 #2/#3,反解越界为 undefined', () => {
    const id = NAMED_MAPS[0].id
    expect(hellKey(id, 0)).toBe(id)
    expect(hellKey(id, 1)).toBe(`${id}#2`)
    expect(hellKey(id, 2)).toBe(`${id}#3`)
  })

  it('章节未通 → 点明还差几关;通了但境界不够 → 境界不足', () => {
    const first = NAMED_MAPS[0]
    expect(namedMapGateReason(first)).toContain(`第 ${first.chapter} 章`)
    clearChapters(1)
    usePlayer().major = first.minMajor - 1
    expect(namedMapGateReason(first)).toBe('境界不足')
    usePlayer().major = first.minMajor
    expect(namedMapGateReason(first)).toBe('')
  })
})

describe('名场地图:游历', () => {
  beforeEach(() => boot(12))

  it('游历一次性发盘缠,第二次不再发', () => {
    const first = NAMED_MAPS[0]
    clearChapters(first.chapter)
    const res = useResources()
    const before = gnValue(res.spiritStone)
    const ok = visitNamedMap(first.id)
    expect(ok.ok).toBe(true)
    expect(useAdventure().namedMaps.visited).toEqual([first.id])

    const after = gnValue(res.spiritStone)
    expect(after).toBeGreaterThan(before)

    const again = visitNamedMap(first.id)
    expect(again.ok).toBe(false)
    expect(again.reason).toBe('此地已游历')
    expect(useAdventure().namedMaps.visited).toEqual([first.id])
    expect(gnValue(res.spiritStone)).toBe(after)
  })

  it('门槛不过时:不写进度、不发奖', () => {
    const first = NAMED_MAPS[0]
    // 章节未通
    const r = visitNamedMap(first.id)
    expect(r.ok).toBe(false)
    expect(useAdventure().namedMaps.visited).toEqual([])
    // 未知 id
    expect(visitNamedMap('ng_nope').reason).toBe('无此地')
  })
})

describe('名场地图:地狱难度层', () => {
  beforeEach(() => boot(12))

  it('未游历不许探地狱层;游历后境界不够也不许', () => {
    const first = NAMED_MAPS[0]
    clearChapters(first.chapter)
    expect(namedHellGateReason(first)).toBe('先游历此地,再探地狱层')
    visitNamedMap(first.id)
    usePlayer().major = first.hell.minMajor - 1
    expect(namedHellGateReason(first)).toBe('境界不足')
  })

  it('门票按表扣;胜则记「已破」并只发一次奖励', () => {
    const first = NAMED_MAPS[0]
    clearChapters(first.chapter)
    visitNamedMap(first.id)

    const res = useResources()
    const cost = gnValue(namedHellEntryCostOf(first))
    const before = gnValue(res.spiritStone)
    const r = challengeNamedHell(first.id)
    expect(r.reason).toBe('')
    expect(r.win).toBe(true)
    expect(r.cleared).toBe(true)
    expect(useAdventure().namedMaps.hellCleared).toContain(first.id)
    // 扣了门票,但发奖更多(净增为正)
    const after = gnValue(res.spiritStone)
    expect(after).toBeGreaterThan(before - cost)
    expect(after).toBeGreaterThan(before)

    // 已破 → 再点被门槛挡住,不再扣费、不再发奖
    const again = challengeNamedHell(first.id)
    expect(again.reason).toBe('此地地狱层已破')
    expect(gnValue(res.spiritStone)).toBe(after)
  })

  it('灵石不足 → 不扣费也不开打', () => {
    const first = NAMED_MAPS[0]
    clearChapters(first.chapter)
    visitNamedMap(first.id)
    useResources().spiritStone = gn(0)
    const r = challengeNamedHell(first.id)
    expect(r.reason).toBe('灵石不足')
    expect(r.win).toBe(false)
    expect(useAdventure().namedMaps.hellCleared).toEqual([])
  })

  it('与历练/秘境/组队副本互斥:在途时不开打、不扣费', () => {
    const first = NAMED_MAPS[0]
    clearChapters(first.chapter)
    visitNamedMap(first.id)
    const adv = useAdventure()
    const before = gnValue(useResources().spiritStone)

    adv.session = { regionId: 'r_qingyun' } as never
    expect(challengeNamedHell(first.id).reason).toContain('历练在途')
    expect(gnValue(useResources().spiritStone)).toBe(before)

    adv.session = null
    adv.secretRealm = { realmId: 'sr_nope', layer: 1, finished: false } as never
    expect(challengeNamedHell(first.id).reason).toContain('秘境在途')
    expect(gnValue(useResources().spiritStone)).toBe(before)
  })
})

describe('名场地图:地狱三重', () => {
  beforeEach(() => boot(12))

  it('二重须先破一重,三重须先破二重;逐重各记自己的进度键', () => {
    const first = NAMED_MAPS[0]
    clearChapters(first.chapter)
    visitNamedMap(first.id)

    expect(namedHellGateReason(first, 1)).toBe('先破地狱一重')
    expect(namedHellGateReason(first, 2)).toBe('先破地狱二重')
    expect(challengeNamedHell(first.id, 1).reason).toBe('先破地狱一重')

    const res = useResources()
    const before = gnValue(res.spiritStone)
    const rng = createRandom(2026)

    expect(challengeNamedHell(first.id, 0, rng).win).toBe(true)
    expect(useAdventure().namedMaps.hellCleared).toEqual([hellKey(first.id, 0)])
    expect(namedHellGateReason(first, 1)).toBe('')

    expect(challengeNamedHell(first.id, 1, rng).win).toBe(true)
    expect(useAdventure().namedMaps.hellCleared).toContain(hellKey(first.id, 1))
    expect(namedHellGateReason(first, 2)).toBe('')

    expect(challengeNamedHell(first.id, 2, rng).win).toBe(true)
    expect(namedHellGateReason(first, 2)).toBe('此地地狱层已破')
    // 门票逐重加码,但破层奖励仍更多(净增为正)
    expect(gnValue(res.spiritStone)).toBeGreaterThan(before)
  })

  it('重数越界:判词「无此地狱层」,不扣费也不开打', () => {
    const first = NAMED_MAPS[0]
    clearChapters(first.chapter)
    visitNamedMap(first.id)
    const before = gnValue(useResources().spiritStone)
    expect(namedHellGateReason(first, 9)).toBe('无此地狱层')
    expect(challengeNamedHell(first.id, 9).reason).toBe('无此地狱层')
    expect(gnValue(useResources().spiritStone)).toBe(before)
  })

  it('旧档只记 id:等同「一重已破」,二重照旧可开', () => {
    const first = NAMED_MAPS[0]
    clearChapters(first.chapter)
    useAdventure().namedMaps = { visited: [first.id], hellCleared: [first.id], explored: [] }
    expect(namedHellGateReason(first, 0)).toBe('此地地狱层已破')
    expect(namedHellGateReason(first, 1)).toBe('')
  })
})

describe('名场地图:存档自愈与转世', () => {
  beforeEach(() => boot())

  it('假 id、越界重数、重复项被清理;合法新键原样保留', () => {
    const adv = useAdventure()
    const id = NAMED_MAPS[0].id
    adv.namedMaps = {
      visited: [id, 'ng_ghost', id],
      hellCleared: [
        id, hellKey(id, 1), hellKey(id, 1), `${id}#9`, `${id}#1`, 'ng_ghost'
      ] as never,
      explored: [id, 'ng_ghost', id]
    }
    adv.sanitize()
    expect(adv.namedMaps.visited).toEqual([id])
    expect(adv.namedMaps.hellCleared).toEqual([id, `${id}#2`])
    expect(adv.namedMaps.explored).toEqual([id])
  })

  it('转世清空(与章节同生命周期)', () => {
    const adv = useAdventure()
    adv.namedMaps = {
      visited: [NAMED_MAPS[0].id],
      hellCleared: [NAMED_MAPS[0].id],
      explored: [NAMED_MAPS[0].id]
    }
    adv.resetForRebirth()
    expect(adv.namedMaps.visited).toEqual([])
    expect(adv.namedMaps.hellCleared).toEqual([])
    expect(adv.namedMaps.explored).toEqual([])
  })
})
