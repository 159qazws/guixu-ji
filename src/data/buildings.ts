import type { BuildingDef } from '@/types'
import { OFFLINE_CAP_HOURS, SPRING_YUAN_PER_HOUR } from './constants'
import { MATERIALS } from './materials'

// 洞府六建(原作七建的同构精简):
// 每座负责一条独立的产出/加成轴,离线结算与在线 tick 共用同一 effect 函数。
// 末位「灵泉台」是唯一一座**解锁在仙界**的建筑(§9.1),只为仙元力而设。

export const BUILDINGS: BuildingDef[] = [
  {
    id: 'mansion', name: '洞府', unlockMajor: 0, maxLevel: 5, costBase: 50,
    desc: '主殿扩境,离线可停更多岁月。',
    effectText: (lv) => `离线封顶 ${OFFLINE_CAP_HOURS[Math.min(Math.max(1, lv), OFFLINE_CAP_HOURS.length) - 1]} 小时`,
    mods: (lv) => ({ offlineEfficiency: 0.05 * lv })
  },
  {
    id: 'array', name: '聚灵阵', unlockMajor: 1, maxLevel: 9, costBase: 80,
    desc: '引地脉灵气,静坐效率倍增。',
    effectText: (lv) => `修行 +${(lv * 4)}% · 灵气回复 +${lv * 3}%`,
    mods: (lv) => ({ cultivationSpeed: 0.04 * lv, qiRegenPct: 0.03 * lv })
  },
  {
    id: 'alchemy', name: '炼丹炉', unlockMajor: 1, maxLevel: 9, costBase: 120,
    desc: '炉火不熄,丹药自成。等级决定能炼的丹。',
    effectText: (lv) => `丹炉 ${lv} 转:可炼 ${lv} 品及以下丹药`
  },
  {
    id: 'field', name: '灵田', unlockMajor: 0, maxLevel: 9, costBase: 40,
    desc: '种草采矿,细水长流。所出即炼丹炼器之料。',
    effectText: (lv) => lv <= 0
      ? '未建'
      : `每时 灵草 ${(lv * 2).toFixed(0)} · 矿石 ${(lv * 1.5).toFixed(0)} · 另产 ${fieldRankAt(lv)} 品灵材`
  },
  {
    id: 'library', name: '藏经阁', unlockMajor: 2, maxLevel: 9, costBase: 200,
    desc: '抄经悟道,道韵自生。',
    effectText: (lv) => `每时 道韵 ${(lv * 0.6).toFixed(1)}`
  },
  {
    id: 'lingquan', name: '灵泉台', unlockMajor: 9, maxLevel: 9, costBase: 500,
    desc: '仙界灵泉,日夜凝气化元。仙人阶跨关所需的仙元力皆出于此。',
    effectText: (lv) => lv <= 0
      ? '未建'
      : `每时 仙元力 ${springPerHour(lv).toFixed(2)}`
  }
]

export function buildingDef(id: string): BuildingDef | undefined {
  return BUILDINGS.find((b) => b.id === id)
}

/**
 * 灵泉台每时凝聚的仙元力(§9.1/§13.1)。
 * 纯函数、不掷骰 —— 在线 tick 与离线结算共用同一出口(离线 = 同函数 × 更长 dt)。
 */
export function springPerHour(lv: number): number {
  return lv > 0 ? lv * SPRING_YUAN_PER_HOUR : 0
}

/** 灵田每时产出(离线与在线同一出口,不允许多处写倍率) */
export function fieldPerHour(lv: number): { herb: number; ore: number } {
  return { herb: lv * 2, ore: lv * 1.5 }
}

/**
 * 灵田每时产出的**具体灵材**。
 *
 * 灵田原先只产抽象的 herb/ore 计数,而 30 件灵材的唯一来路是战斗掉落 ——
 * 于是「种」与「炼」之间断了一截:炼丹要的是具体灵材(见 pills.recipe.materials),
 * 灵田却给不出。这里把两段接上。
 *
 * 品阶沿用 loot.ts 的 tier→rank 口径(每两阶抬一品),不另造第二套 ——
 * 否则同一个境界,田里长的和怪身上掉的会是两个品级。
 *
 * 灵田偏产灵草(炼丹用),矿石出得少:田里长草是天经地义,刨出铁是意外之喜。
 * **确定性**产出:不掷骰。灵田是稳定进项,同等级每秒结果必须一致,
 * 否则「离线 = 同函数 × 更长 dt」这条纪律就破了。
 */
