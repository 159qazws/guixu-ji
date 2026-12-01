import type { FameGate, ForbiddenDungeonDef, SectSlotType, SectTier, StatMods } from '@/types'
import { DAY_MS, TZ_OFFSET_MS } from '@/core/daily'
import {
  GUIYUAN_JADE_ID, MIWEN_STONE_ID, TAIYI_STONE_ID, TREASURE_FUJIAN_ID, TREASURE_SHAHUA_ID,
  TREASURE_SOUL_ID, TREASURE_ZHICHI_ID, XUANZHEN_STONE_ID
} from '@/data/treasureGrowth'

// 宗门:世界的另一面 —— 前六章都在讲「你一个人怎么变强」,
// 宗门要回答的是「你站在谁那边」。所以它有两半:
//   ① 归属:拜入哪一门,得它的理念、门规、以及一份拜入即得的常驻词条;
//   ② 经营:以贡献换功法与材料、接宗门任务、并在已通关的地界上占资源点。
//
// 与同游者/师承一样,宗门是**身份**而非数值兑换 —— 故归属随转世保留(那是「道统」,
// 不是外物),而资源点占据会随转世清零(那是这一世的经营成果)。

export type SectId = 'qingxu' | 'danding' | 'jianzhong' | 'wuyou'

/** 一份贡献兑换物:花贡献换功法、材料或道侣灵魂 */
export interface ContribReward {
  id: string
  kind: 'gongfa' | 'material' | 'soul'
  /** 指向 gongfa id / material id / daoist id(随 kind 而定) */
  target: string
  cost: number
  desc: string
  /** 材料一次发放数量(缺省 2,保持旧行为不变) */
  qty?: number
}

export interface SectDef {
  id: SectId
  name: string
  /** 一句总纲:这一门信什么 */
  doctrine: string
  desc: string
  lore: string
  /** 门规(2+ 条):写在卡片上,让「入哪一门」有分量 */
  precepts: string[]
  /** 拜入即得:与贡献多少无关,是身份的份额 */
  mods: StatMods
  modDesc: string
  /** 拜入门槛:大境界 */
  minMajor: number
  /** 贡献兑换表 */
  rewards: ContribReward[]
  /** 可占的资源点(regionId;须是真实区域) */
  resourcePoints: string[]
}

/**
 * 捐纳数额档位(每档每日各一次)。
 *
 * 界面按钮与桥的命令行共用这一份 —— 两处各写一遍就会漂移,
 * 而漂移的后果是「Godot 里的捐纳档位不是 Vue 里那几档」。
 */
export const SECT_DONATE_STEPS = [20, 60, 200, 600, 2000] as const

/**
 * 四门。
 *
 * 取向必须拉开(与师承/同游同一纪律):若四门只是数值大小不同,
 * 「选门派」就退化成「选哪个数字大」,那这一整套就白做了。
 * 所以四门分别偏向:修行 / 炼丹 / 战斗 / 机缘 —— 且各自的资源点也按这个偏好挑。
 */
/**
 * §6.5 法宝资源链:四门共设一栏「法宝资粮」。
 *
 * 玄真石(灌子技能)、太一密文石(主技能保底)、法宝魂魄(血练)、霎那芳华 / 咫尺天涯(血练两路)、
 * 归元灵玉(重刷隐藏属性)、法宝附件(炼成魂魄)—— 皆可以贡献换取,口径同原作「每日换『咫尺天涯』
 * 『霎那芳华』」。集中一处构造,免得四份表各写一遍、日后改价漏改一门。
 *
 * 注:太一石由门派禁地掉落(见 DUNGEON_LOOT_MATERIAL),故不在此列 —— 两处来源各有取向。
 */
const TREASURE_CONTRIB: { target: string; cost: number; qty: number; desc: string }[] = [
  { target: XUANZHEN_STONE_ID, cost: 90, qty: 3, desc: '玄真石 ×3 —— 调配法宝子技能种类' },
  { target: MIWEN_STONE_ID, cost: 120, qty: 5, desc: '太一密文石 ×5 —— 攒满 150 保底满主技能' },
  { target: TREASURE_FUJIAN_ID, cost: 140, qty: 2, desc: '法宝附件 ×2 —— 炼成法宝魂魄' },
  { target: TREASURE_SOUL_ID, cost: 160, qty: 2, desc: '法宝魂魄 ×2 —— 血练所需' },
  { target: TREASURE_SHAHUA_ID, cost: 220, qty: 1, desc: '霎那芳华 ×1 —— 血练换向' },
  { target: TREASURE_ZHICHI_ID, cost: 220, qty: 1, desc: '咫尺天涯 ×1 —— 血练提升' },
  { target: GUIYUAN_JADE_ID, cost: 600, qty: 1, desc: '归元灵玉 ×1 —— 重刷淬炼隐藏属性' }
]

/** 给一门宗门的兑换表接上「法宝资粮」栏(id 以宗门前缀避免跨门重号) */
function withTreasureRewards(sectId: string, base: ContribReward[]): ContribReward[] {
  return [
    ...base,
    ...TREASURE_CONTRIB.map((r, i) => ({ id: `${sectId}_tre_${i + 1}`, kind: 'material' as const, ...r }))
  ]
}

