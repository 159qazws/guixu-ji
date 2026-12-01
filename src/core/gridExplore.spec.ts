import { describe, expect, it, beforeEach } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { useAdventure } from '@/stores/adventure'
import { usePlayer } from '@/stores/player'
import { useGame } from '@/stores/game'
import { useCultivation } from '@/stores/cultivation'
import { useSettings } from '@/stores/settings'
import { useResources } from '@/stores/resources'
import { useInventory } from '@/stores/inventory'
import { gn, gnValue } from '@/utils/gnum'
import { profileFromLegacy } from './linggenGen'
import {
  buildGrid, canMoveTo, engageGridBoss, moveTo, neighbors, nextChoices, startGridRegion,
  deepPromptFor, continueDeep, retreatNow, canExtract, deepBonusMult, landmarkChoices,
  resolveLandmark, triggerCell
} from './gridExplore'
import { cellWeights, gridCellCount, gridCols, gridRows, GRID_LANDMARK_TYPES } from '@/data/grid'
import { REGIONS, regionDef } from '@/data/regions'
import { NAMED_MAPS, namedExploreRegionId } from '@/data/namedMaps'

// 诸域·走格子探索的纯逻辑锁:确定性地图、相邻/越界、移动校验、走到末格应战通关。

function newChar(major = 11) {
  freshStores()
  const player = usePlayer()
  player.initCharacter('试法者', profileFromLegacy('wood'))
  player.major = major
  player.sub = 0
  useCultivation().learn('gf_duanchao')
  useCultivation().setMain('gf_duanchao')
  useGame().startNow(Date.now())
  return player
}

/** 测试里不弹深入窗/地标窗,统一按「继续深入」作答,再走下一步 */
function answerDeep() {
  const adv = useAdventure()
  let g = adv.grid
  if (!g) return
  if (g.pendingLandmark) {
    // 地标交互另有专项用例;连通性用例只清挂起,不让弹窗挡住整条路。
    adv.grid = { ...g, pendingLandmark: null }
    g = adv.grid
  }
  if (g && deepPromptFor(g)) expect(continueDeep().ok).toBe(true)
}

describe('地图生成:同 seed 同图、起点/关主固定', () => {
  it('同 (regionId, seed) → 逐格一致', () => {
    const a = buildGrid('r_qingyun', 12345)
    const b = buildGrid('r_qingyun', 12345)
    expect(a).toEqual(b)
  })

  it('idx 0 是起点、末格是关主,其余为中间格', () => {
    const region = regionDef('r_qingyun')!
    const cells = buildGrid('r_qingyun', 7)
    expect(cells.length).toBe(gridCellCount(region))
    expect(cells[0].type).toBe('start')
    expect(cells[cells.length - 1].type).toBe('boss')
    // 起点/关主之外不含这两类
    for (const c of cells.slice(1, -1)) {
      expect(['start', 'boss']).not.toContain(c.type)
    }
    // col/row 与 idx 一致(行优先)
    const cols = gridCols(region)
    for (const c of cells) {
      expect(c.col).toBe(c.idx % cols)
      expect(c.row).toBe(Math.floor(c.idx / cols))
    }
  })
})

describe('相邻与越界', () => {
  const region = regionDef('r_qingyun')!
  const cols = gridCols(region)
  const rows = gridRows(region)
  const cells = cols * rows

  it('四邻在界内且与原点上下左右相邻', () => {
    for (let idx = 0; idx < cells; idx++) {
      for (const n of neighbors(idx, cols, rows)) {
        expect(n).toBeGreaterThanOrEqual(0)
        expect(n).toBeLessThan(cells)
        const dc = Math.abs((n % cols) - (idx % cols))
        const dr = Math.abs(Math.floor(n / cols) - Math.floor(idx / cols))
        expect(dc + dr).toBe(1)
      }
    }
  })

  it('角落邻居被越界裁掉', () => {
    expect(neighbors(0, cols, rows)).toEqual([1, cols])
    const last = cells - 1
    expect(neighbors(last, cols, rows)).toEqual([last - 1, last - cols])
  })

  it('canMoveTo:相邻可走、原地/非相邻/越界不可走', () => {
    const run = { regionId: 'r_qingyun', seed: 1, pos: 0, visited: [0], explored: [0], battles: 0, wins: 0, lossStreak: 0, bossTried: 0, finished: false }
    expect(canMoveTo(run, 1)).toBe(true)
    expect(canMoveTo(run, cols)).toBe(true)
    expect(canMoveTo(run, 0)).toBe(false)       // 原地
    expect(canMoveTo(run, cells - 1)).toBe(false) // 非相邻
    expect(canMoveTo(run, -1)).toBe(false)      // 越界
    expect(canMoveTo(run, cells)).toBe(false)   // 越界
  })
})

