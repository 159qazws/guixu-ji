import { gnMulN } from '@/utils/gnum'
import type { CombatSkill, DaoistType, EventDef, GodSkillDef, StatMods, UnitStats } from '@/types'

// 同游者:路上遇到的人。不是道侣(那套太重),也不是部下(那套太功利)——
// 就是「这一世与你同行了一段」的人。
//
// 三条纪律(承原作 daoluService 的红线,但放松一档):
//   ① 情谊不进效率链 —— 好感度**不转成任何属性**,只改「特殊际遇的触发与选项」;
//   ② 相伴不是必然 —— 有人说走就走,缘分有尽头;
//   ③ 每个人的脾气不同 —— 同一句回答,不同的人反应相反。
//
// 他们给的是**一段故事**,以及在特定际遇里的额外选择。

export type Bond = 'friend' | 'rival' | 'teacher' | 'lover' | 'beast-friend'

export interface CompanionDef {
  id: string
  name: string
  /** 一句自我介绍 */
  intro: string
  /** 来历:让世界厚起来 */
  from: string
  /** 关系类型 */
  bond: Bond
  /** 脾气:同一句话,不同人反应不同 */
  temper: 'warm' | 'cold' | 'rash' | 'cautious' | 'silent'
  /** 相遇的最低大境界 */
  minMajor: number
  /** 相遇时可能在哪类地域 */
  where: string[]
  /** 各自偏爱的话题(供际遇选项判定) */
  likes: string[]
  dislikes: string[]
  /** 有一段往事 */
  past: string
}

export const BOND_NAMES: Record<Bond, string> = {
  friend: '友人',
  rival: '对手',
  teacher: '前辈',
  lover: '道侣',
  'beast-friend': '灵兽之友'
}

export const TEMPER_DESC: Record<string, string> = {
  warm: '热心肠,见谁都像旧识。',
  cold: '话少,但对熟人从不含糊。',
  rash: '先动手再讲理。',
  cautious: '凡事留三分,包括对你。',
  silent: '很少开口,开口就说到点上。'
}

export const COMPANIONS: CompanionDef[] = [
  {
    id: 'c_yunlang', name: '云朗', intro: '一个背着破琴的散修,走到哪儿弹到哪儿。',
    from: '据说家学颇深,只是家没了。', bond: 'friend', temper: 'warm', minMajor: 0,
    where: ['mountain', 'water'], likes: ['琴', '酒', '山水'], dislikes: ['杀伐', '算计'],
    past: '他弹的曲子从不完整 —— 后半段他说忘了。'
  },
  {
    id: 'c_shuying', name: '疏影', intro: '总在夜里赶路的女子,影子比人先到。',
    from: '不说过往,只说「在找一个地方」。', bond: 'friend', temper: 'cautious', minMajor: 2,
    where: ['ghost', 'void'], likes: ['夜', '剑', '独处'], dislikes: ['人多', '追问'],
    past: '她找的地方,地图上不标。'
  },
  {
    id: 'c_wangqi', name: '忘七', intro: '一个把名字忘了的老修士。',
    from: '自称活得太久,连仇都忘干净了。', bond: 'teacher', temper: 'silent', minMajor: 3,
    where: ['mountain', 'karma'], likes: ['静', '经', '棋'], dislikes: ['喧哗', '妄言'],
    past: '他偶尔会漏出一两句极古的口诀 —— 说完自己也愣住。'
  },
  {
    id: 'c_zhaohua', name: '赵华', intro: '同辈里最不服输的一个。',
    from: '与你同一年入门,一路咬着你不放。', bond: 'rival', temper: 'rash', minMajor: 1,
    where: ['battle', 'fortune'], likes: ['比试', '争胜'], dislikes: ['认输', '示弱'],
    past: '他输过你一次,记了很多年。'
  },
  {
    id: 'c_qingyao', name: '青瑶', intro: '守着药圃长大的姑娘,识得百草。',
    from: '师门一场大火之后,独自把药圃重建了起来。', bond: 'friend', temper: 'warm', minMajor: 2,
    where: ['wild', 'mountain'], likes: ['药', '花', '照料'], dislikes: ['糟蹋草木'],
    past: '她的药圃里留着一块烧焦的界石。'
  },
  {
    id: 'c_tieling', name: '铁岭', intro: '把锤子看得比命重的铸器匠。',
    from: '曾为一件器物砸了自己的修为。', bond: 'friend', temper: 'silent', minMajor: 3,
    where: ['battle', 'mountain'], likes: ['铁', '火', '较真'], dislikes: ['将就'],
    past: '那件器物成了没有?没人见过。'
  },
  {
    id: 'c_huli', name: '狐璃', intro: '笑起来很好看,眼睛很好看,别的都看不出来。',
    from: '自称山中修行的,具体哪座山不说。', bond: 'lover', temper: 'warm', minMajor: 4,
    where: ['fortune', 'wild'], likes: ['戏', '花', '甜食'], dislikes: ['无趣', '沉重'],
    past: '她怕火 —— 但从不承认。'
  },
  {
    id: 'c_shuiying', name: '水映', intro: '一沉默就以水为镜自省的人。',
    from: '在人间的湖泊边住了很久。', bond: 'lover', temper: 'cautious', minMajor: 5,
    where: ['water'], likes: ['水', '静', '旧物'], dislikes: ['急', '争'],
    past: '她照水时,水里的人偶尔不是你。'
  },
  {
    id: 'c_yanda', name: '衍大', intro: '说话像敲锣,办事却极细。',
    from: '从前的商队伙夫,如今只带一头驴。', bond: 'friend', temper: 'rash', minMajor: 1,
    where: ['wild', 'battle'], likes: ['吃', '热闹', '交朋友'], dislikes: ['饿肚子'],
    past: '那头驴的名字他不会说,说了会红眼眶。'
  },
  {
    id: 'c_muqin', name: '慕琴', intro: '从仙门出来的人,什么都要问一句「为什么」。',
    from: '她不满意师门的答案,于是走了。', bond: 'rival', temper: 'cold', minMajor: 6,
    where: ['karma', 'void'], likes: ['问道', '辩理'], dislikes: ['恭维', '含糊'],
    past: '她问的问题,师门答不上来,你也未必答得上。'
  },
  {
    id: 'c_xiaohu', name: '小狐', intro: '一只认人不认路的小狐狸。',
    from: '它跟着你,大概是因为你手里有过吃的。', bond: 'beast-friend', temper: 'rash', minMajor: 0,
    where: ['wild'], likes: ['吃', '摸头'], dislikes: ['凶它'],
    past: '它小时候掉进过一个陷阱,现在见了坑就绕着走。'
  },
  {
    id: 'c_laogui', name: '老龟', intro: '很大很慢,但从不迷路。',
    from: '据说在同一个湖边待了五百年。', bond: 'beast-friend', temper: 'silent', minMajor: 3,
    where: ['water', 'mountain'], likes: ['晒太阳', '水'], dislikes: ['急', '吵'],
    past: '它背上驮着一块碑 —— 碑上刻的是谁的名字,它不说。'
  }
]

