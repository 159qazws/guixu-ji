import { createRandom } from '@/utils/random'
import { type GNum } from '@/utils/gnum'
import { stoneByTier } from '@/core/formulas'

// 新科试炼:每日五问,考的是对**本世界世界观与机制**的体认,不背玩家无法得知的精确常数。
//
// 纪律:
//   · 题库四选一,原始数据 options[0] 恒为正解 —— 但出卷时按「UTC 日种子」连题号带选项
//     一起打乱;同日刷新是同一份卷(与今日天道同一确定性哲学),次日重开;
//   · 判定只认**选项 key**(随打乱结果走),不认位置 —— 背「永远选第一个」作不了弊;
//   · 答对每问给灵石(走 stoneByTier 唯一成长尺)+ 少量道韵 + 文采值;五问全对另有厚赏。
//   · 结算只发一次,当日进度落盘,可中途退出续考。

export const QUIZ_PER_DAY = 5

export type QuizTopic =
  | 'linggen'   // 灵根资质
  | 'realm'     // 境界突破
  | 'world'     // 山川地界
  | 'market'    // 坊市经济
  | 'dongfu'    // 洞府百建
  | 'fate'      // 奇缘同游
  | 'artifice'  // 丹药材器
  | 'sect'      // 宗门
  | 'rule'      // 通行规矩

export const QUIZ_TOPIC_LABELS: Record<QuizTopic, string> = {
  linggen: '灵根',
  realm: '境界',
  world: '山川',
  market: '坊市',
  dongfu: '洞府',
  fate: '缘法',
  artifice: '百工',
  sect: '宗门',
  rule: '规矩'
}

export interface QuizQuestion {
  id: string
  topic: QuizTopic
  q: string
  /** 四项原始文案;**options[0] 恒为正解**,出卷时另行打乱 */
  options: [string, string, string, string]
}

export interface QuizOption {
  /** 展示位 key(随每日打乱结果分配),判定只认它 */
  key: string
  text: string
}

export interface QuizPaperItem {
  id: string
  topic: QuizTopic
  q: string
  options: QuizOption[]
  /** 正解选项的 key(与展示位无关) */
  answer: string
}

const OPTION_KEYS = ['A', 'B', 'C', 'D'] as const

