// 名场地图 —— 规格书 §10.2 的主线节点场景 + 地狱难度层。
//
// 为什么单独成表、不并入 data/tables/maps 的 MAPS:
//   · MAPS 是「12 阶 × 每阶 4 张」的挂机/离线结算主链,maps.spec 硬守每阶恰好 4 张、
//     tables.spec 硬守共 48 张 —— 名场是剧情节点,塞进去会同时破坏解锁链语义与两条断言;
//   · 名场不参与离线结算,它是一次「到此一游」+ 一场地狱层硬仗,生命周期与挂机图不同。
//
// 解锁口径与主线同一条:先通关所属章节(见 core/mainline.chapterProgress),再看大境界。
// 数值纪律:规格书 §10.2 细表不在仓库,本表的倍率/门票/奖励按既有尺子自配平并标 [自配平]:
//   · 灵石一律走 stoneByTier(tier, N),不另立第二套价格曲线;
//   · 修为按 mapYields(tier).expPerBattle × 场数折算,与挂机图同源;
//   · 地狱层门票/产出比 = reward.stoneN / entryStoneN,统一落在秘境的 7×~18× 窄带内。
//
// 2026-11-05 追加:
//   · 地狱层拆三重(hell + hellDeep),逐重解锁;
//   · 每地接一张**可探索小图**:专属地形权重 / 际遇标签 / 小怪池 / 关主,
//     格子引擎仍走 core/gridExplore 的唯一出口,本表只放配置。

import type { GridCellType, RegionDef } from '@/types'

export interface NamedMapReward {
  /** 修为:按本图阶的每场经验 × 这个「场数」折算 */
  expBattles: number
  /** 灵石:stoneByTier(tier, stoneN) */
  stoneN: number
  /** 道韵 */
  wudao: number
  /** 保底装备品质档(1~5;0/缺省 = 不给) */
  equipRank?: number
}

/** 地狱难度层:同一处名场,换一场更硬的仗 */
export interface NamedMapHell {
  /** 最低大境界(通常比游历门槛高一档) */
  minMajor: number
  /** 敌人强度倍率(单场;与秘境 makeEnemySnap 的 danger 同一口径) */
  dangerMult: number
  /** 门票 = stoneByTier(tier, entryStoneN) */
  entryStoneN: number
  reward: NamedMapReward
}

/**
 * 名场可探索小图:一区域 = 一关的既有格子口径,缩成 4×3 的小图。
 * 地形/权重/际遇/小怪/关主逐地写表 —— 六处名场各有各的走法,不是同一张图换皮。
 */
export interface NamedMapExplore {
  cols: number
  rows: number
  danger: 1 | 2 | 3 | 4 | 5
  /** 地形短名(探索页抬头):落到具体物件 */
  terrain: string
  /** 掷型权重(总和 1;start/boss 固定,不在表内) */
  weights: Array<{ type: Exclude<GridCellType, 'start' | 'boss'>; weight: number }>
  /** 际遇标签:复用既有事件池,不新写第二套际遇 */
  eventTags: string[]
  /** 小怪池(同阶既有敌人) */
  enemies: string[]
  /** 关主(同阶既有首领) */
  boss: string
}

export interface NamedMapDef {
  id: string
  name: string
  /** 需通关的主线章号(与 data/chapters 对应) */
  chapter: number
  /** 奖励品阶:决定敌人档、灵石尺、装备档次 */
  tier: number
  /** 游历最低大境界 */
  minMajor: number
  /** 一句话说明这地方是什么 */
  desc: string
  /** 地志:40 字内、落到具体物件(与挂机图同一写法纪律) */
  lore: string
  visit: NamedMapReward
  /** 地狱一重(默认层:旧档与旧调用都从这里进) */
  hell: NamedMapHell
  /** 地狱二重、三重:逐层解锁,门槛 / 危险 / 门票 / 奖励逐重递增 */
  hellDeep: NamedMapHell[]
  /** 游历之后可探的小图:专属地形 / 事件标签 / 小怪 / 关主 */
  explore: NamedMapExplore
}

/** 游历奖励的统一口径:一次「到此一游」给一份盘缠,不是副本产出 */
const visitReward = (tier: number): NamedMapReward => ({
  expBattles: 40,
  stoneN: 40,
  wudao: 3 * tier
})

