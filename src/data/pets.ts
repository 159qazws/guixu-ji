import { gnMulN } from '@/utils/gnum'
import type { PetDef, PetPersonality, StatMods, UnitStats } from '@/types'

// 灵兽:不只是数值加成 —— **性格决定历练时的行为倾向**。
// 玩家选伙伴 = 选路线风格,而非单纯「哪个数值高」。


export const PETS: PetDef[] = [
  { id: 'pet_fox', name: '霜翎小狐', desc: '机警贪嘴:历练更容易撞见机缘。', quality: 1, personality: 'greedy', mods: { luck: 0.05, dropRate: 0.03 }, skills: ['sk_fortune', 'sk_omen'] },
  { id: 'pet_turtle', name: '负碑老鼋', desc: '沉稳:历练更慢,但受伤更轻。', quality: 1, personality: 'steady', mods: { defensePct: 0.06 }, skills: ['sk_ironhide', 'sk_mend'] },
  { id: 'pet_sparrow', name: '烬尾山雀', desc: '性烈:遭遇更密,掉落更丰,但更险。', quality: 2, personality: 'fierce', mods: { attackPct: 0.07 }, skills: ['sk_bite', 'sk_thunder'] },
  { id: 'pet_toad', name: '衔钱三足蛙', desc: '爱财:灵石掉落大增。', quality: 2, personality: 'greedy', mods: { dropRate: 0.1 }, skills: ['sk_fortune', 'sk_vigor'] },
  { id: 'pet_deer', name: '渡隙灵鹿', desc: '谨慎:仙缘随身,天劫之下更得庇护。', quality: 3, personality: 'cautious', mods: { tribulationResist: 0.05 }, skills: ['sk_ward', 'sk_swift'] },
  // —— 世间灵兽:各有所长,也各有性子 ——
  { id: 'pet_serpent', name: '青鳞小蛇', desc: '凉而不冷,贴着手腕盘着。', quality: 1, personality: 'cautious', mods: { accuracy: 0.05 }, skills: ['sk_acuity', 'sk_swift'] },
  { id: 'pet_owlet', name: '夜枭', desc: '白日闭目,夜里替你看得最远。', quality: 1, personality: 'cautious', mods: { accuracy: 0.06, luck: 0.02 }, skills: ['sk_acuity', 'sk_omen'] },
  { id: 'pet_marmot', name: '土拨鼠', desc: '见洞就钻,也带你钻。', quality: 1, personality: 'greedy', mods: { dropRate: 0.05 }, skills: ['sk_fortune', 'sk_swift'] },
  { id: 'pet_crane', name: '白鹤', desc: '仙家信使,来去不留痕。', quality: 2, personality: 'cautious', mods: { speed: 2, dodgeRate: 0.03 }, skills: ['sk_swift', 'sk_ward'] },
  { id: 'pet_wolf', name: '雪原孤狼', desc: '独行成性,却肯跟你走。', quality: 2, personality: 'fierce', mods: { attackPct: 0.08 }, skills: ['sk_bite', 'sk_assault'] },
  { id: 'pet_monkey', name: '御雷猴', desc: '摸得到雷,也摸得清人。', quality: 2, personality: 'fierce', mods: { critRate: 0.04, speed: 1 }, skills: ['sk_assault', 'sk_acuity'] },
  { id: 'pet_boar', name: '铁鬃山猪', desc: '冲起来不认路,也不认人。', quality: 2, personality: 'fierce', mods: { hpPct: 0.08, defensePct: 0.04 }, skills: ['sk_vigor', 'sk_ironhide'] },
  { id: 'pet_qingniao', name: '青鸾幼雏', desc: '仙禽之后,血统尚浅。', quality: 3, personality: 'cautious', mods: { tribulationResist: 0.04, luck: 0.04 }, skills: ['sk_ward', 'sk_omen'] },
  { id: 'pet_zhenling', name: '白泽残魂', desc: '知万物之名,如今只记得一半。', quality: 3, personality: 'cautious', mods: { luck: 0.06, dropRate: 0.05 }, skills: ['sk_omen', 'sk_acuity'] },
  { id: 'pet_yinglong', name: '应龙遗种', desc: '龙气尚存,只是不肯认主。', quality: 3, personality: 'fierce', mods: { attackPct: 0.1, damageBonus: 0.04 }, skills: ['sk_thunder', 'sk_bite'] },
  { id: 'pet_kunpeng', name: '鲲鹏幻影', desc: '看不太清,道它大得很。', quality: 3, personality: 'cautious', mods: { speed: 4, dodgeRate: 0.05 }, skills: ['sk_swift', 'sk_acuity'] },
  { id: 'pet_taotie', name: '混沌饕餮', desc: '什么都吃,吃了也不一定消化。', quality: 3, personality: 'greedy', mods: { dropRate: 0.14, hpPct: 0.05 }, skills: ['sk_fortune', 'sk_vigor'] },
  { id: 'pet_qilin', name: '麒麟瑞兽', desc: '出则天下太平 —— 至少你这一路太平。', quality: 3, personality: 'steady', mods: { luck: 0.1, tribulationResist: 0.05 }, skills: ['sk_ward', 'sk_omen'] },
  { id: 'pet_jiuwei', name: '九尾狐影', desc: '看不真切,但笑起来很好看。', quality: 3, personality: 'greedy', mods: { luck: 0.12, critRate: 0.03 }, skills: ['sk_omen', 'sk_assault'] },
  { id: 'pet_gui', name: '负碑玄龟', desc: '背上驮着一块看不清字的碑。', quality: 3, personality: 'steady', mods: { hpPct: 0.12, damageReduction: 0.05 }, skills: ['sk_ironhide', 'sk_mend'] }
]