export const SECTS: SectDef[] = [
  {
    id: 'qingxu', name: '清虚道', doctrine: '道法自然,不争而争。',
    desc: '以静修为主,主张先立根基再谈锋锐。',
    lore: '山门在苍梧林海最深处,弟子多不耐杀伐,却极少有人能比他们坐得久。',
    precepts: ['不可妄动刀兵', '每岁须闭关一次', '传道不择贵贱'],
    mods: { cultivationSpeed: 0.08, qiRegenPct: 0.06 },
    modDesc: '修行 +8% · 灵气回复 +6%',
    minMajor: 1,
    rewards: withTreasureRewards('qingxu', [
      { id: 'cr_q_1', kind: 'material', target: 'm_herb_moon', cost: 60, desc: '月华草 ×2(只在月圆夜舒展)' },
      { id: 'cr_q_2', kind: 'gongfa', target: 'gf_nishui', cost: 240, desc: '《逆水行功》——以柔韧补短板' },
      { id: 'cr_q_3', kind: 'material', target: 'm_herb_immortal', cost: 900, desc: '仙灵草 ×1(仙界空气里长出来的)' },
      { id: 'cr_q_4', kind: 'material', target: 'm_tianji_stone', qty: 10, cost: 1400, desc: '天机重铸石 ×10 —— 淬炼拓上限所需' },
      { id: 'cr_q_5', kind: 'soul', target: 'd_change', cost: 300, desc: '嫦娥 的灵魂 ×1 —— 激活道侣所需' }
    ]),
    resourcePoints: ['r_qingyun', 'r_moonlake', 'r_galaxy']
  },
  {
    id: 'danding', name: '丹鼎派', doctrine: '万物可炼,唯火不欺。',
    desc: '以丹道立足,善将草木顽石化为资粮。',
    lore: '炉火三百年不熄。据说鼎底那味引子,比许多门派的立派祖师还老。',
    precepts: ['废丹不可弃,须埋回土里', '不得以药害人', '炉前不得说谎'],
    mods: { luck: 0.05, dropRate: 0.06 },
    modDesc: '气运 +5% · 掉落 +6%',
    minMajor: 1,
    rewards: withTreasureRewards('danding', [
      { id: 'cr_d_1', kind: 'material', target: 'm_herb_fire', cost: 55, desc: '火棘果 ×2(入口如吞炭)' },
      { id: 'cr_d_2', kind: 'material', target: 'm_herb_soul', cost: 150, desc: '安魂草 ×2(生于乱葬之地)' },
      { id: 'cr_d_3', kind: 'gongfa', target: 'gf_kouguan', cost: 260, desc: '《叩关息诀》——叩关者的心脏功法' },
      { id: 'cr_d_4', kind: 'material', target: 'm_tianji_stone', qty: 10, cost: 1200, desc: '天机重铸石 ×10 —— 淬炼拓上限所需' },
      { id: 'cr_d_5', kind: 'soul', target: 'd_xiwangmu', cost: 250, desc: '西王母 的灵魂 ×1 —— 激活道侣所需' }
    ]),
    resourcePoints: ['r_ashfield', 'r_moonlake', 'r_dharma']
  },
  {
    id: 'jianzhong', name: '剑冢', doctrine: '一刃未折,便不算败。',
    desc: '以杀证道,出手不留余地。',
    lore: '冢中插着历代弟子折断的剑。他们不收剑,只收折了的那一截。',
    precepts: ['败者须自报其名', '不得背身出手', '剑在人在'],
    mods: { attackPct: 0.1, critRate: 0.03 },
    modDesc: '攻击 +10% · 暴击 +3%',
    minMajor: 2,
    rewards: withTreasureRewards('jianzhong', [
      { id: 'cr_j_1', kind: 'material', target: 'm_ore_blood', cost: 55, desc: '血纹铁 ×2(锻时发烫)' },
      { id: 'cr_j_2', kind: 'gongfa', target: 'gf_hansha', cost: 280, desc: '《寒砂蚀骨功》——伤在三年后' },
      { id: 'cr_j_3', kind: 'material', target: 'm_ore_god', cost: 900, desc: '神金 ×1(凡火难熔)' },
      { id: 'cr_j_4', kind: 'material', target: 'm_tianji_stone', qty: 10, cost: 1500, desc: '天机重铸石 ×10 —— 淬炼拓上限所需' },
      { id: 'cr_j_5', kind: 'soul', target: 'd_xihe', cost: 350, desc: '羲和 的灵魂 ×1 —— 激活道侣所需' }
    ]),
    resourcePoints: ['r_shadowvale', 'r_bloodcity', 'r_xianmen']
  },
  {
    id: 'wuyou', name: '无忧谷', doctrine: '见人所不见,得人所不得。',
    desc: '不与人争锋,专挑没人去的地方走。',
    lore: '谷中弟子多半说不清自己从哪来。他们更愿意聊路上见过什么。',
    precepts: ['凡见必记', '不取尽,留一分给后人', '迷路时信直觉'],
    mods: { luck: 0.08, explorationSpeed: 0.12 },
    modDesc: '气运 +8% · 历练速度 +12%',
    minMajor: 2,
    rewards: withTreasureRewards('wuyou', [
      { id: 'cr_w_1', kind: 'material', target: 'm_ore_void', cost: 90, desc: '虚空屑 ×2(从界膜破口刮下来的)' },
      { id: 'cr_w_2', kind: 'gongfa', target: 'gf_fuyou', cost: 300, desc: '《浮游观照篇》——身如浮游,观而后动' },
      { id: 'cr_w_3', kind: 'material', target: 'm_herb_chaos', cost: 1000, desc: '混沌苔 ×1(见过它的人多半没回来)' },
      { id: 'cr_w_4', kind: 'material', target: 'm_tianji_stone', qty: 10, cost: 1600, desc: '天机重铸石 ×10 —— 淬炼拓上限所需' },
      { id: 'cr_w_5', kind: 'soul', target: 'd_jingwei', cost: 400, desc: '精卫 的灵魂 ×1 —— 激活道侣所需' },
      { id: 'cr_w_6', kind: 'soul', target: 'd_luoshen', cost: 400, desc: '洛神 的灵魂 ×1 —— 激活道侣所需' },
      { id: 'cr_w_7', kind: 'soul', target: 'd_yaoji', cost: 500, desc: '巫山神女 的灵魂 ×1 —— 激活道侣所需' },
      { id: 'cr_w_8', kind: 'soul', target: 'd_xuannv', cost: 800, desc: '九天玄女 的灵魂 ×1 —— 激活道侣所需' }
    ]),
    resourcePoints: ['r_voidrift', 'r_daochasm', 'r_guixu']
  }
]

