import type { StatMods } from '@/types'
import { powerScale } from './formulas'

// 六大标准流派档案:挑战书与今日天道的「裁判基准」。
// 它们不代表最优,只代表「一般玩家可能走出来的六种样子」。
// 校验一份挑战书,就是看这六种样子里有没有人能解 —— 一种都没有即为「近乎无解」。

export interface BuildProfile {
  id: string
  name: string
  desc: string
  attack: number
  defense: number
  maxHp: number
  mods: StatMods
}

/**
 * 档案三维数值是按「三阶」玩家量级手写的**构筑形状**(攻/防/血的相对分配)。
 * 校验一份挑战书时,必须按该局所属世界的锚点阶对它等比缩放 ——
 * 否则「三阶的幽灵」对上「十阶以上的敌手」必输,今日天道永远推不出可打的局。
 */
export const BUILD_PROFILE_REF_TIER = 3

/** 把一份流派档案折算到指定锚点阶的三维(缩放不改 mods 形状)。 */
export function profileStatsAt(profile: BuildProfile, anchorTier: number): { attack: number; defense: number; maxHp: number } {
  const k = powerScale(anchorTier) / powerScale(BUILD_PROFILE_REF_TIER)
  return { attack: profile.attack * k, defense: profile.defense * k, maxHp: profile.maxHp * k }
}

export const SIM_PROFILES: BuildProfile[] = [
  {
    id: 'fengmang', name: '锋芒', desc: '堆暴击与增伤,速杀。',
    attack: 160, defense: 60, maxHp: 1400,
    mods: { critRate: 0.35, critDamage: 0.8, damageBonus: 0.3 }
  },
  {
    id: 'gangdun', name: '钢盾', desc: '堆减伤与护盾,硬吃。',
    attack: 90, defense: 200, maxHp: 2600,
    mods: { damageReduction: 0.35, shieldPower: 0.4, defensePct: 0.3 }
  },
  {
    id: 'fanzhen', name: '反震', desc: '堆反击,以彼之道还施彼身。',
    attack: 120, defense: 150, maxHp: 2000,
    mods: { counterRate: 0.4, counterDamage: 0.6, damageReduction: 0.2 }
  },
  {
    id: 'lianji', name: '连击', desc: '堆连击与身法,多打几轮。',
    attack: 130, defense: 90, maxHp: 1600,
    mods: { comboRate: 0.4, speed: 6, damageBonus: 0.15 }
  },
  {
    id: 'muze', name: '木泽', desc: '堆吸血与回复,久战不疲。',
    attack: 110, defense: 130, maxHp: 2400,
    mods: { lifesteal: 0.12, regenPerRound: 0.05, hpPct: 0.1 }
  },
  {
    id: 'beishui', name: '背水', desc: '堆低血增伤,越险越强。',
    attack: 140, defense: 80, maxHp: 1500,
    mods: { damageBonus: 0.25, executeThreshold: 0.08, dodgeRate: 0.15 }
  }
]
