// 指引:一处把「各系统怎么开、东西怎么来、先做什么」讲清的地方。
//
// 与 hints(情境轻提示)分工:轻提示只在第一次撞见时递一句话;本表是**常驻可查**的
// 全量清单 —— 玩家想找「XX 怎么得」时有个准处,不必翻遍每个页签。
//
// 四类内容:
//   1. GUIDE_SECTIONS —— 获取教程(各系统在哪 / 怎么开 / 能得到什么)
//   2. GUIDE_TIPS     —— 攻略要点(不点破但省事的心得)
//   3. GUIDE_ITEMS    —— 物品获取(每样东西从哪来;带一键前往入口)
//   4. GUIDE_LEGENDS  —— 图例与说明(色阶 / 符号 / 术语 / 玩法口径)
// 图例原先是散在各页的成段小字,把页面压得冗长。现归拢到一处常驻可查,
// 原处只留一行入口(components/GuideLink.vue),点开即落本栏并高亮对应条。
//
// 纪律:纯数据,不 import 任何 store。条件与产出一律对着真实实现写(file:line 见注释),
// 不写「尚未解锁」这种等于没说的空话 —— 每条 to 都要给出可照着做的动作。

import { artifactSkillName } from '@/data/artifactSkills'
import { COMBO_WHERE_NAMES, COMBOS, comboSkillNames } from '@/data/combos'

export interface GuideSystem {
  /** 系统名 */
  name: string
  /** 在哪儿找(一级 tab · 二级页) */
  where: string
  /** 怎么开(门槛 / 解锁条件) */
  unlock: string
  /** 能得到什么 / 主要来路 */
  gain: string
}

export interface GuideSection {
  id: string
  title: string
  systems: GuideSystem[]
}

export interface GuideTip {
  id: string
  title: string
  text: string
}

export interface GuideLegend {
  /** 稳定 id:原址入口用它定位到具体一条 */
  id: string
  /** 归属页(一级 tab · 二级页),同页的排在一组 */
  page: string
  /** 图例标题,如「品阶色阶」 */
  title: string
  /** 正文:纯文本,一到几句 */
  text: string
}

/** 可跳转的一级路由名(与 src/router 的 name 一致) */
export type GuideRouteName = 'home' | 'companion' | 'adventure' | 'sect' | 'market' | 'dongfu' | 'inventory'

export interface GuideItem {
  id: string
  /** 分组:货币 / 丹药 / 灵材 · 材料 / 器物 / 功法 / 凭证 · 稀缺 */
  group: string
  /** 物品名 */
  name: string
  /** 来路:一到几句,写清在哪个界面做什么 */
  from: string
  /**
   * 一键前往:一级路由名 + 该页二级页签 key(与 TabHub 的 ?tab= 深链同一套约定)。
   * 缺省则不显「前往」按钮 —— 例如纯被动产出、或落点就是当前页。
   * 注:行囊(inventory)不做 ?tab= 同步,故只给 name(落在默认的「装备」页)。
   */
  to?: { name: GuideRouteName; tab?: string }
}

/**
 * 获取教程:按一级 tab 分组的系统清单。
 * 门槛全部对齐真实常量:坊市 MARKET_UNLOCK_MAJOR=1、藏经阁 unlockMajor=2、
 * 天机 TIANJI_MIN_MAJOR=2、终局/器魂 CELESTIAL_UNLOCK_MAJOR=9(真仙)、转世 MANUAL_REBIRTH_MIN_MAJOR=2。
 */