describe('走格 2.0·择路:每步只亮 2—3 条前程', () => {
  const region = regionDef('r_qingyun')!
  const cols = gridCols(region)
  const rows = gridRows(region)
  const total = cols * rows

  function walk(seed: number) {
    let pos = 0
    let guard = 0
    while (pos !== total - 1 && guard++ < total * 3) {
      const run = { regionId: 'r_qingyun', seed, pos, visited: [pos], explored: [pos], battles: 0, wins: 0, lossStreak: 0, bossTried: 0, finished: false }
      const choices = nextChoices(run)
      expect(choices.length, `seed ${seed} @${pos} 至少应有一条向前路`).toBeGreaterThan(0)
      expect(choices.length, `seed ${seed} @${pos} 候选不超过 3`).toBeLessThanOrEqual(3)
      // 不许把原地/越界塞进候选
      for (const c of choices) {
        expect(c).toBeGreaterThanOrEqual(0)
        expect(c).toBeLessThan(total)
        expect(c).not.toBe(pos)
      }
      // 选最靠后的向前候选(先下后右),保证单调推进
      const forward = choices.filter((c) => c > pos)
      expect(forward.length, `seed ${seed} @${pos} 应有向前候选`).toBeGreaterThan(0)
      pos = Math.max(...forward)
    }
    expect(pos).toBe(total - 1)
  }

  it('起点给两条入图路线(下/右),不是四邻全摊', () => {
    const run = { regionId: 'r_qingyun', seed: 1, pos: 0, visited: [0], explored: [0], battles: 0, wins: 0, lossStreak: 0, bossTried: 0, finished: false }
    const choices = nextChoices(run)
    expect(choices.length).toBe(2)
    expect(choices).toContain(1)
    expect(choices).toContain(cols)
  })

  it('只给向前候选:内格不把回头路当主选项', () => {
    const run = { regionId: 'r_qingyun', seed: 2, pos: cols, visited: [0, cols], explored: [0, cols], battles: 0, wins: 0, lossStreak: 0, bossTried: 0, finished: false }
    const choices = nextChoices(run)
    expect(choices.length).toBeGreaterThan(0)
    expect(choices.every((c) => c > run.pos)).toBe(true)
  })

  it('边缘/死角也不补回头路:宁可只剩一条向前路', () => {
    // 末行倒数第二格:只有右一格向前,上一格是已走过的回头路
    const run = { regionId: 'r_qingyun', seed: 4, pos: total - 2, visited: [0, total - 2], explored: [0, total - 2], battles: 0, wins: 0, lossStreak: 0, bossTried: 0, finished: false }
    expect(nextChoices(run)).toEqual([total - 1])
  })

  it('关主格不再给可走的候选:必须应战', () => {
    const run = { regionId: 'r_qingyun', seed: 3, pos: total - 1, visited: [0, total - 1], explored: [0, total - 1], battles: 0, wins: 0, lossStreak: 0, bossTried: 0, finished: false }
    expect(nextChoices(run)).toEqual([])
    expect(canMoveTo(run, total - 2)).toBe(false)
  })

  it('1000 seed 都能沿择路走到关主(连通性)', () => {
    for (let seed = 1; seed <= 1000; seed++) walk(seed)
  })
})

describe('moveTo:校验', () => {
  beforeEach(() => freshStores())

  it('非相邻格被拒', () => {
    newChar()
    expect(startGridRegion('r_qingyun')).toBe(true)
    const r = moveTo(7)
    expect(r.ok).toBe(false)
    expect(r.reason.length).toBeGreaterThan(0)
  })

  it('有挂起际遇时被拒', () => {
    newChar()
    expect(startGridRegion('r_qingyun')).toBe(true)
    const adv = useAdventure()
    adv.pendingEventId = 'ev_whatever'
    const r = moveTo(1)
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('际遇')
  })

  it('不在诸域时被拒', () => {
    newChar()
    const r = moveTo(1)
    expect(r.ok).toBe(false)
  })
})

