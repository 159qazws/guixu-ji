import type { GNum } from '@/utils/gnum'

// ============================================================
// 全局类型。命名与结构继承原作(快照进战斗、词条即属性键),
// 但只保留核心循环用得上的字段 —— 复刻的是机制,不搬终局内容。
// ============================================================

// ---------- 属性 ----------
/** 所有加成(mods)的键。数据表与结算共用同一张键表:
 *  凡新增键,必须既有人写(数据/装备)也有人读(结算),否则会被 dataIntegrity 式审计揪出。 */
export type StatKey =
  // 战斗·基础
  | 'attackPct' | 'defensePct' | 'hpPct' | 'speed'
  // 战斗·命中体系
  | 'critRate' | 'critDamage' | 'dodgeRate' | 'accuracy'
  // 战斗·攻防特效
  | 'lifesteal' | 'shieldPower' | 'damageBonus' | 'damageReduction' | 'armorPen'
  | 'counterRate' | 'counterDamage' | 'comboRate' | 'stunRate' | 'stunResist'
  | 'regenPerRound' | 'executeThreshold'
  /** §2.1 抗暴:减免被暴击的概率(长期需要的生存向) */
  | 'critResist'
  /** §2.1 致伤:提升敌方受伤 —— 攻方侧的受伤加深乘区(伤魂丹) */
  | 'woundBonus'
  // 战斗·五种控制抗性(§2.1「抗性」):眩晕即抗震慑(冰冻走它),其余四键各管一类
  | 'weakenResist' | 'charmResist' | 'sleepResist' | 'sealResist'
  // 修行
  | 'cultivationSpeed' | 'qiRegenPct' | 'breakthroughRate' | 'tribulationResist'
  | 'tribulationShield' | 'tribulationHeal'
  // 机缘
  | 'luck' | 'dropRate' | 'explorationSpeed' | 'offlineEfficiency'
  /** §2.1 福源值:提升普通装备与个人 BOSS 红装掉率(走 loot 的加成乘区) */
  | 'fortune'

export type StatMods = Partial<Record<StatKey, number>>

// ---------- 战斗控制(规格书 §3.2) ----------
/** 五种控制类型:魅惑(跳过攻击与技能)/ 冰冻(延迟行动)/ 虚弱(属性下降)/ 昏睡(无法行动)/ 禁法(技能封锁) */
export type ControlType = '魅惑' | '冰冻' | '虚弱' | '昏睡' | '禁法'
/** 五种控制抗性键(冰冻命中「眩晕抗性」) */
export type ControlResistKey = '眩晕' | '虚弱' | '魅惑' | '昏睡' | '禁法'

/** 战斗单位抗性表(§2.1):五种控制抗性 + 穿透压制抗性 + 闪避 */
export interface ControlResists {
  眩晕?: number
  虚弱?: number
  魅惑?: number
  昏睡?: number
  禁法?: number
  /** 穿透压制抗性:穿透判定需 > 它(§2.2) */
  penetration?: number
  /** 闪避:对抗命中(§2.2) */
  evade?: number
}

/** 属性来源行:面板上每个数字都要能答「你从哪来的」 */
export interface StatSourceRow {
  source: string
  key: StatKey
  value: number
}

export interface CombatStats {
  attack: GNum
  defense: GNum
  maxHp: GNum
  speed: number
}

// ---------- 境界 ----------
export type WorldId = 'mortal' | 'immortal'
export interface RealmDef {
  id: number // major,从 0 起
  name: string
  world: WorldId
  lifespanYears: number
  desc: string
}

// ---------- 灵根 ----------
/** 灵根元素:五行根 + 变异根(风雷冰光暗) + 混沌 */
export type ElementId = 'metal' | 'wood' | 'water' | 'fire' | 'earth' | 'wind' | 'thunder' | 'ice' | 'light' | 'dark' | 'chaos'
/** 旧存档字段兼容:早期版本只有一个灵根 id */
export type LinggenId = ElementId

export interface SpiritRoot {
  element: ElementId
  /** 资质 40~100 */
  aptitude: number
}

/** 灵根画像:一副天生的牌面(1~5 根),而非单一属性 */
export interface LinggenProfile {
  roots: SpiritRoot[]
  gradeName: string
  /** 修炼速度倍率(单根质地 × 根数修正 × 杂度惩罚;根越多越杂、质差越大,倍率越低) */
  growthMult: number
}