export function sectDef(id: string): SectDef | undefined {
  return SECTS.find((s) => s.id === id)
}

/**
 * 宗门的「阶」:由累计贡献决定。
 *
 * 不设额外状态 —— 阶是从贡献**派生**的读数(与秘术从功法层数派生同一手法),
 * 少一个字段就少一处要 sanitize 的地方。
 */
export const SECT_RANKS = [
  { at: 0, name: '外门' },
  { at: 150, name: '内门' },
  { at: 500, name: '真传' },
  { at: 1200, name: '执事' },
  { at: 3000, name: '长老' }
] as const

export function sectRankName(contribution: number): string {
  let name: string = SECT_RANKS[0].name
  for (const r of SECT_RANKS) if (contribution >= r.at) name = r.name
  return name
}

/** 下一阶还差多少贡献;已至顶则 null */
export function nextRankAt(contribution: number): number | null {
  for (const r of SECT_RANKS) if (contribution < r.at) return r.at
  return null
}

/**
 * 占据一个资源点所需的贡献与门槛。
 *
 * 价随区域阶涨(高阶地界不是新弟子能染指的),且**必须已通关该地**
 * —— 这条由 service 校验(canEnter 口径),数据层只给价。
 */
export function claimCost(tier: number): number {
  return Math.round(80 * 1.55 ** Math.max(0, tier - 1))
}

/** 占据后每小时的贡献收益:随区域阶线性增长 */
export function pointYieldPerHour(tier: number): number {
  return 3 + tier * 1.2
}

/**
 * 宗门审计:数据必须自洽。与 auditPaths / auditPetPaths 同一职责 ——
 * 让「引用了不存在的区域/功法/材料」在这里就红,而不是等玩家点进去才发现是空的。
 */
export function auditSects(): string[] {
  const errs: string[] = []
  const ids = new Set<string>()
  for (const s of SECTS) {
    if (ids.has(s.id)) errs.push(`宗门 id 重复:${s.id}`)
    ids.add(s.id)
    if (s.precepts.length < 2) errs.push(`${s.name} 的门规少于 2 条 —— 「入哪一门」该有分量`)
    if (!s.resourcePoints.length) errs.push(`${s.name} 没有资源点`)
    if (Object.keys(s.mods).length === 0) errs.push(`${s.name} 没有拜入词条`)
    const seen = new Set<string>()
    for (const r of s.rewards) {
      if (seen.has(r.target)) errs.push(`${s.name} 的兑换表重复引用 ${r.target}`)
      seen.add(r.target)
      if (r.cost <= 0) errs.push(`${s.name} 的 ${r.id} 贡献价非正`)
    }
    if (new Set(s.resourcePoints).size !== s.resourcePoints.length) {
      errs.push(`${s.name} 的资源点有重复`)
    }
  }
  return errs
}

// ============================================================
// §8.4 门派表:名声「双阈值」+ 双槽位 —— 一份数值切多条路线
// ============================================================
//
// 与上方的 SECTS(理念型归属)并列:这里是原作的门派骨架 ——
//   · 固定门派 1 个(性别/种族专属,不占机缘位);
//   · 机缘门派 每人 8 槽,可洗;靠特定行为 + **名声门槛**触发。
// 「双阈值」的意义:同一名声值可同时命中多条路线 ——
//   名声 500  → 古魔宫(<1000) + 恶人谷(<10000) 都亮;
//   名声 5000 → 飘渺阁(≥1000) + 恶人谷(<10000);
//   名声 20000→ 飘渺阁(≥1000) + 聚宝阁(>10000)。
// 一份数值,四条路。

/** 机缘槽上限:每人 8 个可洗槽位 */
export const MECHANISM_SLOT_CAP = 8
/** 叛门后禁地 BOSS 冷却(天) */
export const BETRAY_DUNGEON_COOLDOWN_DAYS = 3

export interface GateSectDef {
  id: string
  name: string
  tier: SectTier
  slotType: SectSlotType
  /** 触发条件(一句人话,供 UI 直读) */
  trigger: string
  /** 名声门槛;null = 无条件 */
  gate: FameGate | null
  /** 触发所需最低大境界(九窟门需 75 级 / 龙宫 105 级,这里用大境界近似) */
  reqMajor?: number
  dungeon: ForbiddenDungeonDef
  onLeave: { clearPrestige: boolean; dungeonCooldownDays: number }
}

