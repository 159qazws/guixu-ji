import { beforeEach, describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { useUi } from '@/stores/ui'
import { useGame } from '@/stores/game'
import { createRandom } from '@/utils/random'
import { gnValue } from '@/utils/gnum'
import { TRIB_WAVE_NOISE } from '@/data/constants'
import { tribulationWaves } from '@/core/formulas'
import { tribulationDef } from '@/data/tribulations'
import { tribulationKind, tribWaveDamage } from './tribulation'
import { advanceTribRun, createTribRun, peekTribWave, skillUsable, type TribRunState } from './tribulationRun'
import { finalizeTribRun, tribRunSkill } from './breakthrough'

// 渡劫进行态:逐道出招的状态机。守「开劫冻结快照 / 逐道推进 / 次数上限 / 弃劫即止 /
// 心魔 ramp / 结算出口与一次性推演同源」。推进只由 UI 点击驱动(tick 不碰)。

function readyMajor() {
  const player = usePlayer()
  const res = useResources()
  useGame().startNow(0)
  player.major = 0; player.sub = 9; player.slainBeasts = [0]
  player.gainExp({ m: gnValue(player.expReq) * 2, e: 0 })
  res.setQi(player.qiCapValue)
  return { player, res }
}

function mkRun(fromMajor: number, opts: { pool?: number; augId?: string } = {}): TribRunState {
  return createTribRun({
    fromMajor,
    pool: opts.pool ?? 1,
    resist: 0,
    regenFrac: 0,
    augId: opts.augId ?? '',
    rng: createRandom(12345),
    qiPaid: 0,
    yuanPaid: 0
  })
}

describe('渡劫进行态:开劫与逐道推进(纯状态机)', () => {
  beforeEach(() => freshStores())

  it('开劫冻结快照:道数 = tribulationWaves,噪声整段预掷,池未动', () => {
    const run = mkRun(4)
    expect(run.waves).toBe(tribulationWaves(4))
    expect(run.noise).toHaveLength(run.waves)
    expect(run.cursor).toBe(0)
    expect(run.pool).toBe(run.poolInit)
    for (const n of run.noise) {
      expect(n).toBeGreaterThanOrEqual(1 - TRIB_WAVE_NOISE)
      expect(n).toBeLessThanOrEqual(1 + TRIB_WAVE_NOISE)
    }
  })

  it('硬扛推进一道:道序 +1、池下降、逐道行累积', () => {
    const run = mkRun(2, { pool: 3 })
    const before = run.pool
    advanceTribRun(run, 'endure')
    expect(run.cursor).toBe(1)
    expect(run.pool).toBeLessThan(before)
    expect(run.lines.length).toBeGreaterThan(0)
  })

  it('招式次数上限:凝神守一只能用一次', () => {
    const run = mkRun(2, { pool: 3 })
    expect(skillUsable(run, 'focus')).toBe(true)
    advanceTribRun(run, 'focus')
    expect(skillUsable(run, 'focus')).toBe(false)
    expect(skillUsable(run, 'endure')).toBe(true) // 硬扛不限次
  })

  it('弃劫即止:任意一道可收劫,必败软着陆', () => {
    const run = mkRun(3, { pool: 3 })
    const step = advanceTribRun(run, 'yield')
    expect(step.yielded).toBe(true)
    expect(run.done).toBe(true)
    expect(run.survived).toBe(false)
    expect(run.yielded).toBe(true)
  })

  it('焚符仅在致命当道回池:非绝境烧符不回池(半途熄了)', () => {
    const run = mkRun(2, { pool: 999 }) // 池极深,这一道必不致命
    advanceTribRun(run, 'burn_charm')
    // 未至枯竭,符不回池(池仍深)
    expect(run.pool).toBeGreaterThan(900)
  })

  it('预览下一道:peek 不改状态,给出无噪声预计', () => {
    const run = mkRun(2, { pool: 2 })
    const p = peekTribWave(run)
    expect(p.index).toBe(0)
    expect(run.cursor).toBe(0)
    expect(run.pool).toBe(2)
  })
})

describe('劫种附加层:心魔 ramp', () => {
  it('怠战道数越多,后续伤害越重,封顶生效', () => {
    const kind = tribulationKind(3)
    const aug = { id: 'innerdemon' as const, name: '心魔劫', desc: '', rampPerIdleWave: 0.1 }
    const d0 = tribWaveDamage({ i: 5, major: 3, kind, aug, resist: 0, noise: 1, idleWaves: 0 })
    const d3 = tribWaveDamage({ i: 5, major: 3, kind, aug, resist: 0, noise: 1, idleWaves: 3 })
    expect(d3).toBeGreaterThan(d0)
    const d99 = tribWaveDamage({ i: 5, major: 3, kind, aug, resist: 0, noise: 1, idleWaves: 99 })
    expect(d99).toBeLessThanOrEqual(d0 * 1.6 + 1e-9) // 封顶 TRIB_DEMON_RAMP_CAP=0.6
  })

  it('无附加层时与旧口径一致(逐字回退)', () => {
    const kind = tribulationKind(3)
    const a = tribWaveDamage({ i: 2, major: 3, kind, aug: null, resist: 0.3, noise: 1.05, idleWaves: 0 })
    const b = tribWaveDamage({ i: 2, major: 3, kind, aug: null, resist: 0.3, noise: 1.05, idleWaves: 7 })
    expect(a).toBe(b)
  })
})

describe('结算出口:finalizeTribRun 与 tribRunSkill', () => {
  beforeEach(() => freshStores())

  it('渡成:进境、清劫痕、发钻石、无 run 残留', () => {
    const { player } = readyMajor()
    const ui = useUi()
    ui.breakthrough = null
    player.btMajorScar = 2
    const run = mkRun(0, { pool: 3 })
    run.waves = tribulationWaves(0)
    run.cursor = run.waves
    run.done = true
    run.survived = true
    run.lines = ['尽数承下']
    const out = finalizeTribRun(run)
    expect(out.ok).toBe(true)
    expect(player.major).toBe(1)
    expect(player.btMajorScar).toBe(0)
  })

  it('弃劫:软着陆,留一道劫痕', () => {
    const { player } = readyMajor()
    const run = mkRun(0, { pool: 1 })
    run.done = true; run.survived = false; run.yielded = true
    const out = finalizeTribRun(run)
    expect(out.ok).toBe(false)
    expect(player.btMajorScar).toBe(1)
    expect(player.major).toBe(0)
  })

  it('tribRunSkill:弃劫即结算,run 清空、战报落 ui.breakthrough、扣一道劫痕', () => {
    const { player } = readyMajor()
    const ui = useUi()
    ui.breakthrough = null
    const run = mkRun(0, { pool: 1 })
    player.tribRun = run
    const ok = tribRunSkill('yield')
    expect(ok).toBe(true)
    expect(player.tribRun).toBeNull()
    expect(ui.breakthrough).not.toBeNull()
    expect(player.btMajorScar).toBe(1)
  })

  it('tribRunSkill:硬扛跑完全部道即结算(渡劫成败由天劫判定)', () => {
    const { player } = readyMajor()
    const run = mkRun(0, { pool: 99 }) // 池极深,必过
    player.tribRun = run
    let guard = 0
    while (player.tribRun && !player.tribRun.done && guard++ < 50) tribRunSkill('endure')
    expect(player.tribRun).toBeNull()
  })

  it('焚符:付得起才可点;点下即扣,战报记 decisionFired', () => {
    const { player, res } = readyMajor()
    const ui = useUi()
    const run = mkRun(0, { pool: 0.2 }) // 池极浅:硬扛一道多半致命
    player.tribRun = run
    res.spiritStone = { m: 0, e: 0 } // 没有灵石 → 焚符点不动
    expect(tribRunSkill('burn_charm')).toBe(false)
    expect(run.uses.burn_charm).toBeUndefined()
    // 给足灵石再点,应扣费并推进
    const before = run.cursor
    res.spiritStone = { m: 1e12, e: 0 }
    expect(tribRunSkill('burn_charm')).toBe(true)
    expect(run.cursor).toBe(before + 1)
    void ui
  })
})

describe('劫型表不被附加层改写', () => {
  it('tribulationKind 输出仍由 major 固定决定', () => {
    for (let m = 0; m <= 11; m++) {
      expect(tribulationKind(m)).toBe(tribulationDef(tribulationKind(m).id))
    }
  })
})