// ---------- 神通(灵兽可学/装备的技能) ----------
//
// 每只兽自带两条候选神通,至多装配一条。词条**并入既有灵兽面板出口**
// (player.petMods 与本体 mods 同一处合并),不新开注入路径。
// 单条幅度一律 ≤5%,守住长线成长红线。

export interface PetSkillDef {
  id: string
  name: string
  desc: string
  mods: StatMods
}

export const PET_SKILLS: PetSkillDef[] = [
  { id: 'sk_bite', name: '撕咬', desc: '扑咬之势,出手更狠。', mods: { attackPct: 0.03 } },
  { id: 'sk_ironhide', name: '铁甲', desc: '皮坚似甲,承伤略减。', mods: { defensePct: 0.04 } },
  { id: 'sk_vigor', name: '蓄元', desc: '血气绵长,气血上限略增。', mods: { hpPct: 0.04 } },
  { id: 'sk_swift', name: '疾影', desc: '身形飘忽,更难被触及。', mods: { dodgeRate: 0.03 } },
  { id: 'sk_acuity', name: '灵瞳', desc: '目力过人,出手不失。', mods: { accuracy: 0.04 } },
  { id: 'sk_fortune', name: '衔宝', desc: '嗅觉灵敏,所获更丰。', mods: { dropRate: 0.04 } },
  { id: 'sk_omen', name: '兆机', desc: '先知吉凶,机缘易至。', mods: { luck: 0.04 } },
  { id: 'sk_ward', name: '御劫', desc: '护主渡劫,天威稍减。', mods: { tribulationResist: 0.03 } },
  { id: 'sk_assault', name: '破军', desc: '寻隙而击,暴击更频。', mods: { critRate: 0.04 } },
  { id: 'sk_mend', name: '回春', desc: '吐纳灵息,受创略轻。', mods: { damageReduction: 0.03 } },
  { id: 'sk_thunder', name: '引雷', desc: '爪带雷意,伤敌更重。', mods: { damageBonus: 0.04 } }
]

/** 神通单条幅度上限(与长线成长红线一致:≤5%) */
export const PET_SKILL_MOD_CAP = 0.05

export function petSkillDef(id: string): PetSkillDef | undefined {
  return PET_SKILLS.find((s) => s.id === id)
}