export function companionDef(id: string): CompanionDef | undefined {
  return COMPANIONS.find((c) => c.id === id)
}

// ---------- 随行:同伴真的跟你上路 ----------

/**
 * 随行的加成来自**「带谁上路」这个选择**,不是来自好感度数值。
 *
 * 这是本系统唯一不能破的一条线:按 affinity 线性给战力 = 「刷好感换战力」,
 * 那套东西就废了(见 stores/companions.ts 的纪律注释与 contentWiring.spec 的硬测试)。
 * 所以:
 *   · talk 刷好感 → 一分战力都不产(那条测试原样守着)
 *   · 随行 → 必须**显式选择**、**占唯一槽位**、非道侣还要**持续耗资源**
 *   · 道侣不耗资源 —— 这是「道侣」这个身份的实质好处,不是数值奖励
 */
export interface FollowBonus {
  /** 面板词条:随行期间常驻 */
  mods: StatMods
  /** 每时维持消耗;道侣为 0 */
  upkeepPerHour: { stone: number }
}

/**
 * 一位同伴随行时给的加成。
 *
 * 按 bond 分化取向:lover 最厚且免维持,teacher 偏修行,rival 偏攻,
 * friend 中庸,beast-friend 偏气血。数值刻意压低 —— 这是「有人同行」的暖意,
 * 不该盖过功法与装备(那才是玩家真正在练的东西)。
 */
export function followBonus(c: CompanionDef): FollowBonus {
  switch (c.bond) {
    case 'lover':
      return { mods: { attackPct: 0.06, defensePct: 0.06, hpPct: 0.06, luck: 0.05 }, upkeepPerHour: { stone: 0 } }
    case 'teacher':
      return { mods: { cultivationSpeed: 0.08, breakthroughRate: 0.015 }, upkeepPerHour: { stone: 2 } }
    case 'rival':
      return { mods: { attackPct: 0.09, critRate: 0.02 }, upkeepPerHour: { stone: 2 } }
    case 'beast-friend':
      return { mods: { hpPct: 0.09, damageReduction: 0.02 }, upkeepPerHour: { stone: 1 } }
    case 'friend':
    default:
      return { mods: { attackPct: 0.03, defensePct: 0.05 }, upkeepPerHour: { stone: 1 } }
  }
}

/** 结为道侣的固定词条(身份加成,一次性,与情谊数值无关) */
export function loverPactMods(): StatMods {
  return { attackPct: 0.05, defensePct: 0.05, hpPct: 0.05, luck: 0.06 }
}

// ---------- 助战:随行者在战斗里搭一把手 ----------

/** 助战概率上限:情谊至满(100)约三成半出手 —— 是「锦上添花」,不是可靠战力 */
export const ASSIST_CHANCE_MAX = 0.35
/** 助战那一击的威力系数(× 我方攻击力)—— **常数**,与情谊无关 */
export const ASSIST_POWER = 0.4
/** 「替你挡一次」卸去的伤害比例 —— **常数**,与情谊无关 */
export const ASSIST_GUARD = 0.5

/**
 * 情谊 → 随行者的助战概率。
 *
 * 这是本系统对「情谊不进效率链」红线(见上)的**唯一且最小的偏离**,口径写死在此:
 *   · 只有**随行者**才谈得上助战 —— 随行仍是显式选择、占唯一槽位、非道侣付灵石,
 *     名册里躺着的人一分不产;
 *   · 情谊只决定「**肯不肯出手**」(0 ~ ASSIST_CHANCE_MAX),**不决定威力** ——
 *     出手那一击的力度是常数(ASSIST_POWER / ASSIST_GUARD),刷满好感换不来更重的一下。
 * 换言之:好感买的是「有人愿意搭把手」这件事本身,不是战斗力数值。
 */
export function assistChanceOf(affinity: number): number {
  const a = Math.max(0, Math.min(100, Number.isFinite(affinity) ? affinity : 0))
  return (a / 100) * ASSIST_CHANCE_MAX
}

/** 能否结为道侣:情谊到「生死与共」,且此人本就是 lover 缘法 */
export function canBondLover(c: CompanionDef, st: CompanionState): { ok: boolean; reason: string } {
  if (c.bond !== 'lover') return { ok: false, reason: `${c.name}与你并非此缘` }
  if (!st.active) return { ok: false, reason: `${c.name}已经走了` }
  if (st.affinity < AFFINITY_STEPS.kin) {
    return { ok: false, reason: `情谊未至 —— 需「生死与共」,现为「${affinityLabel(st.affinity)}」` }
  }
  return { ok: true, reason: '' }
}

