// 装备生成:绝对值随境界曲线水涨船高,但「装备强度份额」被钉死在
// 面板基准的固定比例内 —— 装备是构筑层,不许架空境界本身(原作同思路)。

import { gn, type GNum } from '@/utils/gnum'
import type { AffixDef, EquipmentAffix, EquipmentInstance, EquipSlot, QualityDef } from '@/types'
import type { RandomService } from '@/utils/random'
import { AFFIXES, affixDef } from '@/data/affixes'
import { QUALITIES } from '@/data/qualities'
import { EQUIPMENT_TEMPLATES, templateDef } from '@/data/equipment'
import { setsForTier } from '@/data/setBonuses'
import {
  COMBAT_ATTACK_BASE, COMBAT_DEFENSE_BASE, COMBAT_HP_BASE, COMBAT_MAJOR_GROWTH, ENEMY_GEAR_BASE,
  LATE_COMBAT_GROWTH, LATE_SPLIT_MAJOR, SALVAGE_REFUND
} from '@/data/constants'
import { gemModsOf } from './gems'
import { hiddenAffixesOf, temperOf } from '@/data/temper'
import { soulMarkModsOf } from './soulMark'

const SLOTS = Object.keys(
  EQUIPMENT_TEMPLATES.reduce<Record<string, boolean>>((a, t) => ((a[t.slot] = true), a), {})
) as EquipSlot[]

/**
 * 装备对面板的强度份额:单件最多贡献基准三维的这一角。
 *
 * 历史:0.22 → 0.30 曾把 tier6 满装对小怪从 0% 拉回 100%;此后代码漂到 0.45
 * 且每槽再 ×3 —— 单槽有效份额 1.35,约 8 槽累加 → 装备 flats ≈ 4~6 倍基准,
 * 装备架空了境界本身,是后期「战力碾压」的核心溢出面。
 *
 * 2026-10 难度曲线复审:回落 0.30 并**去掉 ×3**,恢复「装备是构筑层」的标定态。
 */
export const GEAR_SHARE = 0.30
/** 敌人身上的「等效装备」与玩家可掉装备同一把尺,乘此系数即为掉落档 */
const DROP_GEAR_FACTOR = ENEMY_GEAR_BASE

/**
 * 旧曲线快照(2026-10 难度曲线复审前的实参)。**只用于老装备的 tier 反演与归一**,
 * 不参与任何生成 —— 生成一律走当前常量。老装备的 flats 是按旧实参写死的绝对值,
 * 曲线一变就与新档不一致,故 sanitize 用这份快照反推其 tier,再按当前曲线归一(零迁移自愈)。
 */
const LEGACY = { MAJOR: 3.6, LATE: 4.4, SHARE: 0.45, TRIPLE: 3, DROP: 0.9 }

/** 大境界倍率(不含小层):与 formulas.majorCombatFactor 同形,参数化以便代入旧曲线。 */
function majorFactor(major: number, gMajor: number, gLate: number, split: number): number {
  return gMajor ** Math.min(major, split) * gLate ** Math.max(0, major - split)
}

/**
 * 由 (阶, 模板, 品质) 折算某阶装备的基准三维。生成、老档反演、归一三处**共用这一个出口**,
 * 不另抄第二份 —— 抄的那份会与生成漂移。
 */
function gearFlatsAt(
  tier: number, templateId: string, qualityRank: number,
  gearShare: number, triple: number, drop: number, gMajor: number, gLate: number
): { attack: number; defense: number; maxHp: number } {
  const b = templateDef(templateId).base
  const weightSum = (b.attack ?? 0) + (b.defense ?? 0) + (b.maxHp ?? 0) + (b.speed ?? 0) || 1
  const scale = majorFactor(Math.max(0, tier - 1), gMajor, gLate, LATE_SPLIT_MAJOR) * drop
  const q = QUALITIES[Math.min(QUALITIES.length, qualityRank) - 1]?.mult ?? 1
  const k = scale * gearShare * triple * q
  return {
    attack: k * COMBAT_ATTACK_BASE * ((b.attack ?? 0) / weightSum),
    defense: k * COMBAT_DEFENSE_BASE * ((b.defense ?? 0) / weightSum),
    maxHp: k * COMBAT_HP_BASE * ((b.maxHp ?? 0) / weightSum)
  }
}