export const GUIDE_SECTIONS: GuideSection[] = [
  {
    id: 'xiu',
    title: '修行',
    systems: [
      {
        name: '修炼 · 突破',
        where: '主页 · 修炼',
        unlock: '开局即有',
        gain: '修为满即可突破;十层一小境、满则抬大境界。溢出修为会攒着带入下一境,不白费。'
      },
      {
        name: '功法',
        where: '主页 · 人物 · 功法',
        unlock: '开局随灵根自带一部;藏经阁 3 级开第三辅修位',
        gain: '主修一部 + 辅修数部。除门派兑换外,残卷散落于历练掉落、际遇偶得、远征试炼、渡劫雷劫、秘境幻境,以及人物页「领悟」——每一部的来路都在功法卡上写明。'
      },
      {
        name: '称号',
        where: '主页 · 人物 · 称号',
        unlock: '达成条件自动解锁',
        gain: '常驻加成。可同时解锁多个,但只佩戴其一;转世后凭资历重算。'
      },
      {
        name: '图鉴',
        where: '主页 · 图鉴',
        unlock: '开局即有',
        gain: '成就 / 结局 / 敌人 / 法宝 / 奇缘 / 回响 / 灵材谱 / 技艺 —— 见过即收录,见到多少收多少。'
      },
      {
        name: '日常 · 榜单',
        where: '主页 · 日常 / 榜单',
        unlock: '开局即有',
        gain: '日常领每日酬劳;榜单看镇塔、战力、境界的排名。'
      }
    ]
  },
  {
    id: 'dongfu',
    title: '洞府',
    systems: [
      {
        name: '洞府建筑',
        where: '洞府 · 建筑',
        unlock: '洞府、灵田开局即有;聚灵阵/炼丹炉需筑基(1 境);藏经阁需金丹(2 境)',
        gain: '升级耗灵石,产出修行 / 灵气 / 道韵 / 灵材。建筑两两联动还有副产:炉与田同立出丹材,阵与阁同立出道韵。'
      },
      {
        name: '灵脉',
        where: '洞府 · 灵脉',
        unlock: '开局即有(建议筑基后再投)',
        gain: '灵根生得杂也不怕,条条灵脉都投得进 —— 慢换的是广。投点换常驻加成,两脉各点满还会通上一口气。'
      },
      {
        name: '灵田',
        where: '洞府 · 灵田',
        unlock: '开局即有',
        gain: '每时产灵草、矿石,并出具体灵材(品阶随等级每 2 级抬一品)。细水长流,离线也照产。'
      },
      {
        name: '炼丹',
        where: '洞府 · 炼丹炉 / 丹房',
        unlock: '炼丹炉需筑基(1 境)',
        gain: '炼突破丹与五行丹。丹方要材料,材料来自灵田与战斗掉落。'
      },
      {
        name: '门人',
        where: '洞府 · 门人',
        unlock: '洞府开设后',
        gain: '招募门人并派驻(采药 / 采矿等),离线照产 —— 家底自己会慢慢生钱。'
      }
    ]
  },
  {
    id: 'battle',
    title: '战斗',
    systems: [
      {
        name: '诸域 · 走格子',
        where: '战斗 · 诸域',
        unlock: '开局即有',
        gain: '逐格向前,每踩一格打一场;途中遇际遇与宝箱,走到末尾应战关主。破一阶关主,即开该阶四张挂机地。'
      },
      {
        name: '挂机地',
        where: '战斗 · 挂机地',
        unlock: '开局即有;每阶四图随该阶关主破关一并开放',
        gain: '选一张图作离线挂机地:按本图已推层数逐场结算,越深每场收益越高(满层 ×3),归来自动结算;挂机时也抽本地际遇。'
      },
      {
        name: '秘境',
        where: '战斗 · 秘境',
        unlock: '碧幽洞天筑基(1 境)起,逐级解锁(落霞 3 / 周天 6 / 沉渊 8 / 堕仙 10 / 忘川·太初 11)',
        gain: '逐层闯关,层间小幅回血;通关得保底装备,并在幻境中悟得功法。'
      },
      {
        name: '世界记忆',
        where: '战斗 · 世界记忆',
        unlock: '首次镇压地盘或结下宿敌后',
        gain: '看自己镇压了哪片地、宿敌是谁、各域战绩如何 —— 镇压有持续产率,宿敌会再来寻仇。'
      },
      {
        name: '塔',
        where: '战斗 · 塔',
        unlock: '开局即有',
        gain: '五塔:天下第一楼 / 灵石楼 / 宝石楼 / 藏经阁阅历楼 / 试剑涯。逐层登塔,层数是永久进度;试剑涯需用文采值换门票。'
      },
      {
        name: 'BOSS',
        where: '战斗 · BOSS',
        unlock: '六类各有门槛:天机榜需金丹(2 境),世界 BOSS 每日 12:00/21:00 刷新,野外 BOSS 周一/周五刷新,门派禁地须已入派',
        gain: '个人 / 世界 / 野外 / 门派禁地 / 天机榜 / 禁法六类。打赢有重赏:装备、洗髓丹、名声、侠义、混元天晶、法宝附件等。'
      },
      {
        name: '命题 · 逆旅',
        where: '战斗 · 命题 / 逆旅',
        unlock: '立题后;试炼随境界开',
        gain: '命题按题行事,破题得「见识」(抬高资质下限、转世时可换额外天赋候选);逆旅试炼七阵全破,镇荒之经自现 —— 得功法与道源。'
      }
    ]
  },
  {
    id: 'market',
    title: '坊市',
    systems: [
      {
        name: '坊市货架',
        where: '坊市',
        unlock: '筑基之后(1 境)开市',
        gain: '一时辰换一批货,卖完不补。灵石的大出口:灵材丹药随行市涨落,装备成色看运气,标「紧俏」的是溢价货。'
      },
      {
        name: '坊市五子',
        where: '坊市(二级页签)',
        unlock: '与坊市同开',
        gain: '算卦 / 聚宝阁 / 客栈 / 鉴宝楼 / 典当铺 / 神秘商店 / 福猪 —— 出货、鉴宝、典当、储蓄各有其用。'
      },
      {
        name: '天机阁',
        where: '坊市 · 天机阁',
        unlock: '金丹之后(2 境)',
        gain: '天机榜每关攒下的名声(天机值)在此换技能书,每日限 1 部 —— 换一部、读一页,招式便归你,可装上技能位出战。'
      }
    ]
  },
  {
    id: 'sect',
    title: '门派',
    systems: [
      {
        name: '门派',
        where: '门派',
        unlock: '开局可拜入,一次定终身(改投需先脱离)',
        gain: '攒贡献换藏经阁功法与资源;占资源点、接门派任务、扬名声。贡献决定门中位次。'
      },
      {
        name: '门派禁地 · 门派任务',
        where: '门派 · 禁地 · 任务(入门后)',
        unlock: '已入派;叛门后 3 天内禁地闭门',
        gain: '闯禁地得威望 / 门贡 / 太一石 / 法宝附件;门派任务周二·周六刷新,接取后按计数领威望与名声。'
      }
    ]
  },
  {
    id: 'companion',
    title: '伙伴',
    systems: [
      {
        name: '道侣 · 师承 · 灵兽',
        where: '伙伴',
        unlock: '随境界遇人(各有人物门槛,0~9 境不等)',
        gain: '同行有加成,路上多个照应;只是每时要花些灵石养着这份同行。道侣激活另需该道侣本档的人物卡(下品 30 / 中品 50 / 上品 80 / 极品 120)+ 该道侣灵魂 ×1 —— 卡从客栈(每日限)、历练与首领、坊市货架三处来,品级随你的大境界走。'
      },
      {
        name: '星命',
        where: '伙伴 · 星命',
        unlock: '开局即有',
        gain: '星象 / 紫微 / 八门 —— 看命星、问运势,影响当日的行止。'
      },
      {
        name: '器魂',
        where: '伙伴 · 器魂',
        unlock: '需真仙(9 境)',
        gain: '以法宝炼魂、装配器魂,给战身再加一层。'
      },
      {
        name: '技能位 · 法宝主技能',
        where: '主页 · 人物(技能位) / 伙伴 · 道侣(出战与佩戴)',
        unlock: '技能位开局即有(基础 4 位,化神 4 境开第 5 位);法宝主技能自历练首领处寻获',
        gain: '读技能书所得与寻获法宝所得,是同一批「可上场招式」,共用同一个战斗技能池。主角技能位装自己的招式;道侣上阵(至多 2 位)可各佩一件法宝,其主技能随道侣出手 —— 排得好即可越级(见「越级组合」)。'
      },
      {
        name: '终局',
        where: '战斗 · 终局',
        unlock: '需真仙(9 境)',
        gain: '道途 / 天界 / 试炼 / 纪元 —— 择道、破界、炼心;四界破尽,归墟自现。'
      }
    ]
  },
  {
    id: 'misc',
    title: '行囊 · 转世',
    systems: [
      {
        name: '行囊',
        where: '行囊',
        unlock: '开局即有',
        gain: '道具 / 装备 / 法宝 / 材料 / 丹药分页归置。装备可穿可淬,法宝可养,材料可炼。'
      },
      {
        name: '兵解转世 · 中止历练',
        where: '主页 · 修炼(此生)',
        unlock: '转世需筑基以上(2 境),或身死',
        gain: '转世清空本世,换一副天赋牌面与道果;见识抬高资质下限,也可在转世时换取额外天赋候选(一签 12 点),资历带得来世。中止历练则立刻收队结算。'
      }
    ]
  },
  {
    // §3.6:两条越级组合的排布真值在 data/combos.ts,这里只把它翻成人话 ——
    // 组合不加额外数值,全靠那几门法宝主技能在解算里真实生效。
    id: 'combo',
    title: '越级组合',
    systems: COMBOS.map((c) => ({
      name: c.name,
      where: c.slots.map((s) => `${COMBO_WHERE_NAMES[s.where]}:${artifactSkillName(s.skillId)}`).join(' · '),
      unlock: `须先寻获 ${comboSkillNames(c).join(' / ')};道侣需已激活`,
      gain: c.effect
    }))
  }
]

