import { describe, expect, it, beforeEach } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { useAdventure } from '@/stores/adventure'
import { usePlayer } from '@/stores/player'
import { useGame } from '@/stores/game'
import { useCultivation } from '@/stores/cultivation'
import { profileFromLegacy } from './linggenGen'
import { engageGridBoss, startGridRegion } from './gridExplore'
import { gridCellCount } from '@/data/grid'
import { regionDef } from '@/data/regions'

// 连续三级推进:清一关 → 沿 requireCleared 链自动进下一关 → 再清 → ……
// 用远超三区档位的强势角色,让关主战确定性必胜,专测「链式推进」这条骨架。

function newChar() {
  freshStores()
  const player = usePlayer()
  player.initCharacter('试法者', profileFromLegacy('wood'))
  player.major = 11
  player.sub = 0
  useCultivation().learn('gf_duanchao')
  useCultivation().setMain('gf_duanchao')
  useGame().startNow(Date.now())
  return player
}

/** 把当前关游标挪到关主格 */
function toBossCell() {
  const adv = useAdventure()
  const region = regionDef(adv.grid!.regionId)!
  const cells = gridCellCount(region)
  adv.grid = { ...adv.grid!, pos: cells - 1, visited: [...new Set([...adv.grid!.visited, cells - 1])] }
}

const CHAIN = ['r_qingyun', 'r_snakemount', 'r_ashfield']

describe('诸域·连续三级推进', () => {
  beforeEach(() => freshStores())

  it('沿 requireCleared 链连续破三级:每级通关并自动进入下一域', () => {
    newChar()
    const adv = useAdventure()
    expect(startGridRegion('r_qingyun')).toBe(true)

    for (let i = 0; i < CHAIN.length; i++) {
      const id = CHAIN[i]
      const region = regionDef(id)!
      // 链关系自洽:除首关外,都要求先清上一关
      if (i > 0) expect(region.requireCleared).toBe(CHAIN[i - 1])

      expect(adv.grid, `应停在「${region.name}」`).not.toBeNull()
      expect(adv.grid!.regionId).toBe(id)

      toBossCell()
      const r = engageGridBoss('charge')
      expect(r.ok).toBe(true)
      expect(adv.lastBattle!.isBoss).toBe(true)
      expect(adv.lastBattle!.result.win, `强势角色应必胜「${region.name}」关主`).toBe(true)

      // 本级通关入账
      expect(adv.cleared).toContain(id)
      // 下一域已解锁
      if (i < CHAIN.length - 1) expect(adv.unlocked).toContain(CHAIN[i + 1])
    }

    // 最后一关的下一域(焚天焦土 → 沉璧寒潭)已自动就位
    expect(adv.grid).not.toBeNull()
    expect(adv.grid!.regionId).toBe('r_moonlake')
    expect(adv.cleared).toEqual(CHAIN)
  })
})
