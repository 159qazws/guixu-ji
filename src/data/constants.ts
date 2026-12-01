// 全部平衡参数集中于此:业务代码里出现魔法数字 = 审计红线(承原作纪律)。
// 数值为归墟纪自调的一套,曲线形状(两段指数 + 每层小步)与原作同构。

import type { StatKey } from '@/types'

// ---------- 时钟 ----------
export const TICK_MS = 1000
/** 超过这个离线时长就不再逐 tick 补,走一次性结算 */
export const OFFLINE_MIN_SECONDS = 120
/** 归来弹窗最低触发时长:短离不打扰 */
export const OFFLINE_MODAL_MIN_SECONDS = 300

// ---------- 境界曲线(两段指数) ----------
/** 人间界内,每进一大境界的战斗三维倍率。
 *  2026-10 难度曲线复审:3.6 → 3.0。
 *  旧曲线 major0→11 = 3.6^9×4.4^2 ≈ 1.97e6,后期战力指数膨胀、战斗被碾压。
 *  新曲线 3.0^9×2.25^2 ≈ 9.96e4(降 ~19.7×),保留「每境可见成长」的形态,
 *  但把指数级膨胀收进可控量级;早期每境 3.0 仍远大于 1,成长感不丢。
 *  注:玩家基础/装备 flats/敌人三者同源 realmScale,单改此值对同阶**比值中性**,
 *  真正的相对平衡另见装备溢出系数(equipGen.GEAR_SHARE)与敌人成长(enemyGearFactor)。 */
export const COMBAT_MAJOR_GROWTH = 3.0
/** 出人间界后改换的宇宙尺度。
 *  2026-10 复审:4.4 → 2.25 —— 旧值 4.4 **比人间段 3.6 更陡**,与「仙界不得比人间陡」
 *  的设计初衷相悖(见 formulas.spec.ts 守卫)。2.25 < 3.0 后该守卫成为真命题,
 *  仙界不再是第二面墙。 */
export const LATE_COMBAT_GROWTH = 2.25
export const LATE_SPLIT_MAJOR = 9
/** 每一小层再乘一档 */
export const COMBAT_SUB_GROWTH = 1.085
/** 基础三维:攻/防/血 = realmScale × 这三项 */
export const COMBAT_ATTACK_BASE = 12
export const COMBAT_DEFENSE_BASE = 7
export const COMBAT_HP_BASE = 150

// ---------- 修为曲线 ----------
export const EXP_BASE = 40
export const EXP_MAJOR_GROWTH = 10
/** 仙界经验曲线。2026-10 复审(balanceAudit 净耗时/小层实测):
 *  仙界内每境净耗时 ×1.11(EXP/CULT = 4.0/3.6),确实缓于人间界内 ×1.67(10/6);
 *  仙界三境/人间九境总时长 = 2.25,来自 m8→m9 的跨界基数跳变,不是仙界更陡。
 *  裸身末境(m11)圆满层实测:单根 110 分 / 三杂70 266 分 / 五杂70 433 分;
 *  通关裸身总挂 ≈27h / 66h / 108h,叠聚灵阵(+36%)与灵脉满投(+30~46%)后实测体感 ≈18h / 45h / 60h。
 *  原 4.4 时仙界每境 ×1.33、末层墙 ≈7.6h(五杂);降到 4.0 后曲线不再叠墙,
 *  卡关感留在突破本身。本轮复审结论:维持 4.0 不动。调参记录见 formulas.spec.ts「仙界不得比人间陡」。 */
export const EXP_LATE_GROWTH = 4.0
export const EXP_SUB_GROWTH = 1.25
/** 跨大境界那一层(圆满→破境)单独加倍,给「卡关感」 */
export const WORLD_STEP_EXP_MULT = 2

export const CULT_BASE = 1.3
export const CULT_MAJOR_GROWTH = 6.0
/** 仙界修为曲线。与 EXP_LATE_GROWTH 4.0 相除,仙界每境净耗时 ×1.11(人间 10/6≈1.67)。
 *  2026-10 复审维持 3.6:五杂满配通关 ≈60h,在长线放置目标内,惩罚只走 gm 摩擦通道,不再叠第二刀。 */