/** 情谊:只用于解锁际遇与对话,不进任何数值 */
export interface CompanionState {
  id: string
  metAt: number
  /** 情谊 0~100 */
  affinity: number
  /** 是否仍在同行 */
  active: boolean
  /** 同行期间共历的场次 */
  sharedOutings: number
  /** 上次交谈的时刻(0 = 此生还没跟他说过话) */
  lastTalkAt: number
}

export const AFFINITY_STEPS = { stranger: 0, familiar: 30, trust: 60, kin: 85 } as const

/**
 * 交谈冷却:跟同一个人谈过一次,要等这么久才能再谈。
 *
 * 为什么必须有这道闸:情谊只有交谈与同游两个来源,而讨喜的话题一次给 +12。
 * 没有冷却时,新手村点九下就能把一个人从「初识」顶到「生死与共」——
 * 「读脾气、挑话题」那点博弈被连点抹平,情谊也就成了计件工资。
 *
 * 定的时长:半小时。到「生死与共」(85)约需八次,即四小时上下 ——
 * 一次坐班能处出一个人,但绝不是几秒的事。
 */
export const TALK_COOLDOWN_MS = 30 * 60 * 1000

/** 距下次可谈还剩多少毫秒(0 = 现在就能谈) */
export function talkCooldownLeft(lastTalkAt: number, now: number): number {
  if (!Number.isFinite(lastTalkAt) || lastTalkAt <= 0) return 0
  return Math.max(0, lastTalkAt + TALK_COOLDOWN_MS - now)
}

export function affinityLabel(v: number): string {
  if (v >= AFFINITY_STEPS.kin) return '生死与共'
  if (v >= AFFINITY_STEPS.trust) return '深信不疑'
  if (v >= AFFINITY_STEPS.familiar) return '熟络'
  return '初识'
}

/** 该地界是否可能遇到此人 */
export function mayMeetAt(c: CompanionDef, tags: string[]): boolean {
  return c.where.some((w) => tags.includes(w))
}

/** 那句话是讨喜还是惹恼 —— 由脾气决定,不是固定答案 */
export function talkReaction(c: CompanionDef, topic: string): { delta: number; line: string } {
  if (c.likes.includes(topic)) {
    return { delta: 12, line: temperLine(c.temper, 'like') }
  }
  if (c.dislikes.includes(topic)) {
    return { delta: -10, line: temperLine(c.temper, 'dislike') }
  }
  return { delta: 3, line: temperLine(c.temper, 'neutral') }
}

function temperLine(temper: string, kind: 'like' | 'dislike' | 'neutral'): string {
  const table: Record<string, Record<string, string>> = {
    warm: { like: '「说到我心里去了！」他眼睛一亮。', dislike: '「……这个,我不太想谈。」他笑意淡了些。', neutral: '「哦?有意思。」他点点头。' },
    cold: { like: '「……你倒是懂。」他难得多看了你一眼。', dislike: '「不必再说。」他转身就走。', neutral: '「嗯。」他只应了一声。' },
    rash: { like: '「哈!痛快!」他一拍大腿。', dislike: '「你说什么?!」他手已经按在刀上。', neutral: '「是吗。」他漫不经心。' },
    cautious: { like: '「你也这么看?」她微微放松了肩。', dislike: '「这话,你从哪儿听来的?」她退了半步。', neutral: '「先记下。」她若有所思。' },
    silent: { like: '他看了你很久,然后点了一下头。', dislike: '他闭上眼。这比骂人更让人难受。', neutral: '他没什么反应 —— 但也没走开。' }
  }
  return table[temper]?.[kind] ?? '他没有作声。'
}

export { COMPANIONS as ALL_COMPANIONS }
export type { StatMods }

// ---------- 旧人:同游多了,路上会长出记忆 ----------

/**
 * 旧人记忆事件的同游门槛。
 *
 * 意图:一次相逢长不出记忆 —— 同游满 **3 次**(历练收队三次),那段往事
 * 才会自己开口。放这里而不散在各事件里:门槛是「这套系统」的语义,不是某场的私设。
 * 纪律不变:情谊不转属性,记忆事件只给际遇与叙话(见下方 events 的效果白名单)。
 */
export const MEMORY_MIN_OUTINGS = 3

/**
 * 旧人记忆事件(每人一场,引用各自的 past)。
 * 由 data/events.ts 并入普通池;引擎按 requireCompanion 过滤:
 * 须是**这位人**在随行、且同游满 MEMORY_MIN_OUTINGS 次。
 * 效果只允许 exp/stone/material/buff/nothing —— 绝不给属性 mods(红线)。
 */