// ---------- 功法 ----------
export type GongfaType = 'main' | 'sub' | 'secret'
export interface GongfaDef {
  id: string
  name: string
  type: GongfaType
  /** 功法层:0 入门 / 1 中乘 / 2 上乘 / 3 大乘 —— 开局只从第 0 层随机 */
  tier: number
  quality: number // 1..5
  minMajor: number
  desc: string
  element?: ElementId
  baseMods: StatMods
  /** 每升一级的增量 */
  perLevelMods: StatMods
  maxLevel: number
  /** 主修功法给战斗提供的招式 */
  skill?: CombatSkill
  /**
   * 秘术:功法的第二技能,练到 unlockLevel 层自行领悟。
   *
   * 与 skill(起手式)并列,不是替换 —— 战斗时两者同在一个权重池里被抽,
   * 所以「练到深处多一手」在战斗里真的能被看见,而不是换个名字。
   * 引擎侧零改动:CombatantSnap.skills 本来就是数组。
   */
  mystic?: MysticDef
}

export interface MysticDef {
  /** 秘术名(战斗日志里会显示) */
  name: string
  /** 一句说明:玩家在功法详情里读到的那行 */
  desc: string
  /** 练到第几层领悟 */
  unlockLevel: number
  skill: CombatSkill
}

export interface CombatSkill {
  name: string
  /** 伤害倍率(对普攻 1.0) */
  mult: number
  /** 每回合发动权重 */
  rate: number
  /** 附加效果 */
  stun?: number
  shield?: number
  heal?: number
  hits?: number
  // ---- 规格书 §3.2 控制:控制判定必须走「能力值 > 抗性」这条规则 ----
  /** 控制类型(五种);缺省表示无控制 */
  controlType?: ControlType
  /** 控制能力值:须 > 目标对应抗性才生效 */
  controlValue?: number
  /** 控制持续回合(默认 1) */
  controlRounds?: number
  /** 山河扇「封回血」:无视抗性,纯概率(§3.2) */
  sealHealChance?: number
}

// ---------- 条件式战斗策略(F-11) ----------
// 只改「这一回合出哪一手」,不改任何伤害公式;无策略时引擎逐字走旧路径。
export type CombatPolicyConditionKind =
  | 'hpBelow' // 己方气血低于比例
  | 'enemyHpBelow' // 敌方气血低于比例
  | 'roundAtLeast' // 回合数达到
  | 'yuanAtLeast' // 真元不低于
  | 'enemyControlled' // 敌方当前被控制
  | 'allyPresent' // 有随行同伴助战

export interface CombatPolicyCondition {
  kind: CombatPolicyConditionKind
  /** 比例条件为 0~1(编辑层按百分比输入);回合/真元为整数 */
  value?: number
}

export type CombatPolicyBestBy = 'mult' | 'heal' | 'shield' | 'control' | 'stun'

export type CombatPolicyAction =
  | { kind: 'basic' }
  | { kind: 'skill'; name: string }
  | { kind: 'best'; by: CombatPolicyBestBy }

export interface CombatPolicyRule {
  id: string
  label?: string
  /** 条件全部满足才命中(AND);最多 3 条,由 normalize 收口 */
  when: CombatPolicyCondition[]
  action: CombatPolicyAction
}

export interface CombatPolicy {
  rules: CombatPolicyRule[]
}

// ---------- 装备 ----------
export type EquipSlot = 'weapon' | 'robe' | 'hat' | 'boots' | 'ring' | 'pendant' | 'jade' | 'scroll'
export type GearBaseKey = 'attack' | 'defense' | 'maxHp' | 'speed'
export interface EquipmentTemplate {
  id: string
  name: string
  slot: EquipSlot
  desc: string
  /** 生成时属性权重(weapon 偏攻、robe 偏血……) */
  base: Partial<Record<GearBaseKey, number>>
  tier: number
  fixedMods?: StatMods
}

export interface QualityDef {
  id: string
  name: string
  rank: number
  /** 基础三维倍率 */
  mult: number
  affixes: [min: number, max: number]
  fromTier: number
  toTier: number
  weight: number
  color: string
}

export interface AffixDef {
  id: string
  name: string
  desc: string // 含 {v} 占位
  key: StatKey
  min: number
  max: number
  weight: number
  slots?: EquipSlot[]
}

export interface EquipmentAffix {
  affixId: string
  value: number
  /** 成色(0~1 掷点):判断「词条近满」用,与数值分离 —— 数值会随品质缩放,成色不会 */
  roll: number
}

// ---------- 签名(仙品专属) ----------
/**
 * 器铭:落签时记下的土贡出处。只作口味留痕,不参与任何数值计算。
 * 一经落签随签名永久绑定,不可改、不可拆、不可转移。
 */
export interface SignInscription {
  /** 土贡所属地域 id */
  regionId: string
  /** 该地域用于落签的土贡 materialId */
  materialId: string
}

/**
 * 签名状态。挂在器件实例上,**永久绑定单件**:不可重掷、不可传承、不可移除。
 * 仅仙品(rank5)装备可落签;text 创建时定死,之后只在 level 上递增(封顶 +30)。
 */
