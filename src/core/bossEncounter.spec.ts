import { describe, expect, it, beforeEach } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { useAdventure } from '@/stores/adventure'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { useGame } from '@/stores/game'
import { useCultivation } from '@/stores/cultivation'
import { useUi } from '@/stores/ui'
import { profileFromLegacy } from '@/core/linggenGen'
import { advanceGridAfterBoss, engageGridBoss, startGridRegion } from '@/core/gridExplore'
import { TACTICS, canPickTactic, tacticDef } from '@/data/tactics'
import { regionDef } from '@/data/regions'
import { gridCellCount } from '@/data/grid'

// 诸域·走格子探索的关主战。
//
// 旧「后台自动积累胜场 → 挂起首领 → 应战/避战」已随重构退役:
// 现在一区域 = 一关,玩家在格间走到末格(关主),在页面选战术应战。
// 这组用例把新的契约钉死:必须行至关主格、战术可拾与扣石、胜利通关并沿
// requireCleared 链自动进下一域、败北停在关主格且 bossTried++。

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

/** 单测无需真走格子:直接把当前关的游标挪到关主格(末格) */
function gotoBossCell() {
  const adv = useAdventure()
  const region = regionDef(adv.grid!.regionId)!
  const cells = gridCellCount(region)
  adv.grid = {
    ...adv.grid!,
    pos: cells - 1,
    visited: [...new Set([...adv.grid!.visited, cells - 1])]
  }
  return { adv, region, cells }
}

describe('首领战:应战入口门禁', () => {
  beforeEach(() => freshStores())

  it('不在诸域时,应战被拒', () => {
    newChar()
    const r = engageGridBoss('charge')
    expect(r.ok).toBe(false)
    expect(r.reason.length).toBeGreaterThan(0)
  })

  it('尚未行至关主之处,应战被拒', () => {
    newChar()
    expect(startGridRegion('r_qingyun')).toBe(true)
    const r = engageGridBoss('charge')
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('关主')
  })

  it('未知战术被拒,且本关不会因此通关', () => {
    newChar()
    expect(startGridRegion('r_qingyun')).toBe(true)
    gotoBossCell()
    const r = engageGridBoss('nope')
    expect(r.ok).toBe(false)
    expect(r.reason.length).toBeGreaterThan(0)
    expect(useAdventure().grid!.finished).toBe(false)
  })

  it('已通关本关不可再应战', () => {
    newChar()
    expect(startGridRegion('r_qingyun')).toBe(true)
    const { adv } = gotoBossCell()
    adv.grid = { ...adv.grid!, finished: true }
    const r = engageGridBoss('charge')
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('通关')
  })
})

describe('首领战:战术', () => {
  beforeEach(() => freshStores())

  it('每条战术都写明代价,不是纯增益', () => {
    expect(TACTICS.length).toBeGreaterThan(0)
    for (const t of TACTICS) {
      expect(t.cost.length, `${t.name} 缺代价说明`).toBeGreaterThan(0)
      expect(t.desc.length).toBeGreaterThan(0)
      // 规则必须真有东西,否则「战术」是空的
      expect(Object.keys(t.rules).length).toBeGreaterThan(0)
    }
  })

  it('每条战术都同时有得有失(至少一个不利项)', () => {
    for (const t of TACTICS) {
      const r = t.rules as Record<string, number | undefined>
      const hurts =
        (r.enemyAtkMult !== undefined && r.enemyAtkMult > 1) ||   // 敌人更痛
        (r.playerAtkMult !== undefined && r.playerAtkMult < 1) || // 自己更弱
        (r.maxRounds !== undefined) ||                            // 回合受限
        (t.stoneCost !== undefined && t.stoneCost > 0)            // 要花钱
      expect(hurts, `战术「${t.name}」只有好处、没有代价`).toBe(true)
    }
  })

  it('八条战术齐备、id 与名目皆唯一', () => {
    expect(TACTICS.length).toBeGreaterThanOrEqual(8)
    expect(new Set(TACTICS.map((t) => t.id)).size).toBe(TACTICS.length)
    expect(new Set(TACTICS.map((t) => t.name)).size).toBe(TACTICS.length)
  })

  it('服丹要灵石:不够时拒绝且不扣任何东西', () => {
    newChar()
    useResources().spiritStone = { m: 0, e: 0 }
    expect(canPickTactic('pill').ok).toBe(false)
    expect(canPickTactic('pill').reason).toContain('灵石')
    // 不花钱的战术不受影响
    expect(canPickTactic('charge').ok).toBe(true)
  })

  it('未知战术不炸、被拒绝', () => {
    newChar()
    expect(tacticDef('nope')).toBeUndefined()
    expect(canPickTactic('nope' as never).ok).toBe(false)
  })
})

describe('首领战:应战与通关', () => {
  beforeEach(() => freshStores())

  it('打赢关主:首通关、解锁下一域,并自动进入下一域', () => {
    newChar(11)
    const adv = useAdventure()
    expect(startGridRegion('r_qingyun')).toBe(true)
    gotoBossCell()

    const r = engageGridBoss('charge')
    expect(r.ok).toBe(true)
    expect(adv.lastBattle).not.toBeNull()
    expect(adv.lastBattle!.isBoss).toBe(true)
    expect(adv.lastBattle!.result.win, '强势角色应必胜苍梧林海关主').toBe(true)
    // 首通关 + 解锁下一域
    expect(adv.cleared).toContain('r_qingyun')
    expect(adv.unlocked).toContain('r_snakemount')
    // 自动进入下一关(关主战报保留给玩家看)
    expect(adv.grid).not.toBeNull()
    expect(adv.grid!.regionId).toBe('r_snakemount')
    expect(adv.grid!.finished).toBe(false)
    expect(adv.lastBattle!.isBoss).toBe(true)
    // 本关战利账已出账
    expect(useUi().settlement).not.toBeNull()
  })

  it('链尾关主:诸域收尾,grid 清空(无处可去)', () => {
    newChar()
    const adv = useAdventure()
    expect(startGridRegion('r_qingyun')).toBe(true)
    advanceGridAfterBoss(regionDef('r_weiming')!)
    expect(adv.grid).toBeNull()
    expect(adv.lastBattle).toBeNull()
  })
})

describe('首领战:败北停在关主格', () => {
  beforeEach(() => freshStores())

  it('打输关主:停在关主格、bossTried 递增、本关未通关', () => {
    // 低境界对高阶关主必败(engageGridBoss 不校验准入,直接构造在关主格的状态)
    newChar(0)
    const adv = useAdventure()
    const region = regionDef('r_guixu')!
    const cells = gridCellCount(region)
    adv.grid = {
      regionId: 'r_guixu', seed: 1, pos: cells - 1, visited: [cells - 1], explored: [cells - 1],
      battles: 0, wins: 0, lossStreak: 0, bossTried: 0, finished: false
    }

    const r = engageGridBoss('charge')
    expect(r.ok).toBe(true)
    expect(adv.lastBattle!.isBoss).toBe(true)
    expect(adv.lastBattle!.result.win, '低境界对高阶关主应必败').toBe(false)
    expect(adv.grid).not.toBeNull()
    expect(adv.grid!.regionId).toBe('r_guixu')
    expect(adv.grid!.pos).toBe(cells - 1)
    expect(adv.grid!.bossTried).toBe(1)
    expect(adv.grid!.finished).toBe(false)
    expect(adv.cleared).not.toContain('r_guixu')
  })
})
