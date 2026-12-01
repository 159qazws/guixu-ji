import type { CelestialWorldDef, DaoPathDef, TrialDef, WorldFoeShape, WorldRouteNode } from '@/types'

// 真仙终局数据 —— 道途 / 天界四界 / 天道试炼 / 天道熔炉。
// 顶层的设计:**规则注入**(CombatRules)而非数值加成:
// 每一条「玩法」都是引擎真支持的规则组合,写不出规则的条目不许收录。

// ============ 道途:此道在世,一切战斗皆循此规则 ============

export const DAO_PATHS: DaoPathDef[] = [
  {
    id: 'sword', name: '剑道', seal: '剑',
    desc: '一剑破万法。极致的锋锐,换走厚重的余地',
    ruleText: ['暴击率 +10%,暴击伤害 +30%', '攻击无视敌方 15% 防御', '自身受到伤害 +10%'],
    rules: { playerExtraMods: { critRate: 0.1, critDamage: 0.3, armorPen: 0.15, damageReduction: -0.1 } },
    deepText: [
      '剑意:道途越纯,剑意越盛 —— 远征每胜一场,剑意再添一层(每层伤害 +4%、会心 +2%)',
      '剑走偏锋:换走的是「厚」,别指望在这条道上挨打不疼'
    ]
  },
  {
    id: 'longevity', name: '长生道', seal: '寿',
    desc: '不争一时之胜,只求万世长存',
    ruleText: ['治疗与护盾效率 +50%', '护盾上限提升至 65%', '一切敌人生命 +20%'],
    rules: {
      healMult: 1.5, shieldCapRatio: 0.65, enemyHpMult: 1.2,
      perRounds: { interval: 5, playerHealPct: 0.04, playerShieldPct: 0.04, enemyAtkGrowth: 0.06 }
    },
    deepText: ['长生印:每五回合得一印,恢复 4% 气血、凝 4% 护盾 —— 越拖越强', '印生杀意:敌人攻势亦随之每印 +6%。长生不怕鏖战,最怕爆发']
  },
  {
    id: 'fate', name: '天机道', seal: '机',
    desc: '窥破天机,亦被天机所窥。胜负交予概率',
    ruleText: ['敌我双方暴击率 +8%', '敌我双方闪避 +6%', '战局大起大落'],
    rules: {
      playerExtraMods: { critRate: 0.08, dodgeRate: 0.06 },
      enemyExtraMods: { critRate: 0.08, dodgeRate: 0.06 }
    },
    deepText: ['天机透视:远征启程前,可窥见此战胜算与凶险由来', '契约与路线的凶险,于你不再是未知数']
  },
  {
    id: 'slaughter', name: '杀伐道', seal: '杀',
    desc: '以战证道。你我皆利刃,先断者输',
    ruleText: ['自身攻击 +25%', '一切敌人攻击 +15%', '战斗回合上限 -30%'],
    rules: { playerAtkMult: 1.25, enemyAtkMult: 1.15, maxRounds: 35 },
    deepText: ['杀意:远征每胜一场,伤害 +5%,层层递进', '速战之赏:远征总回合越短,道源加成越高(至多 +25%)']
  }
]

export function daoPathDef(id: string): DaoPathDef | undefined {
  return DAO_PATHS.find((d) => d.id === id)
}

// ============ 天界敌人形状(相对锚点属性的比例) ============

function shape(
  name: string, icon: string, atkR: number, defR: number, hpR: number, speed: number,
  skills: WorldFoeShape['skills'], mods?: WorldFoeShape['mods']
): WorldFoeShape {
  return { name, icon, atkR, defR, hpR, speed, skills, mods }
}

function node(
  id: string, name: string, desc: string, foe: WorldFoeShape, bonus: number, riskText: string,
  rules?: WorldRouteNode['rules']
): WorldRouteNode {
  return { id, name, desc, foe, bonus, riskText, rules }
}