export interface SignState {
  /** 玩家自定义签名文字(创建后不可改) */
  text: string
  /** 签名等级 1..30,每级附加固定属性 */
  level: number
  /** 可选器铭(来自东头土贡天晶);无此字段即未记器铭 */
  inscription?: SignInscription
}

export interface EquipmentInstance {
  uid: string
  templateId: string
  /** 品质档 1..5:下品/中品/上品/极品/仙品 */
  qualityRank: number
  /** 折算到当前境界段的基础三维 */
  attack: number
  defense: number
  maxHp: number
  speed: number
  affixes: EquipmentAffix[]
  /**
   * 强化投入账本:只有这里记得住「这件我砸过多少」,分解返还靠它算。
   * times 是**第几次**强化 —— 成本按次数递增,不能拿 dust 累计额当次数
   * (dust 是花的钱,dust 越多不代表次数越多,两者会脱钩)。
   */
  invested?: { dust: number; stone: number; times?: number }
  /** 上锁:不许被自动裁决 / 凝炼 */
  locked?: boolean
  /**
   * 套装印记:散件与极品以下永远无此字段(零迁移)。
   * 仅生成时 qualityRank≥5 小概率打标,见 data/setBonuses。
   */
  setId?: string
  /**
   * 封器入道:玩家标记「转世时带走」的器件。与 locked 并列的独立动作 ——
   * 上锁说「别拆」,封印说「带走」。字段随实例走:器件被分解/出售时它自然
   * 消失,不用另维护 uid 集合(集合方案要在物品消失时逐个清理,易漏)。
   */
  sealed?: boolean
  /**
   * 已打孔数(0..按品质的孔上限 maxHoles)。孔是**手动打**出来的,不再由品质自动派生;
   * 字段缺失的老装备按旧孔槽长度迁移(见 core/gems.holesOf)。读时派生,零迁移。
   */
  holes?: number
  /**
   * 宝石孔槽(gemId 或空),长度 = holes(已打孔数)。
   * 空孔可镶嵌;有石点拆卸免费返还。坏 id 一律回落空孔。
   */
  sockets?: (string | null)[]
  /**
   * 淬炼等级(§5.4):初始上限 30,用天机重铸石可清零并把上限 +1 直至 40。
   * 缺省时按 invested.times 回填(老档零迁移)。
   */
  temper?: number
  /** 淬炼上限(缺省 30);重铸石每次 +1,封顶 40 */
  temperCap?: number
  /** 签名(§5.5);无此字段即未签名 */
  sign?: SignState
  /**
   * 洗炼逐条锁定(与 affixes 等长):锁住的词条不被洗炼重掷。
   * 与整件 `locked`(「别拆/别熔」)是两回事 —— 这条说「洗炼时别动这一条」。
   * 锁定条数上限 = sealCapacity(至少留一个可洗位)。
   */
  affixLocks?: boolean[]
  /**
   * 每条词条的洗炼次数(与 affixes 等长)。全部 ≥1 即「通洗」,可觉醒魂印。
   * 洗炼本身即重掷(与 reforge 同一动作),这里只记「洗过几次」用于觉醒判定。
   */
  washes?: number[]
  /** 觉醒魂印 id(全词条通洗后由 core/soulMark.soulMarkOf 唯一派生并落盘);无则未觉醒 */
  soulMark?: string
  /**
   * 掉落时的区域阶(1..12)。2026-10 难度曲线复审新增:装备 flats 随境界曲线写死为绝对值,
   * 曲线一变老档就与新建模不一致,故落盘掉落阶,由 sanitize 按当前曲线精确归一;
   * 缺此字段的老装备按旧曲线反演补齐(零迁移自愈,见 core/equipGen.inferGearTier)。
   */
  tier?: number
  createdAt: number
}

// ---------- 敌人 / 区域 ----------
export interface BossPhase {
  hpThreshold: number
  label: string
  modChanges?: StatMods
  /** 该阶段额外解锁的技能(与本体技能池并存,过阶段才启用) */
  skills?: CombatSkill[]
  /** 破阶段时的一次性演出:一句台词 + 可选回血/护盾(只结算一次) */
  once?: { text: string; heal?: number; shield?: number }
}

export interface EnemyDef {
  id: string
  name: string
  icon: string
  tier: number
  hpMult: number
  atkMult: number
  defMult: number
  speed: number
  skills: CombatSkill[]
  isBoss?: boolean
  phases?: BossPhase[]
  /**
   * 成群规模上限(1 或未设 = 独行)。
   *
   * 为什么放在敌表上而不是区域上:狼本来就成群、明王本来就独尊 —— 群居与否是
   * 这一种妖的习性,不是某块地的规则。历练遭遇时向这个上限掷点(1~pack),
   * 掷到几就是几个;首领永不进群(它的强度按「一夫当关」配的)。
   */
  pack?: number
}