/**
 * 攻略要点:几条不点破但省事的心得。
 * 只写「动作 + 缘由」,不写空泛口号。
 */
export const GUIDE_TIPS: GuideTip[] = [
  {
    id: 'tip_roots',
    title: '灵根杂也不算废',
    text: '杂灵根修行慢,但洞府里条条灵脉都投得进 —— 慢换的是广。别为一条单根重开。'
  },
  {
    id: 'tip_breakthrough',
    title: '修为满了就突破',
    text: '突破溢出的修为会攒下来、带入下一境,不会白修。失手也别急,灵气攒满、带颗丹再来 —— 关在原地,不会跑。'
  },
  {
    id: 'tip_injury',
    title: '道伤要早疗',
    text: '受伤压着修为。修炼页上有「以灵气疗伤」,积余的灵气就是干这个用的。'
  },
  {
    id: 'tip_dongfu_first',
    title: '先立家底',
    text: '灵石攒出余钱,先回洞府立灵田、丹炉 —— 家底自己会生钱,离线也在产。'
  },
  {
    id: 'tip_offline',
    title: '离线也在修行',
    text: '离线收益照常结算,封顶时长由洞府等级决定(8~72 小时)。出远门前先升一级洞府,并在「战斗 · 挂机地」挑一张已推得深的图 —— 层深加成直接乘在每场收益上,回来收得更满。'
  },
  {
    id: 'tip_market',
    title: '坊市货随辰走',
    text: '货一时辰换一批,卖完不补。看中的趁早买,错过这村等一时辰。'
  },
  {
    id: 'tip_stone_sink',
    title: '灵石要花出去',
    text: '灵石越攒越多是常事 —— 洞府、灵脉、门派、坊市都是消耗口。留太多在手里,反倒不如换成常驻加成。'
  },
  {
    id: 'tip_gongfa',
    title: '功法不止一条来路',
    text: '同一部功法往往有几条来路:打的、捡的、别人给的、试炼传的。人物页的功法卡上写明每一部怎么得。'
  },
  {
    id: 'tip_combo',
    title: '越级靠控制链,不靠面板',
    text: '战力差一截也能打赢:把控制类法宝主技能排成链 —— 道侣先手控住,主角收尾补伤。两门控制接得上,高阶首领也会被一路按着打。'
  },
  {
    id: 'tip_rebirth',
    title: '转世前先推满',
    text: '成就、称号、奇缘能推就推 —— 资历与图鉴带得来世,结局也会收进图鉴。'
  }
]

