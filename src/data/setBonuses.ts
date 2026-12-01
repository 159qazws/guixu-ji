import type { EquipmentInstance, EquipSlot, StatMods } from '@/types'
import { templateDef } from '@/data/equipment'
import { REALMS } from '@/data/realms'

// ============================================================
// 套装系统:每个境界(tier = major+1)配 **两套**不同定位的套装 ——
//   守御(guard):生存向 —— 气血 / 减伤 / 护体;
//   征伐(strike):攻势向 —— 攻击 / 暴击 / 破甲。
//
// 规则:
//   · 12 境界 × 2 套 = 24 套;每套覆盖全部 8 槽(否则物理上凑不齐 8 件);
//   · 集齐 **2 / 4 / 6 / 8** 件激活对应档,档与档可叠加;
//   · 计件**按 setId** 统计同一境界同一套的件数(套装本身就是境界专属,
//     天然同色同级,不再需要按 (品质,阶) 分组——混套不凑数是 setId 天然保证的);
//   · 强度随境界线性微涨(scale = 1 + 0.12×(tier-1)),但始终凌驾不过装备词条本身。
//
// 印记在所有生成路径(掉落/锻造/坊市)按 tier 择一套打标,见 core/equipGen。
// ============================================================

/** 生成时点上套装印记的概率:套装是境界装备的标配,故恒为 1 */
export const SET_BONUS_ROLL_CHANCE = 1
/** 套装印记的最低品质档:套装随境界走,不再按品质门槛(保留常量供旧引用) */
export const SET_MIN_QUALITY_RANK = 1
/** 套装四档所需件数(满套 8 件) */
export const SET_TIER_NEEDS = [2, 4, 6, 8] as const
export const SET_FULL_PIECES = 8

export type SetKind = 'guard' | 'strike'

export interface SetBonusTier {
  /** 凑够几件激活 */
  need: 2 | 4 | 6 | 8
  /** 激活后并入装备 mods 唯一出口(inventory.equipMods)的加成 */
  mods: StatMods
}

export interface EquipmentSetDef {
  id: string
  name: string
  /** 所属境界阶(1..12) */
  tier: number
  kind: SetKind
  /** 套色:守御偏青灰、征伐偏烬红 */
  color: string
  slots: EquipSlot[]
  /** 一句风骨说明,UI 直接显示 */
  lore: string
  tiers: SetBonusTier[]
}

const ALL_SLOTS: EquipSlot[] = ['weapon', 'robe', 'hat', 'boots', 'ring', 'pendant', 'jade', 'scroll']

const GUARD_COLOR = '#6f9ea8'
const STRIKE_COLOR = '#b5654d'

/** 守御套四档模板(tier1 基准,按境界线性放大) */
const GUARD_TIERS: SetBonusTier[] = [
  { need: 2, mods: { hpPct: 0.05 } },
  { need: 4, mods: { damageReduction: 0.03, defensePct: 0.05 } },
  { need: 6, mods: { damageReduction: 0.03, shieldPower: 0.08 } },
  { need: 8, mods: { hpPct: 0.08, counterRate: 0.04 } }
]

/** 征伐套四档模板(同上) */
const STRIKE_TIERS: SetBonusTier[] = [
  { need: 2, mods: { attackPct: 0.05 } },
  { need: 4, mods: { critRate: 0.03, critDamage: 0.12 } },
  { need: 6, mods: { armorPen: 0.08, damageBonus: 0.05 } },
  { need: 8, mods: { critRate: 0.04, critDamage: 0.2 } }
]

/** 境界缩放:随 tier 线性微涨,高点不失控 */
export function setBonusScale(tier: number): number {
  return 1 + 0.12 * Math.max(0, tier - 1)
}

function scaleMods(mods: StatMods, scale: number): StatMods {
  const out: StatMods = {}
  for (const [k, v] of Object.entries(mods)) out[k as keyof StatMods] = Number(((v ?? 0) * scale).toFixed(4))
  return out
}

function mkSet(tier: number, kind: SetKind, name: string, lore: string, base: SetBonusTier[]): EquipmentSetDef {
  const scale = setBonusScale(tier)
  return {
    id: `set_${tier}_${kind}`,
    name,
    tier,
    kind,
    color: kind === 'guard' ? GUARD_COLOR : STRIKE_COLOR,
    slots: ALL_SLOTS,
    lore,
    tiers: base.map((t) => ({ need: t.need, mods: scaleMods(t.mods, scale) }))
  }
}

/** 24 套:每境界「守御 / 征伐」各一 */
export const SET_BONUSES: EquipmentSetDef[] = REALMS.flatMap((realm, idx) => {
  const tier = idx + 1
  return [
    mkSet(tier, 'guard', `${realm.name}·磐岳`, `${realm.name}境守御之装 —— 稳如磐石,久战不溃。`, GUARD_TIERS),
    mkSet(tier, 'strike', `${realm.name}·玄锋`, `${realm.name}境征伐之装 —— 攻势如潮,一击破敌。`, STRIKE_TIERS)
  ]
})

export function setDef(id?: string): EquipmentSetDef | undefined {
  if (!id) return undefined
  return SET_BONUSES.find((s) => s.id === id)
}

/** 印记可能落在该槽位上的全部套装(八槽全覆,故恒为全表) */
export function setsCoveringSlot(slot: EquipSlot): EquipmentSetDef[] {
  return SET_BONUSES.filter((s) => s.slots.includes(slot))
}

/** 某境界阶可打标的两套(生成时在其中择一) */
export function setsForTier(tier: number): EquipmentSetDef[] {
  return SET_BONUSES.filter((s) => s.tier === tier)
}

/** 一件已穿戴装备是否算进某套:印记要真、套要注册、且该槽在套的覆盖范围内 */
function countsAs(it: EquipmentInstance, def: EquipmentSetDef): boolean {
  if (it.setId !== def.id) return false
  return def.slots.includes(templateDef(it.templateId).slot)
}

/** 某套的有效件数 = 已穿戴里带该套印记的件数(套装本身境界专属,天然同色同级) */
function effectiveCount(equippedItems: EquipmentInstance[], def: EquipmentSetDef): number {
  let n = 0
  for (const it of equippedItems) if (countsAs(it, def)) n++
  return n
}

/**
 * 套装加成纯函数(唯一结算口径):统计**已穿戴**器件里各套的件数,
 * 够 2/4/6/8 才给对应档,同一套各档可叠加。
 *
 * 入参必须是已装备列表 —— 背包里 / 传世库里的器件不计数。
 * 返回的 mods 在 inventory store 并入 equipMods,战斗侧不另算。
 */
export function setBonusesActive(equippedItems: EquipmentInstance[]): StatMods {
  const out: Record<string, number> = {}
  for (const def of SET_BONUSES) {
    const count = effectiveCount(equippedItems, def)
    for (const tier of def.tiers) {
      if (count < tier.need) continue
      for (const [k, v] of Object.entries(tier.mods)) {
        out[k] = (out[k] ?? 0) + (v ?? 0)
      }
    }
  }
  return out
}

export interface SetProgressRow {
  def: EquipmentSetDef
  /** 当前有效件数(0~8) */
  count: number
  /** 各档是否已亮(与 def.tiers 同序) */
  tierActive: boolean[]
}

/** UI 用:每套的 x/8 进度与逐档亮灭(未激活档给灰字) */
export function setProgressRows(equippedItems: EquipmentInstance[]): SetProgressRow[] {
  return SET_BONUSES.map((def) => {
    const count = effectiveCount(equippedItems, def)
    return { def, count, tierActive: def.tiers.map((t) => count >= t.need) }
  })
}