export interface RegionDef {
  id: string
  name: string
  desc: string
  tier: number
  minMajor: number
  danger: 1 | 2 | 3 | 4 | 5
  enemies: string[]
  boss: string
  eventTags: string[]
  /** 所属章节号(1 起)。章节名与剧情另开表(data/chapters、data/story),此处只留归属。 */
  chapter: number
  /** 本章内关卡序号(1 起);与 chapter 组成关卡编号「1-1」 */
  index: number
  requireCleared?: string
  /** 支线关:不占主线章节编号,不在「通关解锁下一区」的链上 */
  side?: boolean
  /** 地形描述(走格子探索抬头那一行);名场小图自带 */
  terrain?: string
  /** 走格子地图尺寸(未设则按 tier/danger 推导,见 data/grid) */
  gridSize?: { cols: number; rows: number }
  /** 逐地格型权重(名场小图自带;未设则按 danger 推导) */
  gridWeights?: Array<{ type: GridCellType; weight: number }>
  /**
   * 掉落池(§19.1:装备/药草/门派触发物)—— 由地图表带出,仅地图挂机链路有值。
   * 区域历练(data/regions)不带此字段,故为可选:afterWin 见不到池即一次 rng 都不多掷。
   */
  dropPool?: string[]
}

// ---------- 丹药 / Buff ----------
export interface BuffDef {
  id: string
  name: string
  desc: string
  durationSec: number
  mods: StatMods
  kind: 'good' | 'bad'
}

export interface PillDef {
  id: string
  name: string
  desc: string
  quality: number
  kind: 'instant' | 'buff'
  /** 即时效果:按「等效闭关秒数」计价,全游戏只有一把经验尺 */
  instant?: { expSecs?: number; qiPct?: number; healPct?: number }
  buffId?: string
  /** 配方:herb 是抽象灵草计数(旧口径);materials 是具体灵材(新材料闭环,可选) */
  recipe?: { herb: number; stoneTier: number; materials?: Record<string, number> }
  minMajor: number
}

export interface BuffInstance {
  defId: string
  endsAt: number
}

// ---------- 灵兽 ----------
export type PetPersonality = 'greedy' | 'steady' | 'fierce' | 'cautious' | 'proud' | 'wild'

export interface PetDef {
  id: string
  name: string
  desc: string
  quality: number
  /** 性格:决定历练时的行为倾向(选伙伴 = 选路线风格) */
  personality: PetPersonality
  mods: StatMods
  /** 可学/装备的神通 id(见 data/pets 的 PET_SKILLS;至多装配一条,词条走既有灵兽面板出口) */
  skills: string[]
}

// ---------- 事件 ----------
export type EventEffect =
  | { type: 'exp'; secs: number }
  | { type: 'stone'; tier: number; amount: number }
  | { type: 'material'; id: 'herb' | 'ore'; amount: number }
  | { type: 'buff'; id: string }
  | { type: 'pill'; id: string; amount: number }
  | { type: 'equipment'; minQualityRank: number }
  | { type: 'nothing' }
  /** 离线自动结算是禁止替玩家拍板成长型收益的白名单校验用 */
  | { type: 'gongfa'; id: string }
  /** 收服灵兽:走进 OFFLINE_SAFE 白名单(离线也可能撞见),但不替玩家决定让它随行 */
  | { type: 'pet'; id: string }

export interface EventOutcome {
  weight: number
  text: string
  effects: EventEffect[]
}

export interface EventChoice {
  label: string
  hint?: string
  /** 选择前置扣费(灵石);余额不足则该选择不可选 —— 界面说的话必须与结算一致 */
  cost?: { stone: number }
  outcomes: EventOutcome[]
  isDefault?: boolean
  /** 断缘:选了它直接推进到链尾,这一段缘分到此为止 */
  endsChain?: boolean
}

export interface EventDef {
  id: string
  title: string
  text: string
  tags: string[]
  minMajor?: number
  once?: boolean
  weight: number
  choices: EventChoice[]
  /** 所属奇缘链 id(链条身份只此一处,不靠 id 前缀猜) */
  chain?: string
  /** 回响事件:该链走到尾(含 endsChain 断缘)后才入普通池 —— 链走完,世界改变 */
  requireChainDone?: string
  /** 旧人事件:须有随行者满足同游/情谊门槛才入池(情谊只改际遇,绝不给属性) */
  requireCompanion?: { id?: string; minOutings?: number; minAffinity?: number }
}

// ---------- 洞府 ----------
export type BuildingId = 'mansion' | 'array' | 'alchemy' | 'field' | 'library' | 'lingquan'
export interface BuildingDef {
  id: BuildingId
  name: string
  desc: string
  maxLevel: number
  unlockMajor: number
  costBase: number
  effectText: (lv: number) => string
  mods?: (lv: number) => StatMods
}

