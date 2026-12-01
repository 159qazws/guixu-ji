// 道关结算:纯函数,不读 store。
//
// 结果 = seed + 关 id + 选项 id 的确定性掷骰 —— 同一个存档、同一关、同一选项,
// 刷新后重算仍是同一结果;预览里的成率就是结算用的成率。

import type { GateChoiceDef, GateMarkDef, RealmGateDef } from '@/data/realmGates'
import { gateChoiceDef, gateMarkDef } from '@/data/realmGates'

export interface GateOutcome {
  ok: boolean
  chance: number
  /** 0–1 的掷骰值;退让为 1 */
  roll: number
  choice: GateChoiceDef
  mark?: GateMarkDef
  /** 给界面的一句话定音 */
  note: string
}

/** FNV-1a 32 位,把 seed / 关 / 选项压成 0–1;与存档校验和同一族算法,稳定跨端 */
function hash01(seed: number, a: string, b: string): number {
  let h = 0x811c9dc5
  const mix = (s: string) => {
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i)
      h = Math.imul(h, 0x01000193) >>> 0
    }
  }
  mix(String(seed >>> 0))
  mix('|')
  mix(a)
  mix('|')
  mix(b)
  return h / 0x100000000
}

/** 取某个选项的成率;界面预览与结算共用 */
export function gateChance(gate: RealmGateDef, choiceId: string): number {
  return gateChoiceDef(gate, choiceId)?.chance ?? 0
}

/**
 * 结算一次道关选择。
 *
 * cost 不在这里扣 —— 纯函数只回答「成没成、刻哪枚道基」;
 * 扣费由调用方在 resolve 之前完成(退让/失败都照样扣,与设计一致)。
 */
export function resolveGate(gate: RealmGateDef, choiceId: string, seed: number): GateOutcome | null {
  const choice = gateChoiceDef(gate, choiceId)
  if (!choice) return null
  if (choice.id === 'yield') {
    return {
      ok: true,
      chance: 1,
      roll: 1,
      choice,
      note: '退让:未取道基,进境照旧。'
    }
  }
  const roll = hash01(seed, gate.id, choice.id)
  const ok = roll < choice.chance
  const mark = ok && choice.markId ? gateMarkDef(choice.markId) : undefined
  return {
    ok,
    chance: choice.chance,
    roll,
    choice,
    ...(mark ? { mark } : {}),
    note: ok
      ? mark
        ? `${choice.name}成功,刻下「${mark.name}」。`
        : `${choice.name}成功。`
      : `${choice.name}未成:投入已耗,境界未损。`
  }
}

/** 预览用:选项的代价/成率/所得,不涉及 store */
export function gateChoiceView(gate: RealmGateDef, choiceId: string): {
  choice?: GateChoiceDef
  chance: number
  mark?: GateMarkDef
} {
  const choice = gateChoiceDef(gate, choiceId)
  const mark = choice?.markId ? gateMarkDef(choice.markId) : undefined
  return { choice, chance: choice?.chance ?? 0, ...(mark ? { mark } : {}) }
}