export const CULT_LATE_GROWTH = 3.6
export const CULT_SUB_GROWTH = 1.13

// ---------- 灵气 ----------
// 灵气两条曲线同步收敛(4.0/3.3 → 3.8/3.45),保持「回满一次突破所需时间」
// 在仙界的增幅(≈×1.10)与修为侧(×1.11)同坡 —— 两边不同步的话,
// 突破节奏会在仙界悄悄变形:修为够了、灵气却要挂机多等一截。
export const QI_CAP_BASE = 100
export const QI_CAP_MAJOR_GROWTH = 5.8
export const QI_CAP_LATE_GROWTH = 3.8
export const QI_CAP_SUB_GROWTH = 1.12
export const QI_REGEN_BASE = 0.9
export const QI_REGEN_MAJOR_GROWTH = 5.1
export const QI_REGEN_LATE_GROWTH = 3.45
/** 突破消耗的灵气 = 上限 × 该比例 */
export const BT_QI_COST_RATIO = 0.4

// ---------- 突破 / 渡劫 ----------
export const SUB_PER_MAJOR = 10 // 一~九层 + 圆满
export const BT_MINOR_BASE_RATE = 0.95
export const BT_MINOR_RATE_STEP = 0.03
export const BT_MAJOR_BASE_RATE = 0.78
export const BT_MAJOR_RATE_STEP = 0.05
export const BT_RATE_FLOOR = 0.15
export const BT_RATE_CEIL = 0.98
export const BT_FAIL_EXP_LOSS = 0.18
export const INJURY_DURATION_SEC = 150

export const TRIB_WAVES_BASE = 3
export const TRIB_WAVE_BASE_FRACTION = 0.155
export const TRIB_WAVE_MAJOR_STEP = 0.02
export const TRIB_WAVE_INDEX_STEP = 0.031
export const TRIB_WAVE_NOISE = 0.15 // ±15%
/** 三维折算:每超出境界基准 1 倍,给多少减免/护持,封顶各 0.18 / 0.35 */
export const TRIB_FOLD_RATE = 0.04
export const TRIB_RESIST_FOLD_CAP = 0.18
export const TRIB_GUARD_FOLD_CAP = 0.35
export const TRIB_RESIST_CAP = 0.8
/**
 * 「减伤」折算成渡劫减免的**基础通道**。
 *
 * 原先减伤只有在灵根带 reductionToResist 时才化劫(火/土/雷/光/混沌),其余灵根堆再多减伤
 * 也一分不进渡劫面板 —— 玩家「减伤难叠」的根子就在这。现给所有灵根一条基础通道,
 * 灵根带加成时取其中较高者(专项灵根仍是更高收益,不砸掉「有构筑才值钱」)。
 */
export const TRIB_REDUCTION_BASE_CONVERT = 0.2

// ---------- 劫中抉择(ROADMAP §4.1:渡劫不只是看数字) ----------
// 姿态是 standing order:突破面板上预置,traceTribulation 在气血池首次跌破 0 的当波兑现。
// 数值全落这里,业务代码零魔法数字;焚符价与坊市/秘境同一把尺(stoneByTier),不造第二套曲线。
/** 焚符强渡:单件灵石 = stoneByTier(劫阶, n)。按阶复利,后期越来越贵 */
export const TRIB_BURN_STONE_N = 40
/** 焚符兑现时一次性回池(占气血池比例) */
export const TRIB_BURN_RESTORE = 0.55
/** 封韵续命:耗道韵 = BASE + PER_MAJOR × major(线性,与参悟争资源) */
export const TRIB_SEAL_WUDAO_BASE = 30
export const TRIB_SEAL_WUDAO_PER_MAJOR = 10
/** 封韵兑现时一次性回池 */
export const TRIB_SEAL_RESTORE = 0.35
/** 弃劫保身:折损修为(硬失败 BT_FAIL_EXP_LOSS 的一半),且不挂道伤 */
export const BT_YIELD_EXP_LOSS = 0.09