// ---------- 终局:道途 / 天界远征 / 契约 / 变数 / 试炼 ----------
export type DaoPathId = 'sword' | 'longevity' | 'fate' | 'slaughter'

export interface DaoPathDef {
  id: DaoPathId
  name: string
  seal: string
  desc: string
  ruleText: string[]
  rules: CombatRules
  deepText: string[]
}

export interface WorldFoeShape {
  name: string
  icon: string
  atkR: number
  defR: number
  hpR: number
  speed: number
  skills: CombatSkill[]
  mods?: StatMods
  /** boss 阶段(血量降到阈值时改词条);缺省无阶段 —— 既有 foe 逐位序列不变 */
  phases?: BossPhase[]
}

export interface WorldRouteNode {
  id: string
  name: string
  desc: string
  foe: WorldFoeShape
  rules?: CombatRules
  bonus: number
  riskText: string
}

export interface CelestialWorldDef {
  id: string
  name: string
  seal: string
  anchorTier: number
  desc: string
  ruleText: string[]
  rules: CombatRules
  entryCost: number
  fights: number
  healBetweenPct: number
  foes: WorldFoeShape[]
  guardian: WorldFoeShape
  rewardDaoSource: number
  routes: [WorldRouteNode, WorldRouteNode][]
}

export interface PactDef {
  id: string
  name: string
  seal: string
  desc: string
  ruleText: string
  rules?: CombatRules
  special?: 'soloArtifact' | 'endHp80' | 'sealCore'
  sourceMult: number
}

export interface MutatorDef { id: string; name: string; text: string; rules: CombatRules }

export interface TrialDef {
  id: string
  name: string
  seal: string
  anchorTier: number
  desc: string
  ruleText: string[]
  rules: CombatRules
  entryCost: number
  fights: number
  healBetweenPct: number
  escalation: number
  rewardDaoSource: number
}

/** 道痕:每一趟远征/试炼/变数的战录 */
export interface DaoMark {
  life: number
  daoPathId: DaoPathId | null
  targetId: string
  targetName: string
  cleared: boolean
  rounds: number
  buildName: string
  powerText: string
  at: number
  ruleset?: string
  context?: { worldId?: string; mutatorIds?: string[]; gateId?: string }
}

export interface WorldRunState {
  worldId: string
  pactId: string | null
  layer: number
  bonus: number
  rows: { foeName: string; win: boolean; rounds: number; hpLeftPct: number }[]
  carriedHpPct: number
  totalRounds: number
  winStacks: number
}

// ---------- 战斗规则 ----------
/** 不改变引擎逻辑,只改变本场战斗的规则参数。
 *  秘境 / 终局 / 试炼 / 契约 / 天道 全部只吐这个对象,引擎一处消费 —— 这是「一套引擎多种玩法」的关键接口。 */
export interface CombatRules {
  /** 覆盖回合上限 */
  maxRounds?: number
  playerAtkMult?: number
  enemyAtkMult?: number
  enemyHpMult?: number
  /** 治疗效率(吸血/回复/招式治疗) */
  healMult?: number
  /** 护盾上限比例(默认 1 = 不设限;0.25 = 盾最多只到两成半气血) */
  shieldCapRatio?: number
  /** 玩家开场气血比例(逐场携带血量用) */
  playerStartHpPct?: number
  /** 叠加给双方的额外加成 */
  playerExtraMods?: StatMods
  enemyExtraMods?: StatMods
  /** 每若干回合:玩家回血/得盾,敌方攻势渐涨 */
  perRounds?: {
    interval: number
    playerHealPct: number
    playerShieldPct: number
    enemyAtkGrowth: number
  }
  /**
   * 我方编队各员开场气血比例(与快照 squad 同序)。
   * 与 playerStartHpPct 同一路数:连战(群战/塔/秘境)把上一场打剩的血带进下一场。
   * 0 表示该员仍倒着(下一场不会复活),缺省则满载。
   */
  squadStartHpPct?: number[]
}

// ---------- 战斗快照与解算 ----------
export interface ActiveArtifact {
  name: string
  interval: number
  effect: 'damage' | 'drain' | 'shield' | 'heal' | 'stun' | 'weaken'
  power: number
}

/**
 * 随行同伴的战斗助战(§友人助战)。
 *
 * 口径(与 data/companions 的 assistChanceOf 逐字对应):
 *   · 只有**随行者**才谈得上助战 —— 随行是显式选择、占唯一槽位、非道侣付灵石;
 *   · `chance`(肯不肯出手)由情谊映射,情谊越深越可能搭手;
 *   · `power` / `guardPct`(出手轻重)是**常数**,不随情谊变 —— 这是对
 *     「情谊不转属性」红线的最小偏离:好感买的是「有人愿意搭把手」,不是战斗力。
 */
