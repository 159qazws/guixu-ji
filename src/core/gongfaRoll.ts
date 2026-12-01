import type { RandomService } from '@/utils/random'
import { lootObtainable, trialObtainable, type ObtainPath } from '@/data/gongfaSource'

// 功法「非买卖」来路的掷法(纯函数,不碰 store)。
//
// 来路表(gongfaSource)把 loot / event / trial 三类写得很清楚,却一直没有兑现:
// 掉落结构里没有功法字段、际遇引擎里 gongfa 是空实现、试炼只发道源。
// 这里先给出可复现的掷法;真正落账(习得)在 core/gongfaGain。
//
// 保持纯净的理由:loot.ts 是离线纯结算的必经之路,绝不能被拉进 store。

/** 首领身上更可能留残卷;寻常怪几近于无(否则刷怪就能凑齐功法) */
export const LOOT_GONGFA_BOSS_CHANCE = 0.12
export const LOOT_GONGFA_MOB_CHANCE = 0.015
/** 远征通关:道统自天界流出,一趟一掷,可重复(故不至永久拿不到) */
export const EXPEDITION_GONGFA_CHANCE = 0.35

/** 历练掉落:从本境界可得的 loot 类功法里掷一部 */
export function rollLootGongfa(
  major: number, rng: RandomService, owned: readonly string[] = [], isBoss = false
): string | undefined {
  if (!rng.chance(isBoss ? LOOT_GONGFA_BOSS_CHANCE : LOOT_GONGFA_MOB_CHANCE)) return undefined
  const pool = lootObtainable(major, owned)
  return pool.length ? rng.pick(pool).id : undefined
}

/** 试炼流传:按 trialKind 从对应道统里掷一部(纯掷,不落账) */
export function rollTrialGongfa(
  kind: NonNullable<ObtainPath['trialKind']>, major: number, rng: RandomService, owned: readonly string[] = []
): string | undefined {
  const pool = trialObtainable(kind, major, owned)
  return pool.length ? rng.pick(pool).id : undefined
}
