import type { StatMods } from '@/types'

// 神台·神通(借鉴参考游戏 shentai 系列:神通升级 + 组合)。
//
// 与既有几套「技」的分工(不重复):
//   · 功法(gongfa)是修出来的主干,主修/辅修制;
//   · 法宝(artifacts)带主动技、只能带三件;
//   · 神通(shentong)是**安于神台**的术法:台位有限、可升级、同台凑「组合」再得一层。
//
// 四件事各有一处:
//   · 本体:神通自带的常驻词条 base(安上台才计);
//   · 升级:每升一级叠一层 perLevel,封顶 maxLevel(见 core/shentai 的唯一结算);
//   · 组合:台上同时安着某几门神通,则激活对应组合档(见 SHENTAI_COMBOS);
//   · 出处:只从各地首领身上夺得(见 core/loot)。
//
// 纪律:本体 + 每级幅度都小(长线横向扩展,不做第二条战力曲线);minMajor/fromTier ≤ MAX_MAJOR。

export interface ShentongDef {
  id: string
  name: string
  /** 从哪一阶开始可得 */
  fromTier: number
  /** 本体:安上台即得 */
  base: StatMods
  /** 每升一级叠加的词条 */
  perLevel: StatMods
  /** 升级封顶 */
  maxLevel: number
  /** 一句来历 */
  lore: string
}

export interface ShentaiComboDef {
  id: string
  name: string
  /** 需同台凑齐的神通 id */
  members: string[]
  mods: StatMods
  lore: string
}

/** 神台台位上限(同时可安几门神通) */
export const SHENTAI_SLOT_MAX = 3

export const SHENTONG: ShentongDef[] = [
  // —— 初期神通(二阶起可得) ——
  {
    id: 'st_zhenyan', name: '真言印', fromTier: 2,
    base: { attackPct: 0.02 }, perLevel: { attackPct: 0.01 }, maxLevel: 5,
    lore: '一个字压下去,比剑重。'
  },
  {
    id: 'st_ningxi', name: '凝息诀', fromTier: 2,
    base: { hpPct: 0.03 }, perLevel: { hpPct: 0.01 }, maxLevel: 5,
    lore: '息止了,伤就慢下来了。'
  },
  {
    id: 'st_jingxin', name: '静心咒', fromTier: 3,
    base: { cultivationSpeed: 0.02 }, perLevel: { cultivationSpeed: 0.01 }, maxLevel: 5,
    lore: '念到第三遍,屋里的风就停了。'
  },

  // —— 中期神通(四~六阶) ——
  {
    id: 'st_jinxian', name: '金仙指', fromTier: 4,
    base: { armorPen: 0.03 }, perLevel: { armorPen: 0.01 }, maxLevel: 5,
    lore: '指节一叩,护体真气像纸一样破。'
  },
  {
    id: 'st_yulei', name: '御雷法', fromTier: 5,
    base: { critRate: 0.02 }, perLevel: { critRate: 0.01 }, maxLevel: 5,
    lore: '雷在掌里转,不肯落下去。'
  },
  {
    id: 'st_huanmu', name: '幻木遁', fromTier: 6,
    base: { speed: 3 }, perLevel: { speed: 2 }, maxLevel: 5,
    lore: '树影一晃,人就换了地方。'
  },

  // —— 后期神通(七阶起) ——
  {
    id: 'st_guiyuan', name: '归元印', fromTier: 7,
    base: { damageReduction: 0.02 }, perLevel: { damageReduction: 0.01 }, maxLevel: 5,
    lore: '打来的力道,兜一圈又还回去。'
  },
  {
    id: 'st_wuxiang', name: '无相咒', fromTier: 8,
    base: { luck: 0.01 }, perLevel: { luck: 0.01 }, maxLevel: 5,
    lore: '念着念着,敌人找不着你。'
  },
  {
    id: 'st_zhaixing', name: '摘星手', fromTier: 9,
    base: { critDamage: 0.1 }, perLevel: { critDamage: 0.05 }, maxLevel: 5,
    lore: '手探进夜里,摘下一颗走。'
  }
]

export const SHENTAI_COMBOS: ShentaiComboDef[] = [
  {
    id: 'sc_moke', name: '默科相生', members: ['st_zhenyan', 'st_jingxin'],
    mods: { attackPct: 0.02, cultivationSpeed: 0.02 },
    lore: '一压一静,修为与杀力同长。'
  },
  {
    id: 'sc_leimu', name: '雷木合鸣', members: ['st_yulei', 'st_huanmu'],
    mods: { critRate: 0.02, speed: 3 },
    lore: '雷借木势,木随雷走。'
  },
  {
    id: 'sc_guiwu', name: '归无相印', members: ['st_guiyuan', 'st_wuxiang'],
    mods: { damageReduction: 0.02, luck: 0.01 },
    lore: '归于无相,打不着的,也伤不了。'
  },
  {
    id: 'sc_sanqing', name: '三清同辉', members: ['st_zhenyan', 'st_jinxian', 'st_zhaixing'],
    mods: { attackPct: 0.03, critRate: 0.02, critDamage: 0.1 },
    lore: '印、指、手一齐落下,像三个人。'
  }
]

export const SHENTONG_MAX_FROM_TIER = SHENTONG.reduce((m, s) => Math.max(m, s.fromTier), 1)

export function shentongDef(id: string): ShentongDef | undefined {
  return SHENTONG.find((s) => s.id === id)
}

export function shentaiComboDef(id: string): ShentaiComboDef | undefined {
  return SHENTAI_COMBOS.find((c) => c.id === id)
}

/** 该区域阶可掉落的神通池(出处闸) */
export function shentongAtTier(tier: number): ShentongDef[] {
  const t = Math.max(1, Math.floor(tier))
  return SHENTONG.filter((s) => s.fromTier <= t)
}