describe('战争迷雾:开图与移动刷新 explored', () => {
  beforeEach(() => freshStores())

  it('开图只点亮起点一格(没有视野半径,不亮邻格)', () => {
    newChar(5)
    expect(startGridRegion('r_qingyun')).toBe(true)
    const g = useAdventure().grid!
    expect(g.explored).toEqual([0])
  })

  it('每走一步 explored 单调不减、且必含新 pos', () => {
    newChar(5)
    useSettings().autoConfirmEvent = true
    expect(startGridRegion('r_qingyun')).toBe(true)
    const adv = useAdventure()
    const region = regionDef('r_qingyun')!
    const cols = gridCols(region)

    let prev = [...adv.grid!.explored]
    // 沿首行逐个向右走,每步都是相邻步
    for (let target = 1; target < cols; target++) {
      answerDeep()
      expect(moveTo(target).ok, `从 ${target - 1} 走到 ${target}`).toBe(true)
      const cur = adv.grid!.explored
      expect(cur).toContain(target)
      // 单调不减:上一步的每一格都还在
      for (const c of prev) expect(cur, `移动后 ${c} 被错误清出 explored`).toContain(c)
      prev = [...cur]
    }
    // 走过的格都在已探索里
    for (const v of adv.grid!.visited) expect(adv.grid!.explored).toContain(v)
  })
})

describe('名场可探索小图:伪区域与探明进度', () => {
  beforeEach(() => freshStores())

  it('伪区域不进 REGIONS;尺寸/权重/关主全按名场配置', () => {
    const def = NAMED_MAPS[0]
    const regionId = namedExploreRegionId(def.id)
    const region = regionDef(regionId)!
    expect(region.id).toBe(`nm:${def.id}`)
    expect(region.name).toBe(def.name)
    expect(region.side).toBe(true)
    expect(gridCols(region)).toBe(def.explore.cols)
    expect(gridRows(region)).toBe(def.explore.rows)
    expect(region.boss).toBe(def.explore.boss)
    expect(cellWeights(region)).toEqual(def.explore.weights)
    expect(region.terrain).toBe(def.explore.terrain)
    // 主线表原样:伪区域只按需合成,不污染 REGIONS / 解锁链
    expect(REGIONS.some((r) => r.id === regionId)).toBe(false)
    expect(regionDef('nm:ng_nope')).toBeUndefined()
  })

  it('未游历不开图;游历后可开;探明后不再重复开', () => {
    newChar(11)
    const adv = useAdventure()
    const def = NAMED_MAPS[0]
    const regionId = namedExploreRegionId(def.id)

    expect(startGridRegion(regionId)).toBe(false)
    adv.namedMaps.visited = [def.id]
    expect(startGridRegion(regionId)).toBe(true)
    expect(adv.grid!.regionId).toBe(regionId)

    adv.namedMaps.explored = [def.id]
    adv.grid = null
    expect(startGridRegion(regionId)).toBe(false)
  })

  it('另一张名场图在途时不开第二张(避免两套 tally 串账)', () => {
    newChar(11)
    const adv = useAdventure()
    const [a, b] = NAMED_MAPS
    adv.namedMaps.visited = [a.id, b.id]
    expect(startGridRegion(namedExploreRegionId(a.id))).toBe(true)
    expect(startGridRegion(namedExploreRegionId(b.id))).toBe(false)
  })

  it('击败关主 → 记「已探明」,保留 grid(finished)与战报,不接下一域', () => {
    newChar(11)
    useSettings().autoConfirmEvent = true
    const adv = useAdventure()
    const def = NAMED_MAPS[0]
    const regionId = namedExploreRegionId(def.id)
    adv.namedMaps.visited = [def.id]
    expect(startGridRegion(regionId)).toBe(true)

    const region = regionDef(regionId)!
    const cols = gridCols(region)
    const last = gridCellCount(region) - 1
    let guard = 0
    while (adv.grid!.pos !== last && guard++ < 100) {
      answerDeep()
      const pos = adv.grid!.pos
      const below = pos + cols
      const target = below < gridCellCount(region)
        ? below
        : (pos % cols < cols - 1 ? pos + 1 : last)
      const step = moveTo(target)
      expect(step.ok, `名场 pos ${pos} → ${target}: ${step.reason}`).toBe(true)
    }
    expect(adv.grid!.pos).toBe(last)

    expect(engageGridBoss('charge').ok).toBe(true)
    expect(adv.lastBattle!.result.win).toBe(true)
    expect(adv.namedMaps.explored).toEqual([def.id])
    // 名场小图不沿主链推进:grid 留着(finished)、也不清战报
    expect(adv.grid!.finished).toBe(true)
    expect(adv.lastBattle).not.toBeNull()
    expect(adv.unlocked).not.toContain('r_snakemount')
  })
})

