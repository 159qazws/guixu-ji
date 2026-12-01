// 灵材谱 · 百工技艺 · 典籍志 —— 认知披露层。
// 核心设计:**知识不靠点「学习」按钮获得** —— 所以这里没有 unlock() 函数,
// 只有 encounter / note / study。三层认知:见过 → 认得 → 通途。

export interface MaterialDef {
  id: string
  name: string
  /** 品阶 1~5:越高越难识 */
  rank: number
  desc: string
  /** 主要用于哪门技艺 */
  use: string
}

export const MATERIALS: MaterialDef[] = [
  { id: 'm_herb_common', name: '寻常灵草', rank: 1, desc: '山野常见,叶脉微青。', use: '炼丹' },
  { id: 'm_herb_blood', name: '赤血芝', rank: 2, desc: '生于兽血浸透之地,色如凝血。', use: '炼丹' },
  { id: 'm_herb_moon', name: '月华草', rank: 3, desc: '只在月圆夜舒展,采之须即时入药。', use: '炼丹' },
  { id: 'm_herb_dragon', name: '龙涎藤', rank: 4, desc: '藤上浊露可续命,亦可炼毒。', use: '炼丹' },
  { id: 'm_herb_chaos', name: '混沌苔', rank: 5, desc: '生在界膜裂隙,见过它的人多半没能活着回来。', use: '炼丹' },
  { id: 'm_ore_iron', name: '凡铁', rank: 1, desc: '寻常矿石,胜在易得。', use: '炼器' },
  { id: 'm_ore_cloud', name: '云纹钢', rank: 2, desc: '断口有云纹,韧性极佳。', use: '炼器' },
  { id: 'm_ore_star', name: '星砂', rank: 3, desc: '自天外落下,握久了掌心发烫。', use: '炼器' },
  { id: 'm_ore_dark', name: '幽昙铁', rank: 4, desc: '触之无声,铸器需以音律镇之。', use: '炼器' },
  { id: 'm_ore_chaos', name: '归墟石', rank: 5, desc: '据说是诸界沉没后的残渣。', use: '炼器' },
  { id: 'm_page_old', name: '残页', rank: 2, desc: '字迹已被虫蛀去大半。', use: '抄经' },
  { id: 'm_page_true', name: '真解残章', rank: 4, desc: '读之如有人在你耳边说话。', use: '抄经' },
  { id: 'm_herb_thunder', name: '雷击木', rank: 3, desc: '被天雷劈过却未死,木心带电。', use: '炼丹' },
  { id: 'm_herb_ice', name: '冰魄花', rank: 3, desc: '只在终年不化之地开放。', use: '炼丹' },
  { id: 'm_herb_fire', name: '火棘果', rank: 3, desc: '入口如吞炭,却是上品药引。', use: '炼丹' },
  { id: 'm_herb_soul', name: '安魂草', rank: 4, desc: '生于乱葬之地,专安离散之魂。', use: '炼丹' },
  { id: 'm_herb_immortal', name: '仙灵草', rank: 5, desc: '仙界的空气里长出来的东西。', use: '炼丹' },
  { id: 'm_ore_blood', name: '血纹铁', rank: 2, desc: '铁上有天然血纹,锻时发烫。', use: '炼器' },
  { id: 'm_ore_thunder', name: '雷纹石', rank: 3, desc: '握久了手会麻。', use: '炼器' },
  { id: 'm_ore_void', name: '虚空屑', rank: 4, desc: '从界膜破口里刮下来的。', use: '炼器' },
  { id: 'm_ore_god', name: '神金', rank: 5, desc: '神界之物,凡火难熔。', use: '炼器' },
  { id: 'm_page_immortal', name: '仙篆残页', rank: 5, desc: '字是仙文,识得一半已属不易。', use: '抄经' },
  { id: 'm_beast_hide', name: '妖兽皮', rank: 2, desc: '柔韧异常,可制软甲。', use: '炼器' },
  { id: 'm_beast_bone', name: '妖骨', rank: 3, desc: '骨中有髓,髓中带毒。', use: '炼器' },
  { id: 'm_beast_core', name: '兽核', rank: 4, desc: '妖力凝结之所,火里会炸。', use: '炼器' },
  { id: 'm_spirit_sand', name: '灵砂', rank: 1, desc: '细如尘,积少成多。', use: '炼器' },
  { id: 'm_moon_dew', name: '月华露', rank: 3, desc: '月圆夜才能收满一盏。', use: '炼丹' },
  { id: 'm_dragon_scale', name: '龙鳞', rank: 5, desc: '鳞上有纹,纹成而鳞活。', use: '炼器' },
  { id: 'm_phoenix_feather', name: '凤羽', rank: 5, desc: '羽自燃,不燃尽不熄。', use: '炼器' },
  { id: 'm_star_iron', name: '星陨铁', rank: 4, desc: '从天外落下时还带着火。', use: '炼器' },
  // 洗髓耗材:不入 PILLS(不可直接服下),只在道体洗髓处消耗;首领小概率带出。
  { id: 'm_xisui_dan', name: '洗髓丹', rank: 3, desc: '丹成如露,入腹洗尽髓中旧痕,道体得以重铸。', use: '洗髓' },
  // 兽卵(§2.3 蛋中孵化):攒够枚数即可孵化灵兽;由高阶首领带出。不入 PILLS,不进战斗。
  { id: 'm_beast_egg', name: '兽卵', rank: 3, desc: '半透的一枚卵,里头有影子在动 —— 谁也不知道孵出什么。', use: '孵化' },
  // 签名耗材(§5.5):仅由分解「非稀有红装」得到,一次签名耗 1 颗。
  { id: 'm_hunyuan_crystal', name: '混元天晶', rank: 5, desc: '混元一炁凝成的晶髓,能将一缕道韵永铭于器。', use: '签名' },
  // 淬炼上限耗材(§5.4):满级后用 1 颗,淬炼清零、上限 +1,直至 40。来源为门派炼器阁。
  { id: 'm_tianji_stone', name: '天机重铸石', rank: 5, desc: '天机一泄,器魂重铸 —— 可拓淬炼之极限。', use: '淬炼' },
  // ---- 法宝成长链耗材(§6.2–6.5):灌魔 / 血练 / 归元三路的入口 ----
  { id: 'm_taiyi_stone', name: '太一石', rank: 4, desc: '太一为道之始,石中似有未定之数 —— 灌主技能之数。', use: '法宝·灌魔' },
  { id: 'm_xuanzhen_stone', name: '玄真石', rank: 4, desc: '玄真藏万法,磨之则现其形。', use: '法宝·子技能' },
  { id: 'm_miwen_stone', name: '太一密文石', rank: 5, desc: '石上密文一行行地涨,攒满时主技能自成 —— 一百五十块必成。', use: '法宝·灌魔保底' },
  { id: 'm_fabao_fujian', name: '法宝附件', rank: 4, desc: '自法宝上脱落的一角,尚存一缕器韵 —— 门派禁地常能拾得。', use: '法宝·炼魂' },
  { id: 'm_treasure_soul', name: '法宝魂魄', rank: 4, desc: '法宝里养出的一点灵性,离了器身仍不肯散。', use: '法宝·血练' },
  { id: 'm_shahua', name: '霎那芳华', rank: 4, desc: '一瞬即枯,却把那一刻的锋锐留了下来。', use: '法宝·血练换向' },
  { id: 'm_zhichi', name: '咫尺天涯', rank: 4, desc: '一念可至万里之外 —— 也可把这一寸劲再逼深一分。', use: '法宝·血练提升' },
  { id: 'm_guiyuan_jade', name: '归元灵玉', rank: 5, desc: '玉中一炁周流不歇,可把走岔了的道再拨回起点。', use: '法宝·归元' },
  // 走格地标「劫眼」产物:不新开货币,只作既有灵材谱的一味高阶材料。
  { id: 'm_jiejing', name: '劫晶', rank: 4, desc: '劫气在石缝里压了太久,凝成一块不肯散的黑晶。', use: '炼器' }
]