// ---------- 破境体验:连败保底 / 引劫读条(2026-10) ----------
// 连败保底:每连败一次,下次**小关**成功率加一档,钳在同一条 BT_RATE_CEIL 之内。
// 只作用于小关 —— 大关走天劫不掷率,把保底挂上去只会是个假功能。
export const BT_STREAK_BONUS_STEP = 0.05
/** 连败保底封顶(叠加到 BT_RATE_CEIL 之前) */
export const BT_STREAK_BONUS_CAP = 0.3
// 劫痕:大关渡劫失败的累积补偿。大关不掷率(天劫逐道承下),故保底不挂在「率」上,
// 而是挂进**同一个渡劫面板**(劫初气血池)——面板是预估与结算的唯一同源,加在这里
// 既破了「大关连败纯亏」的边界,也不会分裂出第二套口径。
// 每留一道劫痕,下次渡劫气血池厚一档;渡劫成功即清零(劫既已过,痕自消)。
export const BT_SCAR_POOL_STEP = 0.05
/** 劫痕气血池加成封顶(5 道封顶,免得无限失败把天劫泡软) */
export const BT_SCAR_POOL_CAP = 0.25
// 小关「越败越耐受」:连败除了加成功率,还要**逐档减轻失败代价** —— 让小关的败
// 真的越败越轻,而非只把下一次赢面抬高。折损从 BT_FAIL_EXP_LOSS 起,每连败减一档,
// 到 BT_MINOR_LOSS_FLOOR 封底。与劫痕同一骨架:累积 → 封顶 → 成功清零 → 面板可见。
/** 小关每连败一次,修为折损降低的百分点 */
export const BT_MINOR_LOSS_STEP = 0.02
/** 小关修为折损下限(连败 4 次即到底,再败不再变轻) */
export const BT_MINOR_LOSS_FLOOR = 0.1
// 引劫读条:仅大关。读条给「引劫」这一下以实感,可中断、中断全额退回,不做挫败设计。
/** 引劫读条基础秒数 */
export const TRIB_CHANNEL_BASE_SEC = 6
/** 每高一境多读的秒数 */
export const TRIB_CHANNEL_PER_MAJOR = 0.8
/** 引劫读条封顶秒数(免得末境读条拖成煎熬) */
export const TRIB_CHANNEL_MAX_SEC = 15

// ---------- 破境强化:劫中出招 / 劫前仪式 / 新劫种(2026-10) ----------
// 劫中出招:把「接劫姿态」从渡劫前预置升格为当场出招(每次一道)。数值仍全落这里。
/** 凝神守一:本道伤害折减(一场劫限一次) */
export const TRIB_SKILL_FOCUS_CUT = 0.4
// 劫前仪式:备劫物只写 buff mods,由既有 buildTribulationPanel 读入(复用渡劫丹范式)。
/** 布阵符:单件灵石 = stoneByTier(劫阶, n) */
export const TRIB_WARD_STONE_N = 60
/** 布阵符给 tribulationShield(折进劫初气血池,按劫型缩放) */
export const TRIB_WARD_SHIELD = 0.15
/** 温养符给 tribulationHeal(按波回血,受既有 0.08 封顶约束) */
export const TRIB_TEMPER_HEAL = 0.02
// 新劫种(附加层,不替换 TRIBULATIONS 基表):克制维度只用局内可观测量。
/** 心魔劫:每多一道「未出招(怠战)」落下,后续伤害递增 */
export const TRIB_DEMON_RAMP = 0.1
/** 心魔劫加伤封顶 */
export const TRIB_DEMON_RAMP_CAP = 0.6
/** 幻境劫:抗性犹疑,减免折半系数 */
export const TRIB_MIRAGE_FOLD = 0.5