// 题库:题面皆可在游戏内见闻(区域志、丹方、坊市、灵脉面板、奇缘链)中得到印证。
export const QUIZ: QuizQuestion[] = [
  // —— 灵根 ——
  {
    id: 'q_root_speed', topic: 'linggen',
    q: '资质相若,五杂灵根与单一灵根打坐修行,谁进境更快?',
    options: [
      '单灵根更快,灵气只走一条道,不相扯皮',
      '五杂更快,五条路齐头并进',
      '一般无二,根数与快慢无关',
      '五杂先慢后快,过了金丹便反超'
    ]
  },
  {
    id: 'q_root_tian', topic: 'linggen',
    q: '世人口中的「天灵根」,指的是怎样一副牌面?',
    options: [
      '独修一根,且这一根资质上佳',
      '五根俱全且根根上品',
      '身怀风雷之类的变异灵根',
      '混沌所钟、万法归一的母源之根'
    ]
  },
  {
    id: 'q_root_mutation', topic: 'linggen',
    q: '下列何者是五行正根之外的变异灵根?',
    options: ['雷', '金', '木', '土']
  },
  {
    id: 'q_root_chaos', topic: 'linggen',
    q: '混沌灵根的独到之处,在于——',
    options: [
      '诸般劫型下都留有一线生机,却无一门登峰造极',
      '专修雷法,逢雷劫反被天雷所噬',
      '五行齐备,修炼速度五倍于常人',
      '与丹炉相亲,只能走炼丹一路'
    ]
  },
  {
    id: 'q_root_wood', topic: 'linggen',
    q: '木行灵根的修士遭遇「灵气逆乱」之劫,凭什么多一分底气?',
    options: [
      '生机绵长,逆乱之中生机不易断绝',
      '剑器锋锐,可一剑斩散劫云',
      '以硬碰硬,重压之下岿然不动',
      '同源引雷,唤天雷为己所用'
    ]
  },

  // —— 境界 ——
  {
    id: 'q_realm_after_jindan', topic: 'realm',
    q: '人间九境,金丹圆满之后,当求何境?',
    options: ['元婴', '化神', '炼虚', '合体']
  },
  {
    id: 'q_realm_subs', topic: 'realm',
    q: '每一大境界之中,分几层小修?',
    options: ['十层:一至九层与圆满', '九层:一至九层', '七层:一至七层', '十二层:应十二地支']
  },
  {
    id: 'q_realm_first_immortal', topic: 'realm',
    q: '渡过人间最后一劫、踏入仙界,首境名为?',
    options: ['真仙', '金仙', '地仙', '太乙']
  },
  {
    id: 'q_realm_three', topic: 'realm',
    q: '仙界三境,由低至高如何排列?',
    options: [
      '真仙、金仙、大罗',
      '金仙、真仙、大罗',
      '真仙、太乙、金仙',
      '地仙、天仙、金仙'
    ]
  },
  {
    id: 'q_realm_fail', topic: 'realm',
    q: '小境圆满去叩大关而未成,后果如何?',
    options: [
      '折损一段修为,养气之后可再叩关',
      '当即身死道消,再无生理',
      '境界跌落一整层',
      '灵气尽失、灵根作废'
    ]
  },

  // —— 山川 ——
  {
    id: 'q_world_first', topic: 'world',
    q: '仙途第一步,初出茅庐的地界是何处?',
    options: ['苍梧林海', '盘蛇古径', '焚天焦土', '沉璧寒潭']
  },
  {
    id: 'q_world_fox', topic: 'world',
    q: '沉璧寒潭一带为首的妖修,据闻是——',
    options: ['九尾天狐', '断角荒狼', '青鳞蛇君', '浮屠罗刹']
  },
  {
    id: 'q_world_gate', topic: 'world',
    q: '人间最后一道关卡,过关者要留下剑或名字。其名为?',
    options: ['问道雄关', '无量法场', '裂天之痕', '倒悬天河']
  },
  {
    id: 'q_world_river', topic: 'world',
    q: '仙凡之隔处倒悬着一条河,人间许过的愿都在河里漂。其地名为?',
    options: ['倒悬天河', '沉璧寒潭', '衔烛之渊', '坠虚古渡']
  },
  {
    id: 'q_world_guixu', topic: 'world',
    q: '「诸界之水皆归之,诸道之名亦归之」说的是何处?',
    options: ['归墟之眼', '沧溟之尾', '天河之源', '北冥之渊']
  },
  {
    id: 'q_world_unlock', topic: 'world',
    q: '欲往新的历练地界,凭什么开路?',
    options: [
      '打通上一区域的首领关',
      '修为一到,地界自现',
      '在坊市买下通关文牒',
      '拜入宗门由师长领路'
    ]
  },

  // —— 坊市 ——
  {
    id: 'q_market_hot_price', topic: 'market',
    q: '坊市里标着「紧俏」的货色,价钱比寻常市价如何?',
    options: [
      '高出一倍有余,价高者得',
      '反而更便宜,店家急于出手',
      '与平价一般无二',
      '不收灵石,只以灵草易物'
    ]
  },
  {
    id: 'q_market_refresh', topic: 'market',
    q: '坊市的货架多久更换一批?',
    options: ['一个时辰', '一日两换', '七日一换', '卖出即补,从不断货']
  },
  {
    id: 'q_market_open', topic: 'market',
    q: '坊市开张迎客,修士须修到何境?',
    options: ['筑基', '炼气初入门即可', '结成金丹方准入内', '渡劫归来']
  },
  {
    id: 'q_market_why', topic: 'market',
    q: '紧俏货贵在何处?',
    options: [
      '买的是不必回低阶区刷取的时辰',
      '买下来当即涨一个境界',
      '它是全坊市唯一能买到的装备',
      '买满十件必得神品法器'
    ]
  },

  // —— 洞府 ——
  {
    id: 'q_dong_field', topic: 'dongfu',
    q: '灵田每升两级,所产灵材便如何?',
    options: ['抬高一品,五品封顶', '多开出一块田', '灵石产出翻一倍', '凭空多一座丹炉']
  },
  {
    id: 'q_dong_main', topic: 'dongfu',
    q: '洞府四脉投点,被定为主脉的那条最多容几点?',
    options: ['七十点', '三十点', '一百点', '五十点']
  },
  {
    id: 'q_dong_mingxin', topic: 'dongfu',
    q: '「明心脉」上的点数,主要成全何事?',
    options: ['叩关突破,心窍开明关更稳', '开炉炼丹,丹成更易', '出门历练,拾荒掉落更多', '灵气上限凭空抬高']
  },
  {
    id: 'q_dong_resonance', topic: 'dongfu',
    q: '两条地脉各自投到几点,彼此之间才通得上「共振」?',
    options: ['二十点', '十点', '三十点', '七十点']
  },
  {
    id: 'q_dong_library', topic: 'dongfu',
    q: '洞府藏经阁日复一日的产出是?',
    options: ['道韵', '灵石', '灵草', '矿石']
  },
  {
    id: 'q_dong_furnace', topic: 'dongfu',
    q: '炼丹炉的「转数」高低,决定什么?',
    options: ['可炼几品丹药', '仓中能存多少灵石', '离线可停多少岁月', '灵兽随行的等级']
  },

  // —— 缘法 ——
  {
    id: 'q_fate_wenxin', topic: 'fate',
    q: '奇缘链「问心之路」里,那位老者逢你便反复问一句什么?',
    options: ['你求的是什么', '你从哪里来', '你师承何人', '你囊中多少灵石']
  },
  {
    id: 'q_fate_bei', topic: 'fate',
    q: '「北去无归」链中,背碑之人执意往何方而行?',
    options: ['北方', '南归故里', '东渡入海', '西出边关']
  },
  {
    id: 'q_fate_lake', topic: 'fate',
    q: '「湖底古剑」夜里的金石剑鸣,发自何处?',
    options: ['沉璧寒潭的水底', '焚天焦土的战剑冢', '藏经阁的房梁之上', '坊市旧铺的柜底']
  },
  {
    id: 'q_fate_yunlang', topic: 'fate',
    q: '同游者云朗走到哪弹到哪,随身之物是?',
    options: ['一张总弹不完整的破琴', '一把声称不沾血的剑', '一头不肯说名字的驴', '半块还带体温的军牌']
  },
  {
    id: 'q_fate_affinity', topic: 'fate',
    q: '同游者的情谊再深,能直接换成战力加成吗?',
    options: [
      '不能:情谊不转属性 —— 随行者只是更肯出手,一击轻重与情谊无关',
      '能,好感满了凭空加三成攻击',
      '能,结为道侣后攻防翻倍',
      '能,随行者出手越勤,伤害越高'
    ]
  },
  {
    id: 'q_fate_upkeep', topic: 'fate',
    q: '随行的同修里,哪一种身份不必每时耗费灵石供养?',
    options: ['道侣', '友人', '前辈', '对手']
  },

  // —— 百工 ——
  {
    id: 'q_craft_moonherb', topic: 'artifice',
    q: '月华草入药,最讲究的一节是?',
    options: [
      '只在月圆夜舒展,采下即须入药',
      '雷雨之夜连根拔起方有效',
      '正午烈日下曝晒干透',
      '埋入灶灰文火煨熟'
    ]
  },
  {
    id: 'q_craft_iron', topic: 'artifice',
    q: '灵材谱里,「凡铁」列在第几品?',
    options: ['一品', '三品', '五品', '不入品']
  },
  {
    id: 'q_craft_page', topic: 'artifice',
    q: '藏经阁抄写的「残页」,攒来做什么?',
    options: ['参悟修行的助力', '锻造神兵的矿石', '喂养灵兽的饲料', '坊市买卖的令牌']
  },
  {
    id: 'q_craft_guixu_stone', topic: 'artifice',
    q: '「归墟石」在灵材谱中是何等来历?',
    options: [
      '五品炼器奇材,诸界沉没后的残渣',
      '一品炼丹常用草药',
      '三品抄经所用的残页',
      '二品妖兽身上剥下的皮革'
    ]
  },

  // —— 宗门 ——
  {
    id: 'q_sect_qingxu', topic: 'sect',
    q: '「道法自然,不争而争」是哪一门的总纲?',
    options: ['清虚道', '丹鼎派', '剑冢', '无忧谷']
  },
  {
    id: 'q_sect_danding', topic: 'sect',
    q: '丹鼎派一门的信条,偏向哪一句?',
    options: [
      '万物可炼,唯火不欺',
      '一刃未折,便不算败',
      '见人所不见,得人所不得',
      '道法自然,不争而争'
    ]
  },

  // —— 规矩 ——
  {
    id: 'q_rule_offline', topic: 'rule',
    q: '离线久归,洞府里这段时日的出产按何规矩结算?',
    options: [
      '与在线同一套出产,按时辰折算',
      '在线减半、离线加倍补偿',
      '离线一无所出,只算签到',
      '另掷一把骰子听天由命'
    ]
  },
  {
    id: 'q_rule_pet', topic: 'rule',
    q: '收服灵兽与令灵兽随行,二者的先后是?',
    options: [
      '先收服,方可令其随行',
      '随行即算收服,无需另办',
      '只需日日喂养,不必收服',
      '交手击败之后,永不能再收服'
    ]
  },
  {
    id: 'q_rule_session', topic: 'rule',
    q: '出外历练一行,满一个时辰便如何?',
    options: ['自动收队结算', '强制突破境界', '当场重铸灵根', '扣尽囊中灵石']
  }
]

