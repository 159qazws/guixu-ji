// 丹药表 —— 规格书 §9.4(22 张丹方 + 30 种效果)与 §8(药草五行属性从配方反推)。
// 三条铁律(§9.3):①无丹方(全公开) ②药草由五行灵气构成(同一丹可用不同草) ③相生相克提纯。
// 丹药效果 = 基础小值 × 纯度系数,故全部为极小额,靠叠加强度。

import type { Wuxing } from './wuxing'
import type { StatKey } from '@/types'

/** 药草五行属性(规格书 §9.4「药草五行属性(从配方反推)」) */
export const HERBS_WUXING: Record<string, Wuxing> = {
  // 金
  白虎碎骨: '金', 朱雀羽: '金', 星辰菇: '金', 七星草: '金', 玄玉青藤: '金',
  // 木
  千星: '木', 云母: '木', 衍蛇果: '木', 天心兰: '木', 柳叶青: '木', 桂枝: '木', 聚魄草: '木', 巫妖花: '木', 空青: '木',
  // 水
  凝血草: '水', 寒心草: '水', 丹沙: '水', 地草根: '水', 人参: '水', 黄精: '水', 青龙参: '水',
  // 土
  玉泉: '土', 灵土: '土', 三秋草: '土', 金钱草: '土', 龙胆: '土'
}

/** 丹方对五行灵气的需求(§9.4:按五行灵气而非固定草 ID) */
export interface HerbReq {
  wuxing: Wuxing
  count: number
  minPurity: number
}

export interface PillSpec {
  id: string
  name: string
  herbs: HerbReq[]
  /**
   * 基础效果「属性键 → 小数值」。键名优先对齐项目既有 StatKey(§2.1);
   * 暂无对应 StatKey 的属性轴(如 flat 攻击、等级差、签名属性)先以描述性键登记,
   * 并在 pendingWiring 标出「待接线」—— 不擅自新增 StatKey,见 §2.1 备注。
   */
  baseEffect: Record<string, number>
  /** 待接线的效果键(项目 StatKey 中暂无出处)。已接线的键进 PILL_EFFECT_ROUTE */
  pendingWiring?: string[]
  /** 稳定性:§9.4「不稳定」丹药(绛云丹、龟蛇丹、神行丹)有炼制失败率 */
  stability: 'stable' | 'unstable'
  spec: string
}

const REQ = (wuxing: Wuxing, count = 1): HerbReq => ({ wuxing, count, minPurity: 60 })