export function fieldMaterialPerHour(lv: number): Record<string, number> {
  if (lv <= 0) return {}
  const rank = fieldRankAt(lv)
  const out: Record<string, number> = {}
  const herb = rankMaterial('炼丹', rank)
  if (herb) out[herb] = lv * 0.6
  const ore = rankMaterial('炼器', rank)
  if (ore) out[ore] = lv * 0.25
  return out
}

/**
 * 灵田等级 → 可产材料品阶。
 * 1 级出 1 品,每 2 级抬一品,9 级封顶 5 品(与 loot 的「每两阶抬一品」同节奏)。
 */
export function fieldRankAt(lv: number): number {
  return Math.min(5, 1 + Math.floor(lv / 2))
}

/** 该用途下、该品阶的代表材料(表里同品阶有多件时取第一件,确定性) */
export function rankMaterial(use: string, rank: number): string | undefined {
  return MATERIALS.find((m) => m.use === use && m.rank === rank)?.id
}

export function libraryPerHour(lv: number): number {
  return lv * 0.6
}

// —— 建筑联动:孤楼不成院。两两建筑互相成全,产「单独谁都给不出」的副产 ——
// 纪律同 fieldMaterialPerHour:纯函数、不掷骰,在线 tick 与离线结算共用同一出口。

/** 丹田相济:每时丹材 = 该系数 × min(炼丹炉, 灵田)。联动看短板,只升一头不算成全 */
export const SYNERGY_HERB_PER_MIN = 0.3
/** 阵阁相生:每时道韵 = 该系数 × min(聚灵阵, 藏经阁) */
export const SYNERGY_DAO_PER_MIN = 0.2

export interface SynergyPerHour {
  /** 阵阁相生的每时道韵(阵与阁都 ≥1 级才有,否则 0) */
  dao: number
  /** 丹田相济的每时丹材(键为材料 id;炉与田都 ≥1 级才有,否则空) */
  mats: Record<string, number>
}

/**
 * 建筑联动副产(纯函数,在线与离线共用 —— 「离线 = 同函数 × 更长 dt」纪律)。
 *
 * ① 丹田相济:炼丹炉与灵田都立起来,炉火借田里长的药 —— 每时按 0.3×min(炉,田) 件,
 *    出 fieldRankAt(田) 品的丹材(品阶跟着田走,炉只管出力多少;同品阶取第一件,确定性)。
 * ② 阵阁相生:聚灵阵引气、藏经阁养神,每时道韵 +0.2×min(阵,阁)。
 *
 * 两处都取 min:联动看的是短板 —— 只升一头,另一头闲着,不算成全。
 */
export function synergyPerHour(levels: Record<string, number>): SynergyPerHour {
  const fieldLv = levels['field'] ?? 0
  const alchemyLv = levels['alchemy'] ?? 0
  const arrayLv = levels['array'] ?? 0
  const libraryLv = levels['library'] ?? 0
  const mats: Record<string, number> = {}
  if (alchemyLv > 0 && fieldLv > 0) {
    const herb = rankMaterial('炼丹', fieldRankAt(fieldLv))
    if (herb) mats[herb] = SYNERGY_HERB_PER_MIN * Math.min(alchemyLv, fieldLv)
  }
  const dao = arrayLv > 0 && libraryLv > 0 ? SYNERGY_DAO_PER_MIN * Math.min(arrayLv, libraryLv) : 0
  return { dao, mats }
}

/** 洞府等级 → 离线封顶小时 */
export function offlineCapHours(lv: number): number {
  return OFFLINE_CAP_HOURS[Math.min(Math.max(1, lv), OFFLINE_CAP_HOURS.length) - 1]
}