export const EXPEDITION_ROUTE_LAYERS = 3
export const EXPEDITION_GUARDIAN_LAYER = EXPEDITION_ROUTE_LAYERS

// ============ 天界四界 ============

export const CELESTIAL_WORLDS: CelestialWorldDef[] = [
  {
    id: 'chiyan', name: '赤炎天', seal: '炎', anchorTier: 10,
    desc: '火海无涯,此界以「痛」为礼。',
    ruleText: ['敌方攻击 +40%', '回合上限 32', '治疗效率 -35%', '敌方暴击率 +10%'],
    rules: { enemyAtkMult: 1.4, maxRounds: 32, healMult: 0.65, enemyExtraMods: { critRate: 0.1 } },
    entryCost: 20, fights: 6, healBetweenPct: 0.5,
    foes: [
      shape('赤炎狱卒', 'flame', 0.74, 0.42, 0.95, 1.1, [{ name: '狱火贯心', mult: 1.6, rate: 0.45 }]),
      shape('焚天巨魔', 'skull', 0.84, 0.4, 1.15, 1.0, [{ name: '焚天重锤', mult: 2.2, rate: 0.35 }])
    ],
    guardian: shape('赤炎天主', 'flame', 0.86, 0.5, 1.8, 1.1,
      [{ name: '天火贯体', mult: 1.8, rate: 0.4 }, { name: '烈焰焚世', mult: 2.4, rate: 0.25 }]),
    rewardDaoSource: 60,
    routes: [
      [
        node('cy_fire', '火海', '赤浪接天,此行最烈。', shape('狱火统领', 'flame', 0.82, 0.42, 1.0, 1.1, [{ name: '狱火燎原', mult: 2.0, rate: 0.4 }]), 8, '高爆发'),
        node('cy_ash', '灰烬径', '走过烧尽的一切,真伤连绵。', shape('烬灰行者', 'skull', 0.76, 0.4, 0.95, 1.0, [{ name: '烬蚀', mult: 1.5, rate: 0.5 }]), 12, '真伤连击。奖励更高,代价更高')
      ],
      [
        node('cy_hell', '炎狱', '此地无风,只有不停的重击。', shape('焚天巨魔', 'skull', 0.88, 0.4, 1.2, 1.0, [{ name: '焚天重锤', mult: 2.3, rate: 0.35 }]), 10, '重击高爆'),
        node('cy_lava', '熔浆道', '脚下是流动的火,伤口不会合。', shape('熔浆魔蛟', 'flame', 0.8, 0.44, 1.1, 1.05, [{ name: '熔浆噬体', mult: 1.4, rate: 0.45 }]), 14, '持续流血 · 恢复被压制', { healMult: 0.8 })
      ],
      [
        node('cy_sky', '天火台', '天火如雨,密集得没有缝隙。', shape('天火使者', 'flame', 0.9, 0.46, 1.15, 1.15, [{ name: '天火倾世', mult: 2.1, rate: 0.4 }]), 12, '爆发密集'),
        node('cy_heart', '焚心路', '走这条路的人,会被自己的心跳出卖。', shape('焚心魔', 'ghost', 0.84, 0.42, 1.05, 1.1, [{ name: '焚心一击', mult: 1.8, rate: 0.4 }], { critRate: 0.25 }), 16, '敌方高会心')
      ]
    ]
  },
  {
    id: 'wanren', name: '万刃天', seal: '刃', anchorTier: 10.7,
    desc: '此界没有威胁,只有密度。',
    ruleText: ['敌方暴击率 +10%', '一切伤害都来自「多」'],
    rules: { enemyExtraMods: { critRate: 0.1 } },
    entryCost: 20, fights: 6, healBetweenPct: 0.5,
    foes: [
      shape('千刃傀儡', 'sword', 0.78, 0.55, 1.7, 1.25, [{ name: '千刃连斩', mult: 1.0, rate: 0.7, hits: 3 }]),
      shape('刃风妖灵', 'wind', 0.82, 0.5, 1.55, 1.35, [{ name: '刃风乱舞', mult: 0.95, rate: 0.65, hits: 3 }])
    ],
    guardian: shape('万刃天主', 'sword', 0.85, 0.6, 2.8, 1.3,
      [{ name: '万刃归宗', mult: 1.1, rate: 0.7, hits: 3 }, { name: '刃雨倾天', mult: 1.8, rate: 0.2 }]),
    rewardDaoSource: 60,
    routes: [
      [
        node('wr_array', '千刃阵', '刃从四面八方来。', shape('千刃阵灵', 'sword', 0.8, 0.55, 1.6, 1.25, [{ name: '千刃连斩', mult: 1.0, rate: 0.72, hits: 3 }]), 8, '多段密集'),
        node('wr_gale', '风刃谷', '风里全是刃,还不容易打到它。', shape('风刃妖灵', 'wind', 0.8, 0.5, 1.45, 1.4, [{ name: '风刃乱舞', mult: 0.9, rate: 0.65, hits: 3 }], { dodgeRate: 0.2 }), 12, '多段且闪避')
      ],
      [
        node('wr_forge', '傀儡工坊', '打不烂的东西,最耗人。', shape('铸刃傀儡', 'sword', 0.75, 0.62, 2.1, 1.15, [{ name: '碎骨拳', mult: 1.2, rate: 0.5 }]), 10, '厚血消耗'),
        node('wr_rain', '刃雨原', '天上下的不是雨。', shape('刃雨妖主', 'wind', 0.9, 0.5, 1.5, 1.3, [{ name: '刃雨倾盆', mult: 2.0, rate: 0.4 }]), 14, '爆发骤袭')
      ],
      [
        node('wr_hall', '归宗殿', '万刃朝宗,向的只有你一个。', shape('归宗刃卫', 'sword', 0.85, 0.58, 1.9, 1.3, [{ name: '万刃朝宗', mult: 1.05, rate: 0.7, hits: 3 }]), 12, '多段强化'),
        node('wr_still', '静刃庭', '最静的地方,刀最快。', shape('静刃守卫', 'moon', 0.82, 0.55, 1.7, 1.2, [{ name: '静刃封喉', mult: 1.6, rate: 0.45, stun: 0.3 }]), 16, '频繁震慑')
      ]
    ]
  },
  {
    id: 'wusheng', name: '无生天', seal: '寂', anchorTier: 11.4,
    desc: '此地生机断绝 —— 你的,和它的。',
    ruleText: ['治疗效率 -70%', '护盾上限 25%', '敌方攻击 +15%', '敌方暴击率 +10%'],
    rules: { healMult: 0.3, shieldCapRatio: 0.25, enemyAtkMult: 1.15, enemyExtraMods: { critRate: 0.1 } },
    entryCost: 20, fights: 6, healBetweenPct: 0.5,
    foes: [
      shape('寂灭僧', 'ghost', 0.85, 0.45, 1.0, 1.0, [{ name: '寂灭指', mult: 1.6, rate: 0.4 }]),
      shape('枯骨行者', 'skull', 0.82, 0.5, 1.1, 0.95, [{ name: '枯荣一叹', mult: 1.5, rate: 0.4 }])
    ],
    guardian: shape('无生天主', 'ghost', 0.95, 0.52, 1.9, 1.05,
      [{ name: '无生劫', mult: 2.0, rate: 0.35 }, { name: '生机断绝', mult: 1.4, rate: 0.3 }]),
    rewardDaoSource: 60,
    routes: [
      [
        node('ws_temple', '寂灭堂', '堂中无声,指上全是杀气。', shape('寂灭尊者', 'ghost', 0.87, 0.45, 1.05, 1.0, [{ name: '寂灭指', mult: 1.65, rate: 0.42 }]), 8, '真伤穿透'),
        node('ws_wood', '枯荣林', '活着的东西,都在慢慢死。', shape('枯荣树妖', 'leaf', 0.8, 0.5, 1.2, 0.9, [{ name: '枯藤绞杀', mult: 1.45, rate: 0.45 }]), 12, '流血消耗')
      ],
      [
        node('ws_cliff', '断生崖', '崖上一击,断的是生路。', shape('断生崖主', 'mountain', 0.92, 0.48, 1.1, 1.0, [{ name: '断生一击', mult: 2.1, rate: 0.38 }]), 10, '高攻爆发'),
        node('ws_swamp', '无返沼', '它靠喝你的血活着。', shape('噬魂沼灵', 'ghost', 0.82, 0.46, 1.15, 0.95, [{ name: '噬魂', mult: 1.5, rate: 0.45, heal: 0.25 }]), 14, '敌人吸血 · 恢复再被压制', { healMult: 0.7 })
      ],
      [
        node('ws_gate', '灭度门', '门后没有来生,只有此战。', shape('灭度明王', 'skull', 0.95, 0.5, 1.25, 1.05, [{ name: '灭度金身', mult: 2.0, rate: 0.4 }]), 12, '强敌当关'),
        node('ws_void', '空寂台', '你打不到它,它却一直打得到你。', shape('空寂行者', 'moon', 0.85, 0.44, 1.05, 1.2, [{ name: '空寂掌', mult: 1.6, rate: 0.4 }], { dodgeRate: 0.28 }), 16, '高闪避')
      ]
    ]
  },
  {
    id: 'wuxiang', name: '无相天', seal: '影', anchorTier: 12,
    desc: '此界无相 —— 你看不见它,它却处处都是。',
    ruleText: ['敌方暴击率 +12%', '敌方以「闪」为主,以「暴」为终'],
    rules: { enemyExtraMods: { critRate: 0.12 } },
    entryCost: 20, fights: 6, healBetweenPct: 0.5,
    foes: [
      shape('无相魅影', 'ghost', 0.85, 0.38, 0.85, 1.5, [{ name: '影袭', mult: 1.6, rate: 0.35 }], { dodgeRate: 0.35 }),
      shape('虚空游者', 'cloud', 0.82, 0.4, 0.95, 1.45, [{ name: '虚空一击', mult: 1.8, rate: 0.3 }], { dodgeRate: 0.3 })
    ],
    guardian: shape('无相天主', 'moon', 0.95, 0.45, 1.75, 1.5,
      [{ name: '无相神通', mult: 1.9, rate: 0.35, stun: 0.25 }], { dodgeRate: 0.35 }),
    rewardDaoSource: 60,
    routes: [
      [
        node('wx_mist', '雾影径', '雾里什么都像,什么都不像。', shape('雾影魅', 'cloud', 0.8, 0.38, 0.9, 1.5, [{ name: '雾影袭', mult: 1.5, rate: 0.38 }], { dodgeRate: 0.4 }), 12, '极高闪避 · 奖励也最高'),
        node('wx_thunder', '惊雷道', '这条路上没有雾,只有正面。', shape('惊雷武尊', 'zap', 0.92, 0.44, 1.05, 1.3, [{ name: '惊雷贯顶', mult: 2.1, rate: 0.4 }]), 8, '正面高爆发')
      ],
      [
        node('wx_gallery', '幻相廊', '廊上每一幅画都是旧的你。', shape('幻相灵', 'moon', 0.84, 0.4, 0.95, 1.4, [{ name: '摄神幻光', mult: 1.6, rate: 0.4, stun: 0.3 }], { dodgeRate: 0.25 }), 10, '震慑频发'),
        node('wx_rift', '虚空隙', '缝隙里伸出的手不止一双。', shape('隙间刃灵', 'wind', 0.8, 0.42, 1.0, 1.45, [{ name: '隙间连袭', mult: 0.95, rate: 0.6, hits: 3 }], { dodgeRate: 0.2 }), 14, '多段且难缠')
      ],
      [
        node('wx_none', '无相门', '无相之人守无相之门。', shape('无相护法', 'ghost', 0.86, 0.42, 1.0, 1.5, [{ name: '无相掌', mult: 1.7, rate: 0.38 }], { dodgeRate: 0.42 }), 16, '闪避近半'),
        node('wx_form', '有相门', '它偏偏有形,且很硬。', shape('有相金刚', 'mountain', 0.9, 0.5, 1.35, 1.1, [{ name: '金刚碎岳', mult: 2.0, rate: 0.4 }]), 10, '厚血高攻')
      ]
    ]
  }
]