export const COMPANION_MEMORY_EVENTS: EventDef[] = [
  {
    id: 'ev_mem_yunlang', title: '琴的后半段',
    text: '云朗又把琴摆出来了。弹到老地方,他停了手:「后半段,其实我没忘。是不敢弹完。」',
    tags: ['general', 'mountain'], minMajor: 0, weight: 45,
    requireCompanion: { id: 'c_yunlang', minOutings: MEMORY_MIN_OUTINGS },
    choices: [
      { label: '「弹吧,我听着。」', outcomes: [
        { weight: 70, text: '后半段很短。弹完他愣了半天,把琴背了回去,步子比来时轻。', effects: [{ type: 'exp', secs: 600 }] },
        { weight: 30, text: '他弹完了。曲子有了尾,人却沉默了一路。', effects: [{ type: 'buff', id: 'insight' }] }
      ] },
      { label: '「留着吧,路还长。」', isDefault: true, outcomes: [
        { weight: 1, text: '他笑了:「对,留着下一段路上弹。」那晚他睡得很沉。', effects: [{ type: 'buff', id: 'blessed' }] }
      ] }
    ]
  },
  {
    id: 'ev_mem_zhaohua', title: '旧年那一战',
    text: '扎营时赵华忽然开口:「那年我输你,是兵器断了。再打一场,不算数。」',
    tags: ['general', 'battle'], minMajor: 1, weight: 45,
    requireCompanion: { id: 'c_zhaohua', minOutings: MEMORY_MIN_OUTINGS },
    choices: [
      { label: '「好,不分胜负就继续走。」', outcomes: [
        { weight: 60, text: '打了一夜,没分出来。他把「记了很多年」那句咽了回去。', effects: [{ type: 'exp', secs: 700 }] },
        { weight: 40, text: '你赢了。他躺在地上笑:「这下真记住了。」', effects: [{ type: 'buff', id: 'injury' }] }
      ] },
      { label: '「记着吧,我也有输你的那笔。」', isDefault: true, outcomes: [
        { weight: 1, text: '他一怔,把拳头松开了:「那就都记着。」火堆旺了一夜。', effects: [{ type: 'buff', id: 'blessed' }] }
      ] }
    ]
  },
  {
    id: 'ev_mem_qingyao', title: '焦黑的界石',
    text: '路过药圃旧地,青瑶蹲在那块烧焦的界石前:「师父说火里什么都留不下。可你看,它还在。」',
    tags: ['general', 'wild'], minMajor: 2, weight: 45,
    requireCompanion: { id: 'c_qingyao', minOutings: MEMORY_MIN_OUTINGS },
    choices: [
      { label: '「那就带它上路。」', outcomes: [
        { weight: 70, text: '她把界石挖了出来。包袱从此沉了一点,人却轻了。', effects: [{ type: 'material', id: 'herb', amount: 12 }] },
        { weight: 30, text: '她没挖。她给它浇了水,说明年还来看它。', effects: [{ type: 'exp', secs: 500 }] }
      ] },
      { label: '「走了,别惊动它。」', isDefault: true, outcomes: [
        { weight: 1, text: '她起身拍拍土:「嗯,它看着地方就行。」', effects: [{ type: 'buff', id: 'blessed' }] }
      ] }
    ]
  },
  {
    id: 'ev_mem_muqin', title: '师门没答上的问题',
    text: '行至归墟之外,慕琴忽然站住:「我当年问师尊,诸界之水往东归,东边再往东,水去哪了?他没答上来。」她望着前方不动的浪:「原来在这。」',
    tags: ['general', 'karma'], minMajor: 9, weight: 45,
    requireCompanion: { id: 'c_muqin', minOutings: MEMORY_MIN_OUTINGS },
    choices: [
      { label: '「现在,你自己答上了。」', outcomes: [
        { weight: 70, text: '她站了很久,笑了一下:「走了几万里路,就为了替师门看这一眼。」', effects: [{ type: 'exp', secs: 1500 }] },
        { weight: 30, text: '她在浪边坐到天黑。问题有了答案,问问题的人却有点舍不得问题。', effects: [{ type: 'buff', id: 'insight' }] }
      ] },
      { label: '「也许这也不是答案,只是尽头。」', isDefault: true, outcomes: [
        { weight: 1, text: '她看你一眼:「尽头也挺好。尽头就不用再问了。」那晚话格外多。', effects: [{ type: 'buff', id: 'blessed' }] }
      ] }
    ]
  }
]

// ============================================================
// §7 道侣:女神 / 战神 二选一 + 神通阶数上限 + 洗练洗髓 + 接引仙界
// ============================================================
//
// 与上方的「同游者」并列,但这是另一套东西:
//   · 同游者 = 路上遇到、陪你一段的人(情谊不转属性,只有叙事与际遇);
//   · 道侣   = 需要**激活**、能**出战或加成主角**的养成对象(策略核心)。
// 二者名字不重叠,数据也不互相引用 —— 免得「同游者的情谊不产属性」这条红线被搅浑。

/** 人物(道侣)品级四档 —— 与人物卡档位一一对应 */
export type DaoistQuality = '下品' | '中品' | '上品' | '极品'
/** 由低到高,界面按此顺序铺开 */
export const DAOIST_QUALITIES: readonly DaoistQuality[] = ['下品', '中品', '上品', '极品']

/**
 * 出战道侣位数(§3.6「道侣1 / 道侣2」)。
 *
 * 注:§3.1 写「出战单位 = 主角 + 1 名道侣」,但 §3.6 的两条越级组合与 §7.8 的常见搭配
 * 都是**两名**道侣并出 —— 两处冲突,以能支撑组合的 §3.6/§7.8 为准,取 2 位。
 */
export const COMPANION_DEPLOY_MAX = 2

/**
 * 阵容预设上限(§秘境阵容编排)。
 *
 * 只给四套:秘境要的是「几套常用的固定配置」(输出队 / 续航队 / 保命队),
 * 不是无限收纳。给多了反而要在长列表里翻找,失去了「切换」的意义。
 */
export const FORMATION_PRESET_MAX = 4

/** 预设自动命名:阵容一 / 阵容二 …(玩家不填名时用它) */
export function formationAutoName(index: number): string {
  const nums = ['一', '二', '三', '四', '五', '六']
  return `阵容${nums[index] ?? String(index + 1)}`
}

export interface DaoistDef {
  id: string
  name: string
  quality: DaoistQuality
  /** 神通:加成类型 + 18 阶上限(§7.4) */
  godSkill: GodSkillDef
  /** 激活材料:本档人物卡 ×card + 该道侣灵魂 ×soul(§7.1) */
  activate: { card: number; soul: number }
  /** 获取渠道(§7.7) */
  source: string
  desc: string
  /** 投其所好的赠礼:每日一份,缘契 +GIFT_BOND_GAIN */
  gift: { material: string; amount: number }
}

