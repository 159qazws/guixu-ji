// 赛季主题讨伐 + 赛季兑换铺的**数据表**。
//
// 定位:这是数据,不是玩法。门禁/开战/兑换/视图由唯一出口 core/seasonBoss 消费。
//
// 纪律:
//   · 一季一尊主题 BOSS,与 data/season.SEASONS 一一对应(seasonId 对齐);
//   · 造敌比例沿用 data/bossFoes 口径(相对天界锚点的 atkR/defR/hpR/speed),不写绝对三维;
//   · 招式 rate 是**加权权重**,与普攻同量纲,必须是 5~60 的整数(见 data/enemySkills.spec);
//   · 奖励附件 id 完全复用邮件白名单(core/mail/attachments),不新造第二套 id;
//   · 兑换只收既有货币(侠义),货架货品同样走邮件白名单。

import type { BossPhase, CombatSkill, WorldFoeShape } from '@/types'
import type { MailAttachment } from '@/core/mail/attachments'

const S = (name: string, mult: number, rate: number, extra: Partial<CombatSkill> = {}): CombatSkill =>
  ({ name, mult, rate, ...extra })

/** 每季每日可讨伐次数 */
export const THEME_BOSS_DAILY = 2

export interface SeasonBossDef {
  id: string
  /** 所属赛季(与 data/season.SEASONS 的 id 对齐) */
  seasonId: string
  name: string
  /** 副题:与赛季名并置,点出这一战的身份 */
  title: string
  /** 一句话点出难处(界面展示) */
  threat: string
  icon: string
  /** 门槛大境界 */
  minMajor: number
  atkR: number
  defR: number
  hpR: number
  speed: number
  skills: CombatSkill[]
  /** 至少两段;每段自带招式池与一次性场面播报 */
  phases: BossPhase[]
  /** 每胜一次的常规奖励 */
  winReward: MailAttachment[]
  /** 本赛季首次击杀的一次性奖励 */
  firstReward: MailAttachment[]
}

export interface SeasonShopItem {
  id: string
  seasonId: string
  label: string
  desc: string
  cost: { currency: string; n: number }
  grant: MailAttachment[]
  /** 本赛季限购 */
  limit: number
}