export interface CraftDef {
  id: string
  name: string
  desc: string
  /** 满级 */
  maxLevel: number
  /** 怎么练(产出点)与练成了管什么(消耗点)—— 图鉴照此展示,一字不虚 */
  effect: string
}

/**
 * 百工技艺:技艺不足不是「不能炼」,而是炼出什么样的成品。
 *
 * 六门各有一条**唯一产出点**(干活涨经验)与一条**唯一消耗点**(等级回接到概率或产物质量):
 *   识材 ← 灵材照面 → 抬「见过」概率
 *   辨药 ← 灵材照面 → 抬「认得」概率
 *   配伍 ← 炼丹     → 抬炼出丹药的纯度
 *   凝丹 ← 炼丹     → 削不稳定丹的炸炉率
 *   锻打 ← 强化     → 抬每一级强化的三维增量
 *   铭纹 ← 签名     → 抬签出的属性值
 * 双向锁见 core/craftReachability.spec:少了产出或少了消耗,构建即红灯。
 */
export const CRAFTS: CraftDef[] = [
  { id: 'c_shicai', name: '识材', desc: '看一眼便知成色。', maxLevel: 100, effect: '每遇一味灵材即长;识得越准,越容易「见过」新灵材。' },
  { id: 'c_bianyao', name: '辨药', desc: '配伍之前,先辨其性。', maxLevel: 100, effect: '见过之后的灵材再照面即长;辨得越透,越容易「认得」。' },
  { id: 'c_peihe', name: '配伍', desc: '药性相生相克,差一线则功倍。', maxLevel: 100, effect: '五行炼丹成丹即长;配伍越老,炼出的丹纯度越高。' },
  { id: 'c_ningdan', name: '凝丹', desc: '火候到了,丹自成。', maxLevel: 100, effect: '每炼一炉即长;火候越稳,不稳定丹越不易炸炉。' },
  { id: 'c_lianqi', name: '锻打', desc: '千锤百炼,方成器形。', maxLevel: 100, effect: '每强化一件即长;锤得越勤,每级强化涨得越多。' },
  { id: 'c_mingwen', name: '铭纹', desc: '纹成而器活。', maxLevel: 100, effect: '每签名一次即长;纹刻得越熟,签出的属性越高。' }
]

