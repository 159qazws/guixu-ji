import { beforeEach, describe, expect, it } from 'vitest'
import type { CombatantSnap, CombatResult } from '@/types'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { useEndgame } from '@/stores/endgame'
import { profileFromLegacy } from '@/core/linggenGen'
import { useCultivation } from '@/stores/cultivation'
import { useGame } from '@/stores/game'
import { createRandom } from '@/utils/random'
import { CELESTIAL_WORLDS, CELESTIAL_UNLOCK_MAJOR } from '@/data/endgame'
import { FINALE_BANTER, FINALE_FOE, FINALE_ANCHOR_TIER, FINALE_RULES, FINALE_REWARD_DAO_SOURCE, FINALE_ID } from '@/data/finale'
import { finaleBeatId, storyDef } from '@/data/story'
import { SIM_PROFILES, profileStatsAt, type BuildProfile } from '@/core/buildProfiles'
import { celestialFoeCaliber, mergeRules, runGauntlet, worldFoeSnap } from './gauntlet'
import { daoRules } from './expedition'
import {
  finaleUnlocked, finaleMissing, injectFinaleBanter, runFinale, completeFinale,
  finalePreIds, finalePostIds, finaleEndId
} from './finale'

// 终章·终局决战:解锁门 / 台词注入 / 通关落账 / 可通关性。
// 与四界远征同一条造敌出口,故这里也按同一条路径复刻快照做可通关性断言。

function boot(major = CELESTIAL_UNLOCK_MAJOR) {
  freshStores()
  const player = usePlayer()
  player.initCharacter('试道者', profileFromLegacy('fire'))
  useCultivation().learn('gf_duanchao')
  useCultivation().setMain('gf_duanchao')
  useGame().startNow(Date.now())
  player.major = major
  return player
}

/** 开关式合成结果:只造 log 结构,不参与解算 —— 专测注入逻辑 */
function fakeResult(): CombatResult {
  return {
    win: true,
    rounds: 3,
    playerHpPct: 0.5,
    firstMove: { playerFirst: true, playerSpeed: 10, enemySpeed: 10 },
    log: [
      { t: 'info', side: 'sys', text: '战起', php: 1, ehp: 1 },
      { t: 'atk', side: 'p', text: '一击', php: 1, ehp: 0.6 },
      { t: 'phase', side: 'e', text: '归墟换相', php: 1, ehp: 0.5 },
      { t: 'win', side: 'sys', text: '胜', php: 0.8, ehp: 0 }
    ]
  }
}

describe('终章:解锁门', () => {
  beforeEach(() => freshStores())

  it('三条件缺一不可', () => {
    const player = usePlayer()
    const eg = useEndgame()
    // 初态:未入真仙、未择道途、四界未破
    expect(finaleUnlocked()).toBe(false)
    expect(finaleMissing()).toContain('尚未入真仙')

    player.major = CELESTIAL_UNLOCK_MAJOR
    expect(finaleUnlocked()).toBe(false)
    expect(finaleMissing()).toContain('尚未择道途')

    expect(eg.chooseDao('sword')).toBe(true)
    expect(finaleUnlocked()).toBe(false)
    expect(finaleMissing().some((m) => m.includes('四界未全破'))).toBe(true)

    for (const w of CELESTIAL_WORLDS) eg.recordWorldClear(w.id)
    expect(finaleUnlocked()).toBe(true)
    expect(finaleMissing()).toEqual([])
  })
})

describe('终章:战中台词注入', () => {
  it('开场接首行、阶段台词接 phase 行、收束按胜负接尾', () => {
    const out = injectFinaleBanter(fakeResult())
    // 首行之后紧跟开场台词
    expect(out.log[1].text).toBe(FINALE_BANTER.open[0].text)
    // phase 行之后是第 1 组阶段台词
    const phaseIdx = out.log.findIndex((l) => l.t === 'phase')
    expect(out.log[phaseIdx + 1].text).toBe(FINALE_BANTER.phase[0][0].text)
    // 尾行之后接胜利收束
    const last = out.log[out.log.length - 1]
    expect(last.text).toBe(FINALE_BANTER.closeWin[FINALE_BANTER.closeWin.length - 1].text)
    // 不改数值与胜负
    expect(out.win).toBe(true)
    expect(out.rounds).toBe(3)
  })

  it('败局接败北收束', () => {
    const r = fakeResult()
    r.win = false
    const out = injectFinaleBanter(r)
    expect(out.log[out.log.length - 1].text).toBe(FINALE_BANTER.closeLose[FINALE_BANTER.closeLose.length - 1].text)
  })
})

