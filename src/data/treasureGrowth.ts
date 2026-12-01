import type { StatKey } from '@/types'
import { TEMPER_CAP_BASE, TEMPER_CAP_MAX, REFORGE_STONE_COST, TIANJI_STONE_ID, TEMPER_HIDDEN_STEPS } from '@/data/temper'
import { TREASURE_MAX_LV } from '@/data/tables/battleConst'

// ============================================================
// 法宝成长链(§6.2–6.5)。
//
// 本作把 §6.1 那九件核心法宝落成**可佩戴的法宝技能**(见 data/artifactSkills),
// 本条成长链就挂在「已寻获的那件法宝」上 —— 一件法宝一份成长账:
//   §6.2 等级(≤35) / 配件(主技能+1、淬炼抬气血) / 秘籍(主技能+1、淬炼抬真元) / 归元
//   §6.3 灌魔:主技能(≤3,连配件秘籍理论上限 5) + 子技能(≤6)
//   §6.4 血练:方向 × 进度,可失败、有上限,方向满了换向直至全满
//
// 数值来源分两类,注释里逐条标 [规格] 与 [自配平]:
//   [规格] 规格书给了明确数字(上限/保底/节点),原样落位;
//   [自配平] 规格书未给(§22「需你自配平的部分」),按等价体验定值,只在**本表**里改。
//
// 红线:业务代码不出现魔法数字 —— 所有消耗与系数一律从这里取。
// ============================================================

// ---------- §6.2 等级与淬炼 ----------

/** [规格 §6.2] 法宝等级上限(与 battleConst.TREASURE_MAX_LV 同源) */
export const TREASURE_LV_MAX = TREASURE_MAX_LV
/** [自配平] 每级法宝等级抬主技能伤害的比例(35 级 ≈ +70%) */
export const TREASURE_LV_DMG_PER_LV = 0.02
/** [自配平] 升 1 级法宝等级耗灵石的石价基数(走 stoneByTier 同一把尺) */
export const TREASURE_LV_STONE_N = 200

/** [规格 §6.2] 配件/秘籍 淬炼上限:初始 30 → 天机重铸石拓至 40(与装备同尺) */
export const TREASURE_TEMPER_CAP_BASE = TEMPER_CAP_BASE
export const TREASURE_TEMPER_CAP_MAX = TEMPER_CAP_MAX
/** [规格 §6.2] 配件/秘籍 淬炼 10 / 20 / 40 各激活一条隐藏属性 —— 与装备淬炼同节点同词条 */
export const TREASURE_TEMPER_HIDDEN_STEPS = TEMPER_HIDDEN_STEPS
/** [规格 §6.2] 归元一次耗归元灵玉颗数 */
export const TREASURE_GUIYUAN_COST = 1
/** [规格 §6.2] 配件/秘籍 拓淬炼上限一次耗天机重铸石颗数(与装备重铸同尺) */
export const TREASURE_REFORGE_STONE_COST = REFORGE_STONE_COST

/** [自配平] 配件每级淬炼给主角气血的百分比(40 级 ≈ +24%) */
export const TREASURE_PART_HP_PCT_PER_LV = 0.006
/** [自配平] 秘籍每级淬炼给主角真元的点数(40 级 ≈ +6000,约多 3 次技能) */
export const TREASURE_MANUAL_YUAN_PER_LV = 150
/** [自配平] 淬炼 1 级耗灵石的石价基数 */
export const TREASURE_TEMPER_STONE_N = 120

// ---------- §6.3 灌魔 ----------

/** [规格 §6.3] 灌魔主技能等级上限 */
export const TREASURE_MAIN_LV_MAX = 3
/** [规格 §6.3] 主技能理论上限:灌魔 3 + 配件 1 + 秘籍 1 */
export const TREASURE_MAIN_LV_CAP = 5
/** [规格 §6.3] 配件装备后主技能 +1 级 */
export const TREASURE_PART_MAIN_BONUS = 1
/** [规格 §6.3] 秘籍装备后主技能 +1 级 */
export const TREASURE_MANUAL_MAIN_BONUS = 1
/** [规格 §6.3] 子技能最多 6 个 */
export const TREASURE_SUB_MAX = 6
/** [规格 §6.3] 太一密文石保底:刷满 150 块主技能必到 3 级 */
export const TREASURE_MIWEN_GUARANTEE = 150
/** [自配平] 太一密文石每块的小概率提级(未满 150 也有机会) */
export const TREASURE_MIWEN_CHANCE = 0.02
/** [自配平] 灌魔1 一次耗太一石颗数 */
export const TREASURE_GUMO1_STONE_COST = 1
/** [自配平] 灌魔2 一次耗玄真石颗数 */
export const TREASURE_GUMO2_STONE_COST = 1
/** [自配平] 主技能每高 1 级,控制能力值 +15%(决定能否越过高抗性 BOSS) */
export const TREASURE_MAIN_LV_CONTROL_PER_LV = 0.15
/** [自配平] 主技能每高 1 级,伤害系数 +12% */
export const TREASURE_MAIN_LV_DMG_PER_LV = 0.12

// ---------- §6.4 血练 ----------

