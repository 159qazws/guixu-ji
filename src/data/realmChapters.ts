// 境界章 —— 升级过程的内容层。
//
// 问题:一到十二境、每境十层,共 120 层;其中 108 层是小关,除了「成功率少 3 个点」
// 之外长得一模一样。数据里每境只有一句 desc、一句破境气象 —— 走完两境就没了新鲜感,
// 升级退化成「数字变大」。
//
// 这一层补的是「每境到底在讲什么、这一段该干什么」:
//   · 章题   —— 这一境的道途主题(给代入感)
//   · 三段   —— 入境(1-3 层) / 精进(4-7 层) / 圆满(8-10 层),各一句小记 + 一句该做的事
//   · 主课   —— 这一境真正要摸熟的那套系统。**全部取自既有真实门槛**
//                (data/buildings 的 unlockMajor、data/dongtian 的 reqMajor、
//                 data/companions 的 minMajor),不新造解锁、不改任何数值。
//
// 纪律:
//   1) 本表只有文案与索引,不参与结算;数值一律仍由 core/breakthrough 与 core/formulas 出。
//   2) 主课门槛必须能在既有数据里查到同源行 —— realmChapter.spec 逐条比对,查不到即红。
//   3) 不写「属性说明」,只写「这一段该做什么、会看见什么」。像前辈顺口提一句,不是说明书。

export type ChapterBandKey = 'enter' | 'deepen' | 'perfect'

export interface ChapterBand {
  key: ChapterBandKey
  /** 段名(两字,作抬头) */
  name: string
  /** 本段起始小层(sub,含) */
  from: number
  /** 本段结束小层(sub,含) */
  to: number
  /** 本段一句小记 —— 只写感觉,不写数值 */
  motto: string
  /** 本段该做什么 —— 一句话,指向一个具体去处 */
  focus: string
}

/** 本境主课:这一境把玩家推进哪套系统(门槛取自既有数据,见文件头纪律 2) */
export interface ChapterLesson {
  /** 系统名(与游戏内页签名一致,便于对上号) */
  name: string
  /** 门槛出自哪张表,spec 用它对账 */
  gate: { table: 'buildings' | 'dongtian' | 'companions'; id: string; major: number }
  /** 一句说明:这套东西解决什么问题 */
  detail: string
}

export interface RealmChapter {
  /** 与 REALMS 的 id 序号一一对应 */
  major: number
  /** 章名(两字,不与境界名重复) */
  title: string
  /** 章题:这一境在讲什么 */
  theme: string
  lesson: ChapterLesson
  bands: [ChapterBand, ChapterBand, ChapterBand]
}

/** 三段的小层边界 —— 与 SUB_PER_MAJOR=10 绑定,realmChapter.spec 会对账 */
export const BAND_SPANS: ReadonlyArray<{ key: ChapterBandKey; name: string; from: number; to: number }> = [
  { key: 'enter', name: '入境', from: 0, to: 2 },
  { key: 'deepen', name: '精进', from: 3, to: 6 },
  { key: 'perfect', name: '圆满', from: 7, to: 9 }
]

function bands(
  enter: [string, string], deepen: [string, string], perfect: [string, string]
): [ChapterBand, ChapterBand, ChapterBand] {
  return [
    { ...BAND_SPANS[0], motto: enter[0], focus: enter[1] },
    { ...BAND_SPANS[1], motto: deepen[0], focus: deepen[1] },
    { ...BAND_SPANS[2], motto: perfect[0], focus: perfect[1] }
  ] as [ChapterBand, ChapterBand, ChapterBand]
}