/**
 * 人物等阶 → 颜色。用途:列表头像的圆底、品阶徽标,以及人物卡牌面。
 *
 * 与 `src/data/qualities.ts` 的九级器物品质是**两套语义**(那边是装备/丹药的品阶,
 * 这边只有四档),故不复用、另立一张表。取色沿「白 → 蓝 → 紫 → 金红」这条升阶直觉:
 * 低阶素净、高阶刺眼,扫一眼就能排出高低。
 */
export const DAOIST_QUALITY_COLORS: Record<DaoistQuality, string> = {
  下品: '#c9d3e0',
  中品: '#5b96d8',
  上品: '#a68ce8',
  极品: '#e8943c'
}

/** 神通最高阶:18 阶到达 godSkill.capPct(§7.4) */
export const GOD_SKILL_MAX_LEVEL = 18
/** 接引仙界前置的阶数(§7.9:一转 16 阶) */
export const ASCEND_MIN_LEVEL = 16

// ---------- 缘契 / 洗髓 / 升阶 / 星阶:全部写死在一处 ----------
//
// 这一节的常数是**唯一口径**:面板显示、store 落账、审计 spec 都读这里,
// 不许在别处再算一遍「每阶多少、封顶多少」—— 否则「同一件事两个数」的老毛病会重演。

/** 缘契上限:100 即「生死相随」圆满 */
export const DAOIST_BOND_MAX = 100
/** 缘契阶门槛:0 / 30 / 60 / 90 —— 与剧情三段的门槛同源 */
export const DAOIST_BOND_TIERS = [0, 30, 60, 90] as const
/** 阶名(与 DAOIST_BOND_TIERS 一一对应) */
export const DAOIST_BOND_LABELS = ['初识', '相知', '同心', '生死相随'] as const
/** 同心合击的缘契门槛:两位都到「同心」才成招 */
export const DAOIST_DUO_MIN_BOND = 60
/** 每阶缘契给的总加成:2% */
export const DAOIST_BOND_PCT_PER_TIER = 0.02

/** 双修一次给的缘契 */
export const DUAL_BOND_GAIN = 10
/** 双修一次的灵石价(按人物品级) */
export const DUAL_COST_BY_QUALITY: Record<DaoistQuality, number> = {
  下品: 200,
  中品: 500,
  上品: 1200,
  极品: 3000
}
/** 双修折合的打坐时长(秒):按当前打坐效率折算修为 */
export const DUAL_EXP_SECS = 30 * 60

/** 赠礼一次给的缘契 */
export const GIFT_BOND_GAIN = 6

/** 合籍同修一次的灵石价 */
export const LOVER_PACT_COST = 5000
/** 合籍同修折合的打坐时长(秒) */
export const LOVER_PACT_EXP_SECS = 30 * 60

/** 洗髓每点加成:0.25% */
export const MARROW_PCT_PER_POINT = 0.0025
/** 洗髓加成封顶:10% */
export const MARROW_PCT_CAP = 0.1

/** 神通每阶灵石底价(按人物品级):阶数越高越贵 */
export const LEVEL_COST_BASE: Record<DaoistQuality, number> = {
  下品: 100,
  中品: 200,
  上品: 400,
  极品: 600
}

/** 道侣星阶上限 */
export const DAOIST_STAR_MAX = 3
/** 每星加总加成 1% */
export const DAOIST_STAR_PCT = 0.01
/** 化卡为星魂的比值:几张本档卡换 1 星魂 */
export const CARD_TO_STAR_RATIO: Record<DaoistQuality, number> = {
  下品: 8,
  中品: 6,
  上品: 5,
  极品: 4
}
/** 化 1 颗多余灵魂得的星魂 */
export const SOUL_TO_STAR = 2

/** 缘契 → 阶位(0~3);越界与 NaN 一律夹回,不把 NaN 带进面板 */
export function bondTierOf(bond: number): number {
  const b = Number.isFinite(bond) ? Math.max(0, Math.min(DAOIST_BOND_MAX, bond)) : 0
  for (let i = DAOIST_BOND_TIERS.length - 1; i >= 0; i--) {
    if (b >= DAOIST_BOND_TIERS[i]) return i
  }
  return 0
}

/** 缘契 → 阶名 */
export function bondLabelOf(bond: number): string {
  return DAOIST_BOND_LABELS[bondTierOf(bond)]
}

/** 缘契给的总加成:每阶 +2%,封顶 6% */
export function bondPctBonus(bond: number): number {
  const tier = bondTierOf(bond)
  return Math.min(0.06, tier * DAOIST_BOND_PCT_PER_TIER)
}

/** 洗髓值给的总加成:每点 +0.25%,封顶 10% */
export function marrowPctBonus(marrow: number): number {
  const m = Number.isFinite(marrow) ? Math.max(0, marrow) : 0
  return Math.min(MARROW_PCT_CAP, m * MARROW_PCT_PER_POINT)
}

/** 神通升一阶的灵石价;顶阶(18)不再报价(0) */
export function levelUpCostOf(def: DaoistDef, level: number): number {
  const lv = Number.isFinite(level) ? Math.floor(level) : 0
  if (lv < 0 || lv >= GOD_SKILL_MAX_LEVEL) return 0
  return LEVEL_COST_BASE[def.quality] * (lv + 1)
}

/** 升星价目:星魂 = 目标星 + 2,灵石 = 升阶底价 ×6 ×(目标星 + 1);满星后 undefined */
export function daoistStarCostOf(def: DaoistDef, star: number): { starSouls: number; stones: number } | undefined {
  const s = Number.isFinite(star) ? Math.floor(star) : 0
  if (s < 0 || s >= DAOIST_STAR_MAX) return undefined
  return { starSouls: s + 2, stones: LEVEL_COST_BASE[def.quality] * 6 * (s + 1) }
}