// ---------- 养成成长曲线 ----------
//
// 复用既有「品阶决定折几成」的体系(PET_UNIT_RATIO):
//   · 修炼(level):层内逐层逼近 —— 每层抬 0.5%,封顶 10 成;
//   · 进化(rank):提品阶,折成比例**跳档**(1 品 8 成 → 2 品 8.8 成 → 3 品 9.6 成)。
// 两条都只动那只兽自己的出战折算,不新增第二套数值体系。

export const PET_LEVEL_MAX = 10
/** 进化次数的全局上限(3 品封顶,故任何兽最多升两格) */
export const PET_RANK_MAX = 2
const PET_GROW_STEP = 0.005

// ---------- 重复卡与星阶 ----------
//
// 同 id 再收服不再是「白收一只」:折成灵魄,灵魄 + 灵石升星。
// 星阶只抬**同一把尺**上的折成比例(+1%/星),不进任何别的出口 ——
// 免得「灵兽也开一条新加成路径」把长线数值搅乱。

/** 灵兽星阶上限 */
export const PET_STAR_MAX = 3
/** 每星抬折成比例 1% */
export const PET_STAR_PCT = 0.01

/** 同 id 再获折成的灵魄:2 / 4 / 8(非法品阶按 1 品、超界按 3 品) */
export function petDuplicateEssence(quality: number): number {
  const q = Number.isFinite(quality) ? Math.max(1, Math.min(3, Math.floor(quality))) : 1
  return 2 ** q
}

/**
 * 这只兽还能升几格 —— 品阶封顶 3,所以 3 品已成仙禽的兽**无格可升**。
 * 卡在这里而不是面板:否则给 3 品兽「升格」按钮就是个白吞兽卵的空动作。
 */
export function petRankMaxOf(def: PetDef): number {
  return Math.max(0, 3 - Math.max(1, Math.min(3, Math.floor(def.quality))))
}

/** 养成后的品阶(封顶 3)—— 进化即跳档的依据 */
export function petEffectiveQuality(def: PetDef, rank = 0): number {
  return Math.max(1, Math.min(3, Math.floor(def.quality) + Math.max(0, Math.floor(rank))))
}

/**
 * 养成后的折成比例(以主角为尺,封顶 10 成)。
 * 星阶只在这把尺上再抬 1%/星,封顶仍是 10 成 —— 满养的三品兽不会因为升星越过红线。
 */
export function petGrownRatio(def: PetDef, rank = 0, level = 0, stars = 0): number {
  const base = PET_UNIT_RATIO[petEffectiveQuality(def, rank)] ?? 0.8
  const step = PET_GROW_STEP * Math.max(0, Math.min(PET_LEVEL_MAX, Math.floor(level)))
  const star = Number.isFinite(stars) ? Math.max(0, Math.min(PET_STAR_MAX, Math.floor(stars))) : 0
  return Math.min(1, base + step + star * PET_STAR_PCT)
}

export function petDef(id: string): PetDef | undefined {
  return PETS.find((p) => p.id === id)
}

/** 性格效果:只做「倾向」,不另许修为灵石或机缘 */
export interface PetPersonalityEffects {
  /** 遭遇间隔倍率(越小越密) */
  exploreDurMult: number
  /** 危险倍率 */
  dangerMult: number
  /** 掉落气运 */
  dropLuck: number
  /** 失手时的损伤减免 */
  lossReduction: number
}

export const PET_EFFECTS: Record<PetPersonality, PetPersonalityEffects> = {
  // 傲:出手狠但难带;野:走得急但也易惹事
  proud: { exploreDurMult: 1.0, dangerMult: 1.05, dropLuck: 0.03, lossReduction: 0.05 },
  wild: { exploreDurMult: 0.8, dangerMult: 1.2, dropLuck: 0.08, lossReduction: -0.05 },
  greedy: { exploreDurMult: 1.0, dangerMult: 1.0, dropLuck: 0.06, lossReduction: 0 },
  steady: { exploreDurMult: 1.15, dangerMult: 0.9, dropLuck: 0, lossReduction: 0.15 },
  fierce: { exploreDurMult: 0.85, dangerMult: 1.1, dropLuck: 0.04, lossReduction: 0 },
  cautious: { exploreDurMult: 1.08, dangerMult: 0.85, dropLuck: 0.02, lossReduction: 0.1 }
}