export function craftDef(id: string): CraftDef | undefined {
  return CRAFTS.find((c) => c.id === id)
}

// ---------- 技艺的效果系数(唯一一份数值,别处一律不留魔法数字) ----------

/** 每点技艺的成品加成(线性);满级 100 → +10% */
export const CRAFT_BONUS_PER_LEVEL = 0.001
/** 加成封顶:技艺只做「锦上添花」,不许压过主线成长 */
export const CRAFT_BONUS_CAP = 0.1
/** 凝丹每点削去的不稳定丹失败率 */
export const CRAFT_FAIL_CUT_PER_LEVEL = 0.0015
/** 不稳定丹失败率的技艺下限:火候再老,险丹仍有险 */
export const CRAFT_FAIL_FLOOR = 0.1

/** 技艺等级 → 成品加成倍率(1 + 等级 × 每级,封顶) */
export function craftBonus(level: number): number {
  const lv = Number.isFinite(level) ? Math.max(0, level) : 0
  return 1 + Math.min(CRAFT_BONUS_CAP, lv * CRAFT_BONUS_PER_LEVEL)
}

/** 凝丹技艺 → 不稳定丹实收失败率:在原失败率上削,但既不高于原值、也不低于下限 */
export function craftFailRate(base: number, ningdanLevel: number): number {
  if (!(base > 0)) return 0
  const lv = Number.isFinite(ningdanLevel) ? Math.max(0, ningdanLevel) : 0
  const floor = Math.min(base, CRAFT_FAIL_FLOOR)
  return Math.max(floor, base - lv * CRAFT_FAIL_CUT_PER_LEVEL)
}

export function materialDef(id: string): MaterialDef | undefined {
  return MATERIALS.find((m) => m.id === id)
}

/** 灵材用途 → 该去哪用。route 名与 query.tab 对齐各页签,不另造跳转口径。 */
export interface MaterialUseTarget {
  /** 展示名,如「洞府 · 丹房」 */
  label: string
  /** router 目标 */
  to: { name: string; query?: Record<string, string> }
}

/**
 * 「这门技艺在哪做」的唯一映射 —— 行囊的「前往」按钮与可达性 spec 共用此表。
 *
 * 新增材料若引入新的 use 值,必须在此登记(否则 materialUse.spec 红灯),
 * 与项目「新增内容必须有真实入口」同一纪律。
 * 未登记的 use 表示该技艺**暂无直接入口**,界面照实说明,不编一个假跳转。
 */