/** 当前口径下的装备基准三维(生成唯一出口;老档迁移重算亦复用此出口) */
export function gearFlatsNow(tier: number, templateId: string, qualityRank: number) {
  return gearFlatsAt(tier, templateId, qualityRank, GEAR_SHARE, 1, DROP_GEAR_FACTOR, COMBAT_MAJOR_GROWTH, LATE_COMBAT_GROWTH)
}

/**
 * 老装备自愈:由写死的绝对值反推其**掉落阶**(1..12)。
 *
 * 老装备的 attack/defense/maxHp = 旧曲线基准(阶) × 强化乘区。三字段共享同一个乘区,
 * 故「存值 ÷ 强化乘区」应与**旧曲线基准(阶)**逐字段相等 —— 取使三字段与基准的**对数距离均值**
 * 最小的阶。注意:不能只看「三字段彼此的离散度」(它们恒同比,任何阶都成立,判据会退化)。
 *
 * @param enhanceMult 强化乘区估算值((1+ENHANCE_STEP_PCT)^invested.times);老档强化是纯乘性,可逆。
 *                    熔炼不改基准口径(它同时改 qualityRank 与 flats,与基准同比),故无需补偿。
 */
export function inferGearTier(
  it: Pick<EquipmentInstance, 'attack' | 'defense' | 'maxHp' | 'templateId' | 'qualityRank'>,
  enhanceMult = 1
): number {
  const mult = enhanceMult > 0 ? enhanceMult : 1
  const fields: number[] = [it.attack, it.defense, it.maxHp]
  let best = 1, bestErr = Infinity
  for (let t = 1; t <= 12; t++) {
    const base = gearFlatsAt(t, it.templateId, it.qualityRank, LEGACY.SHARE, LEGACY.TRIPLE, LEGACY.DROP, LEGACY.MAJOR, LEGACY.LATE)
    const refs: number[] = [base.attack, base.defense, base.maxHp]
    let err = 0, n = 0
    for (let i = 0; i < fields.length; i++) {
      if (fields[i] > 0 && refs[i] > 0) { err += Math.abs(Math.log((fields[i] / mult) / refs[i])); n++ }
    }
    if (!n) continue
    err /= n
    if (err < bestErr) { bestErr = err; best = t }
  }
  return best
}

/**
 * 老装备按当前曲线归一的**单字段比例**:新基准 ÷ 旧基准(三字段同比例)。
 * sanitize 用它把老档写死的绝对值缩到新曲线(保留强化/熔炼倍率,因那是乘在绝对之上的)。
 */
export function gearRebaseRatio(tier: number, templateId: string, qualityRank: number): number {
  const oldA = gearFlatsAt(tier, templateId, qualityRank, LEGACY.SHARE, LEGACY.TRIPLE, LEGACY.DROP, LEGACY.MAJOR, LEGACY.LATE).attack
  const newA = gearFlatsNow(tier, templateId, qualityRank).attack
  return oldA > 0 ? newA / oldA : 1
}

export function qualityForTier(rng: RandomService, tier: number): QualityDef {
  const band = QUALITIES.filter((q) => tier >= q.fromTier && tier <= q.toTier)
  if (!band.length) return QUALITIES[0]
  return rng.weighted(band, (q) => q.weight)
}

/**
 * 纯装备生成:时间戳由调用方注入(`now`),不读时钟 —— 服务端离线结算据此可复现。
 * 旧调用点仍走下面的 generateEquipment 兼容包装(缺省取 Date.now())。
 */
