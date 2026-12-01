// 境界表 —— 规格书 §4.1(凡界 9 段 + 仙界 3 段)与 §4.2(仙人/天仙实测数值 1:1 照抄)。
// 境界是数值闸门:分阶、修为需求、属性倍率、解锁功能 id(§19「02_realm.json」)。

export type RealmWorld = '凡界' | '仙界'

export interface RealmSpec {
  id: string
  name: string
  world: RealmWorld
  /** 分阶数:凡界早期为「初/中/后/圆满」= 4;渡劫及仙界为 1~9 阶 = 9 */
  stageCount: number
  /** 分阶命名(展示用) */
  stageNames: string[]
  /** 由上一境升入本境所需修为(凡界为自配平;仙界照抄 §4.2) */
  cultivationNeeded: number
  /** 属性倍率(相对凡人的战斗三维放大) */
  statMultiplier: number
  /** 解锁功能 id(§21.2) */
  unlocks: string[]
  /** 是否已开放(真仙未开放,§4.1) */
  open: boolean
  /** 规格书出处 */
  spec: string
}

/** 凡界 4 分阶命名(§4.1「初中后/圆满」) */
const MORTAL_STAGES = ['初期', '中期', '后期', '圆满']
/** 渡劫 / 仙界 9 阶命名(§4.1「1–9 阶」) */
const NINE_STAGES = ['1阶', '2阶', '3阶', '4阶', '5阶', '6阶', '7阶', '8阶', '9阶']

export const REALMS_SPEC: RealmSpec[] = [
  // ---- 凡界(炼气~大乘,各 4 分阶) ----
  { id: 'lianqi', name: '炼气', world: '凡界', stageCount: 4, stageNames: MORTAL_STAGES, cultivationNeeded: 0, statMultiplier: 1, unlocks: ['cave_meditate', 'cave_field'], open: true, spec: '§4.1' },
  { id: 'zhuji', name: '筑基', world: '凡界', stageCount: 4, stageNames: MORTAL_STAGES, cultivationNeeded: 2000, statMultiplier: 2.2, unlocks: ['cave_array'], open: true, spec: '§4.1' },
  { id: 'jindan', name: '金丹', world: '凡界', stageCount: 4, stageNames: MORTAL_STAGES, cultivationNeeded: 12000, statMultiplier: 6.5, unlocks: ['cave_furnace', 'tianji'], open: true, spec: '§4.1/§21.2' },
  { id: 'yuanying', name: '元婴', world: '凡界', stageCount: 4, stageNames: MORTAL_STAGES, cultivationNeeded: 90000, statMultiplier: 20, unlocks: ['sect_mechanism'], open: true, spec: '§4.1' },
  { id: 'huashen', name: '化神', world: '凡界', stageCount: 4, stageNames: MORTAL_STAGES, cultivationNeeded: 700000, statMultiplier: 65, unlocks: ['cross_world'], open: true, spec: '§4.1' },
  { id: 'lianxu', name: '炼虚', world: '凡界', stageCount: 4, stageNames: MORTAL_STAGES, cultivationNeeded: 6000000, statMultiplier: 210, unlocks: ['touch_law'], open: true, spec: '§4.1' },
  { id: 'heti', name: '合体', world: '凡界', stageCount: 4, stageNames: MORTAL_STAGES, cultivationNeeded: 50000000, statMultiplier: 700, unlocks: ['body_spirit_unity'], open: true, spec: '§4.1' },
  { id: 'dacheng', name: '大乘', world: '凡界', stageCount: 4, stageNames: MORTAL_STAGES, cultivationNeeded: 400000000, statMultiplier: 2300, unlocks: [], open: true, spec: '§4.1' },
  // ---- 渡劫(1-9 阶):渡劫 9 阶巅峰可渡劫飞升(§4.1) ----
  { id: 'dujie', name: '渡劫', world: '凡界', stageCount: 9, stageNames: NINE_STAGES, cultivationNeeded: 3300000000, statMultiplier: 8000, unlocks: ['treasure_xuelian', 'ascend'], open: true, spec: '§4.1' },
  // ---- 仙界(仙人/天仙各 1-9 阶;修为照抄 §4.2;1 仙元力 = 10 万修为) ----
  // 仙人:1→2 阶 1000 万凝聚 100 仙元力;2→9 阶每阶 50 仙元力;巅峰突破 400 万;合计 1→巅峰 ≈ 4900 万
  { id: 'xianren', name: '仙人', world: '仙界', stageCount: 9, stageNames: NINE_STAGES, cultivationNeeded: 10000000, statMultiplier: 30000, unlocks: ['cave_lingquantai'], open: true, spec: '§4.2' },
  // 天仙:天仙劫 600 万 ×5 = 3000 万;1→2 阶 5000 万凝聚 100 仙元力;2→9 阶每阶 1000 万;1-9 阶合计 ≈ 1.2 亿;巅峰突破 600 万
  { id: 'tianxian', name: '天仙', world: '仙界', stageCount: 9, stageNames: NINE_STAGES, cultivationNeeded: 50000000, statMultiplier: 120000, unlocks: [], open: true, spec: '§4.2' },
  // 真仙:预留,未开放(渡真仙劫 1 次 1200 万修为 ×5 = 6000 万)
  { id: 'zhenxian', name: '真仙', world: '仙界', stageCount: 9, stageNames: NINE_STAGES, cultivationNeeded: 12000000, statMultiplier: 400000, unlocks: [], open: false, spec: '§4.1/§4.2' }
]

export function realmSpecById(id: string): RealmSpec | undefined {
  return REALMS_SPEC.find((r) => r.id === id)
}