/** 禁地掉落的两个核心物(中级/高级门派):太一石 + 法宝附件 */
const DROPS_MID = ['太一石', '法宝附件']
const DROPS_HIGH = ['太一石', '法宝附件', '法宝附件']
/** 取向型掉落组合:太一石偏炼器资粮 / 法宝附件偏传承物 —— 同一套词表,配比不同即门派取向不同 */
const DROPS_STONE = ['太一石', '太一石']
const DROPS_TALIS = ['法宝附件', '法宝附件']

/**
 * 禁地掉落词 → 灵材 id(§6.5)。
 *
 * 禁地表里的 drops 是**给玩家看的词**(UI 直读),而灵材系统按 id 记账 ——
 * 这里做一次显式映射,让「掉了什么」与「行囊里多了什么」是同一件东西。
 * 未列出的词(如「威望」)只进 dungeonLoot 计数,不进灵材。
 */
export const DUNGEON_LOOT_MATERIAL: Record<string, string> = {
  太一石: TAIYI_STONE_ID,
  法宝附件: TREASURE_FUJIAN_ID
}

/**
 * 完整门派表(§8.4 1:1 照抄)。
 * 数值三轴差异:① 禁地难打程度 ② 总层数 × 每层威望 ③ 每层掉落。
 */
export const GATE_SECTS: GateSectDef[] = [
  // ── 初级:性别 / 种族专属,不占机缘位 ──
  {
    id: 'chunyang', name: '纯阳宫', tier: '初级', slotType: '固定',
    trigger: '男子之身', gate: null,
    dungeon: { maxFloor: 20, prestigePerFloor: 8, drops: ['威望'], dropRate: 1 },
    onLeave: { clearPrestige: true, dungeonCooldownDays: BETRAY_DUNGEON_COOLDOWN_DAYS }
  },
  {
    id: 'qionghua', name: '琼华派', tier: '初级', slotType: '固定',
    trigger: '女子之身', gate: null,
    dungeon: { maxFloor: 20, prestigePerFloor: 8, drops: ['威望'], dropRate: 1 },
    onLeave: { clearPrestige: true, dungeonCooldownDays: BETRAY_DUNGEON_COOLDOWN_DAYS }
  },
  {
    id: 'yaowang', name: '妖王宗', tier: '初级', slotType: '固定',
    trigger: '妖族之身', gate: null,
    dungeon: { maxFloor: 20, prestigePerFloor: 8, drops: ['威望'], dropRate: 1 },
    onLeave: { clearPrestige: true, dungeonCooldownDays: BETRAY_DUNGEON_COOLDOWN_DAYS }
  },

  // ── 中级:机缘,占 8 槽之一 ──
  {
    id: 'piaomiao', name: '飘渺阁', tier: '中级', slotType: '机缘',
    trigger: '15 级副本手动通关', gate: { gte: 1000 },
    dungeon: { maxFloor: 60, prestigePerFloor: 12, drops: DROPS_MID, dropRate: 0.35 },
    onLeave: { clearPrestige: true, dungeonCooldownDays: BETRAY_DUNGEON_COOLDOWN_DAYS }
  },
  {
    id: 'liudao', name: '六道宗', tier: '中级', slotType: '机缘',
    trigger: '六道轮回殿在线挂机', gate: { gte: 1000 },
    dungeon: { maxFloor: 60, prestigePerFloor: 12, drops: DROPS_MID, dropRate: 0.35 },
    onLeave: { clearPrestige: true, dungeonCooldownDays: BETRAY_DUNGEON_COOLDOWN_DAYS }
  },
  {
    id: 'eren', name: '恶人谷', tier: '中级', slotType: '机缘',
    trigger: '45 级地狱副本手动通关', gate: { lt: 10000 },
    dungeon: { maxFloor: 55, prestigePerFloor: 14, drops: DROPS_MID, dropRate: 0.32 },
    onLeave: { clearPrestige: true, dungeonCooldownDays: BETRAY_DUNGEON_COOLDOWN_DAYS }
  },
  {
    id: 'gumo', name: '古魔宫', tier: '中级', slotType: '机缘',
    trigger: '古魔宫地图在线挂机', gate: { lt: 1000 },
    dungeon: { maxFloor: 50, prestigePerFloor: 12, drops: DROPS_MID, dropRate: 0.35 },
    onLeave: { clearPrestige: true, dungeonCooldownDays: BETRAY_DUNGEON_COOLDOWN_DAYS }
  },
  {
    id: 'jubao', name: '聚宝阁', tier: '中级', slotType: '机缘',
    trigger: '熔炼值 ≥500 万', gate: { gt: 10000 },
    dungeon: { maxFloor: 65, prestigePerFloor: 16, drops: DROPS_MID, dropRate: 0.4 },
    onLeave: { clearPrestige: true, dungeonCooldownDays: BETRAY_DUNGEON_COOLDOWN_DAYS }
  },
  {
    id: 'jiuku', name: '九窟门', tier: '中级', slotType: '机缘',
    trigger: '九窟地图探索', gate: null, reqMajor: 6,
    dungeon: { maxFloor: 60, prestigePerFloor: 12, drops: DROPS_MID, dropRate: 0.35 },
    onLeave: { clearPrestige: true, dungeonCooldownDays: BETRAY_DUNGEON_COOLDOWN_DAYS }
  },
  {
    id: 'dadao', name: '大道宗', tier: '中级', slotType: '机缘',
    trigger: '大道宗地图在线挂机', gate: null,
    dungeon: { maxFloor: 60, prestigePerFloor: 12, drops: DROPS_MID, dropRate: 0.35 },
    onLeave: { clearPrestige: true, dungeonCooldownDays: BETRAY_DUNGEON_COOLDOWN_DAYS }
  },
  {
    id: 'honghuang', name: '洪荒道', tier: '中级', slotType: '机缘',
    trigger: '熔炼时 0.01% 概率(待验证)', gate: null,
    dungeon: { maxFloor: 62, prestigePerFloor: 13, drops: DROPS_MID, dropRate: 0.35 },
    onLeave: { clearPrestige: true, dungeonCooldownDays: BETRAY_DUNGEON_COOLDOWN_DAYS }
  },
  {
    id: 'fahua', name: '法华寺', tier: '中级', slotType: '机缘',
    trigger: '新科试炼随机事件', gate: null,
    dungeon: { maxFloor: 58, prestigePerFloor: 12, drops: DROPS_MID, dropRate: 0.35 },
    onLeave: { clearPrestige: true, dungeonCooldownDays: BETRAY_DUNGEON_COOLDOWN_DAYS }
  },
  {
    id: 'shushan', name: '蜀山派', tier: '中级', slotType: '机缘',
    trigger: '75 级挂图触发(疑与开局「孤儿」相关,待验证)', gate: null,
    dungeon: { maxFloor: 60, prestigePerFloor: 12, drops: DROPS_MID, dropRate: 0.35 },
    onLeave: { clearPrestige: true, dungeonCooldownDays: BETRAY_DUNGEON_COOLDOWN_DAYS }
  },

  // ── 高级:龙宫。无条件,养老刷太一石 ──
  {
    id: 'longgong', name: '龙宫', tier: '高级', slotType: '机缘',
    trigger: '105 级地狱副本手动通关', gate: null, reqMajor: 8,
    dungeon: { maxFloor: 100, prestigePerFloor: 22, drops: DROPS_HIGH, dropRate: 0.5 },
    onLeave: { clearPrestige: true, dungeonCooldownDays: BETRAY_DUNGEON_COOLDOWN_DAYS }
  },

  // ============================================================
  // 门派扩表(13 → 36):四档名声 × 境界门槛 × 禁地三轴,逐门拉开取向。
  // 每一门的可区分点至少落在「名声档 / 境界门槛 / 禁地层数 / 每层威望 / 掉落配比 / 掉率」其二上,
  // 不是复制改名:同名档位也各有不同的禁地体量(深浅 × 单层收益 × 掉落取向)。
  // ============================================================

  // ── 固定门派(不占机缘位):按出身/轮回给一条不必凑名声的归处 ──
  {
    id: 'renhuang', name: '人皇殿', tier: '初级', slotType: '固定',
    trigger: '人族正统之身', gate: null,
    dungeon: { maxFloor: 24, prestigePerFloor: 7, drops: ['威望', '威望'], dropRate: 1 },
    onLeave: { clearPrestige: true, dungeonCooldownDays: BETRAY_DUNGEON_COOLDOWN_DAYS }
  },
  {
    id: 'tiandao', name: '天道盟', tier: '初级', slotType: '固定',
    trigger: '轮回一世以上', gate: null,
    dungeon: { maxFloor: 15, prestigePerFloor: 12, drops: ['威望'], dropRate: 1 },
    onLeave: { clearPrestige: true, dungeonCooldownDays: BETRAY_DUNGEON_COOLDOWN_DAYS }
  },

  // ── 机缘 <1000:低名隐修/魔道。名声越低越亲近,与「正名门」互斥 ──
  {
    id: 'yanxia', name: '烟霞洞', tier: '中级', slotType: '机缘',
    trigger: '低名隐居,避世不出', gate: { lt: 1000 }, reqMajor: 2,
    dungeon: { maxFloor: 45, prestigePerFloor: 10, drops: DROPS_MID, dropRate: 0.3 },
    onLeave: { clearPrestige: true, dungeonCooldownDays: BETRAY_DUNGEON_COOLDOWN_DAYS }
  },
  {
    id: 'moying', name: '魔影堂', tier: '中级', slotType: '机缘',
    trigger: '杀伐不止,名声扫地', gate: { lt: 1000 }, reqMajor: 4,
    dungeon: { maxFloor: 70, prestigePerFloor: 15, drops: DROPS_STONE, dropRate: 0.38 },
    onLeave: { clearPrestige: true, dungeonCooldownDays: BETRAY_DUNGEON_COOLDOWN_DAYS }
  },
  {
    id: 'guiyu', name: '鬼御门', tier: '中级', slotType: '机缘',
    trigger: '与阴物打交道久了', gate: { lt: 1000 }, reqMajor: 3,
    dungeon: { maxFloor: 40, prestigePerFloor: 16, drops: DROPS_TALIS, dropRate: 0.33 },
    onLeave: { clearPrestige: true, dungeonCooldownDays: BETRAY_DUNGEON_COOLDOWN_DAYS }
  },
  {
    id: 'buzhou', name: '不周山', tier: '高级', slotType: '机缘',
    trigger: '守残山而不入名籍', gate: { lt: 1000 }, reqMajor: 9,
    dungeon: { maxFloor: 88, prestigePerFloor: 22, drops: DROPS_STONE, dropRate: 0.44 },
    onLeave: { clearPrestige: true, dungeonCooldownDays: BETRAY_DUNGEON_COOLDOWN_DAYS }
  },

  // ── 机缘 ≥1000:正名门派。名声够即敞开 ──
  {
    id: 'qingwei', name: '清微派', tier: '中级', slotType: '机缘',
    trigger: '名声渐起,正道来邀', gate: { gte: 1000 }, reqMajor: 3,
    dungeon: { maxFloor: 55, prestigePerFloor: 13, drops: DROPS_MID, dropRate: 0.32 },
    onLeave: { clearPrestige: true, dungeonCooldownDays: BETRAY_DUNGEON_COOLDOWN_DAYS }
  },
  {
    id: 'taixu', name: '太虚道', tier: '中级', slotType: '机缘',
    trigger: '名声传于诸洲', gate: { gte: 1000 }, reqMajor: 5,
    dungeon: { maxFloor: 75, prestigePerFloor: 14, drops: DROPS_STONE, dropRate: 0.37 },
    onLeave: { clearPrestige: true, dungeonCooldownDays: BETRAY_DUNGEON_COOLDOWN_DAYS }
  },
  {
    id: 'ziyang', name: '紫阳书院', tier: '中级', slotType: '机缘',
    trigger: '文名远播,士林相荐', gate: { gte: 1000 }, reqMajor: 4,
    dungeon: { maxFloor: 50, prestigePerFloor: 18, drops: DROPS_TALIS, dropRate: 0.3 },
    onLeave: { clearPrestige: true, dungeonCooldownDays: BETRAY_DUNGEON_COOLDOWN_DAYS }
  },
  {
    id: 'zixiao', name: '紫霄宫', tier: '高级', slotType: '机缘',
    trigger: '声名上达天听', gate: { gte: 1000 }, reqMajor: 10,
    dungeon: { maxFloor: 110, prestigePerFloor: 24, drops: DROPS_HIGH, dropRate: 0.5 },
    onLeave: { clearPrestige: true, dungeonCooldownDays: BETRAY_DUNGEON_COOLDOWN_DAYS }
  },

  // ── 机缘 <10000:未至大盛。名声一旦过万即谢客 ──
  {
    id: 'yanyu', name: '烟雨楼', tier: '中级', slotType: '机缘',
    trigger: '江湖有闻,未登庙堂', gate: { lt: 10000 }, reqMajor: 2,
    dungeon: { maxFloor: 42, prestigePerFloor: 11, drops: DROPS_MID, dropRate: 0.31 },
    onLeave: { clearPrestige: true, dungeonCooldownDays: BETRAY_DUNGEON_COOLDOWN_DAYS }
  },
  {
    id: 'shenji', name: '神机阁', tier: '中级', slotType: '机缘',
    trigger: '机关术流传于坊间', gate: { lt: 10000 }, reqMajor: 3,
    dungeon: { maxFloor: 68, prestigePerFloor: 13, drops: DROPS_TALIS, dropRate: 0.36 },
    onLeave: { clearPrestige: true, dungeonCooldownDays: BETRAY_DUNGEON_COOLDOWN_DAYS }
  },

  // ── 机缘 >10000:名满天下。低名者无缘 ──
  {
    id: 'tianji', name: '天机阁', tier: '中级', slotType: '机缘',
    trigger: '名声动天下,天机自来投', gate: { gt: 10000 }, reqMajor: 7,
    dungeon: { maxFloor: 80, prestigePerFloor: 17, drops: DROPS_STONE, dropRate: 0.42 },
    onLeave: { clearPrestige: true, dungeonCooldownDays: BETRAY_DUNGEON_COOLDOWN_DAYS }
  },
  {
    id: 'wanbao', name: '万宝楼', tier: '中级', slotType: '机缘',
    trigger: '富名与侠名并著', gate: { gt: 10000 }, reqMajor: 5,
    dungeon: { maxFloor: 72, prestigePerFloor: 15, drops: DROPS_TALIS, dropRate: 0.4 },
    onLeave: { clearPrestige: true, dungeonCooldownDays: BETRAY_DUNGEON_COOLDOWN_DAYS }
  },
  {
    id: 'juxian', name: '聚贤庄', tier: '中级', slotType: '机缘',
    trigger: '广结善缘,座上皆客', gate: { gt: 10000 }, reqMajor: 6,
    dungeon: { maxFloor: 60, prestigePerFloor: 20, drops: DROPS_MID, dropRate: 0.38 },
    onLeave: { clearPrestige: true, dungeonCooldownDays: BETRAY_DUNGEON_COOLDOWN_DAYS }
  },
  {
    id: 'yaochi', name: '瑶池仙宗', tier: '高级', slotType: '机缘',
    trigger: '仙名传于九霄', gate: { gt: 10000 }, reqMajor: 9,
    dungeon: { maxFloor: 95, prestigePerFloor: 20, drops: DROPS_HIGH, dropRate: 0.48 },
    onLeave: { clearPrestige: true, dungeonCooldownDays: BETRAY_DUNGEON_COOLDOWN_DAYS }
  },

  // ── 机缘双条件(≥1000 且 <10000):只在中名窗口现身,名过万即缘尽 ──
  {
    id: 'zhulong', name: '烛龙殿', tier: '中级', slotType: '机缘',
    trigger: '名声既起、未至鼎盛时现身', gate: { gte: 1000, lt: 10000 }, reqMajor: 6,
    dungeon: { maxFloor: 66, prestigePerFloor: 16, drops: DROPS_MID, dropRate: 0.34 },
    onLeave: { clearPrestige: true, dungeonCooldownDays: BETRAY_DUNGEON_COOLDOWN_DAYS }
  },
  {
    id: 'luofu', name: '罗浮剑派', tier: '中级', slotType: '机缘',
    trigger: '剑名初显而未满', gate: { gte: 1000, lt: 10000 }, reqMajor: 4,
    dungeon: { maxFloor: 54, prestigePerFloor: 14, drops: DROPS_TALIS, dropRate: 0.33 },
    onLeave: { clearPrestige: true, dungeonCooldownDays: BETRAY_DUNGEON_COOLDOWN_DAYS }
  },

  // ── 机缘无条件:与大道宗/洪荒道并列,靠境界门槛分层 ──
  {
    id: 'baiyun', name: '白云观', tier: '中级', slotType: '机缘',
    trigger: '路经山门,随缘而入', gate: null, reqMajor: 2,
    dungeon: { maxFloor: 36, prestigePerFloor: 10, drops: DROPS_MID, dropRate: 0.3 },
    onLeave: { clearPrestige: true, dungeonCooldownDays: BETRAY_DUNGEON_COOLDOWN_DAYS }
  },
  {
    id: 'wuliang', name: '无量剑宗', tier: '中级', slotType: '机缘',
    trigger: '剑冢外围试剑', gate: null, reqMajor: 2,
    dungeon: { maxFloor: 48, prestigePerFloor: 12, drops: DROPS_MID, dropRate: 0.34 },
    onLeave: { clearPrestige: true, dungeonCooldownDays: BETRAY_DUNGEON_COOLDOWN_DAYS }
  },
  {
    id: 'kongtong', name: '崆峒派', tier: '中级', slotType: '机缘',
    trigger: '擂台连胜被引荐', gate: null, reqMajor: 3,
    dungeon: { maxFloor: 44, prestigePerFloor: 13, drops: DROPS_TALIS, dropRate: 0.31 },
    onLeave: { clearPrestige: true, dungeonCooldownDays: BETRAY_DUNGEON_COOLDOWN_DAYS }
  },
  {
    id: 'xingchen', name: '星辰阁', tier: '中级', slotType: '机缘',
    trigger: '夜观星象有所悟', gate: null, reqMajor: 4,
    dungeon: { maxFloor: 52, prestigePerFloor: 15, drops: DROPS_MID, dropRate: 0.35 },
    onLeave: { clearPrestige: true, dungeonCooldownDays: BETRAY_DUNGEON_COOLDOWN_DAYS }
  },
  {
    id: 'kunlun', name: '昆仑虚', tier: '中级', slotType: '机缘',
    trigger: '踏遍诸山寻祖庭', gate: null, reqMajor: 5,
    dungeon: { maxFloor: 78, prestigePerFloor: 14, drops: DROPS_STONE, dropRate: 0.36 },
    onLeave: { clearPrestige: true, dungeonCooldownDays: BETRAY_DUNGEON_COOLDOWN_DAYS }
  }
]