export const PILLS_SPEC: PillSpec[] = [
  // §9.4 全表 22 张(变体归并,补入 §8 效果表中必需的太玄丹与不稳定样例龟蛇丹/神行丹)
  { id: 'xuanchi', name: '玄叱丹', herbs: [REQ('木', 3), REQ('金', 2)], baseEffect: { armorPen: 0.006 }, stability: 'stable', spec: '§9.4' },
  { id: 'tongxuan', name: '通玄丹', herbs: [REQ('水'), REQ('木', 2)], baseEffect: { skillCostPct: -0.02 }, stability: 'stable', spec: '§9.4' },
  { id: 'shuanglong', name: '双龙丹', herbs: [REQ('木', 2), REQ('水')], baseEffect: { attackFlat: 20 }, stability: 'stable', spec: '§9.4' },
  { id: 'longhu', name: '龙虎丹', herbs: [REQ('土')], baseEffect: { attackFlat: 10 }, stability: 'stable', spec: '§9.4' },
  { id: 'sixiang', name: '四象丹', herbs: [REQ('金', 2), REQ('土', 2), REQ('木')], baseEffect: { signAttrPct: 0.01 }, stability: 'stable', spec: '§9.4' },
  { id: 'bishen', name: '辟神丹', herbs: [REQ('土'), REQ('木'), REQ('水')], baseEffect: { realmPressure: -1 }, pendingWiring: ['realmPressure'], stability: 'stable', spec: '§9.4' },
  { id: 'jingwu_wu', name: '境悟丹（武）', herbs: [REQ('木', 3), REQ('金')], baseEffect: { weaponProficiency: 100 }, pendingWiring: ['weaponProficiency'], stability: 'stable', spec: '§9.4' },
  { id: 'jingwu_shi', name: '境悟丹（饰）', herbs: [REQ('木', 3), REQ('土')], baseEffect: { accessoryProficiency: 100 }, pendingWiring: ['accessoryProficiency'], stability: 'stable', spec: '§9.4' },
  { id: 'daotai', name: '道台丹', herbs: [REQ('土', 2), REQ('木')], baseEffect: { attackPct: 0.01, defensePct: 0.01, hpPct: 0.01 }, stability: 'stable', spec: '§9.4' },
  { id: 'qianzhi', name: '潜质丹', herbs: [REQ('木', 3), REQ('土'), REQ('金')], baseEffect: { attackPct: 0.01, defensePct: 0.01, hpPct: 0.01 }, stability: 'stable', spec: '§9.4' },
  { id: 'wuxingdan', name: '五行丹', herbs: [REQ('金'), REQ('木', 2), REQ('水', 2)], baseEffect: { damageBonus: 0.01 }, stability: 'stable', spec: '§9.4' },
  { id: 'duejindan', name: '渡厄金丹', herbs: [REQ('水'), REQ('木'), REQ('金')], baseEffect: { hpPct: 0.003 }, stability: 'stable', spec: '§9.4' },
  { id: 'busijindan', name: '不死金丹', herbs: [REQ('水', 2), REQ('金')], baseEffect: { hpPct: 0.005 }, stability: 'stable', spec: '§9.4' },
  { id: 'shanshen', name: '山神丹', herbs: [REQ('木'), REQ('水')], baseEffect: { defenseFlat: 10 }, stability: 'stable', spec: '§9.4' },
  { id: 'yinyang', name: '阴阳丹', herbs: [REQ('金', 2), REQ('木')], baseEffect: { damageReduction: 0.006 }, stability: 'stable', spec: '§9.4' },
  { id: 'xuanwu', name: '玄武丹', herbs: [REQ('木', 2), REQ('金')], baseEffect: { defenseFlat: 20 }, stability: 'stable', spec: '§9.4' },
  // 除咒丹:全作唯一缓解越级衰减的手段(§2.2/§9.4)
  { id: 'chuzhou', name: '除咒丹', herbs: [REQ('木', 2), REQ('土')], baseEffect: { levelDiff: -1 }, stability: 'stable', spec: '§2.2/§9.4' },
  { id: 'shanghun', name: '伤魂丹', herbs: [REQ('土'), REQ('金', 2)], baseEffect: { wound: 10 }, stability: 'stable', spec: '§9.4' },
  { id: 'shengxian', name: '升仙丹', herbs: [REQ('金'), REQ('水', 2)], baseEffect: { allAbilityFlat: 1 }, stability: 'stable', spec: '§9.4' },
  // 太玄丹:最终伤害 +0.1%(§2.1/§8.2)→ 进战斗快照的最终伤害乘区(见 pillsSpec.PILL_EFFECT_ROUTE)
  { id: 'taixuan', name: '太玄丹', herbs: [REQ('金', 2), REQ('木')], baseEffect: { finalDamage: 0.001 }, stability: 'stable', spec: '§2.1/§8.2' },
  { id: 'guishe', name: '龟蛇丹', herbs: [REQ('木'), REQ('土'), REQ('水')], baseEffect: { damageReduction: 0.003 }, stability: 'unstable', spec: '§8.2' },
  { id: 'shenxing', name: '神行丹', herbs: [REQ('水', 2), REQ('土')], baseEffect: { speedFlat: 5 }, stability: 'unstable', spec: '§8.2/§9.4' }
]

export function pillSpecById(id: string): PillSpec | undefined {
  return PILLS_SPEC.find((p) => p.id === id)
}

