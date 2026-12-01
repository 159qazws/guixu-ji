import type { StatMods } from '@/types'

// 师承:不是职业。师尊给一条**方向性理念**(一条轻词条 + 一条叙事),
// 与现有构筑混合,不封任何路子。师尊会评价实际行为(纯叙事,无惩罚)。

export type MentorId =
  | 'swordsman' | 'alchemist' | 'beastmaster' | 'arrayweaver'
  | 'soulsmith' | 'delver' | 'copyist' | 'steadfast'

export interface MentorPathStep {
  /** 达到该契合门槛(0~1)后开启的一句 */
  at: number
  text: string
}

export interface MentorDef {
  id: MentorId
  name: string
  title: string
  desc: string
  master: string
  /** 师尊立身的道(一句总纲) */
  doctrine: string
  /** 门中规矩:拜入之后,师尊要你做什么、忌讳什么 */
  precepts: string[]
  /** 随契合度解锁的评语(从低到高,取最高一条已达成者) */
  path: MentorPathStep[]
  /** 师的来历(一两句,给「人」的分量) */
  lore: string
  /** 期待的行为(用计数器名表述) */
  expects: { counter: string; label: string }[]
  /** 相左的行为 */
  against: { counter: string; label: string }[]
  mods: StatMods
  /** 词条的可读说法 */
  modDesc: string
  aligned: string
  unaligned: string
}