export function gateSectDef(id: string): GateSectDef | undefined {
  return GATE_SECTS.find((s) => s.id === id)
}

/** 名声是否满足某门槛。gate 为空即无条件。 */
export function matchesFameGate(gate: FameGate | null | undefined, fame: number): boolean {
  if (!gate) return true
  if (gate.gte !== undefined && !(fame >= gate.gte)) return false
  if (gate.lt !== undefined && !(fame < gate.lt)) return false
  if (gate.gt !== undefined && !(fame > gate.gt)) return false
  return true
}

/** 当前名声可触发的**机缘**门派(固定门派不在其列)—— 双阈值分支的唯一判定入口 */
export function triggeredSects(fame: number): GateSectDef[] {
  return GATE_SECTS.filter((s) => s.slotType === '机缘' && matchesFameGate(s.gate, fame))
}

/** 未触发时说清「差什么名声」,供 UI 直读(不藏门槛) */
export function gateBlockedReason(def: GateSectDef, fame: number, major: number): string {
  const reasons: string[] = []
  if (!matchesFameGate(def.gate, fame)) {
    const g = def.gate
    if (g?.gte !== undefined && fame < g.gte) reasons.push(`名声需 ≥${g.gte}(现 ${fame})`)
    if (g?.lt !== undefined && fame >= g.lt) reasons.push(`名声需 <${g.lt}(现 ${fame})`)
    if (g?.gt !== undefined && fame <= g.gt) reasons.push(`名声需 >${g.gt}(现 ${fame})`)
  }
  if (def.reqMajor !== undefined && major < def.reqMajor) {
    reasons.push(`需大境界 ${def.reqMajor}(现 ${major})`)
  }
  return reasons.join(' · ')
}