/**
 * 同心合击:两位出战神态道侣缘契皆达「同心」时,多出来的一记双人合招。
 *
 * 只认「两位 + 都出战 + 都过 60」这三关 —— 合击不是数值奖励,是**搭配的回报**;
 * 战力仍按两人各自的 warriorPower 算,这一招只是把「一起上」这件事画出来。
 */
export const DAOIST_DUO_SKILL: CombatSkill = {
  name: '同心合击',
  mult: 1.6,
  rate: 0.18
}

/** 从出战道侣里认一对同心:不满足三关返回 null(顺序即传入顺序) */
export function daoistDuoOf(list: DaoistState[]): CombatSkill | null {
  const warriors = list.filter((s) => !!s && s.active && s.mode === 'warrior')
  if (warriors.length < 2) return null
  const pair = warriors.slice(0, 2)
  if (pair.some((s) => !(s.bond >= DAOIST_DUO_MIN_BOND))) return null
  return DAOIST_DUO_SKILL
}

// ---------- 人物卡(原「好人卡」):按人物品级分四档 ----------
//
// 原先只有一种「中品好人卡」,任何道侣都吃同一张 —— 品级差异只体现在神通上限上,
// 材料端是平的。现在卡跟着人物档次走:下/中/上/极四档,越高的道侣要越高的卡、
// 要得越多,让「攒一位红顶道侣」在材料上也成一件有梯度的事。

/** 人物卡名:如「下品人物卡」 */
export function cardNameOf(q: DaoistQuality): string {
  return `${q}人物卡`
}

/** 激活一位道侣所需的本档人物卡数量 —— 品级越高越费(灵魂仍恒为 ×1) */
export const CARD_COST_BY_QUALITY: Record<DaoistQuality, number> = {
  下品: 30,
  中品: 50,
  上品: 80,
  极品: 120
}

/**
 * 大境界 → 该境界产出的卡档。
 *
 * 12 个大境界(人间九 + 仙三)分四段,每 3 境抬一档 —— 与灵田 fieldRankAt
 * 「每两档抬一品」同一路数:产出跟着玩家走,低境界刷不出顶档卡,高境界不必回头刷低档。
 */
export function cardQualityForMajor(major: number): DaoistQuality {
  const i = Math.floor(Math.max(0, major) / 3)
  return DAOIST_QUALITIES[Math.min(DAOIST_QUALITIES.length - 1, i)]
}

/**
 * §7.4 道侣表(1:1 照抄加成类型与 18 阶上限)。
 * 品级按神通上限重定四档:上限 1.5 → 极品,1.2~1.3 → 上品,1.0~1.1 → 中品,0.8 → 下品。
 * 激活卡量一律取 `CARD_COST_BY_QUALITY[quality]`,表里写死数值,便于审计逐一核对。
 */
export const DAOISTS: DaoistDef[] = [
  { id: 'd_jingwei', name: '精卫', quality: '中品', godSkill: { bonus: '内息+身法', capPct: 1.0 },
    activate: { card: CARD_COST_BY_QUALITY.中品, soul: 1 }, source: '客栈',
    desc: '填海的鸟,不知疲倦。暴击/穿透/命中推楼,真元水战力最高。',
    gift: { material: 'guizhi', amount: 3 } },
  { id: 'd_change', name: '嫦娥', quality: '上品', godSkill: { bonus: '内息+罡气', capPct: 1.2 },
    activate: { card: CARD_COST_BY_QUALITY.上品, soul: 1 }, source: '客栈',
    desc: '广寒宫里的清冷影子。极品神通为「内息 + 双真元水战力」。',
    gift: { material: 'hanxincao', amount: 2 } },
  { id: 'd_nuwa', name: '女娲', quality: '极品', godSkill: { bonus: '体魄', capPct: 1.5 },
    activate: { card: CARD_COST_BY_QUALITY.极品, soul: 1 }, source: '蟠桃园',
    desc: '补天的手。18 阶上限最高。前期堆暴击推楼,中后期双命中+穿透。',
    gift: { material: 'renshen', amount: 3 } },
  { id: 'd_daji', name: '妲己', quality: '中品', godSkill: { bonus: '臂力+经脉', capPct: 1.0 },
    activate: { card: CARD_COST_BY_QUALITY.中品, soul: 1 }, source: '客栈',
    desc: '狐尾九条,笑意难测。',
    gift: { material: 'yansheguo', amount: 2 } },
  { id: 'd_xiwangmu', name: '西王母', quality: '上品', godSkill: { bonus: '臂力+经脉', capPct: 1.2 },
    activate: { card: CARD_COST_BY_QUALITY.上品, soul: 1 }, source: '客栈',
    desc: '昆仑之主,掌不死药。',
    gift: { material: 'yuquan', amount: 2 } },
  { id: 'd_xihe', name: '羲和', quality: '上品', godSkill: { bonus: '臂力+内息', capPct: 1.2 },
    activate: { card: CARD_COST_BY_QUALITY.上品, soul: 1 }, source: '蟠桃园',
    desc: '驾日之母。极品神通同女娲:穿透 + 双命中。',
    gift: { material: 'zhuqueyu', amount: 1 } },
  { id: 'd_diaochan', name: '貂蝉', quality: '上品', godSkill: { bonus: '全属性', capPct: 1.3 },
    activate: { card: CARD_COST_BY_QUALITY.上品, soul: 1 }, source: '客栈',
    desc: '闭月。臂力成长低。',
    gift: { material: 'guizhi', amount: 4 } },
  { id: 'd_xishi', name: '西施', quality: '极品', godSkill: { bonus: '全属性', capPct: 1.5 },
    activate: { card: CARD_COST_BY_QUALITY.极品, soul: 1 }, source: '客栈',
    desc: '沉鱼。全属性 18 阶上限最高之一。',
    gift: { material: 'liuyeqing', amount: 3 } },
  { id: 'd_yanggui', name: '杨贵妃', quality: '中品', godSkill: { bonus: '全属性', capPct: 1.1 },
    activate: { card: CARD_COST_BY_QUALITY.中品, soul: 1 }, source: '客栈',
    desc: '羞花。',
    gift: { material: 'yansheguo', amount: 3 } },
  { id: 'd_wangzhaojun', name: '王昭君', quality: '下品', godSkill: { bonus: '全属性', capPct: 0.8 },
    activate: { card: CARD_COST_BY_QUALITY.下品, soul: 1 }, source: '龙宫禁地 5 层首通',
    desc: '落雁。臂力成长很低,一年内不建议培养。',
    gift: { material: 'sanqiucao', amount: 5 } },
  { id: 'd_luoshen', name: '洛神', quality: '上品', godSkill: { bonus: '内息+身法', capPct: 1.2 },
    activate: { card: CARD_COST_BY_QUALITY.上品, soul: 1 }, source: '宗门贡献兑换',
    desc: '洛水之上的一层薄雾。身法快,真元回得快。',
    gift: { material: 'hanxincao', amount: 2 } },
  { id: 'd_yaoji', name: '巫山神女', quality: '上品', godSkill: { bonus: '内息+罡气', capPct: 1.2 },
    activate: { card: CARD_COST_BY_QUALITY.上品, soul: 1 }, source: '宗门贡献兑换',
    desc: '朝云暮雨。护体罡气随阶数涨,久战不亏。',
    gift: { material: 'yunmu', amount: 2 } },
  { id: 'd_xuannv', name: '九天玄女', quality: '极品', godSkill: { bonus: '臂力+经脉', capPct: 1.4 },
    activate: { card: CARD_COST_BY_QUALITY.极品, soul: 1 }, source: '宗门贡献兑换',
    desc: '执半块兵符的人。臂力与暴击齐涨,是纯战神的顶配。',
    gift: { material: 'qinglongshen', amount: 1 } }
]

