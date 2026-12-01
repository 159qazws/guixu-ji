import type { CombatRules } from '@/types'
import { DAOIST_DUO_MIN_BOND } from '@/data/companions'

// 短期秘境:花一笔灵石,进一个有明确结局的战斗副本(3 层)。
// 每趟随机 1~2 条「秘境规则」——规则必须是引擎真支持的字段(写了不生效的规则 = 白写)。
// 通关给一件保底品质的装备 + 道韵;连败两次被逐出。

/**
 * 规则主题(§深化):七座秘境按题材分组,每组只从**自己那组**规则里抽。
 *
 * 为什么必须分组(实测根因):此前 rollSecretRules 从全池 16 条里抽,
 * 于是「沉渊傀城(傀儡城)」和「周天星斗阵」可能抽到同一条规则,
 * 规则与秘境叙事完全脱钩 —— 玩家看到「傀儡城」套着「血雾渐浓」毫无联想,
 * 而「太初残界(天地未分)」抽到「护盾上限压至四成」更是滑稽。
 * 分组后每座秘境的规则池互不相交,叙事与玩法对上,且各池仍有 4 条以上(够抽)。
 */
export type RuleTheme = '丹药' | '剑修' | '傀儡' | '仙界' | '水患' | '混沌' | '尸潮' | '幽冥'

export interface SecretRule {
  id: string
  text: string
  rules: CombatRules
  /** 主题:该规则属于哪一类秘境(见 SecretRealmDef.theme) */
  theme: RuleTheme
}

/** 秘境规则池(全部落在引擎真支持的字段上;写一条不生效的规则 = 白写)
 *
 * 主题分布:
 *   丹药 2 · 剑修 3 · 傀儡 3 · 仙界 3 · 水患 3 · 混沌 4 · 尸潮 3 · 幽冥 3 = 24
 *
 * 为什么不是「每池≥2 条就够」:
 *   rollSecretRules 抽几条由 ruleCountForLayers(layers) = 1 + ⌊layers/2⌋ 决定,
 *   而实现里是 Math.min(池长, want, …) —— **池子不够就静默截断**,不报错也不提示。
 *   于是「6 层的秘境」本该承受 4 条约束,实际只抽到 3 条:层数加了,难度没加,
 *   等于把同一场仗多打两遍。2026-10 据此把四个撑不满的池子各补一条
 *   (仙界/尸潮/幽冥 2→3,混沌 3→4),总数 20→24,使每个主题都够自己最深的秘境抽满。
 *   守卫见 secretRealmDepth.spec.ts 的「规则池够该主题最深秘境抽满」。
 */