/** 能否把某门派放入机缘槽:须是机缘门派 + 名声门槛达标 + 境界达标 */
export function canEnterMechanism(def: GateSectDef, fame: number, major: number): boolean {
  return def.slotType === '机缘' && matchesFameGate(def.gate, fame) &&
    (def.reqMajor === undefined || major >= def.reqMajor)
}

// ---------- 门派技能(§8.5):威望累计兑换,累计不消耗 ----------

export interface SectSkillDef {
  id: string
  name: string
  /** 解锁所需**累计**威望(不扣) */
  prestigeReq: number
  desc: string
  mods: StatMods
}

export const SECT_SKILLS: SectSkillDef[] = [
  { id: 'sk_ningqi', name: '凝气诀', prestigeReq: 100, desc: '内息运转更顺。', mods: { qiRegenPct: 0.06 } },
  { id: 'sk_taibai', name: '太白剑意', prestigeReq: 400, desc: '出手更快、更重。', mods: { attackPct: 0.05, critRate: 0.02 } },
  { id: 'sk_jindan', name: '金丹护体', prestigeReq: 1000, desc: '气血与防御并增。', mods: { hpPct: 0.05, defensePct: 0.05 } },
  { id: 'sk_beiming', name: '北冥剑气', prestigeReq: 2500, desc: '传说高级门派的强力技能(战斗展示为额外一击的底数)。', mods: { attackPct: 0.08, armorPen: 0.04 } },
  { id: 'sk_zhenzhuan', name: '真传心法', prestigeReq: 6000, desc: '一门之真传,全属性精进。', mods: { attackPct: 0.06, defensePct: 0.06, hpPct: 0.06 } }
]

