import type { StatMods } from '@/types'
import { chainDef } from './chains'

// 称号:里程碑解锁的「身份」,给一小撮常驻属性加成。
// 与天赋/道果不同 —— 称号靠后天挣得,转世后凭资历重算,可自由佩戴其一。
//
// 条件维度刻意铺开(历练/修行/经营/终局/轮回),否则只能靠 battleWins 反复堆,
// 「称号」就退化成一条数值线。

export interface TitleReq {
  /** game.counters 里的计数名 */
  counter?: string
  count?: number
  /** 达到的大境界 */
  major?: number
  /** 通关区域数 */
  cleared?: number
  /** 道源累计(终局线) */
  daoSource?: number
  /** 转世前的道果 */
  daoFruit?: number
  /** 见识 */
  insight?: number
  /** 已解锁地域(用于「踏遍某界」类) */
  unlocked?: number
  /** 灵脉已投总点数 */
  veinPoints?: number
  /** 门下门人数 */
  disciples?: number
  /** 行囊器物数 */
  items?: number
  /** 已凝器魂数 */
  souls?: number
  /** 秘境通关次数(用与区域通关分开计数) */
  secretClears?: number
  /** 宗门累计贡献(供宗门称号解锁) */
  sectContribution?: number
  /** 地脉全录:已通关的主线地域数(21 处全录) */
  landmarkRegions?: number
  /**
   * 走完某条奇缘链(P1-2 同游者个人线)。
   *
   * 只认「链尾」:个人线的「合」是一道不可逆的选择,走完才面前这个人算有过一段。
   * 断缘(endsChain)同样把进度推到链尾 —— 断得干脆也算走完。
   */
  chain?: string
}

/** 称号档次:决定展示排序与稀有度观感 */
export type TitleGrade = 1 | 2 | 3 | 4

export interface TitleDef {
  id: string
  name: string
  desc: string
  mods: StatMods
  req: TitleReq
  grade: TitleGrade
}

