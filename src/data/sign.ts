import type { StatMods } from '@/types'
import { QUALITY_MAX_RANK } from './qualities'
import { MATERIALS } from './materials'
import { REGIONS } from './regions'
import { REGION_TRIBUTES } from './regionTributes'

// ============================================================
// 签名(仙品专属)。
//
// 需求口径:
//   · 仅**仙品**(rank5)装备可签;
//   · 签名 = 玩家自定义文字 + 等级(1 → +30),每级附加固定数值属性;
//   · 签名内容一经添加即**永久绑定单件** —— 不可重掷、不可传承、不可移除;
//   · 升阶消耗混元天晶(唯一来源:分解极品装备)。
//
// 与旧「档位(凡/灵/仙)+ 星级 + 重掷 + 传承」模型是两套东西,旧模型全删。
// ============================================================

/** 可签名的品质档:仙品(与 QUALITY_MAX_RANK 同一常量,不写裸 5) */
export const SIGN_REQUIRE_RANK = QUALITY_MAX_RANK
/** 签名等级上限 */
export const SIGN_MAX_LEVEL = 30
/** 一次升阶耗混元天晶颗数 */
export const SIGN_CRYSTAL_COST = 1
/** 混元天晶 materialId */
export const HUNYUAN_CRYSTAL_ID = 'm_hunyuan_crystal'
/** 自定义签名文字长度上限 */
export const SIGN_TEXT_MAX_LEN = 8
/** 分解产混元天晶的品质档:极品(rank4)—— 与 SIGN_REQUIRE_RANK 不同档,故签名有真实来源 */
export const SIGN_CRYSTAL_FROM_RANK = 4

/** 器铭:落签时可选记下的土贡出处。纯口味留痕,不另扣料、不加属性。 */
export interface SignTributeOffer {
  regionId: string
  regionName: string
  materialId: string
  materialName: string
  note: string
}

/**
 * 哪些地域的土贡可作为「器铭」落款。
 * 只认签名门土贡(m_hunyuan_crystal) —— 它的原用途就是落签料,
 * 器铭只是让这 1 颗天晶的来处留在器上,不另开第二种朱砂。
 */
export function signTributeOffers(): SignTributeOffer[] {
  const regionName = new Map(REGIONS.map((r) => [r.id, r.name] as const))
  const materialName = new Map(MATERIALS.map((m) => [m.id, m.name] as const))
  const out: SignTributeOffer[] = []
  for (const [regionId, rows] of Object.entries(REGION_TRIBUTES)) {
    for (const row of rows) {
      if (row.materialId !== HUNYUAN_CRYSTAL_ID) continue
      out.push({
        regionId,
        regionName: regionName.get(regionId) ?? regionId,
        materialId: row.materialId,
        materialName: materialName.get(row.materialId) ?? row.materialId,
        note: row.note
      })
    }
  }
  return out
}

/** 按地域取器铭落款;不是签名门土贡则返回 undefined */
export function signTributeOffer(regionId: string): SignTributeOffer | undefined {
  return signTributeOffers().find((o) => o.regionId === regionId)
}

/**
 * 每级签名附加的固定属性:三级三维各 +1%(满级 +30% 三维)。
 * 全部键在 StatKey 内,经装备 mods 唯一出口进战,不另开通道。
 */
export const SIGN_LEVEL_MODS: StatMods = { attackPct: 0.01, defensePct: 0.01, hpPct: 0.01 }

/** 某件是否满足签名门槛(仅仙品) */
export function canSignRank(rank: number): boolean {
  return rank >= SIGN_REQUIRE_RANK
}