export function celestialWorldDef(id: string): CelestialWorldDef | undefined {
  return CELESTIAL_WORLDS.find((w) => w.id === id)
}

// ============ 天道试炼 ============

export const TRIALS: TrialDef[] = [
  {
    id: 'qisha', name: '七杀试炼', seal: '七', anchorTier: 10.5,
    desc: '七阵连战,不许喘息。', ruleText: ['七阵连战', '敌势逐阵递增'],
    rules: {}, entryCost: 15, fights: 7, healBetweenPct: 0.3, escalation: 1.07, rewardDaoSource: 45
  },
  {
    id: 'yixian', name: '一线试炼', seal: '悬', anchorTier: 11.3,
    desc: '开局便只剩三成气血,一线生机。', ruleText: ['开场气血仅三成', '阵间恢复充分'],
    rules: { playerStartHpPct: 0.35 }, entryCost: 15, fights: 4, healBetweenPct: 1, escalation: 1.05, rewardDaoSource: 45
  },
  {
    id: 'wuhui', name: '无回试炼', seal: '断', anchorTier: 12,
    desc: '无回:不能回复,只能往前。', ruleText: ['一切回复无效', '阵间不恢复'],
    rules: { healMult: 0 }, entryCost: 15, fights: 5, healBetweenPct: 0, escalation: 1.04, rewardDaoSource: 45
  }
]