describe('走格 2.0·地标:六类地标确定性安放', () => {
  it('同 seed 同图,地标不覆盖起点/关主,8 格图给 2 个', () => {
    const a = buildGrid('r_qingyun', 12345)
    const b = buildGrid('r_qingyun', 12345)
    expect(a).toEqual(b)
    const lm = a.filter((c) => (GRID_LANDMARK_TYPES as readonly string[]).includes(c.type))
    expect(lm.length).toBe(2)
    expect(a[0].type).toBe('start')
    expect(a[a.length - 1].type).toBe('boss')
    for (const c of lm) {
      expect(c.idx).toBeGreaterThan(0)
      expect(c.idx).toBeLessThan(a.length - 1)
    }
  })

  it('200 个 seed 合起来六类地标都出现过', () => {
    const seen = new Set<string>()
    for (let seed = 1; seed <= 200; seed++) {
      for (const c of buildGrid('r_qingyun', seed)) {
        if ((GRID_LANDMARK_TYPES as readonly string[]).includes(c.type)) seen.add(c.type)
      }
    }
    expect([...seen].sort()).toEqual([...GRID_LANDMARK_TYPES].sort())
  })

  it('12—19 格图给 4 个地标,20 格以上给 5 个', () => {
    const mid = REGIONS.find((r) => !r.side && gridCellCount(r) >= 12 && gridCellCount(r) < 20)!
    const big = REGIONS.find((r) => !r.side && gridCellCount(r) >= 20)!
    const midCells = buildGrid(mid.id, 77)
    const bigCells = buildGrid(big.id, 77)
    const countOf = (cells: typeof midCells) =>
      cells.filter((c) => (GRID_LANDMARK_TYPES as readonly string[]).includes(c.type)).length
    expect(countOf(midCells)).toBe(4)
    expect(countOf(bigCells)).toBe(5)
  })
})

