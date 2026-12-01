// 文会三雅:灯谜 · 求签 · 对句。
//
// 参考游戏把这三样各作一张独立小游戏表(DengMiData / suanguaData / shiciData)。
// 本作把它们收进一处「文会」:同为**一日一次**的雅事,共用同一套日界与出题口径
// (见 core/loreGames 的日出卷),奖赏也只走既有三把尺 —— 灵石 stoneByTier / 道韵 /
// 文采值,不新造数值曲线,更不给任何属性(文事不转战力,与同游者情谊同一条底线)。
//
//   · 灯谜:打一字。谜面在游戏内可玩味,谜底为常用字,不涉生僻。
//   · 求签:一日一签,纯观运与风味,只给小额道韵/阅历,不给属性(签不掌命)。
//   · 对句:给上句,对下句。取传世名句,出处一并标出,供玩家认得来历。

// —— 通用题式:一句「题面」+ 一个正解 + 三个干扰项(四选一) ——

export interface PaperEntry {
  id: string
  /** 题面(谜面 / 出句) */
  prompt: string
  /** 正解文案(谜底 / 对句) */
  answer: string
  /** 三个干扰项(出卷时与正解一并乱序) */
  distractors: [string, string, string]
}

// ---------- 灯谜(猜谜) ----------

export interface RiddleDef extends PaperEntry {
  /** 谜目(如「打一字」「打一物」),界面标于题面一角 */
  theme: string
}

export const RIDDLES: RiddleDef[] = [
  { id: 'rd_niuba', theme: '打一字', prompt: '一口咬掉牛尾巴', answer: '告', distractors: ['牛', '午', '件'] },
  { id: 'rd_shier', theme: '打一字', prompt: '七十二小时', answer: '晶', distractors: ['昌', '品', '明'] },
  { id: 'rd_yijia', theme: '打一字', prompt: '一加一', answer: '王', distractors: ['二', '十', '三'] },
  { id: 'rd_qianli', theme: '打一字', prompt: '千里相逢', answer: '重', distractors: ['迁', '远', '逢'] },
  { id: 'rd_banqing', theme: '打一字', prompt: '半青半紫', answer: '素', distractors: ['青', '紫', '蓝'] },
  { id: 'rd_ye', theme: '打一字', prompt: '有水能养鱼虾,有土能种庄稼,有人不是你我,有马走遍天下', answer: '也', distractors: ['池', '地', '驰'] },
  { id: 'rd_ri', theme: '打一字', prompt: '画时圆,写时方,冬时短,夏时长', answer: '日', distractors: ['月', '年', '天'] },
  { id: 'rd_chun', theme: '打一字', prompt: '三人同日见', answer: '春', distractors: ['众', '晶', '朋'] },
  { id: 'rd_nei', theme: '打一字', prompt: '一人在内', answer: '肉', distractors: ['内', '囚', '冈'] },
  { id: 'rd_na', theme: '打一字', prompt: '一人一张口,口下长只手', answer: '拿', distractors: ['合', '仓', '拾'] },
  { id: 'rd_tian', theme: '打一字', prompt: '四个山字山靠山,四个川字川套川,四个口字口对口,四个十字颠倒颠', answer: '田', distractors: ['山', '川', '回'] },
  { id: 'rd_yi', theme: '打一字', prompt: '上不在上,下不在下,不可在上,且不在下', answer: '一', distractors: ['二', '十', '上'] },
  { id: 'rd_tu', theme: '打一字', prompt: '日落香残,洗却凡心一点', answer: '秃', distractors: ['秀', '禾', '未'] },
  { id: 'rd_gege', theme: '打一字', prompt: '十个哥哥', answer: '克', distractors: ['兄', '十', '古'] },
  { id: 'rd_qiu', theme: '打一字', prompt: '一边是红,一边是绿,一边喜风,一边喜雨', answer: '秋', distractors: ['夏', '冬', '和'] },
  { id: 'rd_ming', theme: '打一字', prompt: '一阴一阳,一短一长,一昼一夜,一热一凉', answer: '明', distractors: ['阳', '阴', '晃'] },
  { id: 'rd_bashi', theme: '打一字', prompt: '八十八', answer: '米', distractors: ['木', '水', '白'] },
  { id: 'rd_jiu', theme: '打一字', prompt: '九十九', answer: '白', distractors: ['百', '千', '石'] }
]