export function generateEquipmentAt(tier: number, rng: RandomService, now: number, forceRank?: number): EquipmentInstance {
  const slot = rng.pick(SLOTS)
  // 境界绑定:按 tier 取模板(名/阶必须一致),不再随机取同槽任意阶
  const byTier = EQUIPMENT_TEMPLATES.filter((t) => t.slot === slot && t.tier === tier)
  const template = rng.pick(byTier.length ? byTier : EQUIPMENT_TEMPLATES.filter((t) => t.slot === slot))
  const quality = forceRank
    ? QUALITIES[Math.min(QUALITIES.length, forceRank) - 1]
    : qualityForTier(rng, tier)
  const [amin, amax] = quality.affixes
  const count = rng.int(amin, amax)

  const pool = AFFIXES.filter((a) => !a.slots || a.slots.includes(slot))
  const chosen: EquipmentAffix[] = []
  const usedKeys = new Set<string>()
  for (let i = 0; i < count; i++) {
    const cand = pool.filter((a) => !usedKeys.has(a.key))
    if (!cand.length) break
    const affix = rng.weighted(cand, (a) => a.weight)
    usedKeys.add(affix.key)
    // 词条数值随品质档走,不随区域无限膨胀:高区掉的是「更多条」而非「更粗的条」
    const t = rng.next()
    const rollValue = affix.min + t * (affix.max - affix.min)
    chosen.push({ affixId: affix.id, value: roundTo(rollValue * (1 + 0.1 * (quality.rank - 1)), affix), roll: t })
  }

  const b = template.base

  // 套装印记:从该境界的 2 套(守御/征伐)里等概率择一。套装是境界装备的标配,
  // 不按品质门槛;forceRank 路径同样经过这里,规则一致。
  const realmSets = setsForTier(tier)
  const setId: string | undefined = realmSets.length
    ? rng.pick(realmSets).id
    : undefined

  const flats = gearFlatsNow(tier, template.id, quality.rank)
  return {
    uid: `eq_${now.toString(36)}_${rng.int(0, 999999).toString(36)}`,
    templateId: template.id,
    qualityRank: quality.rank,
    // 掉落阶随实例落盘:flats 按它派生,曲线调参后可精确归一(见 inferGearTier/gearRebaseRatio)
    tier,
    attack: Math.round(flats.attack),
    defense: Math.round(flats.defense),
    maxHp: Math.round(flats.maxHp),
    speed: Math.round((b.speed ?? 0) > 0 ? quality.rank / 2 : 0),
    affixes: chosen,
    ...(setId ? { setId } : {}),
    createdAt: now
  }
}

/** 兼容包装:缺省时间戳取当前时钟。需要可复现结果(离线结算/服务端)请显式传 now。 */
export function generateEquipment(tier: number, rng: RandomService, forceRank?: number, now = Date.now()): EquipmentInstance {
  return generateEquipmentAt(tier, rng, now, forceRank)
}

/** 词条数值取整(精度随词条类型:身法取整、极小值保 4 位、其余 3 位)。
 *  导出供熔炼重算属性复用 —— 词条数值的取整口径只此一处,不另抄第二份。 */
export function roundTo(v: number, a: AffixDef): number {
  const dec = a.key === 'speed' ? 0 : a.min < 0.01 ? 4 : 3
  return Number(v.toFixed(dec))
}

/**
 * 分解返还:投入 × SALVAGE_REFUND 的「器灵尘」口径(简化:按品质档返尘)。
 *
 * ⚠️ 当前**无人调用** —— 分解统一走 `inventoryServices.salvageOf()`(账本口径:
 * 底材 + 强化投入的八成)。这个简化版会让「强化过再拆」拿不回投入,故被取代。
 * 保留仅为对照与可能的迁移参考;若要启用,须先确认它与 salvageOf 不会给出两个数。
 * 已登记 ROADMAP §4.3;清理阶段按约定**只标注不删除**。
 */
export function salvageDust(inst: EquipmentInstance): number {
  return Math.round(SALVAGE_REFUND * (inst.qualityRank * 4 + inst.affixes.length * 2))
}

/**
 * 词条折算成该装备对面板的 mods(装备槽贡献:绝对值另列,这里给百分比/特效)。
 * 已嵌宝石的 mods 也在此并入 —— 同件装备「宝石 + 词条」永远走这一个出口,
 * inventory 汇总与战斗侧都不另开宝石通道。淬炼隐藏属性(§5.4)同样并入这里。
 */
export function equipmentMods(inst: EquipmentInstance): { flats: { attack: GNum; defense: GNum; maxHp: GNum; speed: number }; mods: Record<string, number> } {
  const mods: Record<string, number> = { ...gemModsOf(inst) }
  for (const { affixId, value } of inst.affixes) {
    const a = affixDef(affixId)
    mods[a.key] = (mods[a.key] ?? 0) + value
  }
  // 淬炼隐藏属性:10/20/40 各一条(爆伤 > 暴击 > 命中),值取该词条满级
  for (const affixId of hiddenAffixesOf(temperOf(inst))) {
    const a = affixDef(affixId)
    mods[a.key] = (mods[a.key] ?? 0) + a.max
  }
  // 魂印(词条通洗觉醒):并入同一个出口,不新开注入路径。
  // 未觉醒时 soulMarkModsOf 返回空对象,零副作用。
  for (const [k, v] of Object.entries(soulMarkModsOf(inst))) {
    mods[k] = (mods[k] ?? 0) + v
  }
  return {
    flats: { attack: gn(inst.attack), defense: gn(inst.defense), maxHp: gn(inst.maxHp), speed: inst.speed },
    mods
  }
}