export const MENTORS: MentorDef[] = [
  {
    id: 'swordsman', name: '剑修', title: '一剑破万法', desc: '锋芒更利,暴击更易', master: '青松剑叟',
    doctrine: '兵刃是心的延长。心不定,则剑不快;心若定,一剑可当千法。',
    precepts: [
      '临阵不退:多打,剑才有手感(历练获胜累积)',
      '少服丹:倚药力则剑意驳杂(服丹会拖低契合)',
      '剑不轻出,出则必中(暴击与伤害并进)'
    ],
    path: [
      { at: 0, text: '「你来了。先看,别急着手。」' },
      { at: 0.2, text: '「手上有点样子了,但眼神还散。」' },
      { at: 0.45, text: '「剑心渐明。你开始不必想下一招。」' },
      { at: 0.7, text: '「你已不必问剑在哪里。」' }
    ],
    lore: '青松崖上的剑叟,一生只练一式。他说招式越多,出的剑越慢。',
    expects: [{ counter: 'battleWins', label: '临阵' }],
    against: [{ counter: 'pillsUsed', label: '服丹' }],
    mods: { critRate: 0.03, damageBonus: 0.02 },
    modDesc: '暴击率 +3% · 伤害 +2%',
    aligned: '师尊抚剑而笑:「剑心渐明,锋芒初露。」',
    unaligned: '师尊摇头:「剑意未纯。你心中有剑,手里却无剑。」'
  },
  {
    id: 'alchemist', name: '丹修', title: '草木通神', desc: '气运渐厚,炼丹更顺手', master: '药庐散人',
    doctrine: '万物皆可入药,只看你识不识它的脾气。炉火骗不了人。',
    precepts: [
      '常开炉:丹药炼得越多,越懂药材脾性(炼丹累积)',
      '戒争强:丹者济人济己,力斗是下乘(击杀首领拖低契合)',
      '气运随身:顺天时者,机缘自厚(幸运与掉落并进)'
    ],
    path: [
      { at: 0, text: '「炉子还没热,你就来问我药方?」' },
      { at: 0.2, text: '「火候差些,但闻得出你在用心。」' },
      { at: 0.45, text: '「你懂药的脾气了。这一步最难。」' },
      { at: 0.7, text: '「此后你抓药,不必称量。」' }
    ],
    lore: '药庐散人在山下结庐三十年,治过的人比斗过的人多。',
    expects: [{ counter: 'pillsCrafted', label: '炼丹' }],
    against: [{ counter: 'battleWins', label: '好斗' }],
    mods: { luck: 0.03, dropRate: 0.02 },
    modDesc: '气运 +3% · 掉落 +2%',
    aligned: '散人闻着炉香点头:「你懂药的脾气了。」',
    unaligned: '散人叹道:「你的炉子,凉了许久。」'
  },
  {
    id: 'beastmaster', name: '御兽', title: '与灵同行', desc: '历练更顺,灵兽更亲', master: '月影谷主',
    doctrine: '兽不认强,只认久。走得比它慢一点,它才肯跟。',
    precepts: [
      '常出行:灵兽认的是常走同一条路的人(历练场次累积)',
      '忌硬撼:遇强敌先退一步,兽才敢跟上(单挑首领拖低契合)',
      '同行者众:灵兽随行时,历练之路更顺(历练速度提升)'
    ],
    path: [
      { at: 0, text: '「你身边还没有一头兽。先别急着找。」' },
      { at: 0.2, text: '「它们看到你时不再炸毛了。」' },
      { at: 0.45, text: '「谷里的兽认得你的脚步。」' },
      { at: 0.7, text: '「你走慢了,它们就跟上了。」' }
    ],
    lore: '月影谷主从不带兵器,只带一袋干粮。谷里的兽都肯从她手里吃东西。',
    expects: [{ counter: 'explores', label: '历练' }],
    against: [{ counter: 'bossKills', label: '硬撼' }],
    mods: { explorationSpeed: 0.06 },
    modDesc: '历练速度 +6%',
    aligned: '谷主望着你身边的灵兽:「它认你了。」',
    unaligned: '谷主摇头:「你走得太急,它跟不上。」'
  },
  {
    id: 'arrayweaver', name: '阵修', title: '以阵困天', desc: '守御更固,渡劫更稳', master: '玄枢上人',
    doctrine: '阵是把自己变小,把天地变大。懂了这个,才守得住。',
    precepts: [
      '勤破境:阵随境界长,不进阶则阵不展(突破累积)',
      '戒贪物:心里装满物件,就看不见线了(拾取装备拖低契合)',
      '守中有余:守御与渡劫并进,不宜偏废'
    ],
    path: [
      { at: 0, text: '「你看这满地的线么?看不见也无妨,先站着。」' },
      { at: 0.2, text: '「有几条线,你已经不必我指了。」' },
      { at: 0.45, text: '「你已经看得见那些线了。」' },
      { at: 0.7, text: '「现在,试着把天也圈进来。」' }
    ],
    lore: '玄枢上人在山中布了一座阵,三百年没人走得进去,也没人走出来过。',
    expects: [{ counter: 'realms_advanced', label: '破境' }],
    against: [{ counter: 'lootPicked', label: '贪物' }],
    mods: { damageReduction: 0.02, tribulationResist: 0.02 },
    modDesc: '减伤 +2% · 渡劫减免 +2%',
    aligned: '上人抚阵图:「你已经看得见那些线了。」',
    unaligned: '上人皱眉:「你只在捡东西,不曾看阵。」'
  },
  {
    id: 'soulsmith', name: '器修', title: '以魂铸器', desc: '器魂更盛,法宝更利', master: '铸魂老人',
    doctrine: '器本无心,魂是人添的。你添进去什么,它就替你做什么。',
    precepts: [
      '常凝魂:手上过了多少器,眼里就有多少意(凝炼器魂累积)',
      '宝物是身外物:心里装着宝贝,就腾不出地方装道(拾物拖低契合)',
      '器随人长:魂凝得越盛,人越不能弱'
    ],
    path: [
      { at: 0, text: '「你手里那些东西,还只是铁。」' },
      { at: 0.2, text: '「有点意思了 —— 它开始听你的。」' },
      { at: 0.45, text: '「你添进去的那点东西,我看见了。」' },
      { at: 0.7, text: '「现在,放手让它自己来。」' }
    ],
    lore: '铸魂老人在炉前坐了两百年,铸过的器都成了别人的名号,他自己什么都没有。',
    expects: [{ counter: 'soulsRefined', label: '凝魂' }],
    against: [{ counter: 'lootPicked', label: '贪物' }],
    mods: { damageBonus: 0.02, armorPen: 0.02 },
    modDesc: '增伤 +2% · 破甲 +2%',
    aligned: '老人看着炉火:「你铸进去的,已经不是力气了。」',
    unaligned: '老人摇头:「你只顾着捡,不曾动手做过一样东西。」'
  },
  {
    id: 'delver', name: '探幽', title: '深入不测', desc: '秘境更顺,险中得利', master: '幽篁散客',
    doctrine: '深的地方总有东西。大多数人死在半步之外 —— 那半步就是全部的区别。',
    precepts: [
      '多入秘境:秘境走得多,才知道自己几斤几两(通关秘境累积)',
      '不必逞强:活着出来才算探过(硬撼首领拖低契合)',
      '险中求利:越深的地方,捡到的东西越不像人做的'
    ],
    path: [
      { at: 0, text: '「第一次进去的人都觉得自己准备够了。」' },
      { at: 0.2, text: '「你活着出来了两次。还不错。」' },
      { at: 0.45, text: '「你开始看路,而不是看宝。」' },
      { at: 0.7, text: '「里面那些东西,如今认得你了。」' }
    ],
    lore: '幽篁散客这辈子只做一件事:进那些别人不敢进的地方,然后原样出来。',
    expects: [{ counter: 'secretClears', label: '下秘境' }],
    against: [{ counter: 'bossKills', label: '硬撼' }],
    mods: { luck: 0.02, explorationSpeed: 0.04 },
    modDesc: '气运 +2% · 历练速度 +4%',
    aligned: '散客点头:「你还知道回头。这点最难。」',
    unaligned: '散客叹气:「你去的是险地,用的是蛮劲。」'
  },
  {
    id: 'copyist', name: '经修', title: '抄尽天下', desc: '抄经更快,参悟更省', master: '守藏吏',
    doctrine: '字抄一遍,是自己的;抄十遍,才算懂了。急不得。',
    precepts: [
      '多抄经:残页过了手,才算落进心里(抄经累积)',
      '戒躁进:一页没抄完就去下一卷,那就都没抄(急进破境拖低契合)',
      '沉得住:字是慢功夫,静得下来才有进境'
    ],
    path: [
      { at: 0, text: '「你的手比你的心快。先慢下来。」' },
      { at: 0.2, text: '「这一笔有点样子了。」' },
      { at: 0.45, text: '「你现在抄的,不再是字。」' },
      { at: 0.7, text: '「剩下的,不用我教了。」' }
    ],
    lore: '守藏吏管着一座藏经阁,四十年没出过门。他说那些经是他抄的第二遍。',
    expects: [{ counter: 'pagesCopied', label: '抄经' }],
    against: [{ counter: 'realms_advanced', label: '躁进' }],
      // 不用 wudaoGain —— 那不是合法的 StatKey(加了也进不了面板)。
      // 改用突破率:与「沉得住、一页抄完再抄下一页」的性子相合。
    mods: { cultivationSpeed: 0.04, breakthroughRate: 0.02 },
    modDesc: '修行速度 +4% · 进阶率 +2%',
    aligned: '守藏吏抚卷:「你的字里有静气了。」',
    unaligned: '守藏吏皱眉:「你只顾着往前赶,落下了多少卷?」'
  },
  {
    id: 'steadfast', name: '砺心', title: '百折不移', desc: '受创更轻,久战不衰', master: '断碑道人',
    doctrine: '赢不难得,难得的是输了还站得起来。道心是这么磨出来的。',
    precepts: [
      '不惧败:败了再来,败得越多磨得越利(败而不退累积)',
      '不轻取巧:机缘是好事,但道要自己走(多次转世拖低契合)',
      '久战见心:打得久不算坏事,撑得住才算'
    ],
    path: [
      { at: 0, text: '「你还没输过。那说明你打得太少。」' },
      { at: 0.2, text: '「输过几次了,还没走 —— 很好。」' },
      { at: 0.45, text: '「你现在挨打不皱眉了。」' },
      { at: 0.7, text: '「接下来,该你去磨别人了。」' }
    ],
    lore: '断碑道人打断了三块碑。他说第一块是别人立的,后两块是自己立的。',
    expects: [{ counter: 'defeats', label: '受挫' }],
    against: [{ counter: 'reincarnations', label: '转世求全' }],
    mods: { hpPct: 0.03, damageReduction: 0.02 },
    modDesc: '气血 +3% · 减伤 +2%',
    aligned: '道人拍你的肩:「你身上有那种挨过打的味道。」',
    unaligned: '道人摆手:「你总想着重来。重来不算走。」'
  }
]