export function daoistDef(id: string): DaoistDef | undefined {
  return DAOISTS.find((d) => d.id === id)
}

/** 道侣养成状态(落盘一份;新增字段,旧档 sanitize 自愈) */
export interface DaoistState {
  id: string
  /** 是否已激活(激活后才可上阵/加成) */
  active: boolean
  /** 女神(不出战,加主角全属性)/ 战神(出战,自身战力计入) */
  mode: DaoistType
  /** 神通阶数 0..18 */
  level: number
  /** 洗练加成(相对比例,0 起,可被洗练提升/降低) */
  refine: number
  /** 洗髓累计值(转生/归劫全额返还) */
  marrow: number
  /** 星阶 0~3:只加 daoistTotalPct,封顶 DAOIST_STAR_MAX */
  stars: number
  /** 转生次数(一转 = 1;接引前置) */
  rebornCount: number
  /** 是否已接引仙界(二转前置,§7.9) */
  ascended: boolean
  /** 缘契 0~100:双修/赠礼涨,决定剧情门槛与合击资格 */
  bond: number
  /** 已读专属剧情数 0~3 */
  loreSeen: number
  /** 上次双修的北京日号(0 = 本世没双修过) */
  dualDay: number
  /** 上次赠礼的北京日号(0 = 本世没赠过礼) */
  giftDay: number
}

/** 某阶的神通加成比例:线性成长,到 18 阶达 capPct */
export function godSkillPctAt(def: DaoistDef, level: number): number {
  const lv = Math.max(0, Math.min(GOD_SKILL_MAX_LEVEL, Math.floor(level)))
  return (def.godSkill.capPct * lv) / GOD_SKILL_MAX_LEVEL
}

/**
 * 神通总加成 = 神通阶数比例 + 洗练 + 星阶 + 缘契 + 洗髓。
 * 这是道侣**唯一**的加成出口:女神/战神/战力都从这里读,不许另算。
 */
export function daoistTotalPct(def: DaoistDef, st: DaoistState): number {
  const star = Number.isFinite(st.stars) ? Math.max(0, Math.min(DAOIST_STAR_MAX, Math.floor(st.stars))) : 0
  return Math.max(0, godSkillPctAt(def, st.level) + st.refine)
    + star * DAOIST_STAR_PCT
    + bondPctBonus(st.bond)
    + marrowPctBonus(st.marrow)
}

/**
 * 女神形态给主角的**全基础属性**加成(§7.3)。
 *
 * 女神不出战 —— 她把力气全借给主角,所以是 attackPct/defensePct/hpPct 三线齐涨;
 * 神通加成类型再补一格取向词条,让不同道侣的「手感」能分清。
 */
export function goddessMods(def: DaoistDef, st: DaoistState): StatMods {
  const p = daoistTotalPct(def, st)
  if (p <= 0) return {}
  const out: StatMods = { attackPct: p, defensePct: p, hpPct: p }
  switch (def.godSkill.bonus) {
    case '内息+身法': out.qiRegenPct = p * 0.5; out.speed = Math.round(p * 8); break
    case '内息+罡气': out.qiRegenPct = p * 0.5; out.damageReduction = p * 0.1; break
    case '体魄': out.hpPct = p * 1.5; break
    case '臂力+经脉': out.attackPct = p * 1.2; out.critRate = p * 0.08; break
    case '臂力+内息': out.attackPct = p * 1.2; out.qiRegenPct = p * 0.3; break
    case '全属性': default: break
  }
  return out
}

