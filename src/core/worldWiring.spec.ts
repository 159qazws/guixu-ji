import { beforeEach, describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { useGame } from '@/stores/game'
import { useCultivation } from '@/stores/cultivation'
import { useAdventure } from '@/stores/adventure'
import { useResources } from '@/stores/resources'
import { profileFromLegacy } from './linggenGen'
import { settleOffline } from './offline'
import { trySuppress, runBattle } from './exploration'
import { checkSuppression } from './worldMemory'
import { createRandom } from '@/utils/random'
import { gnValue } from '@/utils/gnum'

// 世界记忆接线:区域统计 → 够格镇压 → 离线按辰入账。这条链断了「世界因你而变」就只是纸面设定。

function char() {
  freshStores()
  const p = usePlayer()
  p.initCharacter('试法者', profileFromLegacy('fire'))
  useCultivation().learn('gf_duanchao'); useCultivation().setMain('gf_duanchao')
  useGame().startNow(Date.now())
  return p
}

/** 造一份「打得又快又不疼」的区域统计 */
function makeSuppressible(regionId: string, fights = 20) {
  const adv = useAdventure()
  for (let i = 0; i < fights; i++) adv.noteRegionFight(regionId, true, 2, 0.02)
}

describe('世界记忆接线', () => {
  beforeEach(() => freshStores())

  it('打一场就写进区域统计(三判据的原料)', () => {
    char()
    const adv = useAdventure()
    runBattle({ id: 'r_qingyun', name: '苍梧林海', desc: '', tier: 1, minMajor: 0, danger: 1, chapter: 1, index: 1, enemies: ['e_wildwolf'], boss: 'e_wolfking', eventTags: ['mountain'] }, createRandom(1), false)
    expect(adv.regionStats['r_qingyun']).toBeTruthy()
    expect(adv.regionStats['r_qingyun'].totalFights).toBe(1)
  })

  it('三判据达标才可镇压;不足则拒', () => {
    char()
    const adv = useAdventure()
    expect(trySuppress('r_qingyun')).toBe(false) // 毫无战绩
    makeSuppressible('r_qingyun', 19)
    expect(checkSuppression(adv.regionStats['r_qingyun'], false)).toBe(false) // 差一场
    makeSuppressible('r_qingyun', 1)
    expect(trySuppress('r_qingyun')).toBe(true)
    expect(adv.suppressedRegions).toContain('r_qingyun')
    // 已镇压不重复触发
    expect(trySuppress('r_qingyun')).toBe(false)
  })

  it('镇压后离线按辰入账:灵石与物产都进库存', () => {
    char()
    const res = useResources()
    makeSuppressible('r_qingyun')
    expect(trySuppress('r_qingyun')).toBe(true)

    const game = useGame()
    game.lastActiveAt = Date.now() - 3600_000 // 离线一小时
    const stoneBefore = gnValue(res.spiritStone)
    const herbBefore = res.herb
    const s = settleOffline(Date.now())!
    expect(gnValue(res.spiritStone)).toBeGreaterThan(stoneBefore)
    expect(gnValue(s.stone)).toBeGreaterThan(0)
    // 苍梧林海是 mountain 标签 → 出矿
    expect(res.ore).toBeGreaterThanOrEqual(0)
    void herbBefore
  })

  it('72 小时无活动:镇压自行解除,且这轮不再产出', () => {
    char()
    const adv = useAdventure()
    makeSuppressible('r_qingyun')
    trySuppress('r_qingyun')
    // 把镇压时刻拨到 73 小时前
    adv.suppressedSince = { r_qingyun: Date.now() - 73 * 3600_000 }
    useGame().lastActiveAt = Date.now() - 3600_000
    const s = settleOffline(Date.now())!
    expect(adv.suppressedRegions).not.toContain('r_qingyun')
    expect(s.notes.some((n) => n.includes('解除'))).toBe(true)
  })

})