describe('走格 2.0·地标抉择', () => {
  beforeEach(() => freshStores())

  function putAt(type: 'stele' | 'clinic' | 'tear' | 'ferry' | 'shrine' | 'post', pos = 2) {
    const adv = useAdventure()
    adv.grid = {
      ...adv.grid!,
      pos,
      visited: [0, pos],
      explored: [0, pos],
      route: [0, pos],
      pendingLandmark: { idx: pos, type }
    }
    return adv.grid
  }

  it('踩到古碑先挂起,处置前不能继续走', () => {
    newChar(11)
    expect(startGridRegion('r_qingyun')).toBe(true)
    const adv = useAdventure()
    let idx = -1
    let seed = adv.grid!.seed
    for (let s = 1; s <= 500; s++) {
      const cell = buildGrid('r_qingyun', s).find((c) => c.type === 'stele')
      if (cell) { idx = cell.idx; seed = s; break }
    }
    expect(idx).toBeGreaterThan(0)
    adv.grid = {
      ...adv.grid!, seed, pos: idx, visited: [0, idx], explored: [0, idx], route: [0, idx]
    }
    triggerCell(idx)
    expect(adv.grid!.pendingLandmark?.type).toBe('stele')
    const next = nextChoices(adv.grid!)[0]
    expect(moveTo(next).ok).toBe(false)
    expect(moveTo(next).reason).toContain('地标')

    expect(resolveLandmark('rub').ok).toBe(true)
    expect(adv.grid!.pendingLandmark).toBeNull()
  })

  it('药庐买药扣灵石、入一枚当前境界丹药', () => {
    newChar(11)
    expect(startGridRegion('r_qingyun')).toBe(true)
    const res = useResources()
    const inv = useInventory()
    res.addStone(gn(2000))
    putAt('clinic')
    const buy = landmarkChoices(useAdventure().grid!).find((c) => c.id === 'buy')!
    expect(buy.costStone).toBeGreaterThan(0)
    const before = inv.pills ? Object.values(inv.pills).reduce((a, b) => a + b, 0) : 0
    const stoneBefore = res.spiritStone
    expect(resolveLandmark('buy').ok).toBe(true)
    expect(useAdventure().grid!.pendingLandmark).toBeNull()
    expect(res.spiritStone).not.toEqual(stoneBefore)
    const after = inv.pills ? Object.values(inv.pills).reduce((a, b) => a + b, 0) : 0
    expect(after).toBe(before + 1)
  })

  it('山神庙:上香扣灵石换福泽,拆庙得旧物但凶名 +1', () => {
    newChar(11)
    expect(startGridRegion('r_qingyun')).toBe(true)
    const res = useResources()
    const adv = useAdventure()
    const game = useGame()
    const region = regionDef('r_qingyun')!
    res.addStone(gn(3000))
    putAt('shrine')
    const offer = landmarkChoices(adv.grid!).find((c) => c.id === 'offer')!
    expect(offer.costStone).toBeGreaterThan(0)
    const before = res.spiritStone
    expect(resolveLandmark('offer').ok).toBe(true)
    expect(adv.grid!.pendingLandmark).toBeNull()
    expect(res.spiritStone).not.toEqual(before)
    expect(game.counters.gridShrineOffers).toBe(1)
    expect(game.counters.gridLandmarkChoices).toBe(1)

    putAt('shrine')
    const pressureBefore = adv.regionPressure[region.id] ?? 0
    expect(resolveLandmark('demolish').ok).toBe(true)
    expect(adv.grid!.pendingLandmark).toBeNull()
    expect(adv.regionPressure[region.id]).toBe(pressureBefore + 1)
    expect(game.counters.gridLandmarkChoices).toBe(2)
  })

  it('荒驿:换马只跳两格、不触发落点;翻驿得货但凶名 +1', () => {
    newChar(11)
    expect(startGridRegion('r_qingyun')).toBe(true)
    const res = useResources()
    const adv = useAdventure()
    const game = useGame()
    const region = regionDef('r_qingyun')!
    const total = gridCellCount(region)
    res.addStone(gn(3000))
    putAt('post', 2)
    const horse = landmarkChoices(adv.grid!).find((c) => c.id === 'horse')!
    expect(horse.costStone).toBeGreaterThan(0)
    expect(resolveLandmark('horse').ok).toBe(true)
    expect(adv.grid!.pos).toBe(4)
    expect(adv.grid!.pendingLandmark).toBeNull()
    expect(adv.pendingEventId).toBe('')
    expect(game.counters.gridHorseRides).toBe(1)
    expect(game.counters.gridLandmarkChoices).toBe(1)

    putAt('post', 2)
    const pressureBefore = adv.regionPressure[region.id] ?? 0
    expect(resolveLandmark('search').ok).toBe(true)
    expect(adv.grid!.pendingLandmark).toBeNull()
    expect(adv.regionPressure[region.id]).toBe(pressureBefore + 1)
    expect(adv.grid!.pos).toBeLessThan(total - 1)
    expect(game.counters.gridLandmarkChoices).toBe(2)
  })

  it('渡口乘舟:扣费后直落到关主前一格,不触发该格事件', () => {
    newChar(11)
    expect(startGridRegion('r_qingyun')).toBe(true)
    const res = useResources()
    res.addStone(gn(3000))
    const region = regionDef('r_qingyun')!
    const total = gridCellCount(region)
    putAt('ferry', 2)
    const cross = landmarkChoices(useAdventure().grid!).find((c) => c.id === 'cross')!
    expect(cross.costStone).toBeGreaterThan(0)
    expect(resolveLandmark('cross').ok).toBe(true)
    expect(useAdventure().grid!.pos).toBe(total - 2)
    expect(useAdventure().grid!.pendingLandmark).toBeNull()
    expect(useAdventure().pendingEventId).toBe('')
  })

  it('渡口过半可撤退:弹窗里的撤退项不被 pendingLandmark 误拦', () => {
    newChar(11)
    expect(startGridRegion('r_qingyun')).toBe(true)
    putAt('ferry', 4)
    const retreat = landmarkChoices(useAdventure().grid!).find((c) => c.id === 'retreat')!
    expect(retreat.disabledReason).toBeUndefined()
    expect(resolveLandmark('retreat').ok).toBe(true)
    expect(useAdventure().grid).toBeNull()
  })

  it('劫眼绕行不战不损;撤退后不能再次撤退', () => {
    newChar(11)
    expect(startGridRegion('r_qingyun')).toBe(true)
    putAt('tear', 2)
    expect(resolveLandmark('avoid').ok).toBe(true)
    expect(useAdventure().lastBattle).toBeNull()

    const adv = useAdventure()
    adv.grid = { ...adv.grid!, pos: 4, visited: [0, 1, 2, 3, 4], explored: [0, 1, 2, 3, 4], route: [0, 1, 2, 3, 4] }
    expect(adv.grid!.pendingLandmark).toBeNull()
    expect(canExtract(adv.grid!)).toBe(true)
    expect(retreatNow().ok).toBe(true)
    expect(adv.grid).toBeNull()
    expect(retreatNow().ok).toBe(false)
  })
})