/** 地狱层奖励的统一口径:门票 10 份,产出 100 份 → 10×,落在秘境窄带内 */
const hellReward = (tier: number): NamedMapReward => ({
  expBattles: 200,
  stoneN: 100,
  wudao: 10,
  equipRank: Math.min(5, 1 + Math.floor(tier / 2))
})

export const NAMED_MAPS: NamedMapDef[] = [
  {
    id: 'ng_daoyiyuan',
    name: '道一院',
    chapter: 1,
    tier: 2,
    minMajor: 0,
    desc: '讲道之所。历代讲主在此参详同一句经文,却各有各的解法。',
    lore: '院中讲席空着,蒲团上的凹痕还热。墙上挂着历代讲主的戒尺,最旧那根断成两截。',
    visit: visitReward(2),
    hell: { minMajor: 2, dangerMult: 1.6, entryStoneN: 10, reward: hellReward(2) },
    hellDeep: [
      {
        minMajor: 3, dangerMult: 2.0, entryStoneN: 20,
        reward: { expBattles: 360, stoneN: 200, wudao: 18, equipRank: 3 }
      },
      {
        minMajor: 4, dangerMult: 2.4, entryStoneN: 30,
        reward: { expBattles: 520, stoneN: 300, wudao: 26, equipRank: 4 }
      }
    ],
    explore: {
      cols: 4, rows: 3, danger: 1, terrain: '空讲席 · 断戒尺',
      weights: [
        { type: 'battle', weight: 0.22 }, { type: 'elite', weight: 0.08 },
        { type: 'event', weight: 0.22 }, { type: 'chest', weight: 0.12 },
        { type: 'buff', weight: 0.12 }, { type: 'debuff', weight: 0.06 },
        { type: 'lore', weight: 0.18 }
      ],
      eventTags: ['karma'], enemies: ['e_snake', 'e_boulder'], boss: 'e_snakelord'
    }
  },
  {
    id: 'ng_lianqige',
    name: '炼器阁',
    chapter: 2,
    tier: 4,
    minMajor: 2,
    desc: '聚四方之材,一炉一器。炉主的名字刻在墙上,器成即封炉。',
    lore: '炉火三百年没熄。墙上留着历任炉主的名字,最后一个名字刻到一半,凿子还插着。',
    visit: visitReward(4),
    hell: { minMajor: 4, dangerMult: 1.7, entryStoneN: 10, reward: hellReward(4) },
    hellDeep: [
      {
        minMajor: 5, dangerMult: 2.1, entryStoneN: 20,
        reward: { expBattles: 360, stoneN: 200, wudao: 18, equipRank: 4 }
      },
      {
        minMajor: 6, dangerMult: 2.5, entryStoneN: 30,
        reward: { expBattles: 520, stoneN: 300, wudao: 26, equipRank: 5 }
      }
    ],
    explore: {
      cols: 4, rows: 3, danger: 2, terrain: '炉火 · 半截凿名',
      weights: [
        { type: 'battle', weight: 0.28 }, { type: 'elite', weight: 0.10 },
        { type: 'event', weight: 0.14 }, { type: 'chest', weight: 0.22 },
        { type: 'buff', weight: 0.12 }, { type: 'debuff', weight: 0.06 },
        { type: 'lore', weight: 0.08 }
      ],
      eventTags: ['wild', 'fortune'], enemies: ['e_fox', 'e_stonetroll'], boss: 'e_foxmother'
    }
  },
  {
    id: 'ng_youjinfeng',
    name: '幽禁峰',
    chapter: 3,
    tier: 6,
    minMajor: 4,
    desc: '囚禁之所。铁链锁的从来不是人,是没人肯认的那段旧事。',
    lore: '峰顶铁链垂到云里。守峰人说锁着的人早走了,链子是自己往下坠的。',
    visit: visitReward(6),
    hell: { minMajor: 6, dangerMult: 1.8, entryStoneN: 10, reward: hellReward(6) },
    hellDeep: [
      {
        minMajor: 7, dangerMult: 2.2, entryStoneN: 20,
        reward: { expBattles: 360, stoneN: 200, wudao: 18, equipRank: 5 }
      },
      {
        minMajor: 8, dangerMult: 2.6, entryStoneN: 30,
        reward: { expBattles: 520, stoneN: 300, wudao: 26, equipRank: 5 }
      }
    ],
    explore: {
      cols: 4, rows: 3, danger: 3, terrain: '铁链垂云 · 守峰人',
      weights: [
        { type: 'battle', weight: 0.26 }, { type: 'elite', weight: 0.14 },
        { type: 'event', weight: 0.12 }, { type: 'chest', weight: 0.10 },
        { type: 'buff', weight: 0.06 }, { type: 'debuff', weight: 0.20 },
        { type: 'lore', weight: 0.12 }
      ],
      eventTags: ['ghost'], enemies: ['e_rakshasa', 'e_asura'], boss: 'e_rakshak'
    }
  },
  {
    id: 'ng_yaoling',
    name: '妖领',
    chapter: 4,
    tier: 8,
    minMajor: 6,
    desc: '万妖之领。一道令旗压着十万山,旗在谁手,妖便听谁。',
    lore: '十万妖山只认一道令。令旗插在正中石台上,旗面没有字,只有爪印。',
    visit: visitReward(8),
    hell: { minMajor: 8, dangerMult: 1.9, entryStoneN: 10, reward: hellReward(8) },
    hellDeep: [
      {
        minMajor: 9, dangerMult: 2.3, entryStoneN: 20,
        reward: { expBattles: 360, stoneN: 200, wudao: 18, equipRank: 5 }
      },
      {
        minMajor: 10, dangerMult: 2.7, entryStoneN: 30,
        reward: { expBattles: 520, stoneN: 300, wudao: 26, equipRank: 5 }
      }
    ],
    explore: {
      cols: 4, rows: 3, danger: 4, terrain: '十万妖山 · 无字令旗',
      weights: [
        { type: 'battle', weight: 0.38 }, { type: 'elite', weight: 0.22 },
        { type: 'event', weight: 0.10 }, { type: 'chest', weight: 0.08 },
        { type: 'buff', weight: 0.06 }, { type: 'debuff', weight: 0.10 },
        { type: 'lore', weight: 0.06 }
      ],
      eventTags: ['wild', 'battle'], enemies: ['e_law', 'e_dharma'], boss: 'e_dharmaK'
    }
  },
  {
    id: 'ng_qingmuge',
    name: '青木阁',
    chapter: 4,
    tier: 10,
    minMajor: 8,
    desc: '账房与书阁合一。这里的书不借,只抵;还不上,就拿名字来顶。',
    lore: '阁中架着一排青木简。简上记的不是功法,是一笔一笔欠下的账。',
    visit: visitReward(10),
    hell: { minMajor: 10, dangerMult: 2.0, entryStoneN: 10, reward: hellReward(10) },
    hellDeep: [
      {
        minMajor: 11, dangerMult: 2.4, entryStoneN: 20,
        reward: { expBattles: 360, stoneN: 200, wudao: 18, equipRank: 5 }
      },
      {
        minMajor: 11, dangerMult: 2.8, entryStoneN: 30,
        reward: { expBattles: 520, stoneN: 300, wudao: 26, equipRank: 5 }
      }
    ],
    explore: {
      cols: 4, rows: 3, danger: 4, terrain: '青木简 · 一列欠账',
      weights: [
        { type: 'battle', weight: 0.20 }, { type: 'elite', weight: 0.08 },
        { type: 'event', weight: 0.26 }, { type: 'chest', weight: 0.14 },
        { type: 'buff', weight: 0.08 }, { type: 'debuff', weight: 0.10 },
        { type: 'lore', weight: 0.14 }
      ],
      eventTags: ['karma', 'fortune'], enemies: ['e_immortalservant', 'e_riverguard'], boss: 'e_riverlord'
    }
  },
  {
    id: 'ng_meifuxiang',
    name: '美妇乡',
    chapter: 5,
    tier: 12,
    minMajor: 10,
    desc: '水乡多女子。她们等的人都没回来,可门口的第二双鞋总是干净的。',
    lore: '乡里全是女子,门口都摆着两双鞋。问起男主人,她们只笑笑,说还没回来。',
    visit: visitReward(12),
    hell: { minMajor: 10, dangerMult: 2.1, entryStoneN: 10, reward: hellReward(12) },
    hellDeep: [
      {
        minMajor: 11, dangerMult: 2.5, entryStoneN: 20,
        reward: { expBattles: 360, stoneN: 200, wudao: 18, equipRank: 5 }
      },
      {
        minMajor: 11, dangerMult: 2.9, entryStoneN: 30,
        reward: { expBattles: 520, stoneN: 300, wudao: 26, equipRank: 5 }
      }
    ],
    explore: {
      cols: 4, rows: 3, danger: 5, terrain: '双鞋 · 水巷空桌',
      weights: [
        { type: 'battle', weight: 0.18 }, { type: 'elite', weight: 0.06 },
        { type: 'event', weight: 0.22 }, { type: 'chest', weight: 0.10 },
        { type: 'buff', weight: 0.10 }, { type: 'debuff', weight: 0.08 },
        { type: 'lore', weight: 0.26 }
      ],
      eventTags: ['water', 'ghost'], enemies: ['e_blankface', 'e_lawless'], boss: 'e_side_namelessking'
    }
  }
]

