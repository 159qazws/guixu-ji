import { beforeEach, describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { useAdventure } from '@/stores/adventure'
import { useCompanions } from '@/stores/companions'
import { useGame } from '@/stores/game'
import { profileFromLegacy } from '@/core/linggenGen'
import { gn, gnValue } from '@/utils/gnum'
import { DAOISTS, daoistDef, type DaoistState } from '@/data/companions'
import { TEAM_DUNGEONS, availableTeamDungeons, TEAM_ENTRY_STONE_N } from '@/data/teamDungeons'
import { stoneByTier } from './formulas'
import {
  abandonTeamDungeon, fightTeamLayer,
  startTeamDungeon, teamEntryCostOf, teamGateReason
} from './teamDungeon'
import { secretLayerReward, secretLayerTier } from './secretRealm'
import type { SecretRealmState } from '@/types'

// 组队副本:守四条线
//   ① 门槛先于扣费(境界 / 同行人数 / 互斥),且判词可读;
//   ② 入场扣的是表里的门票,不是界面现算的数;
//   ③ 逐层推进时队友血也接力,通关写 teamups(日常不再恒 0);
//   ④ 收益与秘境同一把尺 —— 门票/产出比不许开出第二套数值。

function boot(major = 12) {
  freshStores()
  const p = usePlayer()
  p.initCharacter('试法者', profileFromLegacy('fire'))
  p.major = major
  useResources().spiritStone = gn(1e9)
  return p
}

/** 激活并上阵一位战神(沿用同心境 spec 的同一手法) */
function deployWarrior(id: string) {
  const comp = useCompanions()
  const def = daoistDef(id)!
  comp.addCards(def.quality, def.activate.card)
  comp.addSoul(id, def.activate.soul)
  expect(comp.activateDaoist(id).ok).toBe(true)
  comp.daoists = comp.daoists.map((d: DaoistState) =>
    d.id === id ? { ...d, mode: 'warrior', active: true } : d)
  expect(comp.deployCompanion(id, true).ok).toBe(true)
}

describe('组队副本:数据与门槛', () => {
  beforeEach(() => boot())

  it('副本表非空且 id/层数/人数门槛合法,境界门槛递增', () => {
    expect(TEAM_DUNGEONS.length).toBe(3)
    const ids = new Set(TEAM_DUNGEONS.map((d) => d.id))
    expect(ids.size).toBe(TEAM_DUNGEONS.length)
    for (const d of TEAM_DUNGEONS) {
      expect(d.layers).toBeGreaterThanOrEqual(3)
      expect(d.layers).toBeLessThanOrEqual(4)
      // 主角之外最多 3 位(2 道侣 + 1 灵兽),门槛不该越过上限
      expect(d.minSquad).toBeGreaterThanOrEqual(1)
      expect(d.minSquad).toBeLessThanOrEqual(3)
      expect(d.maxLosses).toBeGreaterThanOrEqual(1)
      expect(d.rewardMult).toBeGreaterThan(0)
    }
    const majors = TEAM_DUNGEONS.map((d) => d.minMajor)
    expect([...majors].sort((a, b) => a - b)).toEqual(majors)
  })

  it('未达境界 → 境界不足;差人 → 明说还差几位', () => {
    const first = TEAM_DUNGEONS[0]
    usePlayer().major = first.minMajor - 1
    expect(teamGateReason(first)).toBe('境界不足')

    usePlayer().major = first.minMajor
    expect(teamGateReason(first)).toContain(`需 ${first.minSquad} 位`)
    expect(teamGateReason(first)).toContain('当前 0 位')
  })

  it('可入副本随境界放开,不提前露出未达境界的副本', () => {
    usePlayer().major = 1
    expect(availableTeamDungeons(1)).toEqual([])
    usePlayer().major = 12
    expect(availableTeamDungeons(12)).toHaveLength(TEAM_DUNGEONS.length)
  })

  it('入场先过门槛再扣费:凑不齐人时不扣任何灵石', () => {
    const first = TEAM_DUNGEONS[0]
    usePlayer().major = first.minMajor
    const res = useResources()
    const before = gnValue(res.spiritStone)
    const r = startTeamDungeon(first.id)
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('同行')
    expect(gnValue(res.spiritStone)).toBe(before)
  })

  it('秘境在途时互斥:不让两套副本同时开着', () => {
    usePlayer().major = 12
    deployWarrior(DAOISTS[0].id)
    const running: SecretRealmState = {
      realmId: 'sr_tongxin', enteredAt: Date.now(), layer: 1, wins: 0, losses: 0,
      ruleIds: [], carriedHpPct: 1, spoils: [], finished: false
    }
    useAdventure().secretRealm = running
    const r = startTeamDungeon(TEAM_DUNGEONS[0].id)
    expect(r).toEqual({ ok: false, reason: '秘境在途,先了却那一趟' })
  })
})

describe('组队副本:入阵与逐层', () => {
  beforeEach(() => boot(12))

  it('凑齐同行即可入阵:扣表里门票,起点第一层、队友满载', () => {
    deployWarrior(DAOISTS[0].id)
    const def = TEAM_DUNGEONS[0]
    const res = useResources()
    const before = gnValue(res.spiritStone)
    const r = startTeamDungeon(def.id)
    expect(r.ok).toBe(true)

    const state = useAdventure().teamDungeon!
    expect(state.dungeonId).toBe(def.id)
    expect(state.layer).toBe(1)
    expect(state.carriedHpPct).toBe(1)
    expect(state.carriedSquadHpPct).toHaveLength(1)
    expect(state.carriedSquadHpPct[0]).toBe(1)

    // 门票走 teamEntryCostOf(表里的 foeTier + 统一 N),不是界面写死的数
    expect(gnValue(res.spiritStone)).toBeCloseTo(before - gnValue(teamEntryCostOf(def)), 0)
    expect(gnValue(teamEntryCostOf(def))).toBeCloseTo(gnValue(stoneByTier(def.foeTier, TEAM_ENTRY_STONE_N)), 0)
  })

  it('已在阵中时二次入阵被拒(不重复扣费)', () => {
    deployWarrior(DAOISTS[0].id)
    expect(startTeamDungeon(TEAM_DUNGEONS[0].id).ok).toBe(true)
    const res = useResources()
    const before = gnValue(res.spiritStone)
    const r = startTeamDungeon(TEAM_DUNGEONS[1].id)
    expect(r).toEqual({ ok: false, reason: '已在阵中' })
    expect(gnValue(res.spiritStone)).toBe(before)
  })

  it('不在阵中时 fight 返回 null,不产生任何战报', () => {
    const adv = useAdventure()
    expect(fightTeamLayer()).toBeNull()
    expect(adv.lastBattle).toBeNull()
  })

  it('逐层推进:每战要么进层要么记一次失手,连败两阵收阵;战报进回放', () => {
    deployWarrior(DAOISTS[0].id)
    const def = TEAM_DUNGEONS[0]
    expect(startTeamDungeon(def.id).ok).toBe(true)
    const adv = useAdventure()

    let guard = 0
    while (adv.teamDungeon && !adv.teamDungeon.finished && guard < 12) {
      const r = fightTeamLayer()
      expect(r).not.toBeNull()
      const s = adv.teamDungeon
      expect(s.wins + s.losses).toBeGreaterThanOrEqual(1)
      expect(s.layer).toBeGreaterThanOrEqual(1)
      expect(s.layer).toBeLessThanOrEqual(def.layers)
      expect(s.carriedHpPct).toBeGreaterThanOrEqual(0)
      expect(s.carriedHpPct).toBeLessThanOrEqual(1)
      expect(adv.lastBattle).not.toBeNull()
      guard += 1
    }
    expect(guard).toBeLessThan(12)
    const end = adv.teamDungeon!
    expect(end.finished).toBe(true)
    // 通关或连败,二者必居其一
    expect(end.wins >= def.layers || end.losses >= def.maxLosses).toBe(true)
    expect(end.spoils.length).toBeGreaterThan(0)
  })

  it('通关组队副本写入 teamups(每日任务不再恒 0)', () => {
    deployWarrior(DAOISTS[0].id)
    const def = TEAM_DUNGEONS[0]
    expect(startTeamDungeon(def.id).ok).toBe(true)
    const adv = useAdventure()
    let guard = 0
    while (adv.teamDungeon && !adv.teamDungeon.finished && guard < 12) {
      fightTeamLayer()
      guard += 1
    }
    const end = adv.teamDungeon!
    // 12 大境界打 4 阶副本,应当通关;若哪天数值改动导致打不过,这条会先响
    expect(end.wins).toBe(def.layers)
    expect(useGame().counters.teamups).toBe(1)
    expect(end.spoils.some((s) => s.includes('通关'))).toBe(true)
  })

  it('主动撤阵:立刻收阵,不再续行', () => {
    deployWarrior(DAOISTS[0].id)
    expect(startTeamDungeon(TEAM_DUNGEONS[0].id).ok).toBe(true)
    abandonTeamDungeon()
    expect(useAdventure().teamDungeon!.finished).toBe(true)
    expect(fightTeamLayer()).toBeNull()
  })

  it('收益与秘境同尺:整趟产出/门票比落在秘境窄带(7×~18×)', () => {
    // 逐层收益直接调用 secretLayerReward —— 这里守的是最终账:三层(或四层)合计
    // 换来的灵石,相对一张门票不许多到离谱,也不许少到白跑。
    for (const def of TEAM_DUNGEONS) {
      let total = 0
      for (let layer = 1; layer <= def.layers; layer += 1) {
        total += gnValue(secretLayerReward(secretLayerTier(def, layer), layer, def.rewardMult).stone)
      }
      const ratio = total / gnValue(teamEntryCostOf(def))
      expect(ratio, `${def.name} 的门票/整趟产出比越界`).toBeGreaterThan(7)
      expect(ratio, `${def.name} 的门票/整趟产出比越界`).toBeLessThan(18)
    }
  })
})