export const THEME_BOSSES: SeasonBossDef[] = [
  {
    id: 'tb_s1',
    seasonId: 's1',
    name: '墟门初影',
    title: '归墟初启 · 门缝里的人形',
    threat: '门只开一线,影从缝里出来 —— 它不会让你看清全貌。',
    icon: '🌫️',
    minMajor: 0,
    atkR: 0.82, defR: 0.55, hpR: 1.8, speed: 1.12,
    skills: [
      S('隙中一线', 1.6, 35),
      S('影随', 1.2, 30, { hits: 2 })
    ],
    phases: [
      {
        hpThreshold: 0.6, label: '裂隙分身', modChanges: { speed: 1.5, defensePct: -0.15 },
        skills: [S('分影三叠', 1.1, 35, { hits: 3 }), S('隙中一线', 1.8, 25)],
        once: { text: '门缝里又挤出一道人形,和它站成同一个姿势。' }
      },
      {
        hpThreshold: 0.25, label: '门后一寸', modChanges: { defensePct: 0.4, attackPct: 0.2 },
        skills: [S('门后一掌', 2.4, 30, { stun: 0.12 }), S('闭影自守', 1.0, 20, { shield: 0.3, heal: 0.08 })],
        once: { text: '它退回门后,只留一截手在门外。' }
      }
    ],
    winReward: [
      { type: 'currency', id: 'xiayi', n: 20 },
      { type: 'currency', id: 'lingshi', n: 1500 }
    ],
    firstReward: [
      { type: 'currency', id: 'xiayi', n: 60 },
      { type: 'equip', id: '2', n: 1 }
    ]
  },
  {
    id: 'tb_s2',
    seasonId: 's2',
    name: '烬中执火者',
    title: '余烬重燃 · 不肯松手的人',
    threat: '火没熄过 —— 你打灭一处,它从另一处引回来。',
    icon: '🔥',
    minMajor: 2,
    atkR: 0.86, defR: 0.58, hpR: 1.95, speed: 1.08,
    skills: [
      S('余烬扑面', 1.7, 35),
      S('赤手拨火', 1.2, 25, { heal: 0.08 })
    ],
    phases: [
      {
        hpThreshold: 0.65, label: '火种不灭', modChanges: { defensePct: 0.35 },
        skills: [S('护火', 1.2, 25, { shield: 0.35 }), S('余烬扑面', 1.8, 30)],
        once: { text: '它把最后一粒火种按进胸口,皮肉焦了也不松手。' }
      },
      {
        hpThreshold: 0.3, label: '燎原', modChanges: { attackPct: 0.5, defensePct: -0.3, speed: 1 },
        skills: [S('燎原一步', 3.0, 30), S('火线缠身', 1.4, 30, { hits: 2 })],
        once: { text: '火星落地就着,一路烧到你脚下。' }
      }
    ],
    winReward: [
      { type: 'currency', id: 'xiayi', n: 30 },
      { type: 'currency', id: 'lingshi', n: 3000 }
    ],
    firstReward: [
      { type: 'currency', id: 'xiayi', n: 90 },
      { type: 'equip', id: '3', n: 1 }
    ]
  },
  {
    id: 'tb_s3',
    seasonId: 's3',
    name: '归一之器',
    title: '万道归一 · 借尽万家的人',
    threat: '它身上有一万道痕迹,每一道都是别人留下的。',
    icon: '⚙️',
    minMajor: 4,
    atkR: 0.9, defR: 0.62, hpR: 2.05, speed: 1.15,
    skills: [
      S('借法', 1.5, 35, { controlType: '禁法', controlValue: 60, controlRounds: 1 }),
      S('器鸣', 1.9, 30)
    ],
    phases: [
      {
        hpThreshold: 0.6, label: '万道借法', modChanges: { speed: 1.2 },
        skills: [S('借你一剑', 2.2, 30), S('夺声', 1.2, 25, { controlType: '昏睡', controlValue: 70 })],
        once: { text: '它抬手,用的却是你方才的起手式。' }
      },
      {
        hpThreshold: 0.28, label: '一器破万法', modChanges: { damageBonus: 0.35, attackPct: 0.3 },
        skills: [S('归一', 3.4, 25), S('器鸣', 2.0, 25)],
        once: { text: '所有纹路同时亮起,又同时暗下去。' }
      }
    ],
    winReward: [
      { type: 'currency', id: 'xiayi', n: 45 },
      { type: 'currency', id: 'lingshi', n: 6000 }
    ],
    firstReward: [
      { type: 'currency', id: 'xiayi', n: 120 },
      { type: 'equip', id: '4', n: 1 }
    ]
  },
  {
    id: 'tb_s4',
    seasonId: 's4',
    name: '陨星牧者',
    title: '星陨长夜 · 放牧坠星的人',
    threat: '他放牧的是坠下来的星 —— 每一颗都记得自己烧过。',
    icon: '☄️',
    minMajor: 6,
    atkR: 0.94, defR: 0.64, hpR: 2.15, speed: 1.18,
    skills: [
      S('牧星', 1.8, 35, { hits: 2 }),
      S('长夜低垂', 1.4, 30)
    ],
    phases: [
      {
        hpThreshold: 0.6, label: '星落三击', modChanges: { attackPct: 0.25 },
        skills: [S('三星坠', 1.2, 35, { hits: 3 }), S('夜压', 1.6, 25, { controlType: '昏睡', controlValue: 75 })],
        once: { text: '他抬了抬鞭子,天上有三处同时亮了。' }
      },
      {
        hpThreshold: 0.25, label: '长夜收星', modChanges: { damageBonus: 0.4, defensePct: -0.2 },
        skills: [S('收星', 3.2, 28, { sealHealChance: 0.5 }), S('牧星', 2.0, 30, { hits: 2 })],
        once: { text: '鞭梢一卷,满天星光都被收进他袖里。' }
      }
    ],
    winReward: [
      { type: 'currency', id: 'xiayi', n: 60 },
      { type: 'currency', id: 'lingshi', n: 12000 }
    ],
    firstReward: [
      { type: 'currency', id: 'xiayi', n: 160 },
      { type: 'equip', id: '5', n: 1 }
    ]
  },
  {
    id: 'tb_s5',
    seasonId: 's5',
    name: '新元执笔',
    title: '道启新元 · 划去旧道的人',
    threat: '旧道由他划去,新元由他落笔 —— 你的名字也在那册上。',
    icon: '🖋️',
    minMajor: 8,
    atkR: 0.98, defR: 0.66, hpR: 2.25, speed: 1.2,
    skills: [
      S('圈点', 1.9, 35),
      S('删改', 1.5, 30, { controlType: '禁法', controlValue: 80 })
    ],
    phases: [
      {
        hpThreshold: 0.62, label: '旧道作古', modChanges: { defensePct: -0.3, attackPct: 0.35 },
        skills: [S('划去', 2.6, 30, { controlType: '虚弱', controlValue: 85 }), S('朱笔点额', 1.8, 30)],
        once: { text: '他在册上划了一道,你胸口那口气忽然短了。' }
      },
      {
        hpThreshold: 0.25, label: '落笔开天', modChanges: { damageBonus: 0.5, speed: 1.5 },
        skills: [S('开天一笔', 3.8, 26), S('墨落成狱', 1.6, 30, { hits: 2, sealHealChance: 0.4 })],
        once: { text: '笔尖悬着,一滴墨迟迟不落。' }
      }
    ],
    winReward: [
      { type: 'currency', id: 'xiayi', n: 80 },
      { type: 'currency', id: 'lingshi', n: 20000 }
    ],
    firstReward: [
      { type: 'currency', id: 'xiayi', n: 200 },
      { type: 'equip', id: '5', n: 1 }
    ]
  }
]