export const TITLES: TitleDef[] = [
  // ── 一档:起步 ──
  { id: 't_newcomer', name: '初出茅庐', desc: '首胜一场历练。攻击 +2%。', mods: { attackPct: 0.02 }, req: { counter: 'battleWins', count: 1 }, grade: 1 },
  { id: 't_tenwin', name: '十战十胜', desc: '历练取胜十场。掉落 +3%。', mods: { dropRate: 0.03 }, req: { counter: 'battleWins', count: 10 }, grade: 1 },
  { id: 't_beastslayer', name: '斩妖客', desc: '诛一名守关首领。暴击率 +2%。', mods: { critRate: 0.02 }, req: { counter: 'bossKills', count: 1 }, grade: 1 },
  { id: 't_zhuangji', name: '筑基之士', desc: '踏入筑基。气血 +3%。', mods: { hpPct: 0.03 }, req: { major: 1 }, grade: 1 },
  { id: 't_qi', name: '纳气者', desc: '首次突破成功。灵气回复 +5%。', mods: { qiRegenPct: 0.05 }, req: { counter: 'realms_advanced', count: 1 }, grade: 1 },
  { id: 't_shishi', name: '识途', desc: '通关一片地域。探索 +3%。', mods: { explorationSpeed: 0.03 }, req: { cleared: 1 }, grade: 1 },

  // ── 二档:小成 ──
  { id: 't_voyager', name: '踏山河', desc: '通关三片地域。历练与掉落微增。', mods: { explorationSpeed: 0.05, dropRate: 0.03 }, req: { cleared: 3 }, grade: 2 },
  { id: 't_breaker', name: '破境真人', desc: '四次小关突破。修行速度 +3%。', mods: { cultivationSpeed: 0.03 }, req: { counter: 'realms_advanced', count: 4 }, grade: 2 },
  { id: 't_hunter', name: '猎妖人', desc: '斩妖五十场。暴击率 +3%。', mods: { critRate: 0.03 }, req: { counter: 'battleWins', count: 50 }, grade: 2 },
  { id: 't_boss_three', name: '关关斩将', desc: '诛三名首领。伤害 +4%。', mods: { damageBonus: 0.04 }, req: { counter: 'bossKills', count: 3 }, grade: 2 },
  { id: 't_zhuji', name: '金丹已结', desc: '踏入金丹。攻/防各 +3%。', mods: { attackPct: 0.03, defensePct: 0.03 }, req: { major: 2 }, grade: 2 },
  { id: 't_shouyi', name: '守拙', desc: '在灵脉上投下十点。防御 +4%。', mods: { defensePct: 0.04 }, req: { veinPoints: 10 }, grade: 2 },
  { id: 't_danjun', name: '丹徒', desc: '门下收得一人。修行 +2%。', mods: { cultivationSpeed: 0.02 }, req: { disciples: 1 }, grade: 2 },
  { id: 't_shike', name: '识货', desc: '行囊中积十件器物。掉落 +4%。', mods: { dropRate: 0.04 }, req: { items: 10 }, grade: 2 },
  { id: 't_lidun', name: '寻幽', desc: '通关一座秘境。气运 +3%。', mods: { luck: 0.03 }, req: { secretClears: 1 }, grade: 2 },
  { id: 't_fangshi', name: '贾仙', desc: '在坊市成交十笔。气运 +3%。', mods: { luck: 0.03 }, req: { counter: 'marketDeals', count: 10 }, grade: 2 },
  { id: 't_xiayi', name: '侠名远播', desc: '以侠义换得称号。攻/血各 +2%。', mods: { attackPct: 0.02, hpPct: 0.02 }, req: { counter: 'xiayiTitles', count: 1 }, grade: 2 },

  // ── 三档:大成 ──
  { id: 't_yuanying', name: '元婴出窍', desc: '踏入元婴。闪避 +3%、身法 +2。', mods: { dodgeRate: 0.03, speed: 2 }, req: { major: 3 }, grade: 3 },
  { id: 't_qianjiang', name: '千斩', desc: '历练取胜千场。攻击 +6%。', mods: { attackPct: 0.06 }, req: { counter: 'battleWins', count: 1000 }, grade: 3 },
  { id: 't_baidao', name: '百域客', desc: '通关十片地域。历练与气运并增。', mods: { explorationSpeed: 0.08, luck: 0.03 }, req: { cleared: 10 }, grade: 3 },
  { id: 't_tianjie', name: '渡劫者', desc: '十六次小关突破。修行速度 +5%。', mods: { cultivationSpeed: 0.05 }, req: { counter: 'realms_advanced', count: 16 }, grade: 3 },
  { id: 't_shoumo', name: '守墨', desc: '在灵脉上投下五十点。防御 +6%。', mods: { defensePct: 0.06 }, req: { veinPoints: 50 }, grade: 3 },
  { id: 't_danzong', name: '丹宗', desc: '门下收得四人。修行 +4%。', mods: { cultivationSpeed: 0.04 }, req: { disciples: 4 }, grade: 3 },
  { id: 't_lianshi', name: '炼形者', desc: '凝出三道器魂。伤害 +5%。', mods: { damageBonus: 0.05 }, req: { souls: 3 }, grade: 3 },
  { id: 't_lidu', name: '历都', desc: '通关五座秘境。气运 +5%。', mods: { luck: 0.05 }, req: { secretClears: 5 }, grade: 3 },
  { id: 't_ni', name: '履逆', desc: '立下逆旅契。全属性 +3%。', mods: { attackPct: 0.03, defensePct: 0.03, hpPct: 0.03 }, req: { counter: 'lifeTrials', count: 1 }, grade: 3 },
  // ── 破境里程碑:把「提升境界」这条主线沿途的中段空白补上(化神/炼虚/合体) ──
  { id: 't_huashen', name: '化神之境', desc: '踏入化神。气运 +4%、修行 +2%。', mods: { luck: 0.04, cultivationSpeed: 0.02 }, req: { major: 4 }, grade: 3 },
  { id: 't_lianxu', name: '炼虚入境', desc: '踏入炼虚。伤害 +5%。', mods: { damageBonus: 0.05 }, req: { major: 5 }, grade: 3 },
  { id: 't_heti', name: '法体合一', desc: '踏入合体。防御 +5%、气血 +4%。', mods: { defensePct: 0.05, hpPct: 0.04 }, req: { major: 6 }, grade: 3 },

  // ── 四档:绝顶 ──
  { id: 't_reborn', name: '轮回行者', desc: '转世一次。气运与渡劫减免提升。', mods: { luck: 0.05, tribulationResist: 0.03 }, req: { counter: 'reincarnations', count: 1 }, grade: 4 },
  { id: 't_sanshi', name: '三世为人', desc: '转世三次。渡劫减免 +6%。', mods: { tribulationResist: 0.06 }, req: { counter: 'reincarnations', count: 3 }, grade: 4 },
  { id: 't_adept', name: '半步仙人', desc: '踏入渡劫期。攻/防/血各 +3%。', mods: { attackPct: 0.03, defensePct: 0.03, hpPct: 0.03 }, req: { major: 8 }, grade: 4 },
  // ── 破境里程碑(续):大乘圆满 / 金仙不朽,补上渡劫前后两段 ──
  { id: 't_dacheng', name: '大乘圆满', desc: '踏入大乘。攻 +5%、暴击率 +3%。', mods: { attackPct: 0.05, critRate: 0.03 }, req: { major: 7 }, grade: 4 },
  { id: 't_jinxian', name: '金仙不朽', desc: '踏入金仙。攻/防/血各 +4%。', mods: { attackPct: 0.04, defensePct: 0.04, hpPct: 0.04 }, req: { major: 10 }, grade: 4 },
  { id: 't_zhenxian', name: '真仙之姿', desc: '飞升真仙。全属性 +4%。', mods: { attackPct: 0.04, defensePct: 0.04, hpPct: 0.04 }, req: { major: 9 }, grade: 4 },
  { id: 't_daoyuan', name: '道源盈仓', desc: '积三百道源。伤害 +6%。', mods: { damageBonus: 0.06 }, req: { daoSource: 300 }, grade: 4 },
  { id: 't_jianguo', name: '见过天地', desc: '积六十点见识。气运 +6%。', mods: { luck: 0.06 }, req: { insight: 60 }, grade: 4 },
  { id: 't_immortal', name: '归墟道主', desc: '证得大罗。全属性精进。', mods: { attackPct: 0.04, defensePct: 0.04, hpPct: 0.04, cultivationSpeed: 0.04 }, req: { major: 11 }, grade: 4 },

  // ── 宗门:贡献即资历。这三个称号走 sectContribution 维度 ──
  { id: 't_sect_inner', name: '入室弟子', desc: '为宗门积一百五十贡献。修行 +3%。', mods: { cultivationSpeed: 0.03 }, req: { sectContribution: 150 }, grade: 2 },
  { id: 't_sect_elder', name: '一门执事', desc: '为宗门积八百贡献。攻/血各 +3%。', mods: { attackPct: 0.03, hpPct: 0.03 }, req: { sectContribution: 800 }, grade: 3 },
  { id: 't_sect_pillar', name: '宗门柱石', desc: '为宗门积三千贡献。全属性 +4%。', mods: { attackPct: 0.04, defensePct: 0.04, hpPct: 0.04 }, req: { sectContribution: 3000 }, grade: 4 },

  // ── 仙界:资历越老,名号越重。条件全落在真实计数器与后期维度上 ──
  { id: 't_dongtian', name: '洞天行客', desc: '九度踏平秘境。机缘与脚力并增。', mods: { luck: 0.05, explorationSpeed: 0.05 }, req: { secretClears: 9 }, grade: 3 },
  { id: 't_dangshou', name: '荡兽真君', desc: '诛五尊巅峰兽。出手更准。', mods: { critRate: 0.05 }, req: { counter: 'peakBeastsSlain', count: 5 }, grade: 3 },
  { id: 't_wanxing', name: '万形归炉', desc: '凝出八道器魂。伤上加伤。', mods: { damageBonus: 0.08 }, req: { souls: 8 }, grade: 4 },
  { id: 't_xianmen', name: '仙门泰斗', desc: '为宗门积八千贡献。修行一日千里。', mods: { cultivationSpeed: 0.06 }, req: { sectContribution: 8000 }, grade: 4 },
  { id: 't_xianlu', name: '仙路无阻', desc: '二十四次破关而出。攻防俱进。', mods: { attackPct: 0.04, defensePct: 0.04 }, req: { counter: 'realms_advanced', count: 24 }, grade: 4 },
  { id: 't_wanguan', name: '万关斩尽', desc: '斩守关首领二十位。一击更重。', mods: { critDamage: 0.25 }, req: { counter: 'bossKills', count: 20 }, grade: 4 },

  // ── 同游者个人线(P1-2):给的是身份,不是数值 ──
  // mods 一律留空。这不是漏写:把一个人的往事听完,不该换来攻击力。
  // 这一栏存在的意义是「你可以戴着它出门」,不是「戴了更强」。
  { id: 't_cc_yunlang', name: '知音', desc: '替云朗把那首曲子的第四段听完了。', mods: {}, req: { chain: 'cc_yunlang' }, grade: 3 },
  { id: 't_cc_shuying', name: '同影', desc: '陪疏影走完了她还影那段路。', mods: {}, req: { chain: 'cc_shuying' }, grade: 3 },
  { id: 't_cc_wangqi', name: '继名', desc: '忘七喊的那个名字,你应了一声。', mods: {}, req: { chain: 'cc_wangqi' }, grade: 3 },
  { id: 't_cc_zhaohua', name: '相竞', desc: '赵华输给你的每一场,你都认真打了。', mods: {}, req: { chain: 'cc_zhaohua' }, grade: 3 },
  { id: 't_cc_qingyao', name: '识草', desc: '你陪青瑶等到那株草开了一夜。', mods: {}, req: { chain: 'cc_qingyao' }, grade: 3 },
  { id: 't_cc_tieling', name: '续锤', desc: '铁岭最后一炉,火是你拨旺的。', mods: {}, req: { chain: 'cc_tieling' }, grade: 3 },
  { id: 't_cc_huli', name: '照影', desc: '镜子照不出的人,你认得出。', mods: {}, req: { chain: 'cc_huli' }, grade: 3 },
  { id: 't_cc_shuiying', name: '映心', desc: '水映第一次看向水面以外的地方,看的是你。', mods: {}, req: { chain: 'cc_shuiying' }, grade: 3 },
  { id: 't_cc_yanda', name: '扬声', desc: '衍大被人围着那次,你先开的口。', mods: {}, req: { chain: 'cc_yanda' }, grade: 3 },
  { id: 't_cc_muqin', name: '问道', desc: '慕琴下山问的第一个问题,你答了。', mods: {}, req: { chain: 'cc_muqin' }, grade: 3 },
  { id: 't_cc_xiaohu', name: '兽缘', desc: '两只小鞋并排摆在门槛上,你看见了。', mods: {}, req: { chain: 'cc_xiaohu' }, grade: 3 },
  { id: 't_cc_laogui', name: '负约', desc: '老龟答应过的事,你陪它等到了。', mods: {}, req: { chain: 'cc_laogui' }, grade: 3 },

  // ── 地脉收藏:全录给身份,不给数值 ──
  // 与同游者个人线同一纪律:走遍二十一处该留一个名字,但不该换来攻击力。
  { id: 't_landmark_all', name: '地脉全录', desc: '二十一处地脉与地脉人物尽在册中。此称号不增属性,只记你走过。', mods: {}, req: { landmarkRegions: 21 }, grade: 4 }
]