export interface CombatAlly {
  name: string
  /** 每回合出手概率(0~1),由情谊映射;只决定「肯不肯出手」 */
  chance: number
  /** 助战那一击的威力系数(× 我方攻击力),固定,不随情谊 */
  power: number
  /** 「替你挡一次」时卸去的伤害比例(0~1),固定,不随情谊 */
  guardPct: number
}

/** 出战单位的三维 + 身法:主角 / 道侣战神 / 灵兽同一把尺 */
export interface UnitStats {
  attack: GNum
  defense: GNum
  maxHp: GNum
  speed: number
}

/** 周天盘在战斗开始时的结算结果:只给乘区,不改任何伤害公式 */
export interface CombatCycle {
  /** 相生链层数(最多 3):末端技能增伤 */
  sheng: number
  /** 逆周天层数(最多 2):全体增伤 + 开战反噬 */
  ni: number
  /** 相生链末端的技能名(没有则为空) */
  tail?: string
}

export interface CombatantSnap {
  name: string
  attack: GNum
  defense: GNum
  maxHp: GNum
  speed: number
  mods: StatMods
  skills: CombatSkill[]
  /** 条件式战斗策略(仅玩家侧;缺省 = 旧加权随机路径) */
  policy?: CombatPolicy
  /** 周天盘结算结果(仅玩家侧;缺省 = 未排盘/无相生相克) */
  cycle?: CombatCycle
  /** 随行同伴助战(仅玩家侧,且仅当有人随行)。见 CombatAlly */
  ally?: CombatAlly
  /**
   * 我方编队(主角之外):上阵的战神道侣 + 随行灵兽,各成一格自成单位。
   * 只有**玩家侧主角快照**会带 —— 敌方快照恒无此字段。
   * 编队为空时引擎不额外取任何随机数,既有战斗的逐位序列逐字不变。
   */
  squad?: CombatantSnap[]
  /** 头像图标(emoji;来自敌表 icon)。战斗页据此把剪影换成头像阵位 */
  icon?: string
  /** 法宝主动:每 interval 回合触发一次(仅玩家侧) */
  artifacts?: ActiveArtifact[]
  /** boss 阶段;玩家侧为空 */
  phases?: BossPhase[]
  // ---- 规格书 §3 战斗四公式所需的可选真值 ----
  /** §3.1 真元:每个技能行动消耗恒定 2000;缺省用 DEFAULT_BATTLE_YUAN 兜底 */
  yuan?: number
  /** §2.2 等级:用于越级衰减判定;缺省视为同级(衰减为 0) */
  level?: number
  /** §2.2 除咒丹:有效等级差减免(全作唯一缓解越级衰减的手段) */
  levelDownPenalty?: number
  /** §2.1 穿透:对高等级目标的全属性压制(判定需 > 目标穿透抗性) */
  penetration?: number
  /** §2.1 命中:命中不足则该段伤害为 0 */
  hit?: number
  /** §2.1/§3.2 五种控制抗性 + 穿透/闪避抗性 */
  resists?: ControlResists
}

export type CombatLogType = 'atk' | 'skill' | 'crit' | 'shield' | 'heal' | 'dodge' | 'proc' | 'stun' | 'phase' | 'info' | 'win' | 'lose'

export interface CombatLogEntry {
  t: CombatLogType
  side: 'p' | 'e' | 'sys'
  text: string
  dmg?: number
  /** 双方当前血量比例(0~1),UI 回放逐行播这两个数 */
  php: number
  ehp: number
  /**
   * 群战:这一行属于第几个敌人(0 起)。单挑不带此字段。
   * 回放据此判断「打到第几个了」,以决定敌方阵位上哪些头像该熄灭。
   */
  foeIdx?: number
  /**
   * 我方编队各员此刻的气血比例(与快照 squad 同序)。**无编队时不带此字段** ——
   * 战斗页据此把队友那一格的血条推到当下,而不是拿一个终值糊过去。
   */
  shp?: number[]
}

/** 我方编队里的一格阵位(主角之外)。与 CombatFoe 同构,分列以免与敌方混淆 */
export interface CombatSquadUnit {
  name: string
  /** 头像图标(emoji);配图由战斗页按名字查 art 表 */
  icon: string
  /** 该员气血上限(规则生效后的真值) */
  maxHp: number
}

/** 群战里的一个敌方阵位(战斗页头像用)。单挑时 foes 只有一个元素。 */
export interface CombatFoe {
  name: string
  /** 头像图标(emoji) */
  icon: string
  /** 该敌的气血上限(规则生效后的真值) */
  maxHp: number
}

