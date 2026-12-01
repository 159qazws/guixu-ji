import { beforeEach, describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { useGame } from '@/stores/game'
import { useResources } from '@/stores/resources'
import { useInventory } from '@/stores/inventory'
import { useAdventure } from '@/stores/adventure'
import { useCultivation } from '@/stores/cultivation'
import { useDongfu } from '@/stores/dongfu'
import { useCompanions } from '@/stores/companions'
import { useSect } from '@/stores/sect'
import { useLore } from '@/stores/lore'
import { prepareReincarnation, confirmReincarnation } from './reincarnation'
import { daoFruitGain } from './formulas'
import { TALENTS } from '@/data/talents'
import { START_REGION } from '@/data/regions'

describe('转世:只带走认知、道果与天赋', () => {
  beforeEach(() => freshStores())

  function richLife() {
    const player = usePlayer()
    const res = useResources()
    const inv = useInventory()
    const cult = useCultivation()
    const dong = useDongfu()
    const adv = useAdventure()
    useGame().startNow(0)
    player.major = 3; player.sub = 5
    player.gainExp({ m: 1e6, e: 0 })
    res.spiritStone = { m: 5, e: 6 }
    res.herb = 99
    inv.addPill('p_juqi', 3)
    cult.learn('gf_tuna'); cult.learn('gf_duanchao')
    dong.levels.array = 4
    adv.cleared.push('r_qingyun')
    return { player, res, inv, cult, dong, adv }
  }

  it('prepare 是只读的:反复打开不改变任何状态', () => {
    const { player, res } = richLife()
    const a = prepareReincarnation()
    const stoneA = JSON.stringify(res.spiritStone)
    const b = prepareReincarnation()
    expect(player.major).toBe(3)
    expect(JSON.stringify(res.spiritStone)).toBe(stoneA)
    expect(a.daoFruitGain).toBe(daoFruitGain(3, 5))
    expect(b.talents.length).toBeGreaterThanOrEqual(3)
  })

  it('confirm 一次性:外物清零,道果/见识/世数入账,境界归零', () => {
    const { player, res, inv, cult, dong, adv } = richLife()
    const view = prepareReincarnation()
    const tid = view.talents[0].id
    expect(confirmReincarnation(tid)).toBe(true)

    expect(player.major).toBe(0)
    expect(player.sub).toBe(0)
    expect(gnValueSafe(player.exp)).toBe(0)
    expect(res.spiritStone.m).toBe(0)
    expect(res.herb).toBe(0)
    expect(inv.items.length).toBe(0)
    expect(Object.keys(inv.pills).length).toBe(0)
    expect(Object.keys(cult.learned).length).toBe(0)
    expect(dong.lv('array')).toBe(0)
    expect(adv.cleared).toEqual([])
    expect(adv.unlocked).toEqual([START_REGION])

    expect(player.reincarnation.count).toBe(1)
    expect(player.reincarnation.daoFruit).toBe(view.daoFruitGain)
    expect(player.reincarnation.talentIds).toContain(tid)
    expect(player.reincarnation.lives.length).toBe(1)
    expect(player.dead).toBe(false)
  })

  it('confirm 清场:随行道侣身份随世而解,宗门本世经营清零,认知只翻本世页', () => {
    richLife()
    // 回归守卫:三家 store 的 resetForRebirth 原本写好也测了,
    // confirmReincarnation 却没调 —— 道侣名分与随行状态被原样带进下一世。
    const comp = useCompanions()
    comp.seen = [{ id: 'c_yunlang', metAt: 0, affinity: 100, active: true, sharedOutings: 3, lastTalkAt: 0 }]
    comp.followingId = 'c_yunlang'
    comp.loverId = 'c_yunlang'
    const sect = useSect()
    sect.addContribution(120)
    sect.heldPoints = ['r_qingyun']
    sect.markClaimed('legacy_keep')
    const lore = useLore()
    lore.studiedThisLife = 5

    const view = prepareReincarnation()
    expect(confirmReincarnation(view.talents[0].id)).toBe(true)

    // 人还在名册,但随行/道侣/同行状态全部解除
    expect(comp.seen.map((s) => s.id)).toEqual(['c_yunlang'])
    expect(comp.seen.every((s) => !s.active)).toBe(true)
    expect(comp.followingId).toBe('')
    expect(comp.loverId).toBe('')
    // 宗门:贡献与占据清零,已兑换的道统收获保留
    expect(sect.contribution).toBe(0)
    expect(sect.heldPoints).toEqual([])
    expect(sect.claimed).toEqual(['legacy_keep'])
    // 认知不灭,只清「本世已钻研」计数
    expect(lore.studiedThisLife).toBe(0)
  })

  it('未知天赋 id 一律拒绝', () => {
    richLife()
    expect(confirmReincarnation('t_ghost')).toBe(false)
  })

  it('每世候选不重复、都是注册表里的真天赋', () => {
    richLife()
    const view = prepareReincarnation()
    const ids = view.talents.map((t) => t.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const id of ids) expect(TALENTS.some((t) => t.id === id)).toBe(true)
  })
})

function gnValueSafe(g: { m: number; e: number }): number {
  return g.m * 10 ** g.e
}