const NEUTRAL: PetPersonalityEffects = { exploreDurMult: 1, dangerMult: 1, dropLuck: 0, lossReduction: 0 }

export function personalityEffects(petId: string | undefined): PetPersonalityEffects {
  if (!petId) return NEUTRAL
  const def = petDef(petId)
  return def ? PET_EFFECTS[def.personality] : NEUTRAL
}

/** 文言描述:只说 EFFECTS 里真有的事 */
export function personalityDesc(p: PetPersonality): string {
  switch (p) {
    case 'greedy': return '贪嘴之性:所过之处,机缘与掉落皆易现。'
    case 'steady': return '沉稳之性:行止稍缓,然遇险则伤轻。'
    case 'fierce': return '性烈之性:遭遇更密,所得亦丰,唯险随之。'
    case 'cautious': return '谨慎之性:行止不疾,遇险则多有转圜。'
    case 'proud': return '傲骨之性:出手更狠,协作稍难。'
    case 'wild': return '野性难驯:遭遇极密,收益也高,但更容易吃亏。'
  }
}

export type { PetPersonality }

// ---------- 灵兽出战:把一只兽折算成我方编队里的一格 ----------
//
// 口径与道侣战神一致:「与主角相当,8~10 成」。
// 为什么以主角为尺而不另给一套绝对值 —— 灵兽是随你上阵的一格,强度必须跟着你的进度走:
// 否则一阶狐在后期是摆设,三阶鲲鹏在前期又能横扫。
// 品阶只决定「折几成」:1 阶 8 成、2 阶 8.8 成、3 阶 9.6 成;性格再微调取向
// (烈兽偏攻、沉稳偏守、谨慎偏速),让同阶的兽也能分出不同手感。

const PET_UNIT_RATIO: Record<number, number> = { 1: 0.8, 2: 0.88, 3: 0.96 }

/** 灵兽折成出战单位的基础比例(品阶越高压主角越近,封顶 10 成) */
export function petUnitRatio(def: PetDef): number {
  return PET_UNIT_RATIO[Math.max(1, Math.min(3, Math.floor(def.quality)))] ?? 0.8
}

/** 性格对出战三维的微调:只改取向,不改「折几成」的量级 */
const PET_UNIT_SKEW: Record<PetPersonality, { atk: number; def: number; hp: number; speed: number }> = {
  fierce: { atk: 1.12, def: 0.94, hp: 0.98, speed: 0 },
  wild: { atk: 1.08, def: 0.92, hp: 1.02, speed: 1 },
  steady: { atk: 0.9, def: 1.12, hp: 1.12, speed: -1 },
  cautious: { atk: 0.96, def: 1.0, hp: 0.98, speed: 2 },
  greedy: { atk: 1.0, def: 1.0, hp: 1.0, speed: 0 },
  proud: { atk: 1.1, def: 0.96, hp: 0.96, speed: 0 }
}

/** 灵兽出战三维 = 主角三维 × 品阶比例 × 性格取向;rank/level/stars 为养成后的档位 */
export function petUnitStats(def: PetDef, hero: UnitStats, rank = 0, level = 0, stars = 0): UnitStats {
  const r = petGrownRatio(def, rank, level, stars)
  const s = PET_UNIT_SKEW[def.personality] ?? { atk: 1, def: 1, hp: 1, speed: 0 }
  return {
    attack: gnMulN(hero.attack, r * s.atk),
    defense: gnMulN(hero.defense, r * s.def),
    maxHp: gnMulN(hero.maxHp, r * s.hp),
    speed: Math.max(1, hero.speed + s.speed)
  }
}