export function namedMapDef(id: string): NamedMapDef | undefined {
  return NAMED_MAPS.find((m) => m.id === id)
}

/** 按主线章放出的名场(未通关的章不提前露出) */
export function namedMapsOfChapter(chapter: number): NamedMapDef[] {
  return NAMED_MAPS.filter((m) => m.chapter === chapter)
}

/** 地狱层总数(一重 + 深表长度) */
export function hellLayerCount(def: NamedMapDef): number {
  return 1 + def.hellDeep.length
}

/** 取某一重地狱层(0 = 一重);层号越界返回 undefined */
export function hellLayerOf(def: NamedMapDef, layer = 0): NamedMapHell | undefined {
  if (!Number.isInteger(layer) || layer < 0) return undefined
  if (layer === 0) return def.hell
  return def.hellDeep[layer - 1]
}

/** 层名的中文写法:地狱一重 / 二重 / 三重 */
export function hellLayerName(layer: number): string {
  return ['一重', '二重', '三重', '四重'][layer] ?? `${layer + 1}重`
}

/**
 * 地狱层进度键:一重记名场原名(旧档与旧测试原样兼容),
 * 二重起记 `${id}#2`、`${id}#3`(与一重区分,同一世可逐重记一次)。
 */
export function hellKey(id: string, layer = 0): string {
  return layer <= 0 ? id : `${id}#${layer + 1}`
}