export function trialDef(id: string): TrialDef | undefined {
  return TRIALS.find((t) => t.id === id)
}

export const TRIAL_FOES: WorldFoeShape[] = [
  shape('天道傀影', 'user', 0.5, 0.45, 0.9, 1.1, [{ name: '天道一击', mult: 1.7, rate: 0.35 }]),
  shape('心魔化身', 'ghost', 0.54, 0.42, 0.85, 1.2, [{ name: '心魔噬道', mult: 1.6, rate: 0.35, heal: 0.2 }])
]

/** 变数连战的敌手:四界各取一,再加两个试炼敌 —— 混编以防单一流派通吃 */
export const MUTATION_FOES: WorldFoeShape[] = [
  CELESTIAL_WORLDS[0].foes[0], CELESTIAL_WORLDS[1].foes[0],
  CELESTIAL_WORLDS[3].foes[0], CELESTIAL_WORLDS[2].foes[0],
  TRIAL_FOES[0], TRIAL_FOES[1]
]

// ============ 天道熔炉(闲置资源熔作道源) ============

export interface FurnaceRate { resource: 'ore' | 'page' | 'herb' | 'dust'; name: string; per: number }

export const FURNACE_RATES: FurnaceRate[] = [
  { resource: 'ore', name: '玄铁', per: 25 },
  { resource: 'page', name: '功法残页', per: 15 },
  { resource: 'herb', name: '灵草', per: 60 },
  { resource: 'dust', name: '器灵尘', per: 80 }
]

export const FURNACE_STONE_TIER_AMOUNT = 300
export const FURNACE_STONE_DAO_SOURCE = 5
/** 道源凝道果:100 道源 = 1 颗道果 */
export const DAO_SOURCE_PER_FRUIT = 100
/** 入真仙才可踏天 */
export const CELESTIAL_UNLOCK_MAJOR = 9