// ---------- 战斗 ----------
export const MAX_COMBAT_ROUNDS = 50
export const DAMAGE_VARIANCE = 0.1
export const CRIT_BASE = 0.05
export const CRIT_MULT_BASE = 1.5
/** 斩杀:对手血量低于该线时增伤。原先写死在 combat.ts,现提出来与 executeThreshold 词条相加 */
export const EXECUTE_BASE_LINE = 0.3
/** 触发斩杀时的伤害倍率 */
export const EXECUTE_BONUS = 1.3
export const MITIGATION_K = 1.15 // def/(def+atk×K)
export const MITIGATION_CAP = 0.75
export const COMBO_FOLLOW_MULT = 0.6
/** 战力五维权重:UI 拆解与「一键换装」共用 */
export const POWER_ATK_W = 3
export const POWER_DEF_W = 2
export const POWER_HP_W = 0.15

// ---------- 历练 ----------
/** 每次遭遇间隔秒:调大到 20,免得战斗刷得太密、界面停不下来 */
export const EXPLORE_BATTLE_INTERVAL = 20
/** 单次遭遇出际遇的概率:调低到 0.12(配合 20s 间隔 ≈ 每两个多钟头一遇,不再喧宾夺主) */
export const EXPLORE_EVENT_BASE_CHANCE = 0.12
export const EXPLORE_BOSS_AFTER_WINS = 10
/** 一次历练统一时长:1 小时后自动结算(与「可自由退出」配合 —— 退出只是离开页面,时长照跑) */
export const EXPLORE_SESSION_SEC = 3600

/** 一次遭遇遇到「同游者」的概率:比际遇低,相遇该是件稀罕事 */
export const COMPANION_MEET_CHANCE = 0.06
export const BATTLE_EXP_SECS = 8 // 单场胜利 = 几秒闭关
export const INSTANT_EXP_LAYER_CAP = 0.12 // 单场经验不超过当前层需求的 12%
export const OFFLINE_EVENT_CAP = 40

// ---------- 掉落 / 经济 ----------
export const STONE_BASE = 12
export const STONE_TIER_GROWTH = 1.9
/** 敌人「等效装备」的起始系数(2026-10 难度曲线复审)。
 *  玩家装备份额收回到 0.30 且去掉 ×3 后,同阶玩家装备较旧曲线弱约 4.5×;
 *  敌人若不同步下调,高阶层(t8~t11)会从「碾压」翻转成「打不过的墙」。
 *  0.9 → 0.70:由 balanceSpec 全阶 sweep 实测反解的**定稿值**(见 docs 难度曲线平衡优化计划 Step4/Step7)。 */
export const ENEMY_GEAR_BASE = 0.70
/**
 * 敌人「等效装备」的每阶成长。
 * 1.16 → 1.10 → 1.04:玩家装备只吃 30% 的同阶曲线且不再 ×3,若敌人仍按 1.10 复利,
 * 11 阶上会放大到 ~2.9 倍,高阶层反成死墙。实测反解到 1.04 后,全阶「满装同阶」小怪≥90%、
 * 首领∈[60%,100%] 且末段对局拉长到 16~20 回合、玩家掉血 25~90% —— 挑战性回来了,墙没有。
 * 定稿值,守卫见 balanceSpec.spec.ts。 */
export const ENEMY_GEAR_GROWTH = 1.04
/** 掉落装备的词条数量带内取值后,同类词条按权重衰减的档位 */
export const DIMINISH_WEIGHTS = [1, 0.75, 0.5, 0.25]
/** 软阈值:超过后边际收益打折(逼构筑,不许单堆) */
export const SOFT_CAPS: Partial<Record<StatKey, { cap: number; diminish: number }>> = {
  attackPct: { cap: 2.0, diminish: 0.4 },
  defensePct: { cap: 2.0, diminish: 0.4 },
  hpPct: { cap: 2.0, diminish: 0.4 },
  critRate: { cap: 0.6, diminish: 0.3 },
  dodgeRate: { cap: 0.5, diminish: 0.3 },
  damageReduction: { cap: 0.6, diminish: 0.35 }
}

// ---------- 离线 ----------
/** 洞府等级 → 离线封顶小时;灵田等按此封顶折算 */
export const OFFLINE_CAP_HOURS = [8, 12, 24, 48, 72]
export const OFFLINE_EFFICIENCY = 0.9
/**
 * 离线「敌人照面」记账比例。离线不真打（走期望模型），故宿敌/认知只能按比例补记 ——
 * 全记会把离线变成刷认知的捷径（在线每场都打，还要真刀真枪输）。在线每战记 1 次，
 * 离线按期望场次 × 此比例折算，取整后入 lore.noteEnemyEncounter / nemesis。
 */