/** 按积累威望解锁的技能列表(累计口径:达到即长期有效,不因花销失去) */
export function unlockedSectSkills(prestige: number): SectSkillDef[] {
  return SECT_SKILLS.filter((s) => prestige >= s.prestigeReq)
}

// ---------- 门派任务(§8.5 / §15.3):周二 / 周六刷新,接取制 ----------

export interface SectTaskDef {
  id: string
  name: string
  /** 需要完成的**行为计数**(game.counters 的键) */
  counter: string
  need: number
  /** 领奖所得 */
  rewardPrestige: number
  rewardFame: number
}

export const SECT_TASKS: SectTaskDef[] = [
  { id: 'st_battle', name: '历练十场', counter: 'battleWins', need: 10, rewardPrestige: 30, rewardFame: 50 },
  { id: 'st_explore', name: '出行五回', counter: 'explores', need: 5, rewardPrestige: 20, rewardFame: 30 },
  { id: 'st_boss', name: '斩首领一尊', counter: 'bossKills', need: 1, rewardPrestige: 40, rewardFame: 80 }
]

export function sectTaskDef(id: string): SectTaskDef | undefined {
  return SECT_TASKS.find((t) => t.id === id)
}

/** 北京日 00:00 的真实时刻(把任意时刻对齐到北京日界) */
function beijingDayStart(ts: number): number {
  return Math.floor((ts + TZ_OFFSET_MS) / DAY_MS) * DAY_MS - TZ_OFFSET_MS
}

