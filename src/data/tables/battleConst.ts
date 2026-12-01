// 战斗与数值常量表 —— 规格书 §21.3 八个硬数字 + §2.2 伤害公式系数。
// 纪律:业务逻辑里出现魔法数字 = 审计红线(规格书 §22「所有数值在表里,不在代码里」)。

// ---------- 八个硬数字(规格书 §21.3,必须原样落位) ----------
/** §21.3-2 回合上限:超过即判负 */
export const MAX_ROUNDS = 25
/** §21.3-1 单技能真元消耗:恒定 2000,不随技能等级/品阶变化(§3.1) */
export const ACTION_COST = 2000
/** §3.1 每回合技能循环:5 回合 = 1 个轮回 —— 单场真元需求的推导基数 */
export const SKILL_CYCLE_ROUNDS = 5
/** §3.1 单场真元需求:主角/道侣各 ≥10000(= 一个轮回的技能预算)。
 *  旧战斗快照未提供 yuan 时以此兜底,保证既有调用方「技能不中断」的行为不变。 */
export const DEFAULT_BATTLE_YUAN = ACTION_COST * SKILL_CYCLE_ROUNDS
/** §21.3-3 每日在线打怪上限:超限后无经验、无物品、无掉落(§10.4) */
export const DAILY_BATTLE_CAP = 3000
/** §21.3-4 每周丹药服用上限:全局最重要的数值刹车(§9.3) */
export const WEEKLY_PILL_LIMIT = 3
/** §21.3-5 签名「灵」档保底次数(§5.5) */
export const SIGN_GUARANTEE_LING = 101
/** §21.3-5 签名「仙」档保底次数(§5.5) */
export const SIGN_GUARANTEE_XIAN = 501
/** §5.5 签名星级上限 */
export const SIGN_STAR_MAX = 25
/** §21.3-6 法宝等级上限(§6.2) */
export const TREASURE_MAX_LV = 35
/** §21.3-7 淬炼上限:初始 30,天机重铸石升至 40(§5.4) */
export const TEMPER_MAX = 40
/** §21.3-8 1 仙元力 = 100000 修为(§4.2/§13.1) */
export const YUAN_PER_XIAN = 100000

// ---------- 伤害公式系数(规格书 §2.2) ----------
/** 暴击率随越级幅度衰减的每级步长(§2.2「等级差越大,暴击越难触发」) */
export const CRIT_DECAY_PER_LEVEL = 0.06
/** 爆伤加成随等级差递减的每级步长(§2.2「等级差越大,爆伤加成越弱」)。
 *  规格书红线:暴击等级衰减幅度 **>** 爆伤等级衰减幅度,故此处必须小于 CRIT_DECAY_PER_LEVEL。 */
export const CRIT_DMG_DECAY_PER_LEVEL = 0.03
/** 穿透压制系数:穿透判定成功时对高等级目标的全属性压制增伤(§2.2「穿透」) */
export const PENETRATION_BONUS = 0.35
/** 攻击 → 伤害的基准折算系数(§2.2 公式首项) */
export const ATK_TO_DAMAGE = 1
/** §3.2 虚弱(属性下降):被虚弱期间出手威力乘区 */
export const WEAKENED_DAMAGE_MULT = 0.5
/** 命中率下限:命中再低也留一线(§2.2「命中不足则伤害为 0」的边界) */
export const HIT_FLOOR = 0.05
/** 防御减免 = 防御 /(防御 + 该系数),再取 (1 - 减免)(§2.2 末项) */
export const DEFENSE_COEF = 100
/** 单项减免上限:防御堆再高也留两成伤害,避免无敌 */
export const DEFENSE_MITIGATION_CAP = 0.8