// ---------- 对句(诗词) ----------

export interface CoupletDef extends PaperEntry {
  /** 出处(诗题/作者),对毕标出 */
  from: string
}

export const COUPLETS: CoupletDef[] = [
  { id: 'cp_huangli', from: '杜甫《绝句》', prompt: '两个黄鹂鸣翠柳', answer: '一行白鹭上青天', distractors: ['两岸猿声啼不住', '千里莺啼绿映红', '几处早莺争暖树'] },
  { id: 'cp_wubian', from: '杜甫《登高》', prompt: '无边落木萧萧下', answer: '不尽长江滚滚来', distractors: ['长使英雄泪满襟', '万里悲秋常作客', '潦倒新停浊酒杯'] },
  { id: 'cp_haibei', from: '王勃《送杜少府之任蜀州》', prompt: '海内存知己', answer: '天涯若比邻', distractors: ['儿女共沾巾', '风烟望五津', '城阙辅三秦'] },
  { id: 'cp_lingjue', from: '杜甫《望岳》', prompt: '会当凌绝顶', answer: '一览众山小', distractors: ['荡胸生层云', '决眦入归鸟', '阴阳割昏晓'] },
  { id: 'cp_yuqiong', from: '王之涣《登鹳雀楼》', prompt: '欲穷千里目', answer: '更上一层楼', distractors: ['黄河入海流', '白日依山尽', '风烟望五津'] },
  { id: 'cp_bairi', from: '王之涣《登鹳雀楼》', prompt: '白日依山尽', answer: '黄河入海流', distractors: ['更上一层楼', '欲穷千里目', '孤帆远影碧空尽'] },
  { id: 'cp_qianshan', from: '柳宗元《江雪》', prompt: '千山鸟飞绝', answer: '万径人踪灭', distractors: ['孤舟蓑笠翁', '独钓寒江雪', '风雪夜归人'] },
  { id: 'cp_mingyue', from: '王维《山居秋暝》', prompt: '明月松间照', answer: '清泉石上流', distractors: ['空山新雨后', '竹喧归浣女', '随意春芳歇'] },
  { id: 'cp_duzai', from: '王维《九月九日忆山东兄弟》', prompt: '独在异乡为异客', answer: '每逢佳节倍思亲', distractors: ['遥知兄弟登高处', '遍插茱萸少一人', '年年岁岁花相似'] },
  { id: 'cp_danyuan', from: '苏轼《水调歌头》', prompt: '但愿人长久', answer: '千里共婵娟', distractors: ['人有悲欢离合', '月有阴晴圆缺', '高处不胜寒'] },
  { id: 'cp_ganshi', from: '杜甫《春望》', prompt: '感时花溅泪', answer: '恨别鸟惊心', distractors: ['国破山河在', '烽火连三月', '家书抵万金'] },
  { id: 'cp_chenzhou', from: '刘禹锡《酬乐天扬州初逢席上见赠》', prompt: '沉舟侧畔千帆过', answer: '病树前头万木春', distractors: ['怀旧空吟闻笛赋', '到乡翻似烂柯人', '暂凭杯酒长精神'] },
  { id: 'cp_fengu', from: '于谦《石灰吟》', prompt: '粉骨碎身浑不怕', answer: '要留清白在人间', distractors: ['千锤万凿出深山', '烈火焚烧若等闲', '只留清气满乾坤'] },
  { id: 'cp_baojian', from: '《警世贤文》', prompt: '宝剑锋从磨砺出', answer: '梅花香自苦寒来', distractors: ['书山有路勤为径', '学海无涯苦作舟', '不经一番寒彻骨'] },
  { id: 'cp_luohong', from: '龚自珍《己亥杂诗》', prompt: '落红不是无情物', answer: '化作春泥更护花', distractors: ['浩荡离愁白日斜', '吟鞭东指即天涯', '我劝天公重抖擞'] },
  { id: 'cp_shanchong', from: '陆游《游山西村》', prompt: '山重水复疑无路', answer: '柳暗花明又一村', distractors: ['莫笑农家腊酒浑', '丰年留客足鸡豚', '箫鼓追随春社近'] },
  { id: 'cp_shengdang', from: '李清照《夏日绝句》', prompt: '生当作人杰', answer: '死亦为鬼雄', distractors: ['至今思项羽', '不肯过江东', '赢得生前身后名'] },
  { id: 'cp_shushan', from: '《增广贤文》', prompt: '书山有路勤为径', answer: '学海无涯苦作舟', distractors: ['宝剑锋从磨砺出', '梅花香自苦寒来', '业精于勤荒于嬉'] }
]