/** 反解进度键;id 不存在或重数越界返回 undefined(存档自愈用) */
export function parseHellKey(key: string): { def: NamedMapDef; layer: number } | undefined {
  const hash = key.indexOf('#')
  if (hash < 0) {
    const def = namedMapDef(key)
    return def ? { def, layer: 0 } : undefined
  }
  const def = namedMapDef(key.slice(0, hash))
  if (!def) return undefined
  const n = Number(key.slice(hash + 1))
  if (!Number.isInteger(n) || n < 2 || n > hellLayerCount(def)) return undefined
  return { def, layer: n - 1 }
}

// ---------- 名场可探索小图:伪区域 ----------
//
// 格子引擎认的是 RegionDef(regionId → RegionDef)。名场不进 REGIONS(它们是剧情节点,
// 不是主线链的一环),而是以 `nm:<mapId>` 的伪区域交给同一套引擎:
//   · 不解锁链、不进章节收束、不接下一域;
//   · 尺寸 / 掷型权重 / 际遇标签 / 小怪 / 关主全部来自本表的 explore 配置。

export const NAMED_EXPLORE_PREFIX = 'nm:'

/** 名场 id → 伪区域 id */
export function namedExploreRegionId(mapId: string): string {
  return `${NAMED_EXPLORE_PREFIX}${mapId}`
}

/** 伪区域 id → 名场 id(不是名场探索则 undefined) */
export function namedExploreMapId(regionId: string): string | undefined {
  if (!regionId.startsWith(NAMED_EXPLORE_PREFIX)) return undefined
  const id = regionId.slice(NAMED_EXPLORE_PREFIX.length)
  return namedMapDef(id) ? id : undefined
}

/**
 * 伪区域:phase 只为让格子引擎与既有视图原样复用。
 * side=true —— 不进主线链、不计章末收束;chapter/index 仍记名场归属,便于抬头显示。
 */
export function namedExploreRegionDef(regionId: string): RegionDef | undefined {
  const mapId = namedExploreMapId(regionId)
  const def = mapId ? namedMapDef(mapId) : undefined
  if (!def) return undefined
  return {
    id: regionId,
    name: def.name,
    desc: def.desc,
    tier: def.tier,
    minMajor: def.minMajor,
    danger: def.explore.danger,
    enemies: def.explore.enemies,
    boss: def.explore.boss,
    eventTags: def.explore.eventTags,
    chapter: def.chapter,
    index: 0,
    side: true,
    gridSize: { cols: def.explore.cols, rows: def.explore.rows },
    gridWeights: def.explore.weights,
    terrain: def.explore.terrain
  }
}