export function titleDef(id: string): TitleDef | undefined {
  return TITLES.find((t) => t.id === id)
}

export interface TitleCtx {
  counters: Record<string, number>
  major: number
  cleared: number
  /** 以下为可选的扩展维度:未提供时视为 0(不误判为已解锁) */
  daoSource?: number
  daoFruit?: number
  insight?: number
  unlocked?: number
  veinPoints?: number
  disciples?: number
  items?: number
  souls?: number
  secretClears?: number
  sectContribution?: number
  /** 已走完的链 id(P1-2);缺省 = 一条都没走完 */
  chainsDone?: string[]
  /** 已通关的主线地域数(地脉全录) */
  landmarkRegions?: number
}

export function isTitleUnlocked(t: TitleDef, ctx: TitleCtx): boolean {
  const r = t.req
  // 无任何条件视为不解锁(防御:新表若漏写 req 不至于白送)
  if (!r.counter && !r.major && !r.cleared && !r.daoSource && !r.daoFruit && !r.insight
    && !r.unlocked && !r.veinPoints && !r.disciples && !r.items && !r.souls && !r.secretClears
    && !r.sectContribution && !r.chain && !r.landmarkRegions) return false
  if (r.counter && (ctx.counters[r.counter] ?? 0) < (r.count ?? 0)) return false
  if (r.major && ctx.major < r.major) return false
  if (r.cleared && ctx.cleared < r.cleared) return false
  if (r.daoSource && (ctx.daoSource ?? 0) < r.daoSource) return false
  if (r.daoFruit && (ctx.daoFruit ?? 0) < r.daoFruit) return false
  if (r.insight && (ctx.insight ?? 0) < r.insight) return false
  if (r.unlocked && (ctx.unlocked ?? 0) < r.unlocked) return false
  if (r.veinPoints && (ctx.veinPoints ?? 0) < r.veinPoints) return false
  if (r.disciples && (ctx.disciples ?? 0) < r.disciples) return false
  if (r.items && (ctx.items ?? 0) < r.items) return false
  if (r.souls && (ctx.souls ?? 0) < r.souls) return false
  if (r.secretClears && (ctx.secretClears ?? 0) < r.secretClears) return false
  if (r.sectContribution && (ctx.sectContribution ?? 0) < r.sectContribution) return false
  if (r.chain && !(ctx.chainsDone ?? []).includes(r.chain)) return false
  if (r.landmarkRegions && (ctx.landmarkRegions ?? 0) < r.landmarkRegions) return false
  return true
}