export interface CombatResult {
  win: boolean
  log: CombatLogEntry[]
  rounds: number
  playerHpPct: number
  firstMove: { playerFirst: boolean; playerSpeed: number; enemySpeed: number }
  /** 双方气血上限(规则生效后的真值)。日志只有比例,界面要显示绝对值需靠它 */
  maxHp?: { player: number; enemy: number }
  /**
   * 敌方阵位名册(单挑也有一格)。战斗页把这一行铺成敌方头像,
   * 已经打完的按 log 的 foeIdx 熄灭 —— 群战「还需击败几个」因此看得见。
   */
  foes?: CombatFoe[]
  /**
   * 我方编队名册(主角之外;无编队时缺省)。战斗页把这一行铺成我方头像,
   * 一格的血条按 log 的 shp 逐行推进。
   */
  squad?: CombatSquadUnit[]
  /**
   * 我方编队各员收场时的气血比例(与 squad 同序)。连战接力用:
   * 上一场打剩多少,由 resolveGroupCombat 折进下一场的 squadStartHpPct。
   */
  squadHpPct?: number[]
}

// ---------- 历练 ----------
export interface AdventureSession {
  regionId: string
  mode: 'explore'
  startedAt: number
  lastEncounterAt: number
  /** 会话内累加(离线结算不动在途字段以外的部分) */
  battles: number
  wins: number
  encounters: number
  events: number
  /** 连败场数:达 FAILS_TO_FORCE_OUT 强制收队;胜一场即清零 */
  lossStreak?: number
}

// ---------- 诸域·走格子探索 ----------
//
// 「一区域 = 一关」:玩家在格子地图上手动移动,踩格触发随机事件,走到末尾挑战 BOSS,
// 击败即通关并沿 requireCleared 链自动进入下一关。进度落冒险分片(见 GridRunState 的持久化)。
export type GridLandmarkType = 'stele' | 'clinic' | 'tear' | 'ferry' | 'shrine' | 'post'

export type GridCellType =
  | 'start' | 'battle' | 'elite' | 'event' | 'chest' | 'buff' | 'debuff' | 'lore' | 'boss'
  | GridLandmarkType

/** 踩到地标后挂起的抉择:idx 是触发地标,type 决定选项组。 */
export interface GridLandmarkPending {
  idx: number
  type: GridLandmarkType
}

export interface GridCell {
  /** 在 cols×rows 一维展开里的下标(行优先) */
  idx: number
  col: number
  row: number
  type: GridCellType
}

/**
 * 一趟格子探索的在途状态。`seed` 固定则整张图与每格结果可复现 ——
 * 退出重进沿同一 seed 续玩,不会「地图/结果漂移」。
 */
export interface GridRunState {
  regionId: string
  seed: number
  /** 当前所在格 idx */
  pos: number
  /** 已踩格 idx(去重) */
  visited: number[]
  /** 已探索格 idx(去重,升序):含 visited 与「曾在视野圆内见过」的格;旧档缺省回填为 visited */
  explored: number[]
  /** 本趟累计战斗场数 */
  battles: number
  /** 本趟累计胜场 */
  wins: number
  /** 当前连败场数 */
  lossStreak: number
  /** 已挑战 BOSS 次数 */
  bossTried: number
  /** 是否已通关本关(击败 BOSS) */
  finished: boolean
  /** 走格 2.0 的显式路线(与 visited 同源;旧档缺省用 visited 回填) */
  route?: number[]
  /** 已选择「继续深入」的层数:0—5,每层探幽 +0.1 倍率 */
  deep?: number
  /** 已回答过几次深入/撤退抉择(每 3 格一次;旧档缺省 0) */
  deepAnswered?: number
  /** 是否已携宝撤退(整趟已出账,防止反复撤退) */
  extracted?: boolean
  /** 地标抉择未决时挂在这里;处置后清空 */
  pendingLandmark?: GridLandmarkPending | null
}

// ---------- 秘境 ----------
export interface SecretRealmState {
  realmId: string
  enteredAt: number
  layer: number
  wins: number
  losses: number
  /** 本趟抽到的随机规则 id */
  ruleIds: string[]
  carriedHpPct: number
  spoils: string[]
  finished: boolean
}

/** 名场进度:到过 / 各重一重天已通 / 小图探明 */
export interface NamedMapProgress {
  visited: string[]
  /** `id` 为一重,`id#2` / `id#3` 为二重/三重 */
  hellCleared: string[]
  explored: string[]
}

/** 组队副本在途状态:层数 + 主角与队友的携带血线 */
export interface TeamDungeonState {
  dungeonId: string
  enteredAt: number
  layer: number
  carriedHpPct: number
  carriedSquadHpPct: number[]
  wins: number
  losses: number
  spoils: string[]
  finished: boolean
}

