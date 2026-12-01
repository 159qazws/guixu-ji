import { describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { buildPlayerSnap } from './playerSnap'
import { usePlayer } from '@/stores/player'
import { useCultivation } from '@/stores/cultivation'
import { profileFromLegacy } from './linggenGen'

// 接线验收:盘面顺序真的从 player store 进到战斗快照,而不是只有 core 里自转。
// 只测「有链/无链/旧记录」三种边界,具体层数算法在 gongfaCycle.spec。

function boot() {
  const { pinia } = freshStores()
  const player = usePlayer()
  player.initCharacter('试法者', profileFromLegacy('fire'))
  const cult = useCultivation()
  cult.learn('gf_jinliu') // 火,主修:烬流反扑
  cult.learn('gf_shixu') // 木,辅修
  cult.setMain('gf_jinliu')
  cult.setSub(0, 'gf_shixu')
  return { pinia, player, cult }
}

describe('playerSnap / 周天盘', () => {
  it('木→火:相生 1 层,链末端落在主修,快照带末端招式', () => {
    const { player } = boot()
    player.setCycleOrder(['gf_shixu', 'gf_jinliu'])
    const snap = buildPlayerSnap()
    expect(snap.cycle).toEqual({ sheng: 1, ni: 0, tail: '烬流反扑' })
  })

  it('未排盘:不挂 cycle 字段', () => {
    const { player } = boot()
    player.setCycleOrder([])
    expect(buildPlayerSnap().cycle).toBeUndefined()
  })

  it('盘面里的旧/未修功法被剔除,不产生虚假层数', () => {
    const { player } = boot()
    player.setCycleOrder(['gf_guixu', 'gf_shixu', 'gf_jinliu'])
    // gf_guixu 未修,被剔除;剩下木→火仍成链
    expect(buildPlayerSnap().cycle?.sheng).toBe(1)
  })

  it('setCycleOrder 去重并裁剪到 5 格', () => {
    const { player } = boot()
    player.setCycleOrder(['gf_jinliu', 'gf_jinliu', 'gf_shixu', 'gf_cangshi', 'gf_xijin', 'gf_naxi', 'gf_lingchao'])
    expect(player.cycleOrder).toEqual(['gf_jinliu', 'gf_shixu', 'gf_cangshi', 'gf_xijin', 'gf_naxi'])
  })
})