export const SECRET_RULES: SecretRule[] = [
  { id: 'sr_narrow', text: '天地逼斥:回合上限压至 20', rules: { maxRounds: 20 }, theme: '剑修' },
  { id: 'sr_healcut', text: '生机稀薄:一切回复减半', rules: { healMult: 0.5 }, theme: '丹药' },
  { id: 'sr_ironfoe', text: '敌皆披甲:敌方气血 +40%', rules: { enemyHpMult: 1.4 }, theme: '傀儡' },
  { id: 'sr_fury', text: '凶气弥漫:敌方攻势 +25%', rules: { enemyAtkMult: 1.25 }, theme: '剑修' },
  { id: 'sr_weak', text: '灵机不畅:我方攻势 −20%', rules: { playerAtkMult: 0.8 }, theme: '混沌' },
  { id: 'sr_starve', text: '初入即伤:开场仅余七成气血', rules: { playerStartHpPct: 0.7 }, theme: '水患' },
  { id: 'sr_growing', text: '层层加压:每层敌势更盛', rules: {}, theme: '混沌' },
  { id: 'sr_veil', text: '雾锁灵目:我方命中 −15%', rules: { playerExtraMods: { accuracy: -0.15 } }, theme: '仙界' },
  { id: 'sr_baresoul', text: '护体难成:护盾上限压至四成气血', rules: { shieldCapRatio: 0.4 }, theme: '傀儡' },
  { id: 'sr_bloodmist', text: '血雾渐浓:每 4 回合敌方攻势更盛', rules: { perRounds: { interval: 4, playerHealPct: 0, playerShieldPct: 0, enemyAtkGrowth: 0.06 } }, theme: '水患' },
  { id: 'sr_dullblade', text: '钝锋:我方攻势 −30%、暴击 −两成', rules: { playerAtkMult: 0.7, playerExtraMods: { critRate: -0.2 } }, theme: '剑修' },
  { id: 'sr_heavyshell', text: '铁壁:敌方气血 +20%、减伤 +两成', rules: { enemyHpMult: 1.2, enemyExtraMods: { damageReduction: 0.2 } }, theme: '傀儡' },
  { id: 'sr_shortbreath', text: '气短:回合上限压至 16', rules: { maxRounds: 16 }, theme: '丹药' },
  { id: 'sr_thinblood', text: '血薄:开场仅余五成气血、回复减至四成', rules: { playerStartHpPct: 0.5, healMult: 0.4 }, theme: '水患' },
  { id: 'sr_dread', text: '凶相:敌方命中 +20%、暴击 +三成', rules: { enemyExtraMods: { accuracy: 0.2, critRate: 0.3 } }, theme: '混沌' },
  // 天地未分:这里的「下一回合」不算数,出手常落空
  { id: 'sr_unformed', text: '天地未分:我方命中 −两成、闪避 −两成', rules: { playerExtraMods: { accuracy: -0.2, dodgeRate: -0.2 } }, theme: '混沌' },
  { id: 'sr_lastlight', text: '残灯:每 3 回合敌方攻势更盛', rules: { perRounds: { interval: 3, playerHealPct: 0, playerShieldPct: 0, enemyAtkGrowth: 0.08 } }, theme: '仙界' },
  // 堕仙的宫阙匾额朝地:仙骨在凡气里一点点返尘,回不了血
  { id: 'sr_debris', text: '仙骨返尘:一切回复减至三成、我方减伤 −15%', rules: { healMult: 0.3, playerExtraMods: { damageReduction: -0.15 } }, theme: '仙界' },
  // —— 尸潮:浮屠里的东西不怕疼,只怕你停下来 ——
  { id: 'sr_corpse', text: '尸潮涌至:敌方气血 +25%、减伤 +一成', rules: { enemyHpMult: 1.25, enemyExtraMods: { damageReduction: 0.1 } }, theme: '尸潮' },
  { id: 'sr_rot', text: '腐气侵体:每 3 回合敌方攻势更盛', rules: { perRounds: { interval: 3, playerHealPct: 0, playerShieldPct: 0, enemyAtkGrowth: 0.07 } }, theme: '尸潮' },
  // 浮屠越高,压在肩上的骨头越重 —— 钝下来的不是敌,是你
  { id: 'sr_boneload', text: '骨塔沉坠:我方攻势 −15%、减伤 −一成', rules: { playerAtkMult: 0.85, playerExtraMods: { damageReduction: -0.1 } }, theme: '尸潮' },
  // —— 幽冥:判词已定,剩下的只是走完它 ——
  { id: 'sr_deadend', text: '判词已定:回合上限压至 18', rules: { maxRounds: 18 }, theme: '幽冥' },
  { id: 'sr_soultax', text: '魂灯半灭:开场仅余六成气血、回复减至六成', rules: { playerStartHpPct: 0.6, healMult: 0.6 }, theme: '幽冥' },
  // 阴司簿上添了你一笔:此后每一笔都是记账 —— 护体先被扣去一半,身形也迟滞
  { id: 'sr_ledger', text: '簿上添笔:护盾上限压至五成、我方闪避 −一成', rules: { shieldCapRatio: 0.5, playerExtraMods: { dodgeRate: -0.1 } }, theme: '幽冥' }
]