// ---------- 求签(算卦) ----------

export type FortuneLevel = '上上' | '上' | '中' | '下' | '下下'

export interface FortuneDef {
  id: string
  /** 签题(如「云开见日」) */
  title: string
  level: FortuneLevel
  /** 签诗(两行七言) */
  verse: [string, string]
  /** 解签一语 */
  explain: string
}

export const FORTUNES: FortuneDef[] = [
  { id: 'ft_yunkai', title: '云开见日', level: '上上', verse: ['拨云见日天光现', '枯木逢春再发枝'], explain: '久困将解,宜进不宜守。' },
  { id: 'ft_shunshui', title: '顺水行舟', level: '上', verse: ['孤帆远影碧空尽', '万里轻舟一日还'], explain: '时来自有顺风,顺势即得。' },
  { id: 'ft_shouzhu', title: '守株待兔', level: '中', verse: ['静坐观棋局未终', '莫因一子论输赢'], explain: '时机未至,静守为上。' },
  { id: 'ft_nishui', title: '逆水行舟', level: '下', verse: ['逆水行舟力倍艰', '一篙松劲退千寻'], explain: '此时宜稳,勿冒进。' },
  { id: 'ft_baojian', title: '宝剑出匣', level: '上上', verse: ['十年磨得青锋在', '一朝出匣鬼神惊'], explain: '积功已成,锋芒可试。' },
  { id: 'ft_fengqi', title: '风起云涌', level: '中', verse: ['风起于青萍之末', '浪成于微澜之间'], explain: '小事可察大势,宜谨慎。' },
  { id: 'ft_liaoyue', title: '水中捞月', level: '下下', verse: ['镜花水月终是幻', '一场欢喜一场空'], explain: '所图虚妄,宜止步回头。' },
  { id: 'ft_guiren', title: '贵人相助', level: '上', verse: ['踏破铁鞋无觅处', '得来全不费工夫'], explain: '有贵人暗助,小求必应。' },
  { id: 'ft_jingshui', title: '静水深流', level: '中', verse: ['大音希声听不见', '大象无形看未清'], explain: '不显山露水,才见其厚。' },
  { id: 'ft_luzhuan', title: '路转峰回', level: '上', verse: ['山重水复疑无路', '柳暗花明又一村'], explain: '绝处有转机,再走一程。' },
  { id: 'ft_tangbi', title: '螳臂当车', level: '下', verse: ['蚍蜉撼树谈何易', '螳臂当车力已穷'], explain: '力有不及,宜避其锋。' },
  { id: 'ft_feilong', title: '飞龙在天', level: '上上', verse: ['潜龙勿用藏利器', '飞龙在天见大人'], explain: '大展之时已至,放手去搏。' },
  { id: 'ft_bingdi', title: '花开并蒂', level: '中', verse: ['一花独放不成春', '百花齐放春满园'], explain: '诸事并行,勿孤注一掷。' },
  { id: 'ft_wuli', title: '雾里看花', level: '下', verse: ['雾里看花花不明', '水中望月月不清'], explain: '真假难辨,宜按兵不动。' },
  { id: 'ft_yifan', title: '一帆风顺', level: '上', verse: ['长风破浪会有时', '直挂云帆济沧海'], explain: '扬帆即发,畅行无阻。' },
  { id: 'ft_zhongdou', title: '种豆得瓜', level: '中', verse: ['有意栽花花不发', '无心插柳柳成荫'], explain: '所求未必如愿,别有所获。' }
]

export function riddleDef(id: string): RiddleDef | undefined {
  return RIDDLES.find((r) => r.id === id)
}

export function coupletDef(id: string): CoupletDef | undefined {
  return COUPLETS.find((c) => c.id === id)
}

export function fortuneDef(id: string): FortuneDef | undefined {
  return FORTUNES.find((f) => f.id === id)
}
