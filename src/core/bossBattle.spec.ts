

import { beforeEach, describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { createRandom } from '@/utils/random'
import { bossAnchorTier, bossFoeById } from '@/data/bossFoes'
import { bossGate, fightBoss, runWorldBossFight } from './bossBattle'
import { WORLD_BOSS_HP } from '@/data/bossTypes'
import { profileFromLegacy } from './linggenGen'
import { generateEquipment } from './equipGen'
import { usePlayer } from '@/stores/player'
import { useGame } from '@/stores/game'
import { useBosses } from '@/stores/bosses'
import { useInventory } from '@/stores/inventory'

// BOSS 战斗服务(§12):门禁口径 + 胜后结算 + 确定性。
// 战斗解算复用 combat/gauntlet,这里只验证「编排」这段 —— 造敌、裁定、回账。

/** 开一个可打的角色(走正常 initCharacter 通道,否则面板是三无的空壳) */
function char(major = 0) {
  freshStores()
  const p = usePlayer()
  p.initCharacter('试劫者', profileFromLegacy('fire'))
  p.major = major
  useGame().startNow(Date.now())
  return p
}

/** 神装满身:开战胜利路径需要一个打得动的玩家(装备走正常 acquire/equip 通道)。
 *  装等按 BOSS 锚定阶给 —— 否则低阶装备对上高阶锚定,必输。 */
function gearUp(tier = 1) {
  const inv = useInventory()
  for (let i = 0; i < 12; i++) {
    const it = generateEquipment(tier, createRandom(100 + i), 9)
    inv.acquire(it)
    inv.equip(it.uid)
  }
}

/** 固定为北京周一正午:野外 BOSS 仅周一/周五刷新(北京星期),不固定时间则周二~周四必红 */
const MONDAY = Date.UTC(2026, 9, 5, 4, 0, 0)

/** 在给定准备下找一个必胜 seed:解算是纯函数,同 seed 必复现 */
function winWith(id: string, major = 0): { seed: number; rounds: number } {
  const tier = Math.min(12, Math.max(1, Math.floor(major) + 1))
  for (let seed = 1; seed <= 200; seed++) {
    char(major)
    gearUp(tier)
    const r = fightBoss(id, createRandom(seed), MONDAY)
    if (r.ok && r.feedback?.win) return { seed, rounds: r.feedback.result.rounds }
  }
  throw new Error(`未能为 ${id} 找到必胜 seed`)
}

describe('BOSS · 门禁口径', () => {
  beforeEach(() => { char() })

  it('个人 BOSS 不算「可开打」;禁法随时可战;门派禁地默认可闯', () => {
    expect(bossGate('personal').ok).toBe(false)
    expect(bossGate('forbidden').ok).toBe(true)
    expect(bossGate('sect_forbidden').ok).toBe(true)
  })

  it('天机榜需金丹期:未达则拦下,达则放行', () => {
    expect(bossGate('tianji').ok).toBe(false)
    usePlayer().major = 2
    expect(bossGate('tianji').ok).toBe(true)
  })

  it('世界 BOSS 另走全服账:bossGate / fightBoss 都不接它,单场战斗另有出口', () => {
    // 世界 BOSS 的门禁(期次 / 剩余次数 / 是否已被击败)与全服伤害累计都在服务端世界账里,
    // 故 bossGate 不再为它放行 —— 它由 runWorldBossFight 单独提供那一场造敌与解算。
    expect(bossGate('world').ok).toBe(false)
    char(); gearUp()
    const f = runWorldBossFight(createRandom(1))
    expect(f).not.toBeNull()
    expect(f!.foeName.length).toBeGreaterThan(0)
    expect(f!.anchorTier).toBe(1)
    expect(f!.points).toBeGreaterThanOrEqual(0)
    expect(f!.result.log.length).toBeGreaterThan(0)
  })
})

describe('BOSS · 开战与结算', () => {
  beforeEach(() => { char() })

  it('非可开打类(BOSS 另有所在)直接返回原因,不产战报', () => {
    const r = fightBoss('personal')
    expect(r.ok).toBe(false)
    expect(r.feedback).toBeUndefined()
  })

  it('野外 BOSS 胜后计一笔击杀', () => {
    const { seed } = winWith('wild')
    char(); gearUp()
    const r = fightBoss('wild', createRandom(seed), MONDAY)
    expect(r.feedback?.win).toBe(true)
    expect(useGame().counters.wildBossKills).toBe(1)
  })

  it('天机榜胜后计一关', () => {
    const { seed } = winWith('tianji', 2)
    char(2); gearUp(3)
    const r = fightBoss('tianji', createRandom(seed))
    expect(r.feedback?.win).toBe(true)
    expect(useGame().counters.tianjiClears).toBe(1)
  })

  it('禁法 BOSS 每破一次强度 ×1.1,越打越硬', () => {
    const { seed } = winWith('forbidden')
    char(); gearUp()
    expect(useBosses().forbiddenPower()).toBeCloseTo(1, 6)
    fightBoss('forbidden', createRandom(seed))
    expect(useBosses().forbiddenKills).toBe(1)
    expect(useBosses().forbiddenPower()).toBeCloseTo(1.1, 6)
  })
})

describe('BOSS · 确定性与造敌口径', () => {
  beforeEach(() => { char() })

  it('同 seed + 同初始档 → 逐位一致', () => {
    char(); gearUp()
    const a = fightBoss('wild', createRandom(7), MONDAY)
    char(); gearUp()
    const b = fightBoss('wild', createRandom(7), MONDAY)
    expect(a.feedback?.win).toBe(b.feedback?.win)
    expect(a.feedback?.result.rounds).toBe(b.feedback?.result.rounds)
    expect(a.feedback?.result.log.length).toBe(b.feedback?.result.log.length)
  })

  it('锚定阶 = 玩家境界阶 + 1,且有硬顶', () => {
    expect(bossAnchorTier(0)).toBe(1)
    expect(bossAnchorTier(3)).toBe(4)
    expect(bossAnchorTier(99)).toBe(12)
  })

  it('四类可开打的 BOSS 身段俱在,且与 BOSS_TYPES 的 id 对齐', () => {
    for (const id of ['world', 'wild', 'tianji', 'forbidden']) {
      const def = bossFoeById(id)
      expect(def, `${id} 缺身段`).toBeDefined()
      expect(def!.hpR).toBeGreaterThan(0)
    }
  })
})

describe('BOSS · 世界 BOSS 可击杀性(2026-10 重标定)', () => {
  it('终局单次真实伤害 × 合理攻击次数 ≥ 全服血条(每人每日 1 次下可合力击杀)', () => {
    char(11); gearUp(12)
    const f = runWorldBossFight(createRandom(7))
    expect(f).not.toBeNull()
    const perAttack = Math.max(1, f!.damage)
    const attacksNeeded = WORLD_BOSS_HP / perAttack
    // 实测采样:终局单次真实伤害约 5e7 量级 → 全服约需 ~10^2 次合力击杀。
    // 只要落在「数十 ~ 数千次」这一可达成区间,血条就没有被曲线收敛打成死墙。
    expect(attacksNeeded, `终局单次伤害 ${perAttack} → 需 ${Math.round(attacksNeeded)} 次攻击`).toBeGreaterThan(10)
    expect(attacksNeeded, `终局单次伤害 ${perAttack} → 需 ${Math.round(attacksNeeded)} 次攻击`).toBeLessThan(20000)
  })
})