export interface SecretRealmDef {
  id: string
  name: string
  desc: string
  minMajor: number
  /** 入场灵石(旧平头数字段,2026-10 复审后不再参与结算:门票 = stoneByTier(foeTier, SECRET_ENTRY_STONE_N),
   *  见 core/secretRealm.ts entryCostOf。保留只为旧档/旧 UI 引用兼容,值供对照) */
  costStone: number
  /** 固定自带规则(与随机规则叠加) */
  rules?: CombatRules
  healBetweenPct: number
  /** 每层敌人系数(相对本界基准) */
  foeTier: number
  /**
   * 规则主题:本趟只从该主题的规则里抽(见 RuleTheme)。
   * 不同秘境抽到的规则池互不相交 ⇒ 叙事与玩法对上,且每座秘境手感不同。
   */
  theme: RuleTheme
  /** 通关奖励倍率 */
  rewardMult: number
  layers: number
  maxLosses: number
  /**
   * 双人秘境:需两位出战神态道侣缘契过线(与同心合击同一门槛)。
   * 缺省 = 单人可入。
   */
  duo?: { minBond: number }
  /** 首通时投递的一封剧情邮件(无附件,只作留念);每世一次 */
  firstClearStory?: string
}

/**
 * 默认层数(仅在SecretRealmDef.layers 缺省时兜底)。
 *
 * ⚠️ 实测记录的旧缺口:此前**七座秘境全部**写死 `layers: SECRET_LAYERS`(=3),
 *于是全游戏零个「可重复层数」—— 通关一次即彻底毕业,没有任何秘境值得第二次刷。
 * 现在每座秘境给**差异化层数**(3/4/5/6),后期秘境本身成为灵石 sink。
 */
export const SECRET_LAYERS = 3
export const SECRET_MAX_LOSSES = 2