export const OFFLINE_LORE_RATIO = 0.3
export const AGE_YEARS_PER_HOUR = 1

// ---------- 寿元 ----------
export const MORTAL_LIFESPAN_BASE = 120
export const MORTAL_LIFESPAN_GROWTH = 3.0
export const IMMORTAL_LIFESPAN_BASE = 100000
export const IMMORTAL_LIFESPAN_GROWTH = 4.2

// ---------- 装备经济 ----------
/** 分解返还 = 投入 × 该比例 */
export const SALVAGE_REFUND = 0.8
/** 强化单级消耗:灵石 = stoneByTier(tier, 15) × (1+0.5×lv) */
export const UPGRADE_STONE_STEP = 0.5
/** 重铸一条词条:灵石 = stoneByTier(tier, 25),器灵尘 = 4×品质 */
export const REFORGE_STONE_N = 25
export const REFORGE_DUST_PER_QUALITY = 4
export const BUILDING_COST_GROWTH = 1.7
export const GONGFA_UP_COST_BASE = 4

// ---------- 炼器炉(灵材谱「炼器」门类的消耗出口) ----------
// 灵材谱里 use='炼器' 的那批矿石(凡铁/云纹钢/星砂…共十六味)此前**只产不耗** ——
// 灵田、历练、坊市三处都在给,却没有任何地方吃它,攒一身无处使。
// 洞府·炼器炉补上这一出口:耗同阶矿石 + 灵石,锻出一件该阶装备,把死料接回循环。
// 石耗仍走 stoneByTier 同一把尺(不另造曲线),矿石才是这一炉的「差价」。
/** 单炉耗同阶矿石枚数 */
export const FORGE_ORE_QTY = 5
/** 单炉灵石成本:stoneByTier(装备阶, n)。较坊市整机价(20n)低,矿石是玩家自付的那部分 */
export const FORGE_STONE_N = 15

// ---------- 坊市(灵石大 sink) ----------
// 经济盘点:入账侧镇压之地按阶 × 多区堆叠(stoneByTier(tier, 150×时),每区一份),
// 战斗掉落随阶走;出账侧建筑是平底基数、功法只吃道韵、事件付费是死数 ——
// 后期只剩强化/重铸跟阶,结论是「灵石通胀无处花」。坊市因此做成**纯买方市场**:
// 货架价格全走 stoneByTier 同一把尺,溢价与数量用固定常量,不另造第二套曲线。
/** 坊市开市的大境界(筑基起:行囊已开,石也开始有处花) */
export const MARKET_UNLOCK_MAJOR = 1
/** 货架刷新周期(秒):一时辰一换货 */
export const MARKET_REFRESH_SEC = 3600
/** 单件灵材价:stoneByTier(阶, n) */
export const MARKET_MATERIAL_STONE_N = 4
/** 单味丹药价:stoneByTier(丹方石阶, n)。炼丹只花 stoneByTier(石阶,1)+灵草,市价贵的是「省了种」 */
export const MARKET_PILL_STONE_N = 6
/** 随机装备价:stoneByTier(阶, n)。首领必掉装备,市价须远高于掉落期望才不破刷关收益 */
export const MARKET_EQUIP_STONE_N = 20
/** 丹药一格进货量 */
export const MARKET_PILL_QTY = 2
/** 丹药格位数 */
export const MARKET_PILL_SLOTS = 2
/** 紧俏货进货量:低一品的常掉落物一次十件 */
export const MARKET_HOT_QTY = 10
/** 紧俏货溢价倍率:单价 = 紧俏材料**自身品阶主场阶**市价 × 溢价(买的是「不回低阶区刷」的时间)。
 *  2026-10 复审:锚点在 core/market.ts hotHomeTier —— 旧锚用当前坊市阶,五品封顶后 t12 真实溢价漂到 61.9×。 */