// —— 出卷:UTC 日种子确定性抽题 + 选项乱序 ——

const ORDER_SALT = 0x515a

/** 今日抽中哪几题(题号 = QUIZ 数组下标);同日必得同一序列 */
export function dailyQuizOrder(day: number): number[] {
  const rng = createRandom(Math.floor(day) * 7331 + ORDER_SALT)
  const pool = QUIZ.map((_, i) => i)
  const out: number[] = []
  for (let k = 0; k < QUIZ_PER_DAY && pool.length > 0; k++) {
    out.push(pool.splice(Math.floor(rng.next() * pool.length), 1)[0])
  }
  return out
}

/** 单题成卷:题号与展示位共同决定选项乱序,正解 key 随乱序结果走 */
export function quizItem(day: number, questionIndex: number, position: number): QuizPaperItem {
  const raw = QUIZ[questionIndex]
  const rng = createRandom(Math.floor(day) * 101 + questionIndex * 733 + position * 17)
  const idx = [0, 1, 2, 3]
  for (let i = idx.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1))
    ;[idx[i], idx[j]] = [idx[j], idx[i]]
  }
  const options = idx.map((rawIdx, displayPos) => ({ key: OPTION_KEYS[displayPos], text: raw.options[rawIdx] }))
  return {
    id: raw.id,
    topic: raw.topic,
    q: raw.q,
    options,
    answer: OPTION_KEYS[idx.indexOf(0)]
  }
}

