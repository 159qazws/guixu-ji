import { beforeEach, describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { profileFromLegacy } from '@/core/linggenGen'
import { usePlayer } from '@/stores/player'
import { useTower } from '@/stores/tower'
import { MAX_MAJOR } from '@/data/realms'
import { bestEntry, buildLocalScore, metricValue, rankEntries, realmIndex, realmLabelOf } from './leaderboard'

describe('榜单排序与取最优(客户端)', () => {
  it('数值降序赋 rank', () => {
    const ranked = rankEntries([
      { userId: 'a', name: '甲', value: 10 },
      { userId: 'b', name: '乙', value: 30 },
      { userId: 'c', name: '丙', value: 20 }
    ])
    expect(ranked.map((e) => e.rank)).toEqual([1, 2, 3])
    expect(ranked.map((e) => e.name)).toEqual(['乙', '丙', '甲'])
  })

  it('同值按 userId 稳定排序(可复现)', () => {
    const a = rankEntries([{ userId: 'z', name: 'z', value: 5 }, { userId: 'a', name: 'a', value: 5 }])
    expect(a.map((e) => e.userId)).toEqual(['a', 'z'])
  })

  it('bestEntry 取最大,空榜为 null', () => {
    const ranked = rankEntries([{ userId: 'a', name: 'a', value: 1 }, { userId: 'b', name: 'b', value: 9 }])
    expect(bestEntry(ranked)?.name).toBe('b')
    expect(bestEntry([])).toBeNull()
  })

  it('realmIndex 与 Lv 同口径', () => {
    expect(realmIndex(0, 0)).toBe(0)
    expect(realmIndex(2, 3)).toBe(2 * 10 + 3)
  })

  it('每条另带战力与境界实值(榜行附注用),缺省补 0', () => {
    const ranked = rankEntries([
      { userId: 'a', name: '甲', value: 30, power: 1200, realmIdx: 23 },
      { userId: 'b', name: '乙', value: 10 }
    ])
    expect(ranked[0]).toMatchObject({ power: 1200, realmIdx: 23 })
    // 未给附注值时不落 undefined,一律补 0(界面 fmt 不炸)
    expect(ranked[1]).toMatchObject({ power: 0, realmIdx: 0 })
  })

  it('realmLabelOf 把序号还原成境界名,脏值夹到最高大境不抛', () => {
    expect(realmLabelOf(0)).toBe('炼气·一层')
    expect(realmLabelOf(realmIndex(2, 3))).toBe('金丹·四层')
    expect(realmLabelOf(-5)).toBe('炼气·一层')
    expect(realmLabelOf(9999)).toBe(realmLabelOf(realmIndex(MAX_MAJOR, 9)))
  })
})

describe('本地上榜数据组装', () => {
  beforeEach(() => { freshStores() })

  it('从 player / tower 取三值,不写任何 store', () => {
    const player = usePlayer()
    const tower = useTower()
    player.initCharacter('试榜者', profileFromLegacy('fire'))
    tower.markFirstClear(17)

    const score = buildLocalScore()
    expect(score.name).toBe('试榜者')
    expect(score.towerFloor).toBe(17)
    expect(score.realmIdx).toBe(realmIndex(player.major, player.sub))
    expect(metricValue(score, 'tower')).toBe(17)
    expect(metricValue(score, 'realm')).toBe(score.realmIdx)
  })
})