export const REALM_CHAPTERS: RealmChapter[] = [
  {
    major: 0,
    title: '引气',
    theme: '从凡胎里,挤出第一缕灵气。',
    lesson: {
      name: '洞府',
      gate: { table: 'buildings', id: 'mansion', major: 0 },
      detail: '把家安下来:洞府立住,灵田种下第一茬,往后每一息都算数。'
    },
    bands: bands(
      ['灵气初入体,像冷水过筋,疼得清醒。', '先把洞府与灵田立起来,别急着往前跑。'],
      ['气行一周天,再行一周天;不快,但没停。', '灵田收一茬,丹药备两颗,别空着手叩关。'],
      ['丹田满了,像一口压不住的水缸。', '攒足灵气去试第一关 —— 失手只折修为,不折道心。']
    )
  },
  {
    major: 1,
    title: '立基',
    theme: '把虚浮的气,压成能承重的基。',
    lesson: {
      name: '聚灵阵 · 炼丹炉',
      gate: { table: 'buildings', id: 'array', major: 1 },
      detail: '阵聚灵、炉出丹 —— 修行从这一境起,才算有两条腿走路。'
    },
    bands: bands(
      ['筑基不是往上长,是往下扎。', '先立聚灵阵,再起炼丹炉:一个管进,一个管补。'],
      ['基越厚,后面越敢走快。', '把阵与炉各升一级,再谈破境。'],
      ['基成之日,凡俗已伤不了你。', '备好灵气与丹,再去斩本境那头巅峰妖兽。']
    )
  },
  {
    major: 2,
    title: '凝丹',
    theme: '一身修为收成一粒;轻了,也重了。',
    lesson: {
      name: '藏经阁',
      gate: { table: 'buildings', id: 'library', major: 2 },
      detail: '功法要成体系:主修定一部,辅修只留一部,散着学只是热闹。'
    },
    bands: bands(
      ['气旋成涡,越转越紧。', '开藏经阁,把主修定下来 —— 此后参悟都往这一部上使。'],
      ['丹在腹中,昼夜自转,不必你催。', '把主修参到第五层,顺手补一件合手的法宝。'],
      ['丹光透体,林中飞鸟齐齐落地。', '收束杂学,备足资粮 —— 金丹之后,每一关都有人拦。']
    )
  },
  {
    major: 3,
    title: '出窍',
    theme: '丹田里多了一个「你」,从此不怕一个人走。',
    lesson: {
      name: '同游',
      gate: { table: 'companions', id: 'c_wangqi', major: 3 },
      detail: '山高路远,有人同行;也多一份开销,和一份争执。'
    },
    bands: bands(
      ['婴啼一声,识海起了风。', '找个人同行 —— 路上多个照应,也多个变数。'],
      ['它睡时你醒,它醒时你已走出很远。', '历练带上同游者,顺手把神通安上神台。'],
      ['婴成出窍,可越千里杀敌。', '趁势清一遍历练,把战力推到能斩兽关。']
    )
  },
  {
    major: 4,
    title: '化域',
    theme: '一念之内,山河皆归你管。',
    lesson: {
      name: '洞天 · 青微',
      gate: { table: 'dongtian', id: 'dt_qingwei', major: 4 },
      detail: '第一座洞天开了 —— 修行从此有「域」:域内一日,抵外头数日。'
    },
    bands: bands(
      ['神识铺开三丈,再铺三丈;草木都认得你。', '进青微小洞天看看,那是往后的家底。'],
      ['域中日长,域外一日。', '洞天常驻词条挑一条对路的,别贪多。'],
      ['一念观山河,山河也观你。', '把减伤与护持补上 —— 天劫只认真东西。']
    )
  },
  {
    major: 5,
    title: '窥虚',
    theme: '摸到世界没砌完的那道缝。',
    lesson: {
      name: '洞天 · 碧幽',
      gate: { table: 'dongtian', id: 'dt_biyou', major: 5 },
      detail: '碧幽洞天:灵气的来路,比灵气本身更值钱。'
    },
    bands: bands(
      ['虚空不空,里头有东西在看你。', '换碧幽洞天,先把灵气产出稳住。'],
      ['看得见法则,不等于拿得动。', '功法参到高层,战力才跟得上境界。'],
      ['缝隙合上之前,你得先站稳。', '备足灵气与仙元,别在最后一层空着手。']
    )
  },
  {
    major: 6,
    title: '合契',
    theme: '血肉与道纹相融,人就是法。',
    lesson: {
      name: '洞天 · 落霞',
      gate: { table: 'dongtian', id: 'dt_luoxia', major: 6 },
      detail: '落霞洞天:把「道」变成随身的东西,不再是书上的字。'
    },
    bands: bands(
      ['法与体不再分家,抬手即是。', '迁入落霞洞天,常驻词条按自己的打法重挑。'],
      ['一身都是法,便没有一处是破绽。', '法宝与功法对齐路数,别样样都沾。'],
      ['人间绝巅就在眼前,风也变了向。', '兽关在前 —— 先把它斩了,再谈天劫。']
    )
  },
  {
    major: 7,
    title: '候门',
    theme: '站在人间最后一阶,等门开。',
    lesson: {
      name: '洞天 · 周天',
      gate: { table: 'dongtian', id: 'dt_zhoutian', major: 7 },
      detail: '周天洞天:一圈走完,才知道自己缺的是哪一块。'
    },
    bands: bands(
      ['门就在那儿;推不推得开,是另一回事。', '进周天洞天,把最后的短板补平。'],
      ['该有的都有了,不该有的也舍不得丢。', '清一清杂项,把资粮都压在破境上。'],
      ['只待叩仙门。', '备劫、备兽关、备一颗不后悔的心。']
    )
  },
  {
    major: 8,
    title: '雷池',
    theme: '九重雷下,一步一生死。',
    lesson: {
      name: '洞天 · 沉渊',
      gate: { table: 'dongtian', id: 'dt_chenyuan', major: 8 },
      detail: '沉渊洞天:雷池边上,最缺的从来不是伤害,是「扛得住」。'
    },
    bands: bands(
      ['劫云不是天象,是有人在上头点名。', '在沉渊洞天里练抗性,别拿命去试。'],
      ['每一道雷都在问你:还想不想上去。', '承劫率不到七成,就先别引劫。'],
      ['雷池绕身不散 —— 此身自此半人半天。', '过了这一境,凡尘就从脚下退了。']
    )
  },
  {
    major: 9,
    title: '褪凡',
    theme: '凡尘退去,仙骨初成。',
    lesson: {
      name: '灵泉台',
      gate: { table: 'buildings', id: 'lingquan', major: 9 },
      detail: '灵泉台开了:仙元力从此自己凝,不再等天给。'
    },
    bands: bands(
      ['回头看不见来路,往前也未必有路。', '先立灵泉台 —— 仙元力是仙界的第一口粮。'],
      ['仙界不看修为,看你还剩多少「凡」。', '洞天迁堕仙,仙元常备,别断供。'],
      ['仙体凝成,人间已是传说。', '仙界大关另扣仙元力,备不齐就别引劫。']
    )
  },
  {
    major: 10,
    title: '不坏',
    theme: '金性不朽;时间开始站在你这边。',
    lesson: {
      name: '洞天 · 忘川',
      gate: { table: 'dongtian', id: 'dt_wangchuan', major: 10 },
      detail: '忘川洞天:记得太多,也是一种负重。'
    },
    bands: bands(
      ['这一身不再腐坏,心却还会。', '迁忘川洞天,把长线词条定下来。'],
      ['活得久了,才知道什么该留。', '功法与法宝收口,只留一条路走到黑。'],
      ['大道随身,不必再问值不值。', '备劫如备粮,别在最后一关省。']
    )
  },
  {
    major: 11,
    title: '证一',
    theme: '一证永证,诸界不磨。',
    lesson: {
      name: '洞天 · 太初',
      gate: { table: 'dongtian', id: 'dt_taichu', major: 11 },
      detail: '太初洞天:路的尽头,仍是路。'
    },
    bands: bands(
      ['到了这里,再没有「更高」可借。', '太初洞天开着,进去看看还剩什么。'],
      ['一身所学,终于不必再添。', '把该收的收完 —— 此后只与自己对招。'],
      ['一证永证,诸界不磨。', '此界已无更高处;余下的,是你自己的道。']
    )
  }
]

/** 取某大境界的章;越界钳到两端(spec 守) */
export function realmChapterOf(major: number): RealmChapter {
  const i = Math.min(Math.max(0, major), REALM_CHAPTERS.length - 1)
  return REALM_CHAPTERS[i]
}

/** 全表(审计用:须覆盖 REALMS 全部大境) */
export const CHAPTER_COUNT = REALM_CHAPTERS.length
