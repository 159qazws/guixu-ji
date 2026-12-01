import type { StatMods } from '@/types'

// 古宝:上古遗物的收集与养炼(借鉴参考游戏 gubao 系列:本体 / 套装 / 升级 / 额外属性)。
//
// 与既有三套「器」的分工(不重复):
//   · 装备套装(equipment)按境界配色、8 槽凑件 —— 随打随换的常规器;
//   · 法宝(artifacts)带主动技、只能带三件 —— 出手用的器;
//   · 古宝(gubao)是**跨境界的收藏**,四件一套、可养炼(升级)、养到一定层数再开「额外属性」。
//
// 四件事各有一处:
//   · 本体:激活(供奉)即得的常驻词条 base;
//   · 升级:养炼层数 refine(0~5),让本体词条按 refine 放大(见 core/gubao);
//   · 额外属性:养到 atRefine 层解锁的附加词条;
//   · 套装:同套集齐 2 / 4 件激活对应档(见 GUBAO_SETS)。
//
// 纪律:
//   · 本体 + 额外属性单条幅度≤0.05(与装备套装同档,不做第二条战力曲线);
//   · 加成合计只经 core/gubao 的 gubaoModsOf **唯一出口**,再经 player 注入位进面板;
//   · minMajor/fromTier 一律 ≤ MAX_MAJOR,门槛够得着才算数。

export interface GubaoDef {
  id: string
  name: string
  /** 所属套装 id */
  set: string
  /** 从哪一阶开始可得 */
  fromTier: number
  /** 本体:激活即得 */
  base: StatMods
  /** 额外属性:养到该层解锁 */
  extraAt: number
  extra: StatMods
  /** 一句风骨 */
  lore: string
}

export interface GubaoSetTier {
  /** 集齐几件激活 */
  need: number
  mods: StatMods
}

export interface GubaoSetDef {
  id: string
  name: string
  /** 套装名分 */
  kind: 'strike' | 'guard' | 'cultivate'
  lore: string
  tiers: GubaoSetTier[]
}

/** 养炼层数上限(升级封顶) */
export const GUBAO_REFINE_MAX = 5
/** 供奉宝位上限(同时可激活几件) */
export const GUBAO_SLOT_MAX = 4

export const GUBAO_SETS: GubaoSetDef[] = [
  {
    id: 'gs_taichu', name: '太初遗珍', kind: 'strike',
    lore: '开天那一斧落下的碎屑,握久了手心发烫。',
    tiers: [
      { need: 2, mods: { attackPct: 0.03 } },
      { need: 4, mods: { critRate: 0.03, critDamage: 0.1 } }
    ]
  },
  {
    id: 'gs_xuanhuang', name: '玄黄古器', kind: 'guard',
    lore: '玄黄未判时铸的器,沉得像背了半座山。',
    tiers: [
      { need: 2, mods: { defensePct: 0.03 } },
      { need: 4, mods: { damageReduction: 0.03, hpPct: 0.05 } }
    ]
  },
  {
    id: 'gs_guixu', name: '归墟秘宝', kind: 'cultivate',
    lore: '从归墟水里捞起,物件记得自己沉了多久。',
    tiers: [
      { need: 2, mods: { cultivationSpeed: 0.02 } },
      { need: 4, mods: { luck: 0.02, cultivationSpeed: 0.02 } }
    ]
  }
]

