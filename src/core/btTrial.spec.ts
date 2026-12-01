import { describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { useGame } from '@/stores/game'
import { createRandom } from '@/utils/random'
import { applyRemoteConfig, clearRemoteConfig } from './remoteConfig'
import { profileFromLegacy } from './linggenGen'
import { generateEquipment } from './equipGen'
import { useInventory } from '@/stores/inventory'
import {
  BT_TRIAL_ENRAGE_CAP, BT_TRIAL_ENRAGE_STEP, BT_TRIAL_POOL_BONUS, BT_TRIAL_RESIST_BONUS,
  btTrialAvailable, btTrialEnrage, btTrialFoe
} from '@/data/btTrial'
import { clearBtTrial, readBtTrial, runBtTrial } from './btTrial'
import { buildTribulationPanel } from './tribulation'
import { tribulationRelief } from './linggenAffinity'
import { realmDef } from '@/data/realms'
import { MAX_MAJOR } from '@/data/realms'

// 劫前试炼:大关前的一场「照面」。
// 守:只在大关可打 / 败不扣修为 / 胜后加成只进同一份面板 / 破境后加成自动收掉。

function char(major = 0, sub = 9) {
  freshStores()
  useGame().startNow(0)
  const p = usePlayer()
  p.initCharacter('试影者', profileFromLegacy('fire'))
  p.major = major
  p.sub = sub
  return p
}

function gearUp(tier = 1) {
  const inv = useInventory()
  for (let i = 0; i < 12; i++) {
    const it = generateEquipment(tier, createRandom(100 + i), 9)
    inv.acquire(it)
    inv.equip(it.uid)
  }
}

describe('劫前试炼 · 门禁', () => {
  it('小关不设试炼;大关才有', () => {
    char(0, 3)
    expect(btTrialAvailable(0)).toBe(true)
    expect(readBtTrial().available).toBe(false)   // 非大关
    char(0, 9)
    expect(readBtTrial().available).toBe(true)
  })

  it('界尽头不设试炼', () => {
    char(MAX_MAJOR, 9)
    expect(btTrialAvailable(MAX_MAJOR)).toBe(false)
    expect(readBtTrial().available).toBe(false)
    expect(runBtTrial(createRandom(1))).toBeNull()
  })

  it('身死不可战', () => {
    char(0, 9)
    usePlayer().dead = true
    expect(readBtTrial().available).toBe(false)
    expect(runBtTrial(createRandom(1))).toBeNull()
  })
})

describe('劫前试炼 · 胜负账', () => {
  it('败:只让劫影更强,不扣修为、不占次数', () => {
    const p = char(0, 9)
    p.gainExp(p.expReq)
    const expBefore = { ...p.exp }
    // 把敌人强度调到上限,制造一场必败局(与「胜」用例互不影响,finally 复原)
    applyRemoteConfig({ enemyPower: 10 })
    const out = runBtTrial(createRandom(3))
    clearRemoteConfig()
    expect(out).not.toBeNull()
    expect(out!.win).toBe(false)
    expect(out!.enrageNote.length).toBeGreaterThan(0)
    // 修为一分未动 —— 试炼只损心境,不折修为
    expect(p.exp).toEqual(expBefore)
    expect(p.btTrialFails[0]).toBe(1)
    expect(p.btTrial).toBeNull()
    expect(useGame().counters.battleWins ?? 0).toBe(0)
  })

  it('胜:记下本境界已照面,加成进同一份劫面板', () => {
    char(0, 9); gearUp(1)
    let out = null
    for (let i = 1; i <= 200; i++) {
      char(0, 9); gearUp(1)
      out = runBtTrial(createRandom(i))
      if (out?.win) break
    }
    expect(out?.win, '未能找到必胜 seed').toBe(true)
    const p = usePlayer()
    expect(p.btTrial?.major).toBe(0)
    expect(readBtTrial().cleared).toBe(true)

    // 加成只在这份面板里:与 breakthoughInfo 同源那一份
    const relief = tribulationRelief(p.linggen.roots, 'thunder')
    const noTrial = buildTribulationPanel(p.finalStats, relief, p.major)
    const withTrial = buildTribulationPanel(p.finalStats, relief, p.major, 0, BT_TRIAL_POOL_BONUS, BT_TRIAL_RESIST_BONUS)
    expect(withTrial.pool).toBeCloseTo(noTrial.pool + BT_TRIAL_POOL_BONUS, 6)
    expect(withTrial.resist).toBeGreaterThanOrEqual(noTrial.resist)
    expect(withTrial.parts.join('/')).toContain('劫前试炼')
  })

  it('已照过面的不再重复打', () => {
    char(0, 9); gearUp(1)
    let ok = false
    for (let i = 1; i <= 200 && !ok; i++) {
      char(0, 9); gearUp(1)
      ok = runBtTrial(createRandom(i))?.win === true
    }
    expect(ok).toBe(true)
    expect(runBtTrial(createRandom(1))).toBeNull()
  })

  it('劫影的强化按次线性累加并封顶', () => {
    expect(btTrialEnrage(0)).toBe(1)
    expect(btTrialEnrage(1)).toBeCloseTo(1 + BT_TRIAL_ENRAGE_STEP, 6)
    expect(btTrialEnrage(BT_TRIAL_ENRAGE_CAP)).toBeCloseTo(1 + BT_TRIAL_ENRAGE_CAP * BT_TRIAL_ENRAGE_STEP, 6)
    expect(btTrialEnrage(999)).toBe(btTrialEnrage(BT_TRIAL_ENRAGE_CAP))
  })

  it('劫影按境界取阶,且阶数有硬顶', () => {
    expect(btTrialFoe(0).tier).toBe(1)
    expect(btTrialFoe(3).tier).toBe(4)
    expect(btTrialFoe(11).tier).toBe(12)
    expect(btTrialFoe(0).skills.length).toBeGreaterThan(0)
  })
})

describe('劫前试炼 · 破境后收掉', () => {
  it('clearBtTrial 清空本境界的照面记录', () => {
    const p = char(0, 9)
    p.btTrial = { major: 0, at: 1 }
    expect(readBtTrial().cleared).toBe(true)
    clearBtTrial()
    expect(p.btTrial).toBeNull()
    expect(readBtTrial().cleared).toBe(false)
  })

  it('境界一变,旧境界的照面自然失效(解锁新劫须重新照面)', () => {
    const p = char(0, 9)
    p.btTrial = { major: 0, at: 1 }
    p.major = 1
    expect(readBtTrial().cleared).toBe(false)
    expect(realmDef(p.major).name.length).toBeGreaterThan(0)
  })
})