// ---------- 离线 ----------
export interface OfflineSummary {
  seconds: number
  cappedSeconds: number
  capped: boolean
  exp: GNum
  qi: number
  herb: number
  ore: number
  wudao: number
  /** 离线期间灵泉台凝聚的仙元力(§9.1;在线 tick 与离线同一 produce 出口) */
  yuan: number
  stone: GNum
  ageYears: number
  battles: number
  wins: number
  events: number
  /** 离线期间藏经阁通了几门(与在线 studyTick 同一函数) */
  studyCompleted?: number
  /** 离线期间灵田产出的具体灵材(与在线同一条 produce 出口) */
  materials?: Record<string, number>
  /** 离线期间战斗拾得的装备(与在线同走 afterWin 掉落;仅作归来弹窗清点用) */
  equipment?: EquipmentInstance[]
  /** 离线期间战斗拾得的丹药(丹 id -> 数量) */
  pills?: Record<string, number>
  /** 离线期间战斗拾得的宝石(宝石 id -> 数量) */
  gems?: Record<string, number>
  /** 按层结算的地图挂机收益(§10.3):打怪所得修为,与闭关修为 exp 分列 */
  battleExp?: GNum
  /** 离线期间的际遇所得修为(与闭关/打怪分列,便于归来清点) */
  eventExp?: GNum
  /** 离线期间际遇的逐条纪要(供归来弹窗逐行展示) */
  eventNotes?: string[]
  /** 按层结算打怪所得金币 */
  coin?: number
  /** 离线时所挂地图 */
  mapId?: string
  mapName?: string
  /** 该地图当前层数 */
  floor?: number
  /** 超出每日打怪上限(3000,§10.4)、本趟无收益的场数 */
  overflow?: number
  notes: string[]
}

// ---------- 存档 ----------
export interface GameSaveMeta {
  started: boolean
  createdAt: number
  lastActiveAt: number
  totalPlaySec: number
}

// ---------- 转世 ----------
export interface LifeRecord {
  /** 第几世(1 起) */
  life: number
  reachedMajor: number
  reachedSub: number
  diedAtAge: number
  daoFruitGain: number
  themeId?: string
}

export interface ReincarnationView {
  daoFruitGain: number
  talents: TalentDef[]
  insightGain: number
  nextStage: number
  /** 现有见识(换抽的账本基数,展示用) */
  insight: number
  /** 见识加购的额外候选(与 talents 同一次抽取锁定,不重抽) */
  extraTalents: TalentDef[]
  /** 本世最多能加购几张(见识池含本世入账,除以单价、封顶) */
  extraMax: number
}

export interface TalentDef {
  id: string
  name: string
  desc: string
  grade: 1 | 2 | 3 | 4
  mods: StatMods
  weight: number
}

// ---------- 门派(§8.4):名声双阈值 + 双槽位 ----------
/** 门派梯队 */
export type SectTier = '初级' | '中级' | '高级'
/** 槽位类型:固定(不占机缘位)/ 机缘(占 8 槽之一,可洗) */
export type SectSlotType = '固定' | '机缘'

/**
 * 名声门槛「双阈值」——唯一一份数值切多条路线(§8.4)。
 * 三者可单独或组合出现;无 gate(undefined/null)表示无条件。
 *   gte:名声 ≥ X 触发(飘渺阁、六道宗)
 *   lt :名声 < X 触发(古魔宫 <1000 / 恶人谷 <10000)
 *   gt :名声 > X 触发(聚宝阁 >10000)
 * 同一名声值可同时命中多条 —— 分支由此而来。
 */
export interface FameGate {
  gte?: number
  lt?: number
  gt?: number
}

/** 门派禁地三轴差异(§8.4):层数 / 每层威望 / 每层掉落 */
export interface ForbiddenDungeonDef {
  maxFloor: number
  prestigePerFloor: number
  /** 每层掉落物(抽象名,由门派内部账本记账,不引用灵材表) */
  drops: string[]
  /** 掉落概率 */
  dropRate: number
}

// ---------- 道侣(§7.3 / §7.4) ----------
/** 女神:不出战,大幅加主角全基础属性;战神:出战,自身战力计入主体 */
export type DaoistType = 'goddess' | 'warrior'
/** 神通加成类型(§7.4) */
export type GodSkillBonus = '内息+身法' | '内息+罡气' | '体魄' | '臂力+经脉' | '臂力+内息' | '全属性'
/** 神通:加成类型 + 18 阶上限(比例) */
export interface GodSkillDef {
  bonus: GodSkillBonus
  /** 18 阶达到的加成上限(如 1.5 = 150%) */
  capPct: number
}

/**
 * 阵容预设:一份「出战名单」的存档。
 *
 * 只存**选择**(上阵哪几位道侣 + 随行哪只灵兽),不存任何数值 ——
 * 加成仍由既有面板出口现算,预设切换绝不新增注入路径。
 */
export interface FormationPreset {
  id: string
  name: string
  /** 上阵道侣 id(至多 COMPANION_DEPLOY_MAX 位) */
  daoistIds: string[]
  /** 随行灵兽 id(空串 = 不带兽) */
  petId: string
}