/** 战神出战时的自身战力(计入主角主体,§7.3);按神通总加成 × 品质放大 */
export function warriorPower(def: DaoistDef, st: DaoistState): number {
  const qualityMul: Record<DaoistQuality, number> = { 下品: 0.6, 中品: 1, 上品: 1.6, 极品: 2.2 }
  return Math.round(daoistTotalPct(def, st) * 10000 * qualityMul[def.quality])
}

/**
 * 战神折成我方编队里的一格:以主角为尺,按品阶与神通阶数折 **8~10 成**。
 *
 * 与灵兽同一把尺(见 data/pets 的 petUnitStats):队友强度必须跟着主角走,
 * 不然低阶道侣在后期是摆设、极品道侣在前期又能横扫。
 * 品阶定基线(下品 8 成 → 极品 9 成),神通 18 阶再往上抬 1 成,合起来封在 [0.8, 1.0]。
 */
export function warriorUnitRatio(def: DaoistDef, st: DaoistState): number {
  const base: Record<DaoistQuality, number> = { 下品: 0.8, 中品: 0.83, 上品: 0.86, 极品: 0.9 }
  const lv = Math.max(0, Math.min(GOD_SKILL_MAX_LEVEL, Math.floor(st.level))) / GOD_SKILL_MAX_LEVEL
  return Math.min(1, base[def.quality] + 0.1 * lv)
}

/** 战神出战三维 = 主角三维 × 战力折算比例 */
export function warriorUnitStats(def: DaoistDef, st: DaoistState, hero: UnitStats): UnitStats {
  const r = warriorUnitRatio(def, st)
  return {
    attack: gnMulN(hero.attack, r),
    defense: gnMulN(hero.defense, r),
    maxHp: gnMulN(hero.maxHp, r),
    speed: hero.speed
  }
}

// ---------- §7.6 洗练 / 洗髓 ----------

/** 洗练概率分布(§22):5% 出双倍、10% 降低、其余提升 —— **明示给玩家** */
export const REFINE_ODDS = { double: 0.05, down: 0.1, up: 0.85 } as const
/** 洗练单次幅度 */
export const REFINE_STEP = 0.02

export interface RefineResult {
  next: number
  delta: number
  improved: boolean
  /** 明示概率(本项目不做原作「降低不提示」的陷阱 UI) */
  odds: { double: number; down: number; up: number }
}

/**
 * 洗练一次:概率提升/降低。
 *
 * 与原作的一处**有意偏离**:原作「降低时 UI 不做提示,靠玩家自己判断」;
 * 本项目既定「不做陷阱 UI」,故概率**明示**(odds 随结果一起返回,供界面直读)。
 */
export function refineRoll(current: number, rng: () => number = Math.random): RefineResult {
  const r = rng()
  let delta: number
  let improved: boolean
  if (r < REFINE_ODDS.double) { delta = REFINE_STEP * 2; improved = true }
  else if (r < REFINE_ODDS.double + REFINE_ODDS.down) { delta = -REFINE_STEP; improved = false }
  else { delta = REFINE_STEP; improved = true }
  const next = Math.max(0, current + delta)
  return { next, delta: next - current, improved, odds: { ...REFINE_ODDS } }
}

/** 洗髓:投入洗髓丹累积洗髓值(1 丹 = 1 洗髓值,§7.6) */
export function marrowFromPills(pills: number): number {
  return Math.max(0, Math.floor(pills))
}

/** 接引仙界前置(§7.9):须一转(转生过)+ 神通 16 阶 */
export function canAscendToImmortal(st: DaoistState): { ok: boolean; reason: string } {
  if (!st.active) return { ok: false, reason: '尚未激活' }
  if (st.ascended) return { ok: false, reason: '已接引入仙界' }
  if (st.rebornCount < 1) return { ok: false, reason: '需先转生一次(一转)' }
  if (st.level < ASCEND_MIN_LEVEL) {
    return { ok: false, reason: `神通需达 ${ASCEND_MIN_LEVEL} 阶(现 ${st.level} 阶)` }
  }
  return { ok: true, reason: '' }
}

/** 道侣数据审计:加成类型/上限/激活材料/获取渠道都齐,id 不重复 */
export function auditDaoists(): string[] {
  const errs: string[] = []
  const ids = new Set<string>()
  const byQuality = new Map<DaoistQuality, number>()
  for (const d of DAOISTS) {
    if (ids.has(d.id)) errs.push(`道侣 id 重复:${d.id}`)
    ids.add(d.id)
    if (d.godSkill.capPct <= 0) errs.push(`${d.name} 的神通上限非正`)
    if (d.activate.card <= 0 || d.activate.soul <= 0) errs.push(`${d.name} 的激活材料不全`)
    if (!d.source) errs.push(`${d.name} 没有获取渠道`)
    // 激活卡量必须与品级表一致 —— 免得改了档位却漏改单价
    if (d.activate.card !== CARD_COST_BY_QUALITY[d.quality]) {
      errs.push(`${d.name} 的激活卡量(${d.activate.card})与品级 ${d.quality} 不符`)
    }
    byQuality.set(d.quality, (byQuality.get(d.quality) ?? 0) + 1)
  }
  // 四档都得有人 —— 否则那一档的卡在游戏里没有买家
  for (const q of DAOIST_QUALITIES) {
    if (!byQuality.get(q)) errs.push(`没有 ${q} 道侣,${q}人物卡将无处可用`)
  }
  // §7.4:18 阶上限里女娲/西施最高(150%),王昭君最低(80%)—— 让「配平」留在表里
  const max = Math.max(...DAOISTS.map((d) => d.godSkill.capPct))
  const min = Math.min(...DAOISTS.map((d) => d.godSkill.capPct))
  if (max !== 1.5) errs.push(`道侣神通最高上限应为 150%,现 ${max}`)
  if (min !== 0.8) errs.push(`道侣神通最低上限应为 80%,现 ${min}`)
  return errs
}