export function unlockedTitles(ctx: TitleCtx): TitleDef[] {
  return TITLES.filter((t) => isTitleUnlocked(t, ctx))
}

/** 达成但玩家未佩戴时,推荐给品阶最高的一条(档位优先,同档取表序靠后) */
export function bestTitleId(ctx: TitleCtx): string {
  const list = unlockedTitles(ctx)
  if (!list.length) return ''
  return list.reduce((a, b) => (b.grade >= a.grade ? b : a)).id
}

const COUNTER_CN: Record<string, string> = {
  battleWins: '历练获胜', bossKills: '斩杀首领', realms_advanced: '突破境界',
  reincarnations: '转世轮回', lifeTrials: '立下逆旅契', soulsRefined: '凝炼器魂',
  pillsCrafted: '炼制丹药', explores: '历练场次', peakBeastsSlain: '诛巅峰兽',
  marketDeals: '坊市成交'
}

/** 解锁条件的可读文案,供 UI 展示「还差什么」 */
export function titleReqText(t: TitleDef, ctx: TitleCtx): string {
  const r = t.req
  if (r.counter) {
    const label = COUNTER_CN[r.counter] ?? r.counter
    const got = Math.min(r.count ?? 0, ctx.counters[r.counter] ?? 0)
    return `${label} ${got}/${r.count}`
  }
  if (r.cleared) return `通关地域 ${Math.min(r.cleared, ctx.cleared)}/${r.cleared}`
  if (r.major) return `晋至 ${r.major + 1} 大境界`
  if (r.daoSource) return `积道源 ${Math.min(r.daoSource, ctx.daoSource ?? 0)}/${r.daoSource}`
  if (r.daoFruit) return `道果 ${Math.min(r.daoFruit, ctx.daoFruit ?? 0)}/${r.daoFruit}`
  if (r.insight) return `见识 ${Math.min(r.insight, ctx.insight ?? 0)}/${r.insight}`
  if (r.unlocked) return `解锁地域 ${Math.min(r.unlocked, ctx.unlocked ?? 0)}/${r.unlocked}`
  if (r.veinPoints) return `灵脉投点 ${Math.min(r.veinPoints, ctx.veinPoints ?? 0)}/${r.veinPoints}`
  if (r.disciples) return `门下门人 ${Math.min(r.disciples, ctx.disciples ?? 0)}/${r.disciples}`
  if (r.items) return `行囊器物 ${Math.min(r.items, ctx.items ?? 0)}/${r.items}`
  if (r.souls) return `已凝器魂 ${Math.min(r.souls, ctx.souls ?? 0)}/${r.souls}`
  if (r.secretClears) return `通关秘境 ${Math.min(r.secretClears, ctx.secretClears ?? 0)}/${r.secretClears}`
  if (r.sectContribution) return `宗门贡献 ${Math.min(r.sectContribution, ctx.sectContribution ?? 0)}/${r.sectContribution}`
  if (r.chain) {
    const name = chainDef(r.chain)?.name ?? '个人线'
    return (ctx.chainsDone ?? []).includes(r.chain) ? `「${name}」已走完` : `走完「${name}」`
  }
  if (r.landmarkRegions) return `地脉全录 ${Math.min(r.landmarkRegions, ctx.landmarkRegions ?? 0)}/${r.landmarkRegions}`
  return ''
}
