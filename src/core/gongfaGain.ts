import type { RandomService } from '@/utils/random'
import { gongfaDef } from '@/data/gongfa'
import { trialObtainable, type ObtainPath } from '@/data/gongfaSource'
import { useCultivation } from '@/stores/cultivation'
import { rollTrialGongfa } from './gongfaRoll'

// 功法来路的兑现出口(落账那一半)。
//
// 掷法在 core/gongfaRoll(纯);这里只负责把它变成「真的习得了」。
// 与 core/breakthrough 的「纯函数 + 编排」同一分工。

/** 习得一部功法;已学过或 id 不存在返回 null(不重复通报) */
export function grantGongfa(id: string): { id: string; name: string } | null {
  const def = gongfaDef(id)
  if (!def) return null
  if (!useCultivation().learn(id)) return null
  return { id, name: def.name }
}

/** 试炼的兑现:掷中即习得,返回功法名供战报/提示用 */
export function grantTrialGongfa(
  kind: NonNullable<ObtainPath['trialKind']>, major: number, rng: RandomService
): string | undefined {
  const owned = Object.keys(useCultivation().learned)
  const id = rollTrialGongfa(kind, major, rng, owned)
  if (!id) return undefined
  return grantGongfa(id)?.name
}

/**
 * 渡劫所得:确定性发放,不掷概率。
 *
 * 天劫是一场一劫、过了就不再来的事(境界只升不降),若走概率,
 * 强运的玩家可能此生都撞不见那部「渡劫所得」—— 那就成了永久拿不到。
 * 故此道改为「渡一次大劫、领一部未得的雷劫道统」,拿完即止。
 */
export function grantTribulationGongfa(major: number): string | undefined {
  const owned = Object.keys(useCultivation().learned)
  const pool = trialObtainable('tribulation', major, owned)
  if (!pool.length) return undefined
  return grantGongfa(pool[0].id)?.name
}

/**
 * 渡劫功法预告:与 grantTribulationGongfa **共用同一张判定表**(现为确定性发放,
 * 查表即同源)—— 界面预告的《X》就是渡完真会拾得的那部。已有则返回 undefined。
 */
export function tribulationGongfaPreview(major: number): { id: string; name: string } | undefined {
  const owned = Object.keys(useCultivation().learned)
  const pool = trialObtainable('tribulation', major, owned)
  if (!pool.length) return undefined
  const def = gongfaDef(pool[0].id)
  return def ? { id: def.id, name: def.name } : undefined
}

/** 秘境所得:幻境中走一遭便懂 —— 同样确定性发放(通关一次即得,拿完即止) */
export function grantSecretGongfa(major: number): string | undefined {
  const owned = Object.keys(useCultivation().learned)
  const pool = trialObtainable('secret', major, owned)
  if (!pool.length) return undefined
  return grantGongfa(pool[0].id)?.name
}