export const MARKET_HOT_PREMIUM = 2.5
/** 首领赏金:每区每世一次,首通时一次性发放 stoneByTier(区阶, n)。
 *  2026-10 复审结论:120n = 同阶历练 14.8 分钟收入(180 遇×3n/时),且有每世一次硬上限
 *  (market.spec 守不重发),不是通胀源,维持不动。持续 sink 靠坊市整架(约 100~150n/时)
 *  与秘境门票(stoneByTier(foeTier,16),t11 单次 11772 石)。 */
export const BOSS_BOUNTY_STONE_N = 120

// ---------- 灵兽取得(ROADMAP §2.3:六条来路都要真的给得出兽) ----------
// 概率与时长都收在这里,业务代码零魔法数字;三条「要掷一次」的来路共用这张表
// (market 走坊市买、wild/gift 走际遇的 pet 效果,不在此列)。
/** 战而伏之:打赢首领后收服的基准概率(已收服的不入池,故越到后期越容易补齐) */
export const PET_TAME_CHANCE = 0.12
/** 秘境内得:秘境通关后得兽的基准概率 */
export const PET_SECRET_CHANCE = 0.1
/** 秘境内得:天界远征通关后得兽的基准概率 */
export const PET_EXPEDITION_CHANCE = 0.08
/** 蛋中孵化:孵一枚卵所需的真实秒数(见 stores/player.hatchPet) */
export const PET_EGG_INCUBATE_SEC = 1800
/** 兽卵:首领带出兽卵的概率(仅区域阶 ≥ PET_EGG_MIN_TIER) */
export const PET_EGG_BOSS_CHANCE = 0.22
export const PET_EGG_MIN_TIER = 4

// ---------- 秘境(门票与奖励同尺) ----------
// 2026-10 平衡复审:门票原是 40/70/120/180/260 的平头数,通关石收却走 stoneByTier
// 按阶复利 —— 实测收益/门票从碧幽 7.1× 一路漂到堕仙 618.6×,高阶秘境等于印钞,
// 坊市那点 sink 根本接不住。门票改走同一把尺:stoneByTier(秘境 foeTier, 16)。
// 调后七座秘境收益/门票收拢到 7.8~17.2× 的窄带(见 balanceAudit.spec.ts 守卫),
// 早期门票 36 石与旧值 40 基本持平,玩家无感;被挤掉的全是高阶通胀。
export const SECRET_ENTRY_STONE_N = 16

// ---------- 轮回 ----------
export const DAO_FRUIT_PER_MAJOR = 2
export const DAO_FRUIT_CULT_BONUS = 0.015 // 每颗道果 +1.5% 修速(线性,可感知)
export const DAO_FRUIT_SOFT_EXP = 0.92 // 道果战斗加成的亚线性指数
export const DAO_FRUIT_COMBAT_BONUS = 0.05
/** 道果战斗加成的**硬上界**(2026-10 难度曲线复审)。
 *  亚线性指数 0.92 仍随道果数无限增长(1000 果 ≈ +2.6),叠加转世多次后
 *  这条 on-top 乘区没有天花板,是后期「战力碾压」的隐性溢出点之一。
 *  现封顶 2.0(= 三维各 +200%),保留轮回养成的显著获得感(200 果即近顶),
 *  但不再让复利无限堆高。 */
export const DAO_FRUIT_COMBAT_CAP = 2.0
export const MANUAL_REBIRTH_MIN_MAJOR = 2
export const TALENT_DRAW_BASE = 3
// 见识换天赋(ROADMAP §4.3):转世时花见识多抽天赋候选 ——
// 见识的第二个出口。扣的是**攒够之后**的池子(含本世入账),
// 扣完会拉低主题阶位与「见过天地」称号进度,是真取舍不是白送。
export const INSIGHT_PER_TALENT_DRAW = 12
export const TALENT_DRAW_EXTRA_MAX = 2

