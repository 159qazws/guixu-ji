// 熔炼服务(§5.8):把一件器物沿色链升到下一色的最低档,并按其新品质重算属性。
//
// 数值口径:
//   · 成本 —— data/smelt 的 SMELT_STONE_COST_N,按**目标色**定价,经 stoneByTier(器阶, n) 折算;
//   · 属性 —— 三维按新旧品质 mult 之比等比放大(强化投入的乘区因此原样保留:
//     存值 = 基础 × (1+pct)^次,乘同一比例后仍是「炼前那份 + 新品质的倍率」);
//   · 词条 —— 数值随品质档系数(1 + 0.1×(rank-1))同比放大,条数**不动** ——
//     熔炼不改词条布局,玩家已掷出的词条原样保留;
//   · 品质 —— 沿五档色链逐档升(灰→绿→蓝→黄→红),红为终点。
//
// 这是纯函数,不碰 store、不读时钟 —— 回写由 stores/inventory 的 smelt 动作完成。

import type { EquipmentInstance } from '@/types'
import { gn, type GNum } from '@/utils/gnum'
import { affixDef } from '@/data/affixes'
import {
  SMELT_STONE_COST_N, smeltColorOf, smeltNextColor, smeltNextRank, type SmeltColor
} from '@/data/smelt'
import { qualityByRank } from '@/data/qualities'
import { templateDef } from '@/data/equipment'
import { stoneByTier } from './formulas'
import { roundTo } from './equipGen'

/** 这件器物熔炼后将达到的颜色;已至红品(无下一色)返回 null */
export function smeltTargetColorOf(item: EquipmentInstance): SmeltColor | null {
  return smeltNextColor(smeltColorOf(item.qualityRank))
}

/** 这件器物熔炼一次的灵石成本;已至红品返回 0 */
export function smeltStoneCostOf(item: EquipmentInstance): GNum {
  const target = smeltTargetColorOf(item)
  if (!target || target === 'grey') return gn(0)
  const n = SMELT_STONE_COST_N[target]
  return stoneByTier(templateDef(item.templateId).tier, n)
}

/**
 * 熔炼后的器物(纯函数)。红品原样返回(调用方应先拦)。
 * uid / 模板 / 套装印记 / 淬炼 / 签名 / 宝石孔 / 上锁封印 / 强化账本一律原封保留。
 */
export function smeltItemPure(item: EquipmentInstance): EquipmentInstance {
  const newRank = smeltNextRank(item.qualityRank)
  if (newRank === null) return item
  const multRatio = qualityByRank(newRank).mult / qualityByRank(item.qualityRank).mult
  const affixRatio = (1 + 0.1 * (newRank - 1)) / (1 + 0.1 * (item.qualityRank - 1))
  const hasSpeed = (templateDef(item.templateId).base.speed ?? 0) > 0
  return {
    ...item,
    qualityRank: newRank,
    attack: Math.round(item.attack * multRatio),
    defense: Math.round(item.defense * multRatio),
    maxHp: Math.round(item.maxHp * multRatio),
    // 身法不随 mult 走:生成时它只由 rank 派生(模板带速度才给),此处照同一口径重算
    speed: hasSpeed ? Math.round(newRank / 2) : 0,
    affixes: item.affixes.map((a) => ({
      ...a,
      value: roundTo(a.value * affixRatio, affixDef(a.affixId))
    }))
  }
}