/**
 * 物品获取:玩家问「这玩意哪来的」时的准处。
 * 每条对着真实产出出口写 —— 详见 core/loot.ts(afterWin)、core/market.ts、
 * core/soulService.ts、core/gongfaGain.ts、stores/dongfu.ts 等。
 * `to` 给出可一键前往的界面,点「前往」直接跳过去;找不到落点的条目就不给按钮。
 *
 * 注意:只收**实现里真有发放者**的东西。仍未收录的:
 *  · 真元 —— 战斗快照值(snap.yuan),不是可积累的账本货币;
 *  · 仙练石 / 进化丹 —— 原作名,本作已分别落到混元天晶 / 洗髓丹(见 i_hunyuan / i_xisui)。
 */
export const GUIDE_ITEMS: GuideItem[] = [
  // ---------- 货币 ----------
  {
    id: 'i_lingshi', group: '货币', name: '灵石',
    from: '打怪历练(主产出)· 离线结算 · 秘境每层 · 五塔与镇虚塔 · 每日签到 · 日常任务 · 福猪 · 节日赐福 · 天机值/聚宝阁兑换 · 典当铺卖阅历 · 首领首通赏金 · 分解装备 · 成就 · 际遇',
    to: { name: 'adventure', tab: 'region' }
  },
  {
    id: 'i_xianyuan', group: '货币', name: '仙元力',
    from: '洞府 · 灵泉台(入真仙 9 境后立得起来)按时凝聚,离线照算;仙界内的大关突破按 30 点一枚耗用,飞升那一步不设此关',
    to: { name: 'dongfu', tab: 'building' }
  },
  {
    id: 'i_jinbi', group: '货币', name: '金币',
    from: '天下第一楼(五塔)登层 · 离线打怪结算',
    to: { name: 'adventure', tab: 'tower' }
  },
  {
    id: 'i_xiayi', group: '货币', name: '侠义',
    from: '世界 BOSS · 野外 BOSS · 客栈「帮道侣」',
    to: { name: 'adventure', tab: 'boss' }
  },
  {
    id: 'i_mingsheng', group: '货币', name: '名声',
    from: '世界 BOSS · 天机榜每关 · 门派任务',
    to: { name: 'adventure', tab: 'boss' }
  },
  {
    id: 'i_yueli', group: '货币', name: '阅历',
    from: '十八日常 · 客栈「抽碎片」· 阅历楼(五塔)',
    to: { name: 'home', tab: 'daily' }
  },
  {
    id: 'i_xiuwei', group: '货币', name: '修为',
    from: '打坐挂机 · 打怪历练 · 服丹 · 离线结算',
    to: { name: 'home', tab: 'cultivate' }
  },
  {
    id: 'i_zuanshi', group: '货币', name: '钻石',
    from: '境界突破(小关 +1 / 渡劫成功 +5)· 每达成一个成就 +1 —— 聚宝阁以它换灵石袋',
    to: { name: 'home', tab: 'cultivate' }
  },
  {
    id: 'i_wencai', group: '货币', name: '文采值',
    from: '新科试炼答题(每中一题 +20)· 聚宝阁以它换试剑涯门票与绝音曲',
    to: { name: 'home', tab: 'daily' }
  },
  {
    id: 'i_ronglian', group: '货币', name: '熔炼值',
    from: '分解器物按品质累计(蓝装 2 ~ 道器 150),超容自动回收同样计入',
    to: { name: 'inventory' }
  },

  // ---------- 丹药 ----------
  {
    id: 'i_pill', group: '丹药', name: '丹药(各类)',
    from: '洞府·丹房按配方炼制(耗药草 + 灵石,高阶另需灵材)· 炼丹炉五行炼丹 · 历练掉落 · 坊市货架 · 神秘商店 · 际遇 · 离线结算',
    to: { name: 'dongfu', tab: 'alchemy' }
  },

  // ---------- 灵材 · 材料 ----------
  {
    id: 'i_material', group: '灵材 · 材料', name: '灵材(三十余种)',
    from: '灵田每时产出(品阶随灵田等级每 2 级抬一品)· 历练按区域阶掉落 · 坊市货架 · 门派贡献兑换',
    to: { name: 'dongfu', tab: 'field' }
  },
  {
    id: 'i_herb', group: '灵材 · 材料', name: '药草',
    from: '灵田种植收获 · 历练顺手拾得 · 每日签到',
    to: { name: 'dongfu', tab: 'field' }
  },
  {
    id: 'i_seed', group: '灵材 · 材料', name: '种子',
    from: '洞府·灵田以灵石购买',
    to: { name: 'dongfu', tab: 'field' }
  },
  {
    id: 'i_soil', group: '灵材 · 材料', name: '灵土',
    from: '洞府·灵田「奇遇兑换」以灵石换取',
    to: { name: 'dongfu', tab: 'field' }
  },
  {
    id: 'i_xisui', group: '灵材 · 材料', name: '洗髓丹',
    from: '首领身上小概率带出(约两成)—— 道体洗髓的耗材',
    to: { name: 'home', tab: 'character' }
  },
  {
    id: 'i_hunyuan', group: '灵材 · 材料', name: '混元天晶',
    from: '分解「非稀有红装(道器)」所得 —— 签名的唯一来路',
    to: { name: 'inventory' }
  },
  {
    id: 'i_dust', group: '灵材 · 材料', name: '器灵尘',
    from: '分解装备返还 —— 强化器物的耗材',
    to: { name: 'inventory' }
  },

  // ---------- 器物 ----------
  {
    id: 'i_equip', group: '器物', name: '装备',
    from: '历练普通怪/首领掉落 · 秘境通关保底 · 坊市货架 · 鉴宝楼 · 神秘商店 · 节日兑换 · 五塔守将 · 算卦 · 际遇',
    to: { name: 'adventure', tab: 'region' }
  },
  {
    id: 'i_artifact', group: '器物', name: '法宝',
    from: '历练首领身上夺得(约四成)· 八卦摊算卦(兑卦)抽得',
    to: { name: 'adventure', tab: 'region' }
  },
  {
    id: 'i_artifact_skill', group: '器物', name: '法宝主技能(寻获法宝)',
    from: '历练首领小概率寻获(约百分之六,取该区域阶已可得的法宝主技能)—— 寻获即得,可上主角技能位或戴给道侣出战,不占背包',
    to: { name: 'companion', tab: 'companion' }
  },
  {
    id: 'i_gem', group: '器物', name: '宝石',
    from: '历练掉落 · 宝石楼每三层 · 同级三合一 · 拆孔免费返还',
    to: { name: 'adventure', tab: 'tower' }
  },
  {
    id: 'i_page', group: '器物', name: '功法残卷(残页)',
    from: '神秘商店 · 节日兑换 · 坊市离卦抽秘籍 · 离线产出',
    to: { name: 'market', tab: 'mystery' }
  },

  // ---------- 功法 ----------
  {
    id: 'i_gongfa', group: '功法', name: '功法',
    from: '门派贡献兑换 · 历练残卷掉落 · 际遇所得 · 人物页「领悟」· 远征试炼 · 渡劫所得 · 秘境幻境',
    to: { name: 'home', tab: 'character' }
  },

  // ---------- 凭证 · 稀缺 ----------
  {
    id: 'i_card', group: '凭证 · 稀缺', name: '人物卡(下品 / 中品 / 上品 / 极品)',
    from: '客栈「帮道侣 / 抽碎片」(每日至多 9 张)· 历练与首领顺手拾得 · 坊市货架每时辰一格 —— 品级随你当前大境界',
    to: { name: 'market', tab: 'inn' }
  },
  {
    id: 'i_taiyi', group: '凭证 · 稀缺', name: '太一石 · 法宝附件',
    from: '门派禁地逐层掉落',
    to: { name: 'sect', tab: 'duty' }
  },
  {
    id: 'i_daoyun', group: '凭证 · 稀缺', name: '道韵',
    from: '洞府藏经阁与阵阁相生 · 每日签到 · 新科试炼答题 · 秘境每层 · 节日赐福与兑换',
    to: { name: 'dongfu', tab: 'building' }
  },
  {
    id: 'i_daoyuan', group: '凭证 · 稀缺', name: '道源',
    from: '终局远征/试炼/变数/应劫 · 天道熔炉把闲置资源熔作道源',
    to: { name: 'adventure', tab: 'celestial' }
  },
  {
    id: 'i_daoguo', group: '凭证 · 稀缺', name: '道果',
    from: '转世结算自带 · 终局以 100 道源凝一颗',
    to: { name: 'adventure', tab: 'celestial' }
  },
  {
    id: 'i_jianshi', group: '凭证 · 稀缺', name: '见识',
    from: '人生主题破题所得 · 转世结算',
    to: { name: 'adventure', tab: 'theme' }
  },
  {
    id: 'i_soul', group: '凭证 · 稀缺', name: '器魂(形意)',
    from: '伙伴·器魂「凝炼台」:销毁一件有方向的器物 + 20 道源,换一缕形意',
    to: { name: 'companion', tab: 'souls' }
  },
  {
    id: 'i_daoist_soul', group: '凭证 · 稀缺', name: '道侣灵魂',
    from: '门派·贡献兑换每门上架一位(清虚道·嫦娥 / 丹鼎派·西王母 / 剑冢·羲和 / 无忧谷·精卫)—— 集满该道侣 30 张卡后,再以此魂结契',
    to: { name: 'sect', tab: 'sect' }
  },
  {
    id: 'i_contribution', group: '凭证 · 稀缺', name: '门派贡献',
    from: '捐纳灵石 · 占资源点按时收 · 闯禁地',
    to: { name: 'sect', tab: 'sect' }
  },
  {
    id: 'i_weiwang', group: '凭证 · 稀缺', name: '威望',
    from: '闯禁地每层 · 门派任务',
    to: { name: 'sect', tab: 'duty' }
  },
  {
    id: 'i_ticket', group: '凭证 · 稀缺', name: '试剑涯门票',
    from: '神秘商店有售 · 聚宝阁可以文采值兑换',
    to: { name: 'market', tab: 'mystery' }
  },
  {
    id: 'i_pet', group: '凭证 · 稀缺', name: '灵兽',
    from: '历练途中的际遇偶得(撞见即收,不可主动召)',
    to: { name: 'companion', tab: 'pet' }
  }
]

