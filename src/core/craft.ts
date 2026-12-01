// 百工技艺接线层 —— 六门技艺的「产出(涨经验)」与「消耗(等级回接效果)」唯一入口。
//
// 设计铁律:技艺的每一级都必须在游戏里挣得,且每一级都真有用;少一头就是死数据。
//   识材 ← 灵材照面 → 「见过」概率   (产出在 stores/lore.encounter,与概率读取同处一函数)
//   辨药 ← 灵材照面 → 「认得」概率   (同上)
//   配伍 ← 五行炼丹 → 丹药纯度       (gainBrew / alchemyPurityMult)
//   凝丹 ← 五行炼丹 → 炸炉率         (gainBrew / alchemyFailRate)
//   锻打 ← 强化     → 强化三维增量   (gainEnhance / enhanceStepMult)
//   铭纹 ← 签名     → 签名属性值     (gainSign / signValueMult)
//
// 双向锁见 core/craftReachability.spec:产出点 × 消耗点各缺一即红灯。
//
// 注:stores/lore.encounter 因避免循环依赖(lore ← craft),仍以同名字面量读写
// c_shicai / c_bianyao;此处 CRAFT_ID 为准。

import { useLore } from '@/stores/lore'
import { craftBonus, craftFailRate } from '@/data/materials'

/** 技艺 id(唯一一份,别处不要写裸字符串) */
export const CRAFT_ID = {
  shicai: 'c_shicai',
  bianyao: 'c_bianyao',
  peihe: 'c_peihe',
  ningdan: 'c_ningdan',
  lianqi: 'c_lianqi',
  mingwen: 'c_mingwen'
} as const

/** 某门技艺当前等级 */
export function craftLevel(id: string): number {
  return useLore().craftLevel(id)
}

/** 干活即长技艺(真实动作完成后调用,不设旁路) */
export function gainCraft(id: string, amount = 1): void {
  useLore().addCraftExp(id, amount)
}

// ---------- 产出点:动作 → 涨经验 ----------

/** 炼一炉:成丹长配伍;每炼一炉皆长凝丹(火候是练出来的,炸炉也算练) */
export function gainBrew(succeeded: boolean): void {
  if (succeeded) gainCraft(CRAFT_ID.peihe)
  gainCraft(CRAFT_ID.ningdan)
}

/** 强化一件:涨锻打 */
export function gainEnhance(): void {
  gainCraft(CRAFT_ID.lianqi)
}

/** 签名一次:涨铭纹 */
export function gainSign(): void {
  gainCraft(CRAFT_ID.mingwen)
}

// ---------- 消耗点:等级 → 效果 ----------

/** 配伍 → 炼丹纯度倍率 */
export function alchemyPurityMult(): number {
  return craftBonus(craftLevel(CRAFT_ID.peihe))
}

/** 凝丹 → 不稳定丹实收失败率(在基础失败率上削,有下限) */
export function alchemyFailRate(base: number): number {
  return craftFailRate(base, craftLevel(CRAFT_ID.ningdan))
}

/** 锻打 → 每级强化的三维增量倍率 */
export function enhanceStepMult(): number {
  return craftBonus(craftLevel(CRAFT_ID.lianqi))
}

/** 铭纹 → 签名属性值倍率 */
export function signValueMult(): number {
  return craftBonus(craftLevel(CRAFT_ID.mingwen))
}