/** 按赛季取主题 BOSS(一季一尊;未配则回 undefined) */
export function themeBossOfSeason(seasonId: string): SeasonBossDef | undefined {
  return THEME_BOSSES.find((b) => b.seasonId === seasonId)
}

/** 造敌人快照用的身段(只留 WorldFoeShape 需要的字段) */
export function themeBossShape(def: SeasonBossDef): WorldFoeShape {
  return {
    name: def.name,
    icon: def.icon,
    atkR: def.atkR,
    defR: def.defR,
    hpR: def.hpR,
    speed: def.speed,
    skills: def.skills,
    phases: def.phases
  }
}

// ---------- 兑换铺 ----------
//
// 只收侠义:讨伐本身产出侠义,形成「打 → 换」的闭环。
// 货品一律走邮件附件白名单;装备按品质阶(1..QUALITY_MAX_RANK)给。

export const THEME_SHOP: SeasonShopItem[] = [
  // s1 归墟初启
  { id: 'ts_s1_1', seasonId: 's1', label: '灵石袋', desc: '两万灵石,随手一袋。', cost: { currency: 'xiayi', n: 30 }, grant: [{ type: 'currency', id: 'lingshi', n: 20000 }], limit: 5 },
  { id: 'ts_s1_2', seasonId: 's1', label: '中品装备', desc: '中品一档,当场可用。', cost: { currency: 'xiayi', n: 80 }, grant: [{ type: 'equip', id: '2', n: 1 }], limit: 1 },
  { id: 'ts_s1_3', seasonId: 's1', label: '聚气丹 ×3', desc: '服之灵气涌动,修为小进。', cost: { currency: 'xiayi', n: 40 }, grant: [{ type: 'pill', id: 'p_juqi', n: 3 }], limit: 2 },
  // s2 余烬重燃
  { id: 'ts_s2_1', seasonId: 's2', label: '灵石袋', desc: '四万五千灵石,袋口系紧。', cost: { currency: 'xiayi', n: 45 }, grant: [{ type: 'currency', id: 'lingshi', n: 45000 }], limit: 5 },
  { id: 'ts_s2_2', seasonId: 's2', label: '上品装备', desc: '上品一档,纹路未冷。', cost: { currency: 'xiayi', n: 120 }, grant: [{ type: 'equip', id: '3', n: 1 }], limit: 1 },
  { id: 'ts_s2_3', seasonId: 's2', label: '培元丹 ×3', desc: '培固本元,修为中进。', cost: { currency: 'xiayi', n: 60 }, grant: [{ type: 'pill', id: 'p_peiyuan', n: 3 }], limit: 2 },
  // s3 万道归一
  { id: 'ts_s3_1', seasonId: 's3', label: '灵石袋', desc: '九万灵石,袋底压手。', cost: { currency: 'xiayi', n: 60 }, grant: [{ type: 'currency', id: 'lingshi', n: 90000 }], limit: 5 },
  { id: 'ts_s3_2', seasonId: 's3', label: '极品装备', desc: '极品一档,可遇不可求。', cost: { currency: 'xiayi', n: 180 }, grant: [{ type: 'equip', id: '4', n: 1 }], limit: 1 },
  { id: 'ts_s3_3', seasonId: 's3', label: '洗髓丹 ×2', desc: '脱胎换骨,修为大进。', cost: { currency: 'xiayi', n: 120 }, grant: [{ type: 'pill', id: 'p_xisui', n: 2 }], limit: 2 },
  // s4 星陨长夜
  { id: 'ts_s4_1', seasonId: 's4', label: '灵石袋', desc: '十八万灵石,压得袋口发白。', cost: { currency: 'xiayi', n: 80 }, grant: [{ type: 'currency', id: 'lingshi', n: 180000 }], limit: 5 },
  { id: 'ts_s4_2', seasonId: 's4', label: '仙品装备', desc: '仙品一档,出鞘有光。', cost: { currency: 'xiayi', n: 240 }, grant: [{ type: 'equip', id: '5', n: 1 }], limit: 1 },
  { id: 'ts_s4_3', seasonId: 's4', label: '悟道丹 ×1', desc: '一缕先天道韵,可遇顿悟。', cost: { currency: 'xiayi', n: 200 }, grant: [{ type: 'pill', id: 'p_wudao', n: 1 }], limit: 2 },
  // s5 道启新元
  { id: 'ts_s5_1', seasonId: 's5', label: '灵石袋', desc: '三十六万灵石,一袋装不下。', cost: { currency: 'xiayi', n: 100 }, grant: [{ type: 'currency', id: 'lingshi', n: 360000 }], limit: 5 },
  { id: 'ts_s5_2', seasonId: 's5', label: '仙品装备', desc: '仙品一档,新元第一件。', cost: { currency: 'xiayi', n: 320 }, grant: [{ type: 'equip', id: '5', n: 1 }], limit: 1 },
  { id: 'ts_s5_3', seasonId: 's5', label: '造化丹 ×1', desc: '夺天地一分造化。', cost: { currency: 'xiayi', n: 280 }, grant: [{ type: 'pill', id: 'p_zaohua', n: 1 }], limit: 2 }
]

export function themeShopById(id: string): SeasonShopItem | undefined {
  return THEME_SHOP.find((i) => i.id === id)
}

/** 本赛季的货架(按表序) */
export function themeShopOfSeason(seasonId: string): SeasonShopItem[] {
  return THEME_SHOP.filter((i) => i.seasonId === seasonId)
}