// ---------- 钻石(§13.1 十一货币之一) ----------
// 表中「活动、充值」在本作没有对应系统,于是钻石只出不进 —— 而它已是聚宝阁
// 「灵石袋」的真实买方货币(见 core/market 聚宝阁),整条线断在收入端。
// 现挂到两条真实里程碑上,性质与原作的「活动奖励」一致,不新造抽奖系统。
/** 小关(层)突破成功所得 */
export const DIAMOND_PER_MINOR = 1
/** 大关(渡劫)成功所得 */
export const DIAMOND_PER_MAJOR = 5
/** 每达成一个成就所得(与成就灵石奖同一发放时点) */
export const DIAMOND_PER_ACHIEVEMENT = 1

// ---------- 激励视频(IAA) ----------
// 2026-10 接入 TapADN 正式位(广告位 952567):看一条激励视频给一笔灵石。
// 口径与全项目灵石一致 —— 走 stoneByTier 按阶折算,不写绝对数(否则高阶等于没给)。
// 注:这里是**观看动力**的定价,与坊市那套本币 sink 无关,不构成第二套价格曲线。
/** 一次看完所得的灵石 n 口径 */
export const AD_STONE_N = 5000
/** 单用户每日可领次数上限(平台常见问题建议 IAA ≤10 次/日,取上限) */
export const AD_DAILY_LIMIT = 10

// ---------- 运营补偿 ----------
/** 一次性灵石补偿(实石数,不经 stoneByTier —— 运营给予的固定额度,不是按阶定价)。
 *  以邮件附件投递,玩家在邮箱点「领取附件」入袋;新档首次点火与旧档升级后首次启动各投递一次。 */
export const WELCOME_COMP_STONE = 5000
/** 补偿邮件的固定 id —— 幂等键:同一封只投递一次(发过即以 mail.compSent 记牢) */
export const WELCOME_COMP_MAIL_ID = 'ops_welcome_comp'

// ---------- 仙元力(§9.1 灵泉台 / §13.1 仙界核心货币) ----------
// §13.1:仙元力「灵泉台凝聚」产出、「仙人阶突破」消耗 —— 收入与支出两条腿都要落地,
// 否则它就是又一个零产零耗的死货币。产出口收在洞府 produce 唯一出口(在线/离线同一份)。
/** 灵泉台每级每时凝聚的仙元力 */
export const SPRING_YUAN_PER_HOUR = 0.5
/** 仙界大关(真仙→金仙→大罗)突破所需仙元力(§13.1「仙人阶突破」) */
export const IMMORTAL_BT_YUAN = 30

// ---------- 洞府活动(§9.1 饮灵泉/吟诗作赋/抚琴/入梦) ----------
// 规格书对这几项只给了功能与收益形态、没给数值,故一律挂到**既有真实标量**上,
// 不新造第二套曲线:修为类折算 = cultPerSec × 秒数,阅历类折算 = 阶数台阶。
/** 饮灵泉:折算多少秒的闭关修为(半时辰) */
export const ACT_SPRING_SEC = 1800
/** 吟诗作赋:折算多少秒的闭关修为 */
export const ACT_CHANT_SEC = 900
/** 吟诗作赋:阅历所得 */
export const ACT_CHANT_YUELI = 2
/** 抚琴:阅历所得(与吟诗错开,各自独立的一次日课) */
export const ACT_QIN_YUELI = 3
/** 入梦:加速的秒数(两个时辰) */
export const ACT_DREAM_SEC = 7200
/** 入梦:非首次使用时消耗的钻石 */
export const ACT_DREAM_DIAMOND = 100

// ---------- 主角技能位(§3.4「主角:4–5 个技能位」) ----------
// 技能有三个来路:天机技能书兑换(§12.2)、洞府学习、等级解锁。
// 技能位是「上场名额」:悟得了可以不上场,但上场的不超过位数 ——
// 与功法起手式/秘术各占一位,余位由技能书学来的招式填。
/** 基础技能位 */
export const SKILL_SLOTS_BASE = 4
/** 第 5 位的解锁大境界(化神)—— §3.4 的「4–5」由它封口 */
export const SKILL_SLOT5_MAJOR = 4

// ---------- 存档 ----------
export const SAVE_VERSION = 1