/** 某日整份卷子(题号序列 + 逐题乱序) */
export function dailyQuiz(day: number): QuizPaperItem[] {
  return dailyQuizOrder(day).map((qi, pos) => quizItem(day, qi, pos))
}

/** 判定:只认选项 key 与正解 key 是否相同(不认展示位) */
export function isCorrectAnswer(item: QuizPaperItem, key: string): boolean {
  return item.answer === key
}

/** 题号 → 原始题(自检与测试用) */
export function quizQuestion(id: string): QuizQuestion | undefined {
  return QUIZ.find((x) => x.id === id)
}

// —— 奖赏:灵石按阶走唯一尺,道韵是「参悟」的小添头;全对另有厚赏 ——

/** 每答对一问的灵石 n(stoneByTier) */
export const QUIZ_STONE_N_PER_HIT = 2
/** 每答对一问的道韵 */
export const QUIZ_WUDAO_PER_HIT = 1
/** 每答对一问的文采值(§13.1:文采值主要获取 = 新科试炼答题) */
export const QUIZ_WENCAI_PER_HIT = 20
/** 五问全对的额外灵石 n */
export const QUIZ_ALL_STONE_N = 8
/** 五问全对的额外道韵 */
export const QUIZ_ALL_WUDAO = 4

export interface QuizReward {
  stone: GNum
  wudao: number
  wencai: number
  perfect: boolean
}

/**
 * 按当卷答对题数结算(整份卷只在答完末问时由 store 调用一次):
 * 每问 stoneByTier(tier,2) 的石 + 1 点道韵 + 20 文采;五问全对再加重赏。
 */
export function quizReward(correct: number, total: number, tier: number): QuizReward {
  const t = Math.min(12, Math.max(1, Math.floor(tier)))
  const hits = Math.max(0, Math.min(total, Math.floor(correct)))
  const perfect = total > 0 && hits >= total
  const stoneN = hits * QUIZ_STONE_N_PER_HIT + (perfect ? QUIZ_ALL_STONE_N : 0)
  return {
    stone: stoneByTier(t, stoneN),
    wudao: hits * QUIZ_WUDAO_PER_HIT + (perfect ? QUIZ_ALL_WUDAO : 0),
    wencai: hits * QUIZ_WENCAI_PER_HIT,
    perfect
  }
}