/** [规格 §6.4] 血练每个方向练满所需的点数 */
export const TREASURE_BLOOD_CAP = 10
/** [自配平] 血练2 一次尝试的成功率(可能失败;失败也耗材料) */
export const TREASURE_BLOOD_SUCCESS = 0.6
/** [自配平] 血练1 换向一次耗法宝魂魄颗数 */
export const TREASURE_BLOOD_SOUL_COST = 1
/** [自配平] 血练2 一次耗法宝魂魄颗数 */
export const TREASURE_BLOOD_TRAIN_SOUL_COST = 1

// ---------- §6.5 资源链:法宝附件 → 法宝魂魄 ----------

/** [自配平] 炼魂一次耗法宝附件颗数(规格只给「附件 → 魂魄」这条链,未给配比) */
export const TREASURE_REFINE_FUJIAN_COST = 3

/** 血练方向(§6.4 前期四项核心 → 后期五类抗性) */
export type BloodDir = 'attack' | 'defense' | 'hp' | 'yuan' | 'stun' | 'weaken' | 'charm' | 'sleep' | 'seal'

export interface BloodDirDef {
  id: BloodDir
  name: string
  /** 落在哪个属性键上(null = 真元,走快照 yuan 而非面板 mods) */
  key: StatKey | null
  /** 每点进度给的量(比例或点数) */
  per: number
  phase: 'core' | 'resist'
}

export const BLOOD_DIRS: BloodDirDef[] = [
  { id: 'attack', name: '攻击', key: 'attackPct', per: 0.015, phase: 'core' },
  { id: 'defense', name: '防御', key: 'defensePct', per: 0.015, phase: 'core' },
  { id: 'hp', name: '气血', key: 'hpPct', per: 0.015, phase: 'core' },
  { id: 'yuan', name: '真元', key: null, per: 150, phase: 'core' },
  { id: 'stun', name: '抗震慑', key: 'stunResist', per: 0.01, phase: 'resist' },
  { id: 'weaken', name: '抗虚弱', key: 'weakenResist', per: 0.01, phase: 'resist' },
  { id: 'charm', name: '抗魅惑', key: 'charmResist', per: 0.01, phase: 'resist' },
  { id: 'sleep', name: '抗昏睡', key: 'sleepResist', per: 0.01, phase: 'resist' },
  { id: 'seal', name: '抗禁法', key: 'sealResist', per: 0.01, phase: 'resist' }
]

export function bloodDirDef(id: BloodDir): BloodDirDef {
  return BLOOD_DIRS.find((d) => d.id === id) ?? BLOOD_DIRS[0]
}

/** 法宝耗材 id(§6.5 资源链;名称见 data/materials) */
export const TAIYI_STONE_ID = 'm_taiyi_stone'
export const XUANZHEN_STONE_ID = 'm_xuanzhen_stone'
export const MIWEN_STONE_ID = 'm_miwen_stone'
/** 法宝附件:门派禁地掉落,可在 cultivation.refineSoul 炼成法宝魂魄(§6.5) */
export const TREASURE_FUJIAN_ID = 'm_fabao_fujian'
export const TREASURE_SOUL_ID = 'm_treasure_soul'
export const TREASURE_SHAHUA_ID = 'm_shahua'
export const TREASURE_ZHICHI_ID = 'm_zhichi'
export const GUIYUAN_JADE_ID = 'm_guiyuan_jade'
/** 拓淬炼上限用的天机重铸石(与装备淬炼同一件) */
export const TREASURE_TIANJI_STONE_ID = TIANJI_STONE_ID

// ---------- 成长账 ----------

/** 配件 / 秘籍 共用的一份附件账 */
export interface TreasureAttachment {
  /** 是否已装备(装备后主技能 +1 级) */
  on: boolean
  /** 淬炼等级 */
  temper: number
  /** 淬炼上限(30→40) */
  cap: number
}

/** 一件法宝的成长账 */
export interface TreasureGrowth {
  /** 法宝等级 1..35 */
  lv: number
  /** 灌魔主技能等级 1..3 */
  mainLv: number
  /** 已灌入的子技能 id(≤6) */
  subs: string[]
  /** 太一密文石累计投入(150 保底) */
  miwenCount: number
  part: TreasureAttachment
  manual: TreasureAttachment
  /** 当前血练方向 */
  bloodDir: BloodDir
  /** 各方向已练进度 0..TREASURE_BLOOD_CAP */
  blood: Record<BloodDir, number>
}

/** 空附件(未装备、0 级、初始上限) */
export function freshAttachment(): TreasureAttachment {
  return { on: false, temper: 0, cap: TREASURE_TEMPER_CAP_BASE }
}

/** 空血练进度表 */
function emptyBlood(): Record<BloodDir, number> {
  const out = {} as Record<BloodDir, number>
  for (const d of BLOOD_DIRS) out[d.id] = 0
  return out
}

/** 一件法宝刚入手时的成长账 */
export function freshTreasureGrowth(): TreasureGrowth {
  return {
    lv: 1,
    mainLv: 1,
    subs: [],
    miwenCount: 0,
    part: freshAttachment(),
    manual: freshAttachment(),
    bloodDir: 'attack',
    blood: emptyBlood()
  }
}