export const GUBAO: GubaoDef[] = [
  // —— 太初遗珍(征伐):本体偏攻 ——
  {
    id: 'gb_kaitian', name: '开天斧', set: 'gs_taichu', fromTier: 2,
    base: { attackPct: 0.02 }, extraAt: 3, extra: { attackPct: 0.02 },
    lore: '斧刃有一道劈痕,至今没合上。'
  },
  {
    id: 'gb_liangyi', name: '两仪尺', set: 'gs_taichu', fromTier: 3,
    base: { critRate: 0.02 }, extraAt: 3, extra: { critRate: 0.02 },
    lore: '量长量短,也量人心里的那杆秤。'
  },
  {
    id: 'gb_beiming', name: '北冥弓', set: 'gs_taichu', fromTier: 5,
    base: { attackPct: 0.02 }, extraAt: 4, extra: { critDamage: 0.1 },
    lore: '弦是冰拉成的,一响就化。'
  },
  {
    id: 'gb_kunwu', name: '昆吾剑', set: 'gs_taichu', fromTier: 7,
    base: { armorPen: 0.03 }, extraAt: 5, extra: { attackPct: 0.02 },
    lore: '剑上刻满名字,最后一个空着。'
  },

  // —— 玄黄古器(守御):本体偏防 ——
  {
    id: 'gb_xuanbi', name: '玄璧', set: 'gs_xuanhuang', fromTier: 2,
    base: { defensePct: 0.02 }, extraAt: 3, extra: { hpPct: 0.03 },
    lore: '璧中墨点,凑近了看像一只闭着的眼。'
  },
  {
    id: 'gb_huangding', name: '黄鼎', set: 'gs_xuanhuang', fromTier: 3,
    base: { hpPct: 0.03 }, extraAt: 3, extra: { defensePct: 0.02 },
    lore: '鼎里没煮过东西,却总腾着热气。'
  },
  {
    id: 'gb_zhenyue', name: '镇岳符', set: 'gs_xuanhuang', fromTier: 5,
    base: { damageReduction: 0.02 }, extraAt: 4, extra: { defensePct: 0.02 },
    lore: '符上的字是压出来的,不是写出来的。'
  },
  {
    id: 'gb_tuota', name: '托塔印', set: 'gs_xuanhuang', fromTier: 7,
    base: { defensePct: 0.03 }, extraAt: 5, extra: { damageReduction: 0.02 },
    lore: '印底下压着一方小天,天里还下着雨。'
  },

  // —— 归墟秘宝(修持):本体偏修速/气运 ——
  {
    id: 'gb_luanshi', name: '乱世铃', set: 'gs_guixu', fromTier: 2,
    base: { cultivationSpeed: 0.02 }, extraAt: 3, extra: { luck: 0.01 },
    lore: '摇一摇,屋里就静下来。'
  },
  {
    id: 'gb_chaosheng', name: '潮生螺', set: 'gs_guixu', fromTier: 3,
    base: { luck: 0.01 }, extraAt: 3, extra: { cultivationSpeed: 0.02 },
    lore: '螺里存着退潮的声音,听久了会想家。'
  },
  {
    id: 'gb_weiming', name: '未名简', set: 'gs_guixu', fromTier: 5,
    base: { cultivationSpeed: 0.02 }, extraAt: 4, extra: { dropRate: 0.01 },
    lore: '简上无名,读的人替它想了一个。'
  },
  {
    id: 'gb_zhuixu', name: '坠虚珠', set: 'gs_guixu', fromTier: 7,
    base: { luck: 0.02 }, extraAt: 5, extra: { cultivationSpeed: 0.02 },
    lore: '珠子往水里一放,就往下沉,沉不到底。'
  }
]

/** 跨越各阶,最高 fromTier 是 7 —— 与区域阶上限(12)留有富余 */
export const GUBAO_MAX_FROM_TIER = GUBAO.reduce((m, g) => Math.max(m, g.fromTier), 1)

export function gubaoDef(id: string): GubaoDef | undefined {
  return GUBAO.find((g) => g.id === id)
}

export function gubaoSetDef(id: string): GubaoSetDef | undefined {
  return GUBAO_SETS.find((s) => s.id === id)
}

/** 该区域阶可掉落的古宝池(出处闸:越低阶越只能得早期件) */
export function gubaoAtTier(tier: number): GubaoDef[] {
  const t = Math.max(1, Math.floor(tier))
  return GUBAO.filter((g) => g.fromTier <= t)
}

/** 某套的古宝 */
export function gubaoInSet(setId: string): GubaoDef[] {
  return GUBAO.filter((g) => g.set === setId)
}