describe('终章:剧情触发与落账', () => {
  beforeEach(() => freshStores())

  it('战前/战后剧情未看过才播,结局卡 id 真实存在', () => {
    expect(finalePreIds([])).toEqual([finaleBeatId('pre')])
    expect(finalePreIds([finaleBeatId('pre')])).toEqual([])
    expect(finalePostIds(true, [])).toEqual([finaleBeatId('win')])
    expect(finalePostIds(false, [])).toEqual([finaleBeatId('lose')])
    expect(finalePostIds(true, [finaleBeatId('win')])).toEqual([])
    expect(storyDef(finaleEndId())).toBeTruthy()
  })

  it('通关落账:已破 + 道源赏 + 一条道痕', () => {
    const eg = useEndgame()
    const before = eg.daoSource
    completeFinale({ cleared: true, fightsWon: 1, totalRounds: 12, rows: [] })
    expect(eg.finaleCleared).toBe(true)
    expect(eg.daoSource).toBe(before + FINALE_REWARD_DAO_SOURCE)
    expect(eg.marks[0].targetId).toBe(FINALE_ID)
    expect(eg.marks[0].cleared).toBe(true)
  })

  it('转世不清终章战绩(跨世保留)', () => {
    const eg = useEndgame()
    completeFinale({ cleared: true, fightsWon: 1, totalRounds: 12, rows: [] })
    eg.onRebirth()
    expect(eg.finaleCleared).toBe(true)
  })

  it('sanitize:finaleCleared 被改坏时自愈为 false', () => {
    const eg = useEndgame()
    eg.finaleCleared = 'oops' as never
    eg.sanitize()
    expect(eg.finaleCleared).toBe(false)
  })
})

// ---------- 可通关性 ----------
//
// 与 CelestialView.verifyBySimulation 同一条路径:档案按锚点阶缩放 → celestialFoeCaliber
// 造敌 → runGauntlet 真打。终章锚点阶 12(与无相天同顶),玩家须及该境(major≥11)才不被压制;
// 这里取 major=12 作「已至大罗的终局玩家」。

const SIM_MAJOR = 12
const SIM_SEEDS = 60

function simSnap(profile: BuildProfile): CombatantSnap {
  const st = profileStatsAt(profile, FINALE_ANCHOR_TIER)
  return {
    name: '试', attack: { m: st.attack, e: 0 }, defense: { m: st.defense, e: 0 },
    maxHp: { m: st.maxHp, e: 0 }, speed: 10, mods: profile.mods, skills: []
  }
}

function simFinale(profile: BuildProfile, seed: number): CombatResult {
  const { ref, judgement } = celestialFoeCaliber(SIM_MAJOR, profile.mods, FINALE_ANCHOR_TIER)
  const foe = worldFoeSnap(FINALE_FOE, ref, 1, judgement)
  const rules = mergeRules(daoRules(), FINALE_RULES)
  const report = runGauntlet(simSnap(profile), [foe], rules, 0, createRandom(seed))
  return report.rows[0].result!
}

function winRate(profile: BuildProfile): number {
  let wins = 0
  for (let seed = 1; seed <= SIM_SEEDS; seed++) if (simFinale(profile, seed).win) wins++
  return wins / SIM_SEEDS
}

describe('终章:可通关性', () => {
  beforeEach(() => freshStores())

  it('六流派各有活路:至少一种流派胜率过半,最强流派可稳定通关', () => {
    const rates = SIM_PROFILES.map((p) => ({ id: p.id, rate: winRate(p) }))
    const best = Math.max(...rates.map((r) => r.rate))
    const viable = rates.filter((r) => r.rate >= 0.5).length
    expect(viable, `可解流派过少:${JSON.stringify(rates)}`).toBeGreaterThanOrEqual(1)
    expect(best, `最强流派不能稳定通关:${JSON.stringify(rates)}`).toBeGreaterThanOrEqual(0.7)
  })

  it('不是无脑能过:最弱流派并非稳赢(保留终局的难度)', () => {
    const worst = Math.min(...SIM_PROFILES.map((p) => winRate(p)))
    expect(worst).toBeLessThan(1)
  })

  it('runFinale 真跑一场:含开场与收束台词,且阶段行后接对应台词', () => {
    boot()
    const out = runFinale(createRandom(7))
    expect(out).not.toBeNull()
    const log = out!.result.log
    expect(log.some((l) => l.text === FINALE_BANTER.open[0].text)).toBe(true)
    const closeTexts = [...FINALE_BANTER.closeWin, ...FINALE_BANTER.closeLose].map((b) => b.text)
    expect(log.some((l) => closeTexts.includes(l.text))).toBe(true)
    // 每条 phase 行之后都紧跟该阶段的台词
    let seen = 0
    for (let i = 0; i < log.length; i++) {
      if (log[i].t !== 'phase') continue
      expect(log[i + 1].text).toBe(FINALE_BANTER.phase[seen][0].text)
      seen++
    }
  })
})