export const SECRET_REALMS: SecretRealmDef[] = [
  {
    id: 'sr_biyou', name: '碧幽洞天', desc: '三层的洞窟,壁上有前人刻下的杀阵。',
    minMajor: 1, costStone: 40, healBetweenPct: 0.25, foeTier: 2, rewardMult: 1.0, theme: '丹药',
    layers: 3, maxLosses: SECRET_MAX_LOSSES
  },
  {
    id: 'sr_luoxia', name: '落霞古战场', desc: '余烬未冷,残兵仍在阵列里走动。',
    minMajor: 3, costStone: 70, healBetweenPct: 0.2, foeTier: 4, rewardMult: 1.35, theme: '剑修',
    layers: 3, maxLosses: SECRET_MAX_LOSSES
  },
  {
    id: 'sr_baiyao', name: '百草枯园', desc: '药圃荒了多年,草自己长成了阵。走进去的人都说,闻着是甜的。',
    minMajor: 4, costStone: 90, healBetweenPct: 0.22, foeTier: 5, rewardMult: 1.15, theme: '丹药',
    layers: 3, maxLosses: SECRET_MAX_LOSSES
  },
  {
    id: 'sr_duanjian', name: '断剑崖', desc: '崖上插满历代剑修的断剑,风过时一起响。响得最齐的那一年,崖塌了一半。',
    minMajor: 5, costStone: 110, healBetweenPct: 0.2, foeTier: 6, rewardMult: 1.2, theme: '剑修',
    layers: 3, maxLosses: SECRET_MAX_LOSSES
  },
  {
    // 双人秘境:门票/层数/倍率与断剑崖同档,多出的是「必须两人并肩」这道门。
    // 首通邮件只作留念,发奖仍走既有层奖励与通关结算,不另开第二条发奖路径。
    id: 'sr_tongxin', name: '同心境', desc: '两扇石门,一条窄路。门只对并肩进来的人开 —— 一个人推,两扇都纹丝不动。',
    minMajor: 5, costStone: 110, healBetweenPct: 0.2, foeTier: 6, rewardMult: 1.2, theme: '剑修',
    layers: 3, maxLosses: SECRET_MAX_LOSSES,
    duo: { minBond: DAOIST_DUO_MIN_BOND },
    firstClearStory: '门里没有敌人,只有两张石凳,一左一右。\n\n「坐吧。」左边那位抬了抬下巴,「你们能一起走到这儿,已经比很多人强。」\n\n右边那位没说话,把两盏茶推过来,自己先端了一盏。'
  },
  {
    id: 'sr_zhoutian', name: '周天星斗阵', desc: '星轨成牢,每一层都是一场试炼。',
    minMajor: 6, costStone: 120, healBetweenPct: 0.15, foeTier: 7, rewardMult: 1.06, theme: '混沌',
    layers: 4, maxLosses: SECRET_MAX_LOSSES
  },
  {
    id: 'sr_shihai', name: '尸海浮屠', desc: '塔是拿骨头垒的,每上一层就往下沉一点。塔里的东西还在数自己剩几块骨头。',
    minMajor: 7, costStone: 150, healBetweenPct: 0.16, foeTier: 8, rewardMult: 1.1, theme: '尸潮',
    layers: 4, maxLosses: SECRET_MAX_LOSSES
  },
  {
    id: 'sr_shenwei', name: '沉渊傀城', desc: '沉在渊底的傀儡城,守城的自认还是活人。',
    minMajor: 8, costStone: 180, healBetweenPct: 0.12, foeTier: 9, rewardMult: 1.06, theme: '傀儡',
    layers: 4, maxLosses: SECRET_MAX_LOSSES
  },
  {
    id: 'sr_yinsi', name: '阴司判殿', desc: '殿上没有人,只有一张案几和一册摊开的簿子。簿子上写着你的名字,墨迹还没干。',
    minMajor: 9, costStone: 200, healBetweenPct: 0.12, foeTier: 10, rewardMult: 1.45, theme: '幽冥',
    layers: 4, maxLosses: SECRET_MAX_LOSSES
  },
  {
    id: 'sr_xuangong', name: '堕仙旧阙', desc: '一位仙人堕下来的宫阙,匾额朝地,香火朝天。',
    minMajor: 10, costStone: 260, healBetweenPct: 0.1, foeTier: 11, rewardMult: 1.84, theme: '仙界',
    layers: 5, maxLosses: SECRET_MAX_LOSSES
  },
  // —— 归墟余域秘境(2026-10 扩充):门槛大罗。门票/收益同尺 stoneByTier,
  // 收益/门票分别 ≈15.2× 与 9.6×(balanceAudit 守 7~18× 窄带)。
  {
    id: 'sr_wangchuan', name: '忘川归渡', desc: '渡口还在,渡的不是人,是没说完的话。水上漂着的,句句都像你认识的口音。',
    minMajor: 11, costStone: 12000, healBetweenPct: 0.1, foeTier: 11, rewardMult: 1.84, theme: '水患',
    layers: 5, maxLosses: SECRET_MAX_LOSSES
  },
  {
    id: 'sr_taichu', name: '太初残界', desc: '天地未分时掉下的一角。进去的人先学会闭嘴,因为那里还没有「话」这种东西。',
    minMajor: 11, costStone: 22000, healBetweenPct: 0.08, foeTier: 12, rewardMult: 3.22,
    rules: { enemyHpMult: 1.15 }, theme: '混沌',
    layers: 6, maxLosses: SECRET_MAX_LOSSES
  },
  {
    id: 'sr_wanxiang', name: '万象归墟', desc: '万物都在这里回到最初的样子。进去以后,你先忘掉的是自己的名字。',
    // 门槛必须是 MAX_MAJOR(=11) —— 写 12 的话这一界根本到不了,整座秘境是死数据。
    // 与太初残界同为 11、同为 6 层,故收益必须压过它,否则玩家没有理由选更贵的这座。
    minMajor: 11, costStone: 30000, healBetweenPct: 0.08, foeTier: 12, rewardMult: 3.6,
    rules: { enemyAtkMult: 1.1 }, theme: '混沌',
    layers: 6, maxLosses: SECRET_MAX_LOSSES
  }
]

export function secretRealmDef(id: string): SecretRealmDef | undefined {
  return SECRET_REALMS.find((r) => r.id === id)
}