export function mentorDef(id: string): MentorDef | undefined {
  return MENTORS.find((m) => m.id === id)
}

/** 契合度:期望行为占多,则 -1~1;纯叙事用,不进任何数值 */
export function mentorAffinity(def: MentorDef, counters: Record<string, number>): { score: number; aligned: boolean; lines: string[] } {
  let expectSum = 0
  for (const e of def.expects) expectSum += counters[e.counter] ?? 0
  let againstSum = 0
  for (const a of def.against) againstSum += counters[a.counter] ?? 0
  const total = expectSum + againstSum
  if (total === 0) return { score: 0, aligned: false, lines: ['尚未见你出手,无从评价。'] }
  const score = (expectSum - againstSum) / Math.max(1, Math.sqrt(total) * 50)
  const aligned = score > 0.2
  const lines = [
    aligned ? def.aligned : score < -0.2 ? def.unaligned : '师尊未置可否。',
    ...def.expects.map((e) => `${e.label} ${counters[e.counter] ?? 0}`)
  ]
  return { score, aligned, lines }
}

/** 契合度归一到 0~1(契合度本身是 -1~1 的有符号量)。UI 只读这一个口径。 */
export function affinityRatio(score: number): number {
  return Math.max(0, Math.min(1, (score + 1) / 2))
}

/** 当前该说哪一句 —— 取「已达成的最高一档」,没达成任何一档就给第一句 */
export function mentorPathLine(def: MentorDef, score: number): string {
  const r = affinityRatio(score)
  let line = def.path[0]?.text ?? ''
  for (const step of def.path) if (r >= step.at) line = step.text
  return line
}