// ---------- 接线表(§2.1/§2.2):丹药效果键 → 消费去向 ----------
//
// 「数值在表里不在代码里」的兑现点:服用时按纯度折算出的药力,由这张表决定流去哪里。
// 登记一味的条件 —— **该项目真实存在消费端**,否则不许登记,以免又造出一串
// 「有数据、没人读」的空头承诺。未登记的键仍留在 pendingWiring 里,由界面标注「待接」。
//
//  · stat  → 面板属性 mods,走 player.finalStats 的「丹道」一路(见 dongfu.pillPanelMods)
//  · flat  → 面板绝对值,与装备 flat 同一落点(见 dongfu.pillFlats)
//  · combat→ 战斗快照真值(见 dongfu.pillCombat 与 playerSnap)
//  · sign  → 放大「签名属性」这一份(四象丹 §5.5)

export type PillEffectRoute =
  /** 并入面板属性键(受递减/软阈值管辖);scale = 表值→比例轴的换算系数 */
  | { sink: 'stat'; key: StatKey; scale?: number }
  /** 并入面板绝对值;all = 攻/防/血同加 */
  | { sink: 'flat'; field: 'attack' | 'defense' | 'speed' | 'all' }
  /** 并入战斗快照真值 */
  | { sink: 'combat'; field: 'finalDamage' | 'skillCostPct' | 'levelDiff' }
  /** 按比例放大全身签名属性 */
  | { sink: 'sign' }

export const PILL_EFFECT_ROUTE: Record<string, PillEffectRoute> = {
  // 面板属性类(键名即 StatKey,与词条同轴)
  armorPen: { sink: 'stat', key: 'armorPen' },        // 玄叱丹:穿透
  attackPct: { sink: 'stat', key: 'attackPct' },      // 道台丹/潜质丹:全属性 +1%
  defensePct: { sink: 'stat', key: 'defensePct' },
  hpPct: { sink: 'stat', key: 'hpPct' },              // 渡厄/不死金丹
  damageBonus: { sink: 'stat', key: 'damageBonus' },  // 五行丹:技能伤害
  damageReduction: { sink: 'stat', key: 'damageReduction' }, // 阴阳丹/龟蛇丹:免伤
  // 伤魂丹「致伤 +10」(§9.4)是**点**值,而致伤在本作是比例轴(与词条 a_wound 同轴):
  // 约定 1 点 = 0.1%,故 10 点 = +1% 敌方受伤。scale 把表值换算到比例轴。
  wound: { sink: 'stat', key: 'woundBonus', scale: 0.001 },
  // 面板绝对值类
  attackFlat: { sink: 'flat', field: 'attack' },      // 双龙丹/龙虎丹
  defenseFlat: { sink: 'flat', field: 'defense' },    // 山神丹/玄武丹
  speedFlat: { sink: 'flat', field: 'speed' },        // 神行丹
  allAbilityFlat: { sink: 'flat', field: 'all' },     // 升仙丹:全能力 +1 点
  // 战斗快照类
  finalDamage: { sink: 'combat', field: 'finalDamage' },  // 太玄丹:最终伤害乘区
  skillCostPct: { sink: 'combat', field: 'skillCostPct' }, // 通玄丹:技能真元消耗
  levelDiff: { sink: 'combat', field: 'levelDiff' },       // 除咒丹:等级差减免
  // 签名
  signAttrPct: { sink: 'sign' }                       // 四象丹:签名属性 +1%
}

/**
 * 本作**尚无消费端**的丹药效果键 —— 有数据、没去处,登记在案不接线。
 * 与 pendingWiring 是同一份事实的两种表述:凡不在 PILL_EFFECT_ROUTE 里的键,
 * 必然在此集合里(由 pillsSpec.spec 守)。
 */
export const PILL_EFFECT_UNWIRED = new Set<string>([
  'realmPressure',       // 辟神丹:境界威压 —— 本作无「威压」机制
  'weaponProficiency',   // 境悟丹(武):练器熟练度 —— 本作无熟练度系统
  'accessoryProficiency' // 境悟丹(饰):同上
])