/** 北京日期键 YYYY-MM-DD(用北京钟面读年月日,不依赖设备时区) */
function beijingDateKey(ts: number): string {
  const d = new Date(ts + TZ_OFFSET_MS)
  const m = String(d.getUTCMonth() + 1).padStart(2, '0')
  const day = String(d.getUTCDate()).padStart(2, '0')
  return `${d.getUTCFullYear()}-${m}-${day}`
}

/**
 * 门派任务刷新周期键:取**最近的周二或周六(北京)00:00**。
 *
 * 用一个可比较的字符串作键 —— 与「接取制」的接取记录一起存,键变了就是新一期。
 * (与 pill 的 weekKey 同一手法:不存「上次刷新时间」,少一处要 sanitize 的字段。)
 */
export function sectTaskPeriodKey(ts: number): string {
  let t = beijingDayStart(ts)
  for (let i = 0; i < 8; i++) {
    const day = new Date(t + TZ_OFFSET_MS).getUTCDay() // 0 日 1 一 2 二 3 三 4 四 5 五 6 六
    if (day === 2 || day === 6) return beijingDateKey(t)
    t -= DAY_MS
  }
  return beijingDateKey(t)
}

/**
 * 门派审计:名声双阈值必须真的存在分支(§8.4 的四条路线),
 * 禁地三轴配置完整,id 不重复 —— 让「数据配漏」在测试里就红。
 */
export function auditGateSects(): string[] {
  const errs: string[] = []
  const ids = new Set<string>()
  for (const s of GATE_SECTS) {
    if (ids.has(s.id)) errs.push(`门派 id 重复:${s.id}`)
    ids.add(s.id)
    if (s.dungeon.maxFloor <= 0) errs.push(`${s.name} 的禁地层数非正`)
    if (s.dungeon.prestigePerFloor <= 0) errs.push(`${s.name} 的每层威望非正`)
    if (!s.dungeon.drops.length) errs.push(`${s.name} 的禁地没有掉落`)
    if (s.gate && s.gate.gte === undefined && s.gate.lt === undefined && s.gate.gt === undefined) {
      errs.push(`${s.name} 的 gate 是空对象`)
    }
  }
  // 双阈值分支必须真能分道:同一数值命中不同组合
  const at500 = triggeredSects(500).map((s) => s.id)
  const at5000 = triggeredSects(5000).map((s) => s.id)
  const at20000 = triggeredSects(20000).map((s) => s.id)
  if (!at500.includes('gumo')) errs.push('名声 500 未触发古魔宫(lt 1000)')
  if (!at5000.includes('piaomiao')) errs.push('名声 5000 未触发飘渺阁(gte 1000)')
  if (!at5000.includes('eren')) errs.push('名声 5000 未触发恶人谷(lt 10000)')
  if (at5000.includes('gumo')) errs.push('名声 5000 不该触发古魔宫')
  if (!at20000.includes('jubao')) errs.push('名声 20000 未触发聚宝阁(gt 10000)')
  if (at20000.includes('eren')) errs.push('名声 20000 不该触发恶人谷')
  return errs
}