export const MATERIAL_USE_TARGETS: Record<string, MaterialUseTarget> = {
  炼丹: { label: '洞府 · 丹房', to: { name: 'dongfu', query: { tab: 'alchemy' } } },
  炼器: { label: '洞府 · 炼器炉', to: { name: 'dongfu', query: { tab: 'forge' } } },
  抄经: { label: '修炼 · 参悟', to: { name: 'home', query: { tab: 'cultivate' } } },
  洗髓: { label: '人物 · 道体', to: { name: 'home', query: { tab: 'character' } } },
  孵化: { label: '伙伴 · 灵兽', to: { name: 'companion', query: { tab: 'pet' } } },
  签名: { label: '行囊 · 装备', to: { name: 'inventory', query: { tab: 'gear' } } },
  淬炼: { label: '行囊 · 装备', to: { name: 'inventory', query: { tab: 'gear' } } },
  '法宝·灌魔': { label: '行囊 · 法宝', to: { name: 'inventory', query: { tab: 'artifact' } } },
  '法宝·子技能': { label: '行囊 · 法宝', to: { name: 'inventory', query: { tab: 'artifact' } } },
  '法宝·灌魔保底': { label: '行囊 · 法宝', to: { name: 'inventory', query: { tab: 'artifact' } } },
  '法宝·炼魂': { label: '行囊 · 法宝', to: { name: 'inventory', query: { tab: 'artifact' } } },
  '法宝·血练': { label: '行囊 · 法宝', to: { name: 'inventory', query: { tab: 'artifact' } } },
  '法宝·血练换向': { label: '行囊 · 法宝', to: { name: 'inventory', query: { tab: 'artifact' } } },
  '法宝·血练提升': { label: '行囊 · 法宝', to: { name: 'inventory', query: { tab: 'artifact' } } },
  '法宝·归元': { label: '行囊 · 法宝', to: { name: 'inventory', query: { tab: 'artifact' } } }
}

/**
 * 「暂无直接入口」白名单:该 use 值**在游戏里确实还没有可去之处**,界面照实说明。
 * 目前为空 —— 炼器一门已由洞府·炼器炉接上。留此机制是为新增用途时先落白名单、
 * 再补入口,不让 materialUse.spec 因「暂未接线」而红,也不编假跳转。
 */
export const MATERIAL_USE_NO_ENTRY = new Set<string>()

export function materialUseTarget(use: string): MaterialUseTarget | undefined {
  return MATERIAL_USE_TARGETS[use]
}

// ---------- 认知三层 ----------

/** 第 2 层「认得」需要照面几次 */
export const SEEN_FOR_NATURE = 4

export interface LoreEntry {
  /** 照面次数 */
  seen: number
  /** 认知层:0 未见 / 1 见过 / 2 认得 / 3 通途 */
  stage: 0 | 1 | 2 | 3
}

export const EMPTY_LORE: LoreEntry = { seen: 0, stage: 0 }

/** 第 1 层「见过」的概率:品阶越高越难 */
export function discernChance(rank: number, discernLevel: number, seen: number): number {
  const base = 0.25 + discernLevel * 0.006 + seen * 0.08
  return Math.max(0.02, Math.min(0.95, base - (rank - 1) * 0.12))
}

/** 第 2 层「认得」:需照面够多 + 技艺够 */
export function natureChance(rank: number, discernLevel: number, craftLevel: number, seen: number): number {
  if (seen < SEEN_FOR_NATURE) return 0
  const base = 0.2 + discernLevel * 0.004 + craftLevel * 0.004 + seen * 0.04
  return Math.max(0, Math.min(0.9, base - (rank - 1) * 0.1))
}

/** 第 3 层「通途」的唯一途径:用过。**失败反而记更牢** */
export function noteMaterialUsed(succeeded: boolean): number {
  return succeeded ? 0.22 : 0.34
}

/** 敌人认知阈值:被打疼过的记得最牢 */
export const ENEMY_LORE_THRESHOLDS = [0, 1, 5, 14]
export const ENEMY_LORE_BOSS_MULT = 2
export const ENEMY_LORE_LOSS_WEIGHT = 3

export function enemyLoreStage(encounters: number, isBoss = false): 0 | 1 | 2 | 3 {
  const n = encounters * (isBoss ? ENEMY_LORE_BOSS_MULT : 1)
  let stage: 0 | 1 | 2 | 3 = 0
  ENEMY_LORE_THRESHOLDS.forEach((t, i) => { if (n >= t) stage = i as 0 | 1 | 2 | 3 })
  return stage
}

/** 记一次照面/战果:胜 1 分,败 3 分(被打疼过的敌人记得最牢) */
export function noteEnemy(prev: number, win: boolean): number {
  return prev + (win ? 1 : ENEMY_LORE_LOSS_WEIGHT)
}
