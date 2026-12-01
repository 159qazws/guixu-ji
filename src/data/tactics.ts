import type { CombatRules, EnemyDef } from '@/types'
import { gnValue } from '@/utils/gnum'
import { useResources } from '@/stores/resources'

// 首领战:从「后台自动结算」改成「玩家亲手打」,并给一层战前战术选择。
//
// 为什么要改:原先积满 10 胜后,首领战在 engine tick 里直接跑完 —— 玩家既没看到
// 那一战,也没机会决定怎么打,区域就这么静悄悄地通了。「不知道怎么的就过了」
// 说的就是这件事。现在首领出现要玩家应战,应战前还要选一个打法。
//
// 战术只落在既有的 CombatRules 上 —— 引擎一处消费,不新增战斗机制。
// 每条战术都是**有代价的取舍**,不是纯增益。

export type TacticId = 'charge' | 'skirmish' | 'guard' | 'pill' | 'bloodswap' | 'wear' | 'rao' | 'zhen'

export interface TacticDef {
  id: TacticId
  name: string
  desc: string
  /** 取舍说明:必须显式写出代价,不许只写好听的 */
  cost: string
  rules: CombatRules
  /** 需要的灵石(服丹那条要花钱) */
  stoneCost?: number
}

export const TACTICS: TacticDef[] = [
  {
    id: 'charge', name: '硬拼', desc: '抢攻,以伤换伤。',
    cost: '我伤 +25%,受创 +15%',
    rules: { playerAtkMult: 1.25, enemyAtkMult: 1.15 }
  },
  {
    id: 'skirmish', name: '游斗', desc: '以巧破力,拖长战线。',
    cost: '敌伤 −18%,但回合上限缩至 24(拖久判负)',
    rules: { enemyAtkMult: 0.82, maxRounds: 24 }
  },
  {
    id: 'guard', name: '守势', desc: '先立不败,再图取胜。',
    cost: '开局护持 +35%、减伤,但我伤 −12%',
    rules: { playerStartHpPct: 1.35, playerAtkMult: 0.88, enemyAtkMult: 0.94 }
  },
  {
    id: 'pill', name: '服丹', desc: '临阵服丹,气机立复。',
    cost: '耗 120 灵石;开局满血水位、回春更效',
    rules: { playerStartHpPct: 1.2, healMult: 1.3 },
    stoneCost: 120
  },
  {
    id: 'bloodswap', name: '换血', desc: '让出先手之利,换一击毙命的势。',
    cost: '开局让血一成半;我伤 +35%,但门户大开,敌伤亦 +10%',
    rules: { playerStartHpPct: 0.85, playerAtkMult: 1.35, enemyAtkMult: 1.1 }
  },
  {
    id: 'wear', name: '疲敌', desc: '不争一时锋锐,磨到他气短。',
    cost: '敌伤 −15%,但回合上限压至 20(拖久判负)',
    rules: { enemyHpMult: 0.85, maxRounds: 20 }
  },
  // —— 2026-10 扩充(6 → 8):攻/守/拖之外,补「绕后」(花钱换命中与攻势)与
  // 「镇魔」(以守代攻、封其锋)。两条各压不同刻度,取舍照旧写死在 cost 里。
  {
    id: 'rao', name: '绕后', desc: '不撞正面,从侧翼寻隙。',
    cost: '耗 200 灵石探路;我伤 +20%、命中 +15%,但开局让血两成',
    rules: { playerStartHpPct: 0.8, playerAtkMult: 1.2, playerExtraMods: { accuracy: 0.15 } },
    stoneCost: 200
  },
  {
    id: 'zhen', name: '镇魔', desc: '先封其锋,再图进取。',
    cost: '敌伤 −25%、敌血 −10%,但回合上限压至 18(拖久判负)',
    rules: { enemyAtkMult: 0.75, enemyHpMult: 0.9, maxRounds: 18 }
  }
]

export function tacticDef(id: string): TacticDef | undefined {
  return TACTICS.find((t) => t.id === id)
}

/** 该战术现在能不能用(灵石够不够) */
export function canPickTactic(id: TacticId): { ok: boolean; reason: string } {
  const def = tacticDef(id)
  if (!def) return { ok: false, reason: '无此战术' }
  if (def.stoneCost && gnValue(useResources().spiritStone) < def.stoneCost) {
    return { ok: false, reason: `需灵石 ${def.stoneCost}` }
  }
  return { ok: true, reason: '' }
}

/** 首领的展示读数(纯展示,不进结算) */
export function bossThreatLine(boss: EnemyDef | undefined): string {
  if (!boss) return ''
  const bits: string[] = [`阶 ${boss.tier}`]
  if (boss.isBoss) bits.push('首领')
  if (boss.phases?.length) bits.push(`${boss.phases.length} 个阶段`)
  if (boss.skills.length) bits.push(`技能 ${boss.skills.length} 式`)
  return bits.join(' · ')
}