describe('走格 2.0·深入 / 撤退', () => {
  beforeEach(() => freshStores())

  it('半图后给深入抉择,答过就不再重复弹', () => {
    newChar(11)
    expect(startGridRegion('r_qingyun')).toBe(true)
    const adv = useAdventure()
    adv.grid = {
      ...adv.grid!, pos: 4, visited: [0, 1, 2, 3, 4], explored: [0, 1, 2, 3, 4], route: [0, 1, 2, 3, 4]
    }
    expect(deepPromptFor(adv.grid!)).toBe(true)
    expect(canMoveTo(adv.grid!, nextChoices(adv.grid!)[0])).toBe(false)
    expect(continueDeep().ok).toBe(true)
    expect(adv.grid!.deep).toBe(1)
    expect(deepBonusMult(adv.grid!)).toBeCloseTo(1.1)
    expect(deepPromptFor(adv.grid!)).toBe(false)
  })

  it('撤退按 80% 清算,实际余额与结算账一致', () => {
    newChar(11)
    expect(startGridRegion('r_qingyun')).toBe(true)
    const adv = useAdventure()
    const res = useResources()
    const player = usePlayer()
    adv.grid = {
      ...adv.grid!, pos: 4, visited: [0, 1, 2, 3, 4], explored: [0, 1, 2, 3, 4], route: [0, 1, 2, 3, 4]
    }
    adv.tally = {
      ...adv.tally!, stone: gn(1000), exp: gn(100), herb: 10, ore: 5, battles: 1, wins: 1
    }
    res.spiritStone = gn(1000)
    player.setExp(gn(100))
    res.addHerb(10)
    res.addOre(5)

    const out = retreatNow()
    expect(out.ok).toBe(true)
    expect(gnValue(out.settlement!.stone)).toBeCloseTo(800)
    expect(gnValue(out.settlement!.exp)).toBeCloseTo(80)
    expect(out.settlement!.herb).toBe(8)
    expect(out.settlement!.ore).toBe(4)
    expect(gnValue(res.spiritStone)).toBeCloseTo(800)
    expect(gnValue(player.exp)).toBeCloseTo(80)
    expect(res.herb).toBe(8)
    expect(res.ore).toBe(4)
    expect(adv.grid).toBeNull()
    expect(adv.tally).toBeNull()
  })
})

describe('走到末格应战关主:通关并解锁下一域', () => {
  beforeEach(() => freshStores())

  it('沿相邻格走到关主格,应战胜利 → cleared 含本区、unlocked 含下一区', () => {
    newChar(11)
    useSettings().autoConfirmEvent = true // 免被际遇挂起挡住脚步
    const adv = useAdventure()
    expect(startGridRegion('r_qingyun')).toBe(true)

    const region = regionDef('r_qingyun')!
    const cols = gridCols(region)
    const last = gridCellCount(region) - 1
    // 0 → … 逐列走到末行,再沿行走到末格(全是相邻步)
    let guard = 0
    while (adv.grid!.pos !== last && guard++ < 100) {
      answerDeep()
      const pos = adv.grid!.pos
      const col = pos % cols
      // 先向下走到底行,再向右走到末格
      const below = pos + cols
      let target: number
      if (below < gridCellCount(region)) target = below
      else target = col < cols - 1 ? pos + 1 : last
      const r = moveTo(target)
      expect(r.ok, `从 ${pos} 走到 ${target} 应可走`).toBe(true)
    }
    expect(adv.grid!.pos).toBe(last)

    const r = engageGridBoss('charge')
    expect(r.ok).toBe(true)
    expect(adv.lastBattle!.result.win).toBe(true)
    expect(adv.cleared).toContain('r_qingyun')
    expect(adv.unlocked).toContain('r_snakemount')
  })
})