/**
 * 图例与说明:原先散在各页的成段小字,归拢于此。
 * 每条的正文都对着真实实现写,原址只留一行入口(GuideLink),点开即落本栏并高亮。
 */
export const GUIDE_LEGENDS: GuideLegend[] = [
  {
    id: 'quality',
    page: '行囊 · 装备',
    title: '品阶色阶',
    text: '由冷到暖、由低到高。红装(道器)分解得混元天晶,是签名的唯一来路;真稀有(神品)是顶点,不再产天晶。已签名的另有「签 N★」角标 —— 同阶最强单件。'
  },
  {
    id: 'bestgear',
    page: '行囊 · 装备',
    title: '一键装备的口径',
    text: '按器物真实战力(三维 + 暴击 + 词条)择优换上;只换不拆 —— 换下的回到行囊,销毁仍需你自己点。'
  },
  {
    id: 'enhance',
    page: '行囊 · 装备',
    title: '强化',
    text: '只强当前穿着的器物,每件各强化一次。每强一次,器灵尘耗 ×1.35,越强越贵;灵石另按阶计。'
  },
  {
    id: 'salvage',
    page: '行囊 · 装备',
    title: '销毁',
    text: '按你选的口径销毁未装备的器物;两档都恒不动已装备与已上锁的,封印件也不在列。返还走与单件销毁相同的账本口径,强化投入只返还八成。'
  },
  {
    id: 'heirloom',
    page: '行囊 · 装备',
    title: '传世器件',
    text: '封器入道 —— 器件随魂跨世,不占背包、不参与穿戴。取回后方可正常使用或再次封印。'
  },
  {
    id: 'setbonus',
    page: '行囊 · 装备',
    title: '套装之契',
    text: '身上有任意成套件才会冒出这条入口。点开看各套的件数门槛与激活档位 —— 件数越齐,档位越高。'
  },
  {
    id: 'artifact',
    page: '行囊 · 法宝',
    title: '法宝',
    text: '与装备不同:每件有被动(常驻词条)与主动(每几回合自行发动)。带哪三件,看的是主动效果搭不搭你的打法 —— 只从首领身上夺得。'
  },
  {
    id: 'gem',
    page: '行囊 · 道具',
    title: '宝石',
    text: '中品以上器件自带宝石孔(品质越高孔越多),在器件详情里点孔镶嵌;拆卸免费返还。同级三合一,五重为顶。'
  },
  {
    id: 'material',
    page: '行囊 · 材料',
    title: '材料与灵材',
    text: '灵材 / 药草 / 种子 / 灵土在此清点 —— 这里是持有的只读清单,认知见图鉴,用药入炉在洞府。'
  },
  {
    id: 'pill',
    page: '行囊 · 丹药',
    title: '丹药',
    text: '持有的丹药在此清点 —— 这里只读;炼制与服用在洞府 · 丹房。'
  },
  {
    id: 'd_field',
    page: '洞府 · 灵田',
    title: '灵田产出',
    text: '灵田所出直接进背包材料账,是炼丹与炼器的料源。升级可抬品阶(每 2 级一品),高阶材料才能炼高阶丹。'
  },
  {
    id: 'd_disciple',
    page: '洞府 · 门人',
    title: '门人',
    text: '房子有了,还得有人做事。驻守位随洞府等级增加;对口者事半功倍;久驻长熟练,换岗即从头累积。'
  },
  {
    id: 'd_furnace',
    page: '洞府 · 炼丹炉',
    title: '炼丹炉',
    text: '单击开炉,炼一枚所选突破丹(现有配方);按住不放,则启五行炼丹。'
  },
  {
    id: 'd_wuxing',
    page: '洞府 · 炼丹炉',
    title: '五行炼丹',
    text: '无丹方,丹方皆公。药草由五行灵气构成 —— 同一味丹可用不同药草炼出;木生火则火方纯度 = 主 + 辅×0.8,木克土则被克方 = 主×1.5,无关则纯度不变。丹药效果 = 基础值 × 纯度系数,故皆小额,靠叠加。'
  },
  {
    id: 'd_vein',
    page: '洞府 · 灵脉',
    title: '灵脉',
    text: '总容量有限,谁也不能全点满 —— 主脉定方向,换向付转脉费且已投点数不回收。'
  },
  {
    id: 'm_market',
    page: '坊市 · 货架',
    title: '坊市货架',
    text: '灵材丹药随行市涨落,装备成色看运气;标「紧俏」的是溢价货 —— 常掉落的东西,买的是省下的时辰。'
  },
  {
    id: 's_prestige',
    page: '门派 · 禁地任务',
    title: '威望',
    text: '威望是在这一门里的资历 —— 闯禁地所得,累计不消耗。叛门后威望清零,且 3 天内不得再闯禁地。'
  },
  {
    id: 's_fame',
    page: '门派 · 入门',
    title: '名声与准入',
    text: '名声是门派准入门槛:同一数值可同时命中多条路线(≥1000 / <1000 / <10000 / >10000)。入主之后,威望与禁地、任务在「禁地 · 任务」页里。'
  },
  {
    id: 's_donate',
    page: '门派 · 本门',
    title: '捐纳',
    text: '捐纳灵石换贡献,价随境界涨(与掉落同一把尺);五档各记各的 —— 已捐的档今日封盘,别的档仍可捐。也可靠占据资源点按时辰收。'
  },
  {
    id: 's_redeem',
    page: '门派 · 本门',
    title: '贡献兑换',
    text: '每项只能换一次 —— 换了就是你的,转世也留着。'
  },
  {
    id: 's_points',
    page: '门派 · 本门',
    title: '资源点',
    text: '占据本门势力范围内的地界,按时收贡献。须先通关该地 —— 没打下来的地方谈不上占有。'
  },
  {
    id: 'c_marrow',
    page: '人物 · 道体',
    title: '道体洗髓',
    text: '洗髓耗丹一颗,洗出的新髓可替换或保留;保留旧髓亦不还丹。道体只淬战身,转世即散。'
  },
  {
    id: 'c_star',
    page: '人物 · 星命',
    title: '命星',
    text: '命星由灵根与轮回归属而定,不花资源、不能重掷 —— 它是底色,不是可以刷的加成。'
  },
  {
    id: 'b_suppress',
    page: '战斗 · 世界记忆',
    title: '镇压门槛',
    text: '镇压的门槛是「打得又快又稳」—— 阵数够、回合短、承伤低,三者齐了才算镇得住。'
  },
  {
    id: 't_daoname',
    page: '人物 · 称号',
    title: '题名 · 道号',
    text: '题名即立誓 —— 一经题定,不可更改、不可抹去;转世后名分随这一世作废,下一世飞升可再题。飞升之后名分自定:题名给一份常驻加成(攻 · 防 · 气运,名号越长略多),但只能题一次。'
  },
  {
    id: 'g_gongfa',
    page: '人物 · 功法',
    title: '主修与辅修',
    text: '主修补其输出与分支,辅修补其短板 —— 同类加成相加,所以「补什么」比「练多少」更要紧。第三辅修位由洞府藏经阁 3 级开启。'
  },
  {
    id: 'c_slot',
    page: '人物 · 技能位',
    title: '技能位与法宝主技能',
    text: '读技能书所得与寻获法宝所得,是同一批「可上场招式」,共用同一个战斗技能池。技能位决定能带几门(基础 4 位,化神开第 5 位);道侣上阵可各佩一件法宝,其主技能随道侣出手。三处落点排成一串,便是「越级组合」。'
  },
  {
    id: 'x_rebirth',
    page: '主页 · 修炼',
    title: '转世门槛',
    text: '兵解转世需筑基以上(2 境),或身死;寿尽则自行入轮回。'
  },
  {
    id: 'c_card',
    page: '伙伴 · 道侣',
    title: '人物卡(按人物品级分四档)',
    text: '人物分下品 / 中品 / 上品 / 极品四档,卡也跟着分四档 —— 激活一位道侣,吃的是他本档的卡:下品 30、中品 50、上品 80、极品 120,另加该道侣灵魂 ×1。来路有三:客栈「帮道侣 / 抽碎片」(每日至多 9 张,封顶防刷)、历练与首领顺手拾得(看脸)、坊市货架每时辰可买一格。三处产出的档位都随你当前大境界走:境界不到,刷不出高档卡。'
  }
]
