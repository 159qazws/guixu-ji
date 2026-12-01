import type { CombatRules } from '@/types'
import { mergeRules } from './gauntlet'
import { createRandom, type RandomService } from '@/utils/random'
import { dayNumberOf } from './daily'

// 今日天道:按日期**确定性**生成 —— 同一天刷新不换题,零人工维护。
// 挑战书:让玩家自己当策划设计一局,但系统会驳回「近乎无解」与「形同虚设」两种。

export const CHALLENGE_ENTRY_COST = 15
export const CHALLENGE_MAX_MUTATORS = 3

export interface ChallengeDraft {
  worldId: string
  mutatorIds: string[]
  pactId: string | null
  name: string
}

export interface ChallengeVerdict {
  ok: boolean
  reason?: string
  difficulty: string
  viable: number
  reward: number
}

/** 今日编号:北京日数(同一日必得同一题,与 core/daily.dayNumberOf 同口径) */
export function todayNumber(): number {
  return dayNumberOf(Date.now())
}

/** 按日期种子确定性生成今日天道:顺延候选直到有一条通过校验 */
export function todayChallenge(
  worlds: string[],
  mutators: string[],
  pacts: string[],
  verify: (draft: ChallengeDraft) => ChallengeVerdict
): { draft: ChallengeDraft; verdict: ChallengeVerdict; day: number } | null {
  const day = todayNumber()
  for (let t = 0; t < 16; t++) {
    const rng = createRandom(day * 131 + t * 977)
    const worldId = worlds[Math.floor(rng.next() * worlds.length)]
    const pool = [...mutators]
    const picked: string[] = []
    for (let k = 0; k < 2 && pool.length; k++) {
      picked.push(pool.splice(Math.floor(rng.next() * pool.length), 1)[0])
    }
    const pactId = rng.next() < 0.35 ? pacts[Math.floor(rng.next() * pacts.length)] : null
    const draft: ChallengeDraft = { worldId, mutatorIds: picked, pactId, name: '今日天道' }
    const verdict = verify(draft)
    if (verdict.ok) return { draft, verdict, day }
  }
  return null
}

/**
 * 校验一份挑战书:用**六大标准流派各跑若干场**实测胜率。
 * 奖励只由实测难度定价 —— 堵死「最低难度最高奖励」。
 * 本复刻的流派档案比原作简,但「以实测定价」这条纪律不变。
 */
export const BUILD_PROFILE_COUNT = 6

export interface VerifyInputs {
  /** 每条流派档案跑一趟连战,返回是否通关 */
  runForProfile: (profileIndex: number, draft: ChallengeDraft, rng: RandomService) => boolean
  runsPerProfile?: number
}

export function verifyChallenge(draft: ChallengeDraft, inputs: VerifyInputs): ChallengeVerdict {
  const runs = inputs.runsPerProfile ?? 8
  const rates: number[] = []
  for (let i = 0; i < BUILD_PROFILE_COUNT; i++) {
    const rng = createRandom(510_000 + i * 61 + draft.mutatorIds.length * 7 + (draft.pactId?.length ?? 0))
    let clears = 0
    for (let r = 0; r < runs; r++) if (inputs.runForProfile(i, draft, rng)) clears++
    rates.push(clears / runs)
  }
  rates.sort((a, b) => b - a)
  const best = rates[0] ?? 0
  const viable = rates.filter((r) => r >= 0.35).length
  const difficulty = best >= 0.85 ? '闲庭信步' : best >= 0.6 ? '略有凶险' : best >= 0.4 ? '凶险' : '九死一生'

  if (best < 0.15) return { ok: false, reason: '此局近乎无解,天道不受此约', difficulty, viable, reward: 0 }
  if (best > 0.97) return { ok: false, reason: '此局形同虚设,不配称为挑战', difficulty, viable, reward: 0 }

  const reward = Math.round(Math.min(90, Math.max(30, 45 * (1.9 - best))))
  return { ok: true, difficulty, viable, reward }
}

/**
 * 挑战书规则合并。
 *
 * ⚠️ 当前生产未接:实际「应劫」走 `core/expedition.runExpedition` → `expeditionRules`
 * (那里已含道途/门/契约/路线/变数),与之重复。保留设计意图,勿另接一套;
 * 若日后要独立跑挑战,应让 runExpedition 承担而非复活本函数。
 */
export function draftRules(_draft: ChallengeDraft, daoRules: CombatRules | undefined, worldRules: CombatRules | undefined, pactRules: CombatRules | undefined, mutatorRules: CombatRules[]): CombatRules | undefined {
  let rules = mergeRules(daoRules, worldRules)
  for (const m of mutatorRules.slice(0, CHALLENGE_MAX_MUTATORS)) rules = mergeRules(rules, m)
  return mergeRules(rules, pactRules)
}


export { createRandom }
