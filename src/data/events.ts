import type { EventDef } from '@/types'
import { chainEventDef } from './chains'
import { COMPANION_MEMORY_EVENTS } from './companions'
import { MAP_LORE_EVENTS } from './mapLoreEvents'
import { REGION_LORE } from './regionLore'
import { COMPANION_ECHO_EVENTS } from './companionLore'
import { FOLK_EVENTS } from './folkEvents'

// 际遇库(原作 81 场的内容规模,本作 55 场):每场都考验一次「贪 or 稳」。
// 效果只允许 EventEffect 白名单里的类型;离线自动结算会剔除
// 成长型收益(gongfa)并跳过 once 事件 —— 见 core/eventEngine。

export const EVENTS: EventDef[] = [
  {
    id: 'ev_spring', title: '灵泉', text: '一汪清泉自石缝中涌出,水面隐有灵光浮动。',
    tags: ['mountain', 'general'], weight: 100,
    choices: [
      { label: '饮下泉水', isDefault: true, outcomes: [
        { weight: 70, text: '泉水甘冽,灵气自百骸生出。', effects: [{ type: 'exp', secs: 120 }] },
        { weight: 30, text: '泉水带寒毒,经脉受创。', effects: [{ type: 'buff', id: 'poison' }] }
      ] },
      { label: '只取泉边灵草', outcomes: [
        { weight: 100, text: '草叶上凝着一点泉精,够你炼一炉丹。', effects: [{ type: 'material', id: 'herb', amount: 6 }] }
      ] }
    ]
  },
  {
    id: 'ev_bones', title: '白骨与剑', text: '一具白骨横于古道,掌中握着一柄仍带余光的残剑。',
    tags: ['battle', 'general'], weight: 80,
    choices: [
      { label: '取走残剑', isDefault: true, outcomes: [
        { weight: 60, text: '剑有执念,但你压住了它。', effects: [{ type: 'equipment', minQualityRank: 2 }] },
        { weight: 40, text: '执念反噬,你负伤夺剑。', effects: [{ type: 'equipment', minQualityRank: 3 }, { type: 'buff', id: 'injury' }] }
      ] },
      { label: '掩土葬之', outcomes: [
        { weight: 100, text: '白骨入土,一夜好眠,道心通明。', effects: [{ type: 'exp', secs: 240 }, { type: 'buff', id: 'focus' }] }
      ] }
    ]
  },
  {
    id: 'ev_merchant', title: '云游商人', text: '铃铛响处,一个商人掀开货摊:「道友,看看这个?」',
    tags: ['town', 'general'], weight: 70,
    choices: [
      { label: '买一瓶丹药', hint: '需灵石 30', cost: { stone: 30 }, outcomes: [
        { weight: 80, text: '商人厚道,丹是好丹。', effects: [{ type: 'pill', id: 'p_peiyuan', amount: 1 }] },
        { weight: 20, text: '成色一般,聊胜于无。', effects: [{ type: 'pill', id: 'p_juqi', amount: 2 }] }
      ] },
      { label: '不买,看看就走', isDefault: true, outcomes: [
        { weight: 50, text: '商人多送你一张符纸。', effects: [{ type: 'stone', tier: 1, amount: 10 }] },
        { weight: 50, text: '萍水相逢,各自东西。', effects: [{ type: 'nothing' }] }
      ] }
    ]
  },
  {
    id: 'ev_hermit', title: '枯坐前辈', text: '崖洞中一位前辈枯坐如石,似在渡一场无人知晓的心劫。',
    tags: ['karma', 'mountain'], minMajor: 2, weight: 60,
    choices: [
      { label: '为其护法七日', outcomes: [
        { weight: 75, text: '前辈渡过心劫,以一缕道韵相赠。', effects: [{ type: 'buff', id: 'insight' }, { type: 'material', id: 'herb', amount: 10 }] },
        { weight: 25, text: '第七夜心魔袭扰,你替前辈挡了一击。', effects: [{ type: 'buff', id: 'injury' }, { type: 'exp', secs: 600 }] }
      ] },
      { label: '不打扰,悄然离开', isDefault: true, outcomes: [
        { weight: 100, text: '你的克制被看在眼里。洞中传出半句口诀。', effects: [{ type: 'exp', secs: 300 }] }
      ] }
    ]
  },
  {
    id: 'ev_foxfire', title: '狐火引路', text: '几点幽蓝狐火在夜里排成一串,向山中深处去。',
    tags: ['ghost', 'fortune'], minMajor: 3, weight: 55,
    choices: [
      { label: '跟着走', outcomes: [
        { weight: 55, text: '狐火尽头是一处小藏:前人祭山留下的灵石。', effects: [{ type: 'stone', tier: 4, amount: 30 }] },
        { weight: 45, text: '追到天明,徒劳无功,但练出了一双夜眼。', effects: [{ type: 'exp', secs: 240 }] }
      ] },
      { label: '灭了狐火', outcomes: [
        { weight: 100, text: '狐火散处,一只受伤的幼狐望着你。', effects: [{ type: 'material', id: 'herb', amount: 8 }] }
      ] }
    ]
  },
  {
    id: 'ev_tempest', title: '雷雨困途', text: '暴雨忽至,前路成泽,你被困在一株古松之下。',
    tags: ['wild', 'general'], weight: 90,
    choices: [
      { label: '于雷雨中吐纳', outcomes: [
        { weight: 60, text: '引一丝雷气入体,经脉为之一振。', effects: [{ type: 'exp', secs: 400 }] },
        { weight: 40, text: '雷气驳杂,反伤经络。', effects: [{ type: 'buff', id: 'injury' }, { type: 'exp', secs: 120 }] }
      ] },
      { label: '避雨到晴', isDefault: true, outcomes: [
        { weight: 100, text: '雨洗山色,你拾了几株药苗。', effects: [{ type: 'material', id: 'herb', amount: 5 }] }
      ] }
    ]
  },
  {
    id: 'ev_ruins', title: '上古遗迹', text: '地动之后,一道石门露出了半扇门缝,门后隐有光。',
    tags: ['void', 'battle'], minMajor: 5, weight: 50,
    choices: [
      { label: '侧身而入', outcomes: [
        { weight: 50, text: '残阵中央,一件古兵认了你掌心的血。', effects: [{ type: 'equipment', minQualityRank: 5 }] },
        { weight: 30, text: '阵纹残存,你重伤而退,怀里多了块矿石。', effects: [{ type: 'buff', id: 'injury' }, { type: 'material', id: 'ore', amount: 15 }] },
        { weight: 20, text: '门后是空的,只有一行刻痕:「归墟」', effects: [{ type: 'exp', secs: 900 }] }
      ] },
      { label: '标记位置,改日再来', isDefault: true, outcomes: [
        { weight: 100, text: '你抄下石门纹路,隐隐悟得一点阵法皮毛。', effects: [{ type: 'exp', secs: 300 }] }
      ] }
    ]
  },
  {
    id: 'ev_nightmare', title: '夜半叩门', text: '三更天,有人叩你的洞府之门。门外无人,叩声却仍在。',
    tags: ['ghost', 'karma'], minMajor: 4, weight: 45,
    choices: [
      { label: '开门', outcomes: [
        { weight: 50, text: '一位故人的残魂托付了你一桩遗愿。', effects: [{ type: 'buff', id: 'blessed' }, { type: 'stone', tier: 5, amount: 20 }] },
        { weight: 50, text: '开门的是你自己心里那道阴影。', effects: [{ type: 'buff', id: 'poison' }, { type: 'exp', secs: 500 }] }
      ] },
      { label: '闭门诵经', isDefault: true, outcomes: [
        { weight: 100, text: '经声彻夜,叩声自止。你的道心凝了一分。', effects: [{ type: 'exp', secs: 600 }] }
      ] }
    ]
  },

  // ── 灵兽获取:遇着、收服、孵化。收服 ≠ 随行,带不带由玩家在道途页决定 ──
  {
    id: 'ev_beast_wounded', title: '伤兽', text: '一头幼兽卧在溪边,前腿带血,见你却不逃。',
    tags: ['wild', 'general'], weight: 60,
    choices: [
      { label: '替它裹伤', outcomes: [
        { weight: 70, text: '它舔了舔你的手,此后便跟着你了。', effects: [{ type: 'pet', id: 'pet_fox' }] },
        { weight: 30, text: '伤好了,它看你一眼,钻回林子 —— 缘分不到。', effects: [{ type: 'exp', secs: 180 }] }
      ] },
      { label: '不惹闲事', isDefault: true, outcomes: [
        { weight: 100, text: '你绕了过去。它没有叫。', effects: [{ type: 'nothing' }] }
      ] }
    ]
  },
  {
    id: 'ev_beast_den', title: '兽窟', text: '岩缝里传出细弱的叫声 —— 是个兽窟,母兽不在。',
    tags: ['wild', 'mountain'], minMajor: 2, weight: 45,
    choices: [
      { label: '探进去', outcomes: [
        { weight: 60, text: '幼崽睁眼看你,把你当作了母兽。', effects: [{ type: 'pet', id: 'pet_wolf' }] },
        { weight: 40, text: '母兽回来了。你退出三里,背上多了两道爪痕。', effects: [{ type: 'buff', id: 'injury' }, { type: 'exp', secs: 300 }] }
      ] },
      { label: '放些吃食就走', isDefault: true, outcomes: [
        { weight: 100, text: '你留下干粮。这不算收服,但山里会记得。', effects: [{ type: 'buff', id: 'blessed' }] }
      ] }
    ]
  },
  {
    id: 'ev_beast_owl', title: '夜枭落肩', text: '夜行山径,一只枭无声落在你肩上,爪收着,不啄。',
    tags: ['wild', 'mountain'], weight: 55,
    choices: [
      { label: '不惊动它', outcomes: [
        { weight: 65, text: '它偏头看你半晌 —— 认下你不是夜里的猎物,此后便替你望夜。', effects: [{ type: 'pet', id: 'pet_owlet' }] },
        { weight: 35, text: '你才走三步,它抖翅没入黑里。你没追,也追不上。', effects: [{ type: 'exp', secs: 160 }] }
      ] },
      { label: '抖肩赶开', isDefault: true, outcomes: [
        { weight: 100, text: '它飞走了,留一根尾羽落在你领口。', effects: [{ type: 'nothing' }] }
      ] }
    ]
  },
  {
    id: 'ev_beast_egg', title: '无名之卵', text: '石台上搁着一枚卵,半透,里头有影子在动。',
    tags: ['mountain', 'void'], minMajor: 5, weight: 30,
    choices: [
      { label: '带回去孵', outcomes: [
        { weight: 50, text: '守了数月,壳裂开一线 —— 是只青鸾。', effects: [{ type: 'pet', id: 'pet_qingniao' }] },
        { weight: 30, text: '壳太厚,孵了半年动静全无。你把它埋在了院里。', effects: [{ type: 'exp', secs: 600 }] },
        { weight: 20, text: '还没孵出来,它先在蛋里把你的灵石吃了。', effects: [{ type: 'pet', id: 'pet_taotie' }] }
      ] },
      { label: '卵中或有凶物,不碰', isDefault: true, outcomes: [
        { weight: 100, text: '你退了出去。回头看,卵上的光暗了一分。', effects: [{ type: 'nothing' }] }
      ] }
    ]
  },
  {
    id: 'ev_beast_lame', title: '负碑者', text: '一头老龟横在渡口,背上驮着半块断碑,纹丝不动。',
    tags: ['ghost', 'waterside'], minMajor: 6, weight: 25,
    choices: [
      { label: '读那碑文', outcomes: [
        { weight: 55, text: '碑上是一个人的道 —— 他渡劫失败了,龟却活了下来。', effects: [{ type: 'pet', id: 'pet_gui' }, { type: 'buff', id: 'insight' }] },
        { weight: 45, text: '字认不全,倒是手抚碑文时悟了一点什么。', effects: [{ type: 'exp', secs: 900 }] }
      ] },
      { label: '帮它过河', outcomes: [
        { weight: 100, text: '你把它推向对岸。它回头看了你一眼,没跟来。', effects: [{ type: 'buff', id: 'blessed' }, { type: 'stone', tier: 3, amount: 15 }] }
      ] }
    ]
  },
  // ── 前辈相赠:别人给你,与你花了多少钱无关(§2.3 的 gift 来路)──
  {
    id: 'ev_gift_ferry', title: '渡口老翁', text: '渡口边一位老翁正推船下水,船太大,他一个人撑不动。',
    tags: ['water', 'general'], minMajor: 0, weight: 40,
    choices: [
      { label: '替他推一把', outcomes: [
        { weight: 70, text: '老翁谢你,从舱里捧出驮了半辈子船的老鼋:「它认人,你带着吧。」', effects: [{ type: 'pet', id: 'pet_turtle' }] },
        { weight: 30, text: '船是下了水,你却被船帮擦破了肩;老翁只塞了把碎银。', effects: [{ type: 'stone', tier: 1, amount: 15 }, { type: 'buff', id: 'injury' }] }
      ] },
      { label: '摆手作别', isDefault: true, outcomes: [
        { weight: 100, text: '老翁望着你的背影喊:「水路凶险,慢些走。」', effects: [{ type: 'nothing' }] }
      ] }
    ]
  },
  {
    id: 'ev_gift_shop', title: '钱庄谢礼', text: '你替钱庄追回了一笔失银,掌柜千恩万谢,捧出个紫檀匣子。',
    tags: ['town', 'fortune'], minMajor: 1, weight: 35,
    choices: [
      { label: '收下匣子', outcomes: [
        { weight: 65, text: '匣里一只三足蛙。掌柜说它招财:「摆着也好,带着也好。」', effects: [{ type: 'pet', id: 'pet_toad' }] },
        { weight: 35, text: '蛙腿上带毒刺,挠了你一道便蹦进账房 —— 这份谢礼你没接住。', effects: [{ type: 'buff', id: 'poison' }] }
      ] },
      { label: '分文不取', isDefault: true, outcomes: [
        { weight: 100, text: '你只要了半壶茶。掌柜记下了这份规矩。', effects: [{ type: 'buff', id: 'blessed' }] }
      ] }
    ]
  },
  {
    id: 'ev_gift_daoist', title: '道观赠鹿', text: '道观里一位老道看了你许久的面相,忽然回身牵出一头通体泛光的鹿。',
    tags: ['mountain', 'karma'], minMajor: 3, weight: 30,
    choices: [
      { label: '接过缰绳', outcomes: [
        { weight: 60, text: '老道把缰绳递到你手里:「渡隙灵鹿,镇观之宝。它跟得动你。」', effects: [{ type: 'pet', id: 'pet_deer' }] },
        { weight: 40, text: '鹿挣开缰绳,带倒了半座香炉,也带倒了你。老道摇头:「还不到时候。」', effects: [{ type: 'buff', id: 'injury' }, { type: 'exp', secs: 400 }] }
      ] },
      { label: '谢过老道', isDefault: true, outcomes: [
        { weight: 100, text: '老道只送了你一句:「相由心生,路也一样。」', effects: [{ type: 'exp', secs: 300 }] }
      ] }
    ]
  },
  {
    id: 'ev_gift_kylin', title: '瑞兽自来', text: '这一路走得太平,太平到你自己都觉得不真实 —— 那时院外站着一头麒麟,正看你。',
    tags: ['void', 'karma', 'fortune'], minMajor: 9, weight: 25,
    choices: [
      { label: '受下这份瑞兆', outcomes: [
        { weight: 55, text: '它低下头。你伸手,它没有退:「麒麟出而天下平 —— 你自己太平了,它才来。」', effects: [{ type: 'pet', id: 'pet_qilin' }] },
        { weight: 45, text: '你伸手去触,一道无形气机震得你倒退三步。它看你一眼,转身去了。', effects: [{ type: 'buff', id: 'injury' }, { type: 'exp', secs: 900 }] }
      ] },
      { label: '不敢当', isDefault: true, outcomes: [
        { weight: 100, text: '你只是远远行了一礼。它也还你一礼,随即不见。', effects: [{ type: 'exp', secs: 600 }] }
      ] }
    ]
  },
  // ── 山野 ──
  {
    id: 'ev_cliffherb', title: '崖上灵药', text: '绝壁上生着一株药,采它要攀三丈无著力处。',
    tags: ['mountain', 'general'], weight: 85,
    choices: [
      { label: '攀上去', outcomes: [
        { weight: 65, text: '你够到了它,指腹被石棱割开。', effects: [{ type: 'material', id: 'herb', amount: 14 }, { type: 'buff', id: 'injury' }] },
        { weight: 35, text: '半途手滑,你摔进下面的灌木。药还在上面。', effects: [{ type: 'buff', id: 'injury' }] }
      ] },
      { label: '记下位置就走', isDefault: true, outcomes: [
        { weight: 100, text: '你记住这块崖。来日方长。', effects: [{ type: 'exp', secs: 200 }] }
      ] }
    ]
  },
  {
    id: 'ev_stonecarve', title: '石上的字', text: '一块巨岩上有前人刻的字,大半被苔盖住了。',
    tags: ['mountain', 'karma'], weight: 70,
    choices: [
      { label: '刮苔读全', outcomes: [
        { weight: 70, text: '是一种吐纳法的后半段 —— 前半段你没见过。', effects: [{ type: 'exp', secs: 600 }] },
        { weight: 30, text: '刮到底是一句骂人的话。刻字的人大概很憋屈。', effects: [{ type: 'buff', id: 'insight' }] }
      ] },
      { label: '不扰前人', isDefault: true, outcomes: [
        { weight: 100, text: '你绕开了那块岩。苔还是那样厚。', effects: [{ type: 'nothing' }] }
      ] }
    ]
  },
  {
    id: 'ev_beeswarm', title: '岩蜂', text: '岩缝里挂着一窝野蜂,蜜色金黄,蜂也极凶。',
    tags: ['wild', 'mountain'], weight: 75,
    choices: [
      { label: '直接取蜜', outcomes: [
        { weight: 55, text: '蜜到手了,你被蜇了七下。', effects: [{ type: 'material', id: 'herb', amount: 8 }, { type: 'buff', id: 'poison' }] },
        { weight: 45, text: '蜂群炸了。蜂蜜一口没吃到。', effects: [{ type: 'buff', id: 'poison' }] }
      ] },
      { label: '用烟熏走它们再取', isDefault: true, outcomes: [
        { weight: 100, text: '慢是慢了些,但一滴没洒。', effects: [{ type: 'material', id: 'herb', amount: 12 }] }
      ] }
    ]
  },
  {
    id: 'ev_lostchild', title: '迷路的孩童', text: '一个孩子蹲在岔路口哭,说不清自己从哪来的。',
    tags: ['wild', 'karma'], weight: 65,
    choices: [
      { label: '送他回村', outcomes: [
        { weight: 70, text: '村里人塞给你一袋干粮和一捧灵石。', effects: [{ type: 'stone', tier: 2, amount: 12 }, { type: 'buff', id: 'blessed' }] },
        { weight: 30, text: '送到半路,孩子说他记起来了。他朝林子里喊了一声,有东西应了。', effects: [{ type: 'exp', secs: 400 }] }
      ] },
      { label: '指个方向就走', isDefault: true, outcomes: [
        { weight: 100, text: '你指了路。回头看时,他还蹲在原地。', effects: [{ type: 'nothing' }] }
      ] }
    ]
  },
  {
    id: 'ev_herdcall', title: '兽群过境', text: '大地在震。远山上一线黑影涌下来,是兽群受惊了。',
    tags: ['wild', 'battle'], weight: 60, minMajor: 3,
    choices: [
      { label: '迎上去看看', outcomes: [
        { weight: 60, text: '你在兽群边缘撞上一头落单的,它比你先动手。', effects: [{ type: 'exp', secs: 700 }, { type: 'equipment', minQualityRank: 3 }] },
        { weight: 40, text: '兽群把你卷进了蹄声里。你活着出来了。', effects: [{ type: 'buff', id: 'injury' }, { type: 'exp', secs: 500 }] }
      ] },
      { label: '爬树上等它们过', isDefault: true, outcomes: [
        { weight: 100, text: '你在树上蹲了两个时辰,树下过了三千头。', effects: [{ type: 'exp', secs: 350 }] }
      ] }
    ]
  },

  // ── 水边 ──
  {
    id: 'ev_boat', title: '渡船', text: '一个艄公摇着手说:「过河不贵,只是要答我一句话。」',
    tags: ['waterside', 'water', 'general'], weight: 80,
    choices: [
      { label: '答他的问题', outcomes: [
        { weight: 60, text: '「答得好。」他不收钱,还指了条近路。', effects: [{ type: 'exp', secs: 300 }] },
        { weight: 40, text: '「不对。」他收了双倍。', effects: [{ type: 'nothing' }] }
      ] },
      { label: '自己游过去', isDefault: true, outcomes: [
        { weight: 70, text: '水很凉,但确实不用答问题。', effects: [{ type: 'exp', secs: 200 }, { type: 'stone', tier: 1, amount: 5 }] },
        { weight: 30, text: '河底暗流把你卷下去了半里。', effects: [{ type: 'buff', id: 'injury' }] }
      ] }
    ]
  },
  {
    id: 'ev_pearl', title: '蚌中珠', text: '浅滩上一只老蚌半开着,里头那颗珠子的光有点不寻常。',
    tags: ['waterside', 'water', 'fortune'], weight: 70,
    choices: [
      { label: '取其珠', outcomes: [
        { weight: 70, text: '珠入手温润,是个好东西。', effects: [{ type: 'material', id: 'ore', amount: 10 }, { type: 'stone', tier: 3, amount: 10 }] },
        { weight: 30, text: '蚌壳在你手合上的一瞬夹住了你的指。', effects: [{ type: 'buff', id: 'injury' }] }
      ] },
      { label: '把它放回深水', isDefault: true, outcomes: [
        { weight: 100, text: '你把蚌推了下去。它合上壳前,似乎看了你一眼。', effects: [{ type: 'buff', id: 'blessed' }] }
      ] }
    ]
  },
  {
    id: 'ev_drownedbell', title: '水下钟声', text: '潭面无风,却传来一声钟响,闷闷的,像从很深的地方来。',
    tags: ['waterside', 'water', 'ghost'], weight: 55, minMajor: 4,
    choices: [
      { label: '下水找钟', outcomes: [
        { weight: 50, text: '钟悬在水底,不知挂在哪。你敲了一下,钟声里有人念经。', effects: [{ type: 'exp', secs: 900 }, { type: 'buff', id: 'insight' }] },
        { weight: 50, text: '水里太黑。你摸到了钟,也摸到了别的东西。', effects: [{ type: 'buff', id: 'injury' }, { type: 'material', id: 'ore', amount: 12 }] }
      ] },
      { label: '岸上听着', isDefault: true, outcomes: [
        { weight: 100, text: '钟响了七声就停了。之后潭还是那样。', effects: [{ type: 'exp', secs: 250 }] }
      ] }
    ]
  },
  {
    id: 'ev_iceseal', title: '冰下的东西', text: '河面结着厚冰,冰下有个巨大的影子,一动不动。',
    tags: ['waterside', 'water', 'void'], weight: 50, minMajor: 5,
    choices: [
      { label: '凿开看看', outcomes: [
        { weight: 55, text: '冰下是条冻死的大鱼,鳞还完整。你取了它的血。', effects: [{ type: 'material', id: 'herb', amount: 12 }, { type: 'exp', secs: 400 }] },
        { weight: 45, text: '冰裂的一瞬,那影子的眼睛睁开了。它没动,你也没敢再动。', effects: [{ type: 'buff', id: 'insight' }, { type: 'exp', secs: 700 }] }
      ] },
      { label: '绕道走', isDefault: true, outcomes: [
        { weight: 100, text: '你从上游三里处过了河。冰下的影子还在原地。', effects: [{ type: 'nothing' }] }
      ] }
    ]
  },

  // ── 城镇 ──
  {
    id: 'ev_alchemist', title: '炉边老手', text: '药铺后院有位老手在炼丹,炉火不太旺,他却在打盹。',
    tags: ['town', 'general'], weight: 85,
    choices: [
      { label: '替他看炉', outcomes: [
        { weight: 75, text: '他醒来时丹正成,分了你三枚。', effects: [{ type: 'pill', id: 'p_juqi', amount: 3 }] },
        { weight: 25, text: '你看得走了神,一炉丹焦了。他倒没怪你。', effects: [{ type: 'exp', secs: 200 }] }
      ] },
      { label: '向他讨教', isDefault: true, outcomes: [
        { weight: 100, text: '他说了半句真话,剩下半句让你自己想去。', effects: [{ type: 'exp', secs: 500 }] }
      ] }
    ]
  },
  {
    id: 'ev_auction', title: '夜市竞拍', text: '夜市摊上摆着个封着泥的坛子,摊主说不出里头是什么。',
    tags: ['town', 'fortune'], weight: 70,
    choices: [
      { label: '花八十灵石买下', cost: { stone: 80 }, outcomes: [
        { weight: 45, text: '泥开,里面是一株老参。', effects: [{ type: 'material', id: 'herb', amount: 20 }] },
        { weight: 35, text: '是一坛腌菜。放了大概三十年。', effects: [{ type: 'stone', tier: 1, amount: 10 }] },
        { weight: 20, text: '坛底压着一张符,看纹路是旧物。', effects: [{ type: 'buff', id: 'blessed' }] }
      ] },
      { label: '不碰', isDefault: true, outcomes: [
        { weight: 100, text: '你看了会儿热闹就走开了。坛子被别人买走了。', effects: [{ type: 'nothing' }] }
      ] }
    ]
  },
  {
    id: 'ev_storyteller', title: '说书人', text: '茶棚里说书人正讲到「有一个修士走到了归墟之眼」——台下没人信。',
    tags: ['town', 'karma'], weight: 75,
    choices: [
      { label: '听完', outcomes: [
        { weight: 80, text: '故事是假的,但里头有一段路径的描述真得可疑。', effects: [{ type: 'exp', secs: 450 }] },
        { weight: 20, text: '你没听完就走了,他却追出来把后半段说完了。', effects: [{ type: 'buff', id: 'insight' }] }
      ] },
      { label: '赏他一块灵石', isDefault: true, outcomes: [
        { weight: 100, text: '他谢了,悄悄塞给你一张写着字的纸。', effects: [{ type: 'exp', secs: 300 }] }
      ] }
    ]
  },
  {
    id: 'ev_beggar', title: '门前丐者', text: '一位衣衫褴褛的人坐在道观台阶上,面前摆着个空碗。',
    tags: ['town', 'karma'], weight: 80,
    choices: [
      { label: '给他吃的', outcomes: [
        { weight: 80, text: '他吃完抹嘴说了句「你近日有惊」,就走了。', effects: [{ type: 'buff', id: 'blessed' }] },
        { weight: 20, text: '他吃完就走了,什么也没说。', effects: [{ type: 'nothing' }] }
      ] },
      { label: '不理', isDefault: true, outcomes: [
        { weight: 100, text: '你从他身边过去了。碗还在那儿。', effects: [{ type: 'nothing' }] }
      ] }
    ]
  },
  {
    id: 'ev_courier', title: '托人送信', text: '驿站里有个商人急得团团转:「谁替我送这封信,我给钱。」',
    tags: ['town', 'general'], weight: 65,
    choices: [
      { label: '接这趟活', outcomes: [
        { weight: 70, text: '信送到了。收信人听了名字,多给了你一份。', effects: [{ type: 'stone', tier: 3, amount: 15 }, { type: 'exp', secs: 300 }] },
        { weight: 30, text: '路上遇了雨,信湿了。你赔了一半酬劳。', effects: [{ type: 'exp', secs: 400 }] }
      ] },
      { label: '赶路要紧', isDefault: true, outcomes: [
        { weight: 100, text: '你走了。他还在原地转圈。', effects: [{ type: 'nothing' }] }
      ] }
    ]
  },

  // ── 战地 ──
  {
    id: 'ev_aftermath', title: '战场余烬', text: '一片刚打完的战场,尸首都没人收。风里有铁腥味。',
    tags: ['battle', 'karma'], weight: 70, minMajor: 2,
    choices: [
      { label: '搜检遗物', outcomes: [
        { weight: 60, text: '你翻出几件还能用的东西,也翻出了一些不该看的东西。', effects: [{ type: 'equipment', minQualityRank: 2 }, { type: 'stone', tier: 2, amount: 10 }] },
        { weight: 40, text: '一只手抓住了你的脚踝 —— 那人还有一口气。', effects: [{ type: 'exp', secs: 300 }, { type: 'buff', id: 'insight' }] }
      ] },
      { label: '点火烧了', isDefault: true, outcomes: [
        { weight: 100, text: '你烧了整片战场,念了半篇往生咒。', effects: [{ type: 'exp', secs: 400 }, { type: 'buff', id: 'blessed' }] }
      ] }
    ]
  },
  {
    id: 'ev_challenge', title: '当面叫阵', text: '一个满脸横肉的修者堵住去路:「听说你有点名头?」',
    tags: ['battle', 'general'], weight: 75, minMajor: 1,
    choices: [
      { label: '接战', outcomes: [
        { weight: 65, text: '他比嘴上功夫差得远。', effects: [{ type: 'exp', secs: 600 }, { type: 'stone', tier: 3, amount: 12 }] },
        { weight: 35, text: '他比看起来难缠。你赢了,但赢得难看。', effects: [{ type: 'exp', secs: 500 }, { type: 'buff', id: 'injury' }] }
      ] },
      { label: '抱拳让路', isDefault: true, outcomes: [
        { weight: 100, text: '他哼了一声,放你过去。名头这种东西,让就让了。', effects: [{ type: 'nothing' }] }
      ] }
    ]
  },
  {
    id: 'ev_siege', title: '被困孤城', text: '城外全是敌修,城门已经守了三日。城里的粮食还够五天。',
    tags: ['battle', 'karma'], weight: 55, minMajor: 4,
    choices: [
      { label: '守城', outcomes: [
        { weight: 60, text: '第四夜你守住了西墙。天亮时援兵到了。', effects: [{ type: 'exp', secs: 1200 }, { type: 'equipment', minQualityRank: 3 }] },
        { weight: 40, text: '城破了。你杀出一条路,身后什么都没剩下。', effects: [{ type: 'buff', id: 'injury' }, { type: 'exp', secs: 800 }] }
      ] },
      { label: '趁夜独自突围', isDefault: true, outcomes: [
        { weight: 70, text: '你走了。城还在那儿。', effects: [{ type: 'exp', secs: 400 }, { type: 'stone', tier: 3, amount: 8 }] },
        { weight: 30, text: '突围未成,你被逼回城里,身上多了几道口子。', effects: [{ type: 'buff', id: 'injury' }] }
      ] }
    ]
  },
  {
    id: 'ev_weaponstall', title: '战后军械', text: '一队溃兵在路边卖兵器,价钱低得可疑。',
    tags: ['battle', 'town'], weight: 65,
    choices: [
      { label: '挑一件', outcomes: [
        { weight: 70, text: '你挑了件看着还行的,刀口有豁但钢是好钢。', effects: [{ type: 'equipment', minQualityRank: 3 }] },
        { weight: 30, text: '拿回去才发现里头有暗伤,一磕就崩了角。', effects: [{ type: 'material', id: 'ore', amount: 8 }] }
      ] },
      { label: '问他们败给谁', isDefault: true, outcomes: [
        { weight: 100, text: '他们不肯说。但你看得出他们怕的不是人。', effects: [{ type: 'exp', secs: 350 }] }
      ] }
    ]
  },

  // ── 幽魂 ──
  {
    id: 'ev_gravecandle', title: '坟前的烛火', text: '一座无名坟前插着根烧了一半的蜡烛,火苗还是直立的。',
    tags: ['ghost', 'karma'], weight: 70,
    choices: [
      { label: '续上它', outcomes: [
        { weight: 75, text: '烛火重燃,你听见极轻的一声「多谢」。', effects: [{ type: 'buff', id: 'blessed' }, { type: 'exp', secs: 300 }] },
        { weight: 25, text: '蜡烛一碰就散了。灰烬里埋着块小小的玉。', effects: [{ type: 'material', id: 'ore', amount: 10 }] }
      ] },
      { label: '吹灭它', isDefault: true, outcomes: [
        { weight: 60, text: '火灭的一瞬,背后凉了一下。什么也没发生。', effects: [{ type: 'exp', secs: 200 }] },
        { weight: 40, text: '火吹不灭。你试了三次,它还是直直的。', effects: [{ type: 'buff', id: 'insight' }] }
      ] }
    ]
  },
  {
    id: 'ev_oldfriendghost', title: '故人残影', text: '林间站着一个人,背影极像某个你以为再也见不到的人。',
    tags: ['ghost', 'fortune'], weight: 60, minMajor: 3,
    choices: [
      { label: '喊他', outcomes: [
        { weight: 50, text: '他回头了。那张脸你认识,但他不认得你 —— 他只是长得很像。', effects: [{ type: 'exp', secs: 700 }] },
        { weight: 50, text: '他一回头就散了。地上落着一枚旧的物件。', effects: [{ type: 'equipment', minQualityRank: 3 }, { type: 'buff', id: 'insight' }] }
      ] },
      { label: '不打扰,走开', isDefault: true, outcomes: [
        { weight: 100, text: '你站了很久,直到那个背影先走了。', effects: [{ type: 'exp', secs: 400 }, { type: 'buff', id: 'insight' }] }
      ] }
    ]
  },
  {
    id: 'ev_mirrorhall', title: '镜廊', text: '一条长廊两侧全是铜镜。你走过时,镜里的自己动作慢了半拍。',
    tags: ['ghost', 'void'], weight: 50, minMajor: 5,
    choices: [
      { label: '停下来等它跟上', outcomes: [
        { weight: 65, text: '它终于跟上了。之后你在镜廊里走了很久,只有一双脚步声。', effects: [{ type: 'exp', secs: 1100 }, { type: 'buff', id: 'insight' }] },
        { weight: 35, text: '它始终慢半拍。你走出长廊时,镜子里那个还没出来。', effects: [{ type: 'buff', id: 'injury' }] }
      ] },
      { label: '闭眼走完', isDefault: true, outcomes: [
        { weight: 100, text: '你闭着眼走完了。睁眼时什么都没变。', effects: [{ type: 'nothing' }] }
      ] }
    ]
  },
  {
    id: 'ev_bonepile', title: '白骨塔', text: '谷底堆着一座白骨塔,塔顶插着一支还没倒的旗。',
    tags: ['ghost', 'battle'], weight: 55, minMajor: 3,
    choices: [
      { label: '登塔取旗', outcomes: [
        { weight: 55, text: '旗到手时塔晃了一下,没塌。', effects: [{ type: 'equipment', minQualityRank: 4 }, { type: 'exp', secs: 600 }] },
        { weight: 45, text: '塔塌了。你从骨堆里爬出来,手里空着。', effects: [{ type: 'buff', id: 'injury' }, { type: 'material', id: 'ore', amount: 15 }] }
      ] },
      { label: '鞠一躬就走', isDefault: true, outcomes: [
        { weight: 100, text: '白骨塔静静立着。你走后,风把旗吹正了些。', effects: [{ type: 'buff', id: 'blessed' }] }
      ] }
    ]
  },

  // ── 因果 ──
  {
    id: 'ev_oath', title: '路边的誓碑', text: '碑上刻着一段誓:「若违此誓,道基尽毁。」后面没有署名。',
    tags: ['karma', 'mountain'], weight: 65, minMajor: 2,
    choices: [
      { label: '在碑上刻自己的名', outcomes: [
        { weight: 60, text: '刻完的那一刻,你觉得肩上沉了一点。', effects: [{ type: 'exp', secs: 800 }, { type: 'buff', id: 'insight' }] },
        { weight: 40, text: '刀锋崩了,名刻了一半。碑上的誓没认你。', effects: [{ type: 'exp', secs: 200 }] }
      ] },
      { label: '把碑上的誓念一遍', isDefault: true, outcomes: [
        { weight: 100, text: '念完就走了。誓这种东西,念一遍也算数。', effects: [{ type: 'exp', secs: 400 }] }
      ] }
    ]
  },
  {
    id: 'ev_repaid', title: '有人还债', text: '一个陌生人在路口拦下你,塞给你一个布包:「你上一世救过我。」',
    tags: ['karma', 'fortune'], weight: 60, minMajor: 4,
    choices: [
      { label: '收下', outcomes: [
        { weight: 70, text: '布包里是一笔灵石和一枚旧符。', effects: [{ type: 'stone', tier: 4, amount: 25 }, { type: 'buff', id: 'blessed' }] },
        { weight: 30, text: '布包里只有一张纸条:「其实我记不清了。」', effects: [{ type: 'exp', secs: 500 }] }
      ] },
      { label: '不收,问他来历', isDefault: true, outcomes: [
        { weight: 100, text: '他答不上来,把布包放下就跑了。', effects: [{ type: 'stone', tier: 3, amount: 12 }] }
      ] }
    ]
  },
  {
    id: 'ev_outlaw', title: '通缉', text: '城门口贴着通缉令,画像有七分像你,名字却陌生。',
    tags: ['karma', 'town'], weight: 70, minMajor: 2,
    choices: [
      { label: '撕了它', outcomes: [
        { weight: 60, text: '你撕了。守门的当没看见。', effects: [{ type: 'exp', secs: 300 }] },
        { weight: 40, text: '你撕了,守门的看了你一眼,记下了你的样子。', effects: [{ type: 'buff', id: 'poison' }] }
      ] },
      { label: '去衙门口问个明白', isDefault: true, outcomes: [
        { weight: 70, text: '画像的人是三年前犯的事,与你无关。误会而已。', effects: [{ type: 'exp', secs: 600 }, { type: 'buff', id: 'blessed' }] },
        { weight: 30, text: '你说不清。他们让你留下了「名号」。', effects: [{ type: 'exp', secs: 200 }] }
      ] }
    ]
  },
  {
    id: 'ev_debtcollect', title: '讨债人', text: '一个瘦高个递来一张字据:「贵师欠我三百灵石,人跑了。」',
    tags: ['karma', 'town'], weight: 60, minMajor: 3,
    choices: [
      { label: '替师还了', cost: { stone: 300 }, outcomes: [
        { weight: 100, text: '他把字据给你,还多说了句:「你师父当年也是这么还别人的。」', effects: [{ type: 'buff', id: 'blessed' }, { type: 'exp', secs: 800 }] }
      ] },
      { label: '说与我无干', isDefault: true, outcomes: [
        { weight: 100, text: '他收好字据走了。你站在原地想了很久。', effects: [{ type: 'nothing' }] }
      ] }
    ]
  },

  // ── 虚空 ──
  {
    id: 'ev_riftlight', title: '界膜裂缝', text: '天上一道细缝,缝里透出的光不是这个世界的颜色。',
    tags: ['void', 'fortune'], weight: 55, minMajor: 6,
    choices: [
      { label: '凑近看', outcomes: [
        { weight: 55, text: '缝里有东西在看你,同时你也在看它。', effects: [{ type: 'exp', secs: 1400 }, { type: 'buff', id: 'insight' }] },
        { weight: 45, text: '光刺得你眼底发痛,缝很快就合上了。', effects: [{ type: 'buff', id: 'injury' }, { type: 'exp', secs: 500 }] }
      ] },
      { label: '离远些', isDefault: true, outcomes: [
        { weight: 100, text: '你退到三里外。缝在那儿挂了半个时辰才消。', effects: [{ type: 'exp', secs: 300 }] }
      ] }
    ]
  },
  {
    id: 'ev_starfall', title: '坠星', text: '一颗星掉进了前面的山里,落的动静不像石头。',
    tags: ['void', 'mountain'], weight: 50, minMajor: 5,
    choices: [
      { label: '去落点', outcomes: [
        { weight: 60, text: '坑底不是石头,是一块还在发光的金属。', effects: [{ type: 'material', id: 'ore', amount: 20 }, { type: 'equipment', minQualityRank: 4 }] },
        { weight: 40, text: '附近已有人先到了,而且他不打算分。', effects: [{ type: 'exp', secs: 800 }, { type: 'buff', id: 'injury' }] }
      ] },
      { label: '天亮再说', isDefault: true, outcomes: [
        { weight: 100, text: '天亮时落点只剩一个焦坑,东西早没了。', effects: [{ type: 'exp', secs: 200 }] }
      ] }
    ]
  },
  {
    id: 'ev_voicenull', title: '无声之地', text: '走进这片区域后,你说话听不见自己的声音,心跳也听不见。',
    tags: ['void', 'ghost'], weight: 45, minMajor: 7,
    choices: [
      { label: '继续深入', outcomes: [
        { weight: 60, text: '走到最深处时,你听见了一样东西 —— 是你自己的心声。', effects: [{ type: 'exp', secs: 1800 }, { type: 'buff', id: 'insight' }] },
        { weight: 40, text: '你在无声里迷了方向,绕了很久才出来。', effects: [{ type: 'buff', id: 'injury' }, { type: 'exp', secs: 900 }] }
      ] },
      { label: '立刻退出去', isDefault: true, outcomes: [
        { weight: 100, text: '退出边界的那一刻,风声猛地回来了。', effects: [{ type: 'exp', secs: 400 }] }
      ] }
    ]
  },

  // ── 机缘 ──
  {
    id: 'ev_luckycoin', title: '地上的铜钱', text: '路当中躺着一枚铜钱,正面朝上,擦得很亮。',
    tags: ['fortune', 'general'], weight: 90,
    choices: [
      { label: '捡起来', outcomes: [
        { weight: 80, text: '是枚旧钱,方孔里穿着根红线。', effects: [{ type: 'buff', id: 'blessed' }] },
        { weight: 20, text: '你弯腰时,身后有人从你头顶跳了过去。', effects: [{ type: 'exp', secs: 150 }] }
      ] },
      { label: '不捡', isDefault: true, outcomes: [
        { weight: 100, text: '你跨过去了。走了两步回头看,钱不见了。', effects: [{ type: 'nothing' }] }
      ] }
    ]
  },
  {
    id: 'ev_fallenstar', title: '许愿', text: '山民说对着流星许愿很灵。今夜正好有一颗正从天上划过。',
    tags: ['fortune', 'mountain'], weight: 75,
    choices: [
      { label: '许愿', outcomes: [
        { weight: 65, text: '你没说出口。但那一瞬你觉得有什么听见了。', effects: [{ type: 'buff', id: 'blessed' }, { type: 'exp', secs: 300 }] },
        { weight: 35, text: '你说了。流星已经不见了。', effects: [{ type: 'exp', secs: 150 }] }
      ] },
      { label: '只是看着', isDefault: true, outcomes: [
        { weight: 100, text: '你看了很久,直到天边泛白。', effects: [{ type: 'exp', secs: 400 }] }
      ] }
    ]
  },
  {
    id: 'ev_oldmap', title: '残图', text: '旧书摊的夹页里掉出半张地图,画的是一处你没听说过的地方。',
    tags: ['fortune', 'town'], weight: 65, minMajor: 3,
    choices: [
      { label: '照着去找', outcomes: [
        { weight: 60, text: '地方是真的,只是早就被人搬空了 —— 搬得不干净。', effects: [{ type: 'stone', tier: 4, amount: 20 }, { type: 'material', id: 'ore', amount: 12 }] },
        { weight: 40, text: '图上标的位置如今是一片湖。你在湖边坐了半天。', effects: [{ type: 'exp', secs: 500 }] }
      ] },
      { label: '把图卖了', isDefault: true, outcomes: [
        { weight: 100, text: '收了笔钱,图归了别人。', effects: [{ type: 'stone', tier: 3, amount: 18 }] }
      ] }
    ]
  },
  {
    id: 'ev_festival', title: '山下灯会', text: '山下正在办灯会,满城都是纸灯,连修士也混在里头。',
    tags: ['general', 'town'], weight: 95,
    choices: [
      { label: '逛一逛', outcomes: [
        { weight: 70, text: '你买了盏灯提着走,顺手接了个猜灯谜的彩头。', effects: [{ type: 'stone', tier: 1, amount: 8 }, { type: 'exp', secs: 250 }] },
        { weight: 30, text: '灯会中途起了火,你帮着灭了半条街。', effects: [{ type: 'buff', id: 'injury' }, { type: 'buff', id: 'blessed' }] }
      ] },
      { label: '直接走过', isDefault: true, outcomes: [
        { weight: 100, text: '你从灯会边上绕过去了。火光在身后的河里晃。', effects: [{ type: 'nothing' }] }
      ] }
    ]
  },
  {
    id: 'ev_oldaltar', title: '野祭坛', text: '荒地里一座小祭坛,供的不是神像,是一块没有字的木牌。',
    tags: ['general', 'karma'], weight: 70,
    choices: [
      { label: '上一炷香', outcomes: [
        { weight: 70, text: '香烧得很直。走的时候你觉得自己轻了些。', effects: [{ type: 'buff', id: 'blessed' }] },
        { weight: 30, text: '香烧到一半灭了。木牌上似乎多了道划痕。', effects: [{ type: 'exp', secs: 300 }] }
      ] },
      { label: '翻看木牌背后', isDefault: true, outcomes: [
        { weight: 55, text: '背面刻着一行小字:「我不在这里。」', effects: [{ type: 'buff', id: 'insight' }] },
        { weight: 45, text: '背面什么都没有,手指却被划破了。', effects: [{ type: 'buff', id: 'injury' }] }
      ] }
    ]
  },
  {
    id: 'ev_silkmoth', title: '夜蛾扑灯', text: '灯下一只白蛾反复扑火,翅上的粉掉了一桌。',
    tags: ['general', 'fortune'], weight: 60,
    choices: [
      { label: '把灯移开', outcomes: [
        { weight: 80, text: '蛾落下了,翅上的粉在灯影里排成了字。', effects: [{ type: 'exp', secs: 400 }, { type: 'buff', id: 'insight' }] },
        { weight: 20, text: '蛾落下了,就只是只蛾。', effects: [{ type: 'nothing' }] }
      ] },
      { label: '任它扑', isDefault: true, outcomes: [
        { weight: 100, text: '它终于烧了翅膀,掉在桌上不动了。', effects: [{ type: 'exp', secs: 200 }] }
      ] }
    ]
  },
  {
    id: 'ev_dryriver', title: '干涸的河床', text: '河床干了,淤泥里半露着一截不知什么年代的木头。',
    tags: ['general', 'waterside', 'water'], weight: 65,
    choices: [
      { label: '挖出来', outcomes: [
        { weight: 60, text: '是根阴沉木,埋了很久,沉得像铁。', effects: [{ type: 'material', id: 'ore', amount: 14 }] },
        { weight: 40, text: '挖到一半,淤泥塌了,你陷了半身。', effects: [{ type: 'buff', id: 'injury' }, { type: 'material', id: 'ore', amount: 6 }] }
      ] },
      { label: '不动它', isDefault: true, outcomes: [
        { weight: 100, text: '你看了看就走了。木头还在淤泥里。', effects: [{ type: 'nothing' }] }
      ] }
    ]
  },
  {
    id: 'ev_wanderer', title: '同路的人', text: '路上有人和你同向而行,却始终快你半步,你不加速他也不加速。',
    tags: ['general', 'wild'], weight: 80,
    choices: [
      { label: '追上去搭话', outcomes: [
        { weight: 60, text: '他话不多,但指了条更好走的路。', effects: [{ type: 'exp', secs: 350 }] },
        { weight: 40, text: '追了半里也没追上。回头看,他也不在后头。', effects: [{ type: 'buff', id: 'insight' }] }
      ] },
      { label: '照自己的速度走', isDefault: true, outcomes: [
        { weight: 100, text: '天黑时他不见了。你没在意。', effects: [{ type: 'exp', secs: 250 }] }
      ] }
    ]
  },
  {
    id: 'ev_echoingcave', title: '回音洞', text: '洞口很小,喊一声却回了很多声,而且一声比一声年轻。',
    tags: ['void', 'mountain'], weight: 50, minMajor: 6,
    choices: [
      { label: '喊自己的道号', outcomes: [
        { weight: 55, text: '最后一声不是你的声音,但说着你的名字。', effects: [{ type: 'exp', secs: 1300 }, { type: 'buff', id: 'insight' }] },
        { weight: 45, text: '回声越来越年轻,最后变成了婴儿的哭声。', effects: [{ type: 'buff', id: 'injury' }] }
      ] },
      { label: '堵上洞口', isDefault: true, outcomes: [
        { weight: 100, text: '你搬石头堵了。洞里最后一声很轻,像叹气。', effects: [{ type: 'exp', secs: 400 }] }
      ] }
    ]
  },
  {
    id: 'ev_shadowmarket', title: '影市的摊位', text: '夜市尽头有个摊位,摊主背对着你,卖的东西看不清。',
    tags: ['ghost', 'town'], weight: 55, minMajor: 4,
    choices: [
      { label: '上前看货', outcomes: [
        { weight: 55, text: '摊上摆的都是旧物,每一件都带着一个人的味道。', effects: [{ type: 'equipment', minQualityRank: 4 }, { type: 'buff', id: 'insight' }] },
        { weight: 45, text: '你走近时摊主转过头 —— 他没有脸。你退了三步。', effects: [{ type: 'buff', id: 'poison' }] }
      ] },
      { label: '不看了', isDefault: true, outcomes: [
        { weight: 100, text: '你走开了。第二天再去,那个摊位不在那儿。', effects: [{ type: 'nothing' }] }
      ] }
    ]
  },
  {
    id: 'ev_gambler', title: '赌坊口', text: '赌坊门口有人拉你:「道友手气好,进去玩两把?」',
    tags: ['town', 'fortune'], weight: 70, minMajor: 2,
    choices: [
      { label: '赌一把(押五十灵石)', cost: { stone: 50 }, outcomes: [
        { weight: 40, text: '赢了。庄家的脸很难看。', effects: [{ type: 'stone', tier: 2, amount: 20 }] },
        { weight: 40, text: '输了。五十灵石没影了。', effects: [{ type: 'nothing' }] },
        { weight: 20, text: '你看出他们的手法,当场拆穿。他们赔了你两倍。', effects: [{ type: 'stone', tier: 3, amount: 15 }, { type: 'buff', id: 'focus' }] }
      ] },
      { label: '不赌', isDefault: true, outcomes: [
        { weight: 100, text: '你摇摇头走开了。身后吆喝声还在。', effects: [{ type: 'nothing' }] }
      ] }
    ]
  },
  {
    id: 'ev_rainshelter', title: '避雨', text: '山雨骤至,你躲进一间空了多年的山神庙。',
    tags: ['general', 'mountain'], weight: 85,
    choices: [
      { label: '在庙里住一夜', outcomes: [
        { weight: 70, text: '夜里梦见有人在神像前上香,醒来时香炉里真有一炷香。', effects: [{ type: 'exp', secs: 350 }, { type: 'buff', id: 'blessed' }] },
        { weight: 30, text: '半夜神像的眼睛转了一下。你没睡好。', effects: [{ type: 'buff', id: 'poison' }] }
      ] },
      { label: '冒雨继续赶路', isDefault: true, outcomes: [
        { weight: 60, text: '你冒雨走了十里,雨停了,天上出现两道虹。', effects: [{ type: 'exp', secs: 400 }] },
        { weight: 40, text: '雨里走了半夜,第二天发起热来。', effects: [{ type: 'buff', id: 'injury' }] }
      ] }
    ]
  },
  {
    id: 'ev_brokensword', title: '折剑', text: '路边插着一柄折了半截的剑,剑身上有人用刀刻了两个名字,后一个被划掉了。',
    tags: ['battle', 'karma'], weight: 70, minMajor: 2,
    choices: [
      { label: '拔出来带走', outcomes: [
        { weight: 60, text: '剑是断的,但断口上还留着一股剑意。', effects: [{ type: 'equipment', minQualityRank: 3 }, { type: 'exp', secs: 400 }] },
        { weight: 40, text: '拔不动。你换了好几个姿势,剑还是钉在那儿。', effects: [{ type: 'exp', secs: 300 }] }
      ] },
      { label: '把后一个名字刻回去', isDefault: true, outcomes: [
        { weight: 100, text: '你刻完就走了。剑上的两个名字并排站着。', effects: [{ type: 'buff', id: 'blessed' }, { type: 'exp', secs: 600 }] }
      ] }
    ]
  },
  {
    id: 'ev_mistwater', title: '水面的字', text: '晨雾把湖面盖住了,雾上却浮着一行散不掉的字。',
    tags: ['waterside', 'water', 'general'], weight: 55, minMajor: 4,
    choices: [
      { label: '读它', outcomes: [
        { weight: 65, text: '那是一句没头没尾的话,但恰好补上了你的一处想不通。', effects: [{ type: 'exp', secs: 1000 }, { type: 'buff', id: 'insight' }] },
        { weight: 35, text: '字在你读完前散了。你只记住半个。', effects: [{ type: 'exp', secs: 400 }] }
      ] },
      { label: '等雾散', isDefault: true, outcomes: [
        { weight: 100, text: '雾散了,字也没了。湖面平得像镜子。', effects: [{ type: 'nothing' }] }
      ] }
    ]
  },

  // ── 后段补池:minMajor 5~9,给 void/karma/fortune 三个池子续上高境界的场次 ──
  {
    id: 'ev_ashbowl', title: '化缘的碗', text: '洞府门前摆着一只粗陶碗,碗底压着半句偈:「结个善缘。」',
    tags: ['karma', 'fortune', 'general'], weight: 55, minMajor: 5,
    choices: [
      { label: '放一把灵石进碗', outcomes: [
        { weight: 70, text: '碗底浮出一粒丹。成色不新,火候极老。', effects: [{ type: 'pill', id: 'p_taixi', amount: 1 }] },
        { weight: 30, text: '碗没动。风把偈语翻了个面:「谢过了。」', effects: [{ type: 'nothing' }] }
      ] },
      { label: '对着碗行一礼', isDefault: true, outcomes: [
        { weight: 100, text: '你行完礼抬头,碗已经不见了。门槛上有新鲜脚印。', effects: [{ type: 'exp', secs: 500 }] }
      ] }
    ]
  },
  {
    id: 'ev_oralaw', title: '律下的影子', text: '法场边的石阶上跪着一道影子。没有身子,只有影子在磕头。',
    tags: ['void', 'karma', 'general'], weight: 50, minMajor: 6,
    choices: [
      { label: '替它问一句罪名', outcomes: [
        { weight: 55, text: '「私藏人间一年。」影子说完就散了。石阶上留着一枚旧钱。', effects: [{ type: 'material', id: 'ore', amount: 10 }, { type: 'exp', secs: 500 }] },
        { weight: 45, text: '「问罪者,同罪。」律音落在你肩上,沉了三分。', effects: [{ type: 'buff', id: 'injury' }, { type: 'exp', secs: 400 }] }
      ] },
      { label: '绕开石阶', isDefault: true, outcomes: [
        { weight: 100, text: '你从阶下绕过去。影子还在磕头,一声比一声轻。', effects: [{ type: 'exp', secs: 250 }] }
      ] }
    ]
  },
  {
    id: 'ev_starmail', title: '星驿', text: '崖顶立着一座小驿站,匾上写着「星驿」。守驿的老仆抬抬下巴:「要寄,就写真话。」',
    tags: ['void', 'fortune', 'general'], weight: 45, minMajor: 7,
    choices: [
      { label: '写一封信投进去', outcomes: [
        { weight: 50, text: '三个月后,你在千里之外收到回信。字迹陌生,句句对症。', effects: [{ type: 'exp', secs: 1200 }, { type: 'buff', id: 'insight' }] },
        { weight: 50, text: '信投进去就没影了。投信口深处传来一声极远的笑。', effects: [{ type: 'exp', secs: 600 }] }
      ] },
      { label: '看看就走', isDefault: true, outcomes: [
        { weight: 100, text: '你在柜前站了一会儿。柜板上有前人刻的小字:「回信要等。」', effects: [{ type: 'exp', secs: 350 }] }
      ] }
    ]
  },
  {
    id: 'ev_guixubell', title: '归墟的钟', text: '海雾深处悬着一口黑钟,无楼、无绳、无款识。渔人指了指:「别数它的声。」',
    tags: ['void', 'ghost', 'general'], weight: 40, minMajor: 8,
    choices: [
      { label: '击响它', outcomes: [
        { weight: 60, text: '钟声不动,水先动了。你退了三步,怀里多了一块沉水的铁。', effects: [{ type: 'material', id: 'ore', amount: 18 }, { type: 'exp', secs: 800 }] },
        { weight: 40, text: '钟没响。响的是你自己的骨头,嗡嗡的,三天才停。', effects: [{ type: 'buff', id: 'wound_heavy' }, { type: 'exp', secs: 500 }] }
      ] },
      { label: '退回雾外', isDefault: true, outcomes: [
        { weight: 100, text: '你在雾外守到天明。钟自鸣了一声,又静了。', effects: [{ type: 'exp', secs: 400 }] }
      ] }
    ]
  },
  {
    id: 'ev_immdalao', title: '仙府的门房', text: '仙府门房探出半个身子:「拜访谁?」你报了名号,他翻了翻名册。「没你。三百年前有你。」',
    tags: ['karma', 'fortune', 'general'], weight: 45, minMajor: 8,
    choices: [
      { label: '问那个三百年前的自己', outcomes: [
        { weight: 55, text: '「来晚了。」他合上名册,塞给你一件门里用不上的旧物。', effects: [{ type: 'equipment', minQualityRank: 5 }, { type: 'exp', secs: 600 }] },
        { weight: 45, text: '名册上那一页是空的。他盯着你看了很久,关了窗。', effects: [{ type: 'exp', secs: 800 }] }
      ] },
      { label: '转身告辞', isDefault: true, outcomes: [
        { weight: 100, text: '「慢走。」他还在翻名册。你走出去很远,还能听见纸页声。', effects: [{ type: 'exp', secs: 300 }] }
      ] }
    ]
  },
  {
    id: 'ev_karmabridge', title: '断桥的一头', text: '断桥边坐着个老修士,手里攥着钱簿:「捐一文,记一德。」',
    tags: ['karma', 'general'], weight: 60, minMajor: 5,
    choices: [
      { label: '捐十块灵石', hint: '需灵石 10', cost: { stone: 10 }, outcomes: [
        { weight: 75, text: '他在你名字后头画了个圈。桥好像没那么断了。', effects: [{ type: 'buff', id: 'blessed' }, { type: 'exp', secs: 400 }] },
        { weight: 25, text: '他收了钱就睡着了。钱簿上名字密密麻麻,没有他的。', effects: [{ type: 'exp', secs: 300 }] }
      ] },
      { label: '不捐,扶他一把', isDefault: true, outcomes: [
        { weight: 100, text: '你把他扶到背风处。他没谢你,只是把桥那头的雾看散了一角。', effects: [{ type: 'exp', secs: 350 }] }
      ] }
    ]
  },
  {
    id: 'ev_voidfisher', title: '钓星星的人', text: '有人把钓竿甩进了夜空,线垂到半空就不见了。「钓星星?」「钓丢在上头的念头。」',
    tags: ['void', 'water', 'fortune'], weight: 45, minMajor: 7,
    choices: [
      { label: '帮他扯住钓线', outcomes: [
        { weight: 50, text: '线沉得很。你们合力拽上来一颗哑光的星,他分了你一角。', effects: [{ type: 'material', id: 'ore', amount: 16 }, { type: 'stone', tier: 6, amount: 15 }] },
        { weight: 50, text: '线断了。他叹口气:「又跑了一个。」你心头忽然一空。', effects: [{ type: 'exp', secs: 700 }] }
      ] },
      { label: '在旁边看他钓', isDefault: true, outcomes: [
        { weight: 100, text: '他钓了一夜,上来三颗星,两颗是假的。天亮他就走了,竿都没收。', effects: [{ type: 'exp', secs: 400 }] }
      ] }
    ]
  },
  {
    id: 'ev_woundmirror', title: '照伤的镜', text: '破庙里立着半面铜镜。老尼合掌:「照伤不照脸,施主想清楚再照。」',
    tags: ['karma', 'ghost', 'general'], weight: 50, minMajor: 6,
    choices: [
      { label: '伸手摸镜里那道疤', outcomes: [
        { weight: 60, text: '疤在你手上烫了一下。镜里的自己收回了手,比你快半拍。', effects: [{ type: 'buff', id: 'injury' }, { type: 'exp', secs: 900 }] },
        { weight: 40, text: '镜面凉得像水。疤是别人的,你替他疼了三日,也替他记起一个名字。', effects: [{ type: 'exp', secs: 1300 }] }
      ] },
      { label: '转过身不看', isDefault: true, outcomes: [
        { weight: 100, text: '镜子里有东西替你看完了。你出门时,庙里的烛自己灭了。', effects: [{ type: 'exp', secs: 350 }] }
      ] }
    ]
  },
  {
    id: 'ev_fortunegourd', title: '倒不完的葫芦', text: '路边的草棚下挂只葫芦,写着「自取」。倒出来的酒总是恰好一口。',
    tags: ['fortune', 'general'], weight: 65, minMajor: 5,
    choices: [
      { label: '喝一口', outcomes: [
        { weight: 70, text: '酒入喉,一周的疲乏散了大半。葫芦轻了一分。', effects: [{ type: 'buff', id: 'vital' }, { type: 'exp', secs: 300 }] },
        { weight: 30, text: '第二口是空的,第三口是苦的。棚上的字原来是「自取,勿贪」。', effects: [{ type: 'buff', id: 'poison' }] }
      ] },
      { label: '只把葫芦扶正', isDefault: true, outcomes: [
        { weight: 100, text: '你把它挂稳了。走出一里地,风里还有酒香。', effects: [{ type: 'exp', secs: 250 }] }
      ] }
    ]
  },
  {
    id: 'ev_immortchild', title: '仙童问路', text: '一个仙童拦路问:「人间往哪走?」他背后没有来路,脚下没有影子。',
    tags: ['karma', 'void', 'general'], weight: 40, minMajor: 9,
    choices: [
      { label: '给他指人间的路', outcomes: [
        { weight: 60, text: '「多谢。」他顺着方向走进云里。云合上之前,落下一枚丹。', effects: [{ type: 'pill', id: 'p_zhenpo', amount: 1 }] },
        { weight: 40, text: '他走了一半回头:「你说的人间,是你的人间。」然后他往另一头去了。', effects: [{ type: 'exp', secs: 1500 }] }
      ] },
      { label: '反问他从哪来', isDefault: true, outcomes: [
        { weight: 100, text: '他不答,摊开掌心——一枚很旧的棋子。你认得这种棋。你没有说。', effects: [{ type: 'buff', id: 'insight' }, { type: 'exp', secs: 500 }] }
      ] }
    ]
  },
  {
    id: 'ev_wuhundeng', title: '引魂灯还亮', text: '乱葬岗边一盏灯还亮着,灯罩上写着个名字。守灯的老妇说:「人没回来,灯不能灭。」',
    tags: ['ghost', 'karma', 'fortune'], weight: 50, minMajor: 6,
    choices: [
      { label: '替她守一夜灯', outcomes: [
        { weight: 65, text: '后半夜来了个影子,在灯前站了很久,朝你拱了拱手。', effects: [{ type: 'buff', id: 'blessed' }, { type: 'exp', secs: 500 }] },
        { weight: 35, text: '影子没来。天亮时老妇添了三次油,一次比一次慢。', effects: [{ type: 'exp', secs: 700 }] }
      ] },
      { label: '添一勺油就走', isDefault: true, outcomes: [
        { weight: 100, text: '油添满了。老妇往你手里塞了把炒豆,说路上吃。', effects: [{ type: 'stone', tier: 2, amount: 10 }] }
      ] }
    ]
  },
  {
    id: 'ev_voidmarket', title: '虚市开门', text: '裂缝里开了半条街,幌子全是倒着挂的。守门人伸手:「进市不收钱,收一句话。」',
    tags: ['void', 'town', 'general'], weight: 45, minMajor: 8,
    choices: [
      { label: '交出一句真话', outcomes: [
        { weight: 55, text: '话一出口就化作光被收走了。你在市里换到一株仙家灵草。', effects: [{ type: 'material', id: 'herb', amount: 15 }, { type: 'exp', secs: 700 }] },
        { weight: 45, text: '守门人摇头:「这句你说得太熟。」你被请出市,耳朵嗡了三天。', effects: [{ type: 'buff', id: 'wound_light' }] }
      ] },
      { label: '不进,在缝外看看', isDefault: true, outcomes: [
        { weight: 100, text: '市里人来人往,说的都是倒装的话。你听了半炷香,竟听懂了一句。', effects: [{ type: 'exp', secs: 600 }] }
      ] }
    ]
  },

  // ── 坊市倒卖:贪 or 稳的两面 —— 一场「卖」,一场「收」。灵石一律带 tier,随阶伸缩 ──
  {
    id: 'ev_hawkgoods', title: '货担上的好东西', text: '货郎掀开担子,压低声音:「识货的,这批只想卖懂行的。」',
    tags: ['town', 'general'], weight: 65, minMajor: 2,
    choices: [
      { label: '抬着价,等懂行的来', outcomes: [
        { weight: 50, text: '真有懂行的来。他没还价,数钱的手都很痛快。', effects: [{ type: 'stone', tier: 4, amount: 25 }] },
        { weight: 50, text: '等到收市也无人问津,末了贱价给了收旧货的。', effects: [{ type: 'stone', tier: 2, amount: 12 }] }
      ] },
      { label: '按市价立刻出清', isDefault: true, outcomes: [
        { weight: 100, text: '钱货两清。货郎拱手:「下回还寻你。」', effects: [{ type: 'stone', tier: 3, amount: 15 }] }
      ] }
    ]
  },
  {
    id: 'ev_warehouse', title: '压库的丹料', text: '药铺掌柜四下看了看:「这批货压在库里,整批拿走,价钱好说。」',
    tags: ['town', 'general'], weight: 60, minMajor: 2,
    choices: [
      { label: '整批吃进(需灵石 150)', cost: { stone: 150 }, outcomes: [
        { weight: 60, text: '成色确实好。你雇了辆车,才勉强拉得动。', effects: [{ type: 'material', id: 'herb', amount: 24 }, { type: 'material', id: 'ore', amount: 14 }] },
        { weight: 40, text: '回去开箱才发现,底下半箱受了潮。', effects: [{ type: 'material', id: 'herb', amount: 10 }] }
      ] },
      { label: '只挑一小撮试试', isDefault: true, outcomes: [
        { weight: 100, text: '掌柜也不恼,包了小小一包递过来。', effects: [{ type: 'material', id: 'herb', amount: 6 }] }
      ] }
    ]
  },

  // ── 回响:奇缘链走到尾(含断缘)之后,世界悄悄变过的样子 ──
  // 不带 CHAIN_TAG、走普通池;requireChainDone 指向各自的链。
  // minMajor 参考各链首程;weight 与现表同档。
  {
    id: 'ev_echo_wenxin', title: '问心之后',
    text: '山道旁如今立着一块小碑,刻的还是那道问题。路过的人,都在低声作答。',
    tags: ['general', 'karma'], minMajor: 1, weight: 50, requireChainDone: 'ch_wenxin',
    choices: [
      { label: '把自己的答案刻上去', isDefault: true, outcomes: [
        { weight: 1, text: '你刻完就走。碑记下了,风也记下了。', effects: [{ type: 'exp', secs: 600 }] }
      ] },
      { label: '等一个答题的人', outcomes: [
        { weight: 60, text: '来了位少年。他答得笨拙,却答得真。你陪他站了一炷香。', effects: [{ type: 'buff', id: 'blessed' }] },
        { weight: 40, text: '等到天黑也没人来。你把碑上的苔擦了擦。', effects: [{ type: 'material', id: 'herb', amount: 8 }] }
      ] }
    ]
  },
  {
    id: 'ev_echo_lake', title: '空潭',
    text: '沉璧寒潭的剑鸣停了。潭边多了几道新凿的刻痕,像有人在学那道剑鸣。',
    tags: ['general', 'water'], minMajor: 3, weight: 50, requireChainDone: 'ch_lake',
    choices: [
      { label: '下水看那些刻痕', outcomes: [
        { weight: 70, text: '水底的断口已被磨平。剑走了,潭空了。', effects: [{ type: 'exp', secs: 700 }] },
        { weight: 30, text: '潭水极冷。你捞上一枚旧鞘,替它埋在了岸上。', effects: [{ type: 'material', id: 'ore', amount: 10 }, { type: 'buff', id: 'injury' }] }
      ] },
      { label: '在岸边守一夜', isDefault: true, outcomes: [
        { weight: 1, text: '夜里剑鸣又起了一声。只一声,像道别。', effects: [{ type: 'buff', id: 'insight' }] }
      ] }
    ]
  },
  {
    id: 'ev_echo_bei', title: '北路的矮墙',
    text: '北去的路上多了一面矮墙,砌的全是碎碑石。墙下有人在歇脚。',
    tags: ['general', 'wild'], minMajor: 2, weight: 50, requireChainDone: 'ch_bei',
    choices: [
      { label: '也添一块石头', isDefault: true, outcomes: [
        { weight: 1, text: '墙高了一寸。往北的人看见了,就知道有人到过。', effects: [{ type: 'exp', secs: 800 }] }
      ] },
      { label: '问歇脚人墙是谁砌的', outcomes: [
        { weight: 60, text: '「一个背碑的。」他说,「碑上什么都没刻 —— 他自己说的。」', effects: [{ type: 'buff', id: 'blessed' }] },
        { weight: 40, text: '那人摇头不知。你摸了摸墙,石头都是温的。', effects: [{ type: 'buff', id: 'insight' }] }
      ] }
    ]
  },
  {
    id: 'ev_echo_lamp', title: '第十八代守灯人',
    text: '山道尽头的灯还亮着。守灯的换了个人,是个孩子,添油的动作很生。',
    tags: ['general', 'ghost'], minMajor: 2, weight: 45, requireChainDone: 'ch_lamp',
    choices: [
      { label: '教他添油的规矩', outcomes: [
        { weight: 70, text: '「灯不能灭。」他记住了。你走时,灯比来时亮。', effects: [{ type: 'exp', secs: 600 }] },
        { weight: 30, text: '孩子学得快。他问:「要是灯油尽了,守的人该干什么?」你没答上来。', effects: [{ type: 'buff', id: 'insight' }] }
      ] },
      { label: '递上一壶灯油', isDefault: true, outcomes: [
        { weight: 1, text: '他收了,郑重还你半壶:「规矩,不能白拿。」', effects: [{ type: 'material', id: 'herb', amount: 10 }] }
      ] }
    ]
  },
  {
    id: 'ev_echo_debt', title: '销账的摊子',
    text: '集市上多了个摊子,收旧账,也销旧账。摊主不问来历,只验笔迹。',
    tags: ['general', 'town'], minMajor: 3, weight: 50, requireChainDone: 'ch_debt',
    choices: [
      { label: '摊开手写一个字', outcomes: [
        { weight: 60, text: '「不是你的债。」他摆手,「写得挺像,回去吧。」', effects: [{ type: 'exp', secs: 500 }] },
        { weight: 40, text: '「还有一笔没清。」他收了摊就走,你追不上。', effects: [{ type: 'buff', id: 'injury' }] }
      ] },
      { label: '什么都不写,只看着', isDefault: true, outcomes: [
        { weight: 1, text: '他也不催。收摊时说:「不欠的人,才敢空手看。」', effects: [{ type: 'buff', id: 'insight' }] }
      ] }
    ]
  },
  {
    id: 'ev_echo_song', title: '人人会唱的调子',
    text: '山风里那九个字,如今山脚的人都会唱。唱的人不知道来历,只知道押韵。',
    tags: ['general', 'fortune'], minMajor: 1, weight: 50, requireChainDone: 'ch_song',
    choices: [
      { label: '跟着唱一遍', outcomes: [
        { weight: 65, text: '你唱完,风把最后一句还给了你 —— 是你当年填的那句。', effects: [{ type: 'exp', secs: 700 }] },
        { weight: 35, text: '你唱岔了一个字。风没有纠正,它如今宽容得很。', effects: [{ type: 'buff', id: 'blessed' }] }
      ] },
      { label: '只听,不唱', isDefault: true, outcomes: [
        { weight: 1, text: '九个字唱到山脚就变了调。每支都像,每支都不是。', effects: [{ type: 'buff', id: 'insight' }] }
      ] }
    ]
  },
  {
    id: 'ev_echo_well', title: '填平的井',
    text: '枯井被填了,土堆得整整齐齐。井口立了块新碑:「底下有人应。」',
    tags: ['general', 'mountain'], minMajor: 2, weight: 45, requireChainDone: 'ch_well',
    choices: [
      { label: '读碑,添一捧土', isDefault: true, outcomes: [
        { weight: 1, text: '土落下去,没有回声。这一次,是到底了。', effects: [{ type: 'exp', secs: 900 }] }
      ] },
      { label: '守着看谁来添土', outcomes: [
        { weight: 55, text: '来了位老妇,添完土朝井底福了一身。你学她,福了回去。', effects: [{ type: 'buff', id: 'blessed' }] },
        { weight: 45, text: '半日无人。风把碑上的字吹浅了些,你伸手描了描。', effects: [{ type: 'material', id: 'ore', amount: 8 }] }
      ] }
    ]
  },
  {
    id: 'ev_echo_mirror', title: '渡口的铜镜',
    text: '那面铜镜换了地方,挂在渡口,供人整理衣冠。镜里的人影,总比人多一个。',
    tags: ['general', 'void'], minMajor: 3, weight: 40, requireChainDone: 'ch_mirror',
    choices: [
      { label: '多看一眼那个多的', outcomes: [
        { weight: 60, text: '他也在整理衣冠。你们互相让了让,各自上船。', effects: [{ type: 'exp', secs: 600 }] },
        { weight: 40, text: '你看得太久。船开时,岸上多站着一个没上船的。', effects: [{ type: 'buff', id: 'injury' }] }
      ] },
      { label: '照常整理衣冠', isDefault: true, outcomes: [
        { weight: 1, text: '你梳好头发,下船去了。身后传来一声极轻的笑。', effects: [{ type: 'buff', id: 'insight' }] }
      ] }
    ]
  },

  // ── 归墟余域(2026-10 扩充):归墟水退之后的事。高阶池,短句、对话收束 ──

  // —— 回响二响:问心碑立到了归墟之外;铜镜也只剩最后一面 ——
  {
    id: 'ev_echo_question2', title: '同一个问题',
    text: '归墟之外竟也立着那块碑。碑前有人问你当年刻下的问题。你张口要答,听见问话的,也是你自己的声音。',
    tags: ['general', 'karma'], minMajor: 9, weight: 40, requireChainDone: 'ch_wenxin',
    choices: [
      { label: '把当年的答案再答一遍', outcomes: [
        { weight: 1, text: '答完,两个声音合成一个。碑上的苔动了动,像点头。', effects: [{ type: 'exp', secs: 1200 }] }
      ] },
      { label: '这次,换个答案', isDefault: true, outcomes: [
        { weight: 60, text: '新答案出口,你自己先愣了 —— 原来人真的会变。', effects: [{ type: 'buff', id: 'blessed' }] },
        { weight: 40, text: '新旧两个答案在心里打成一团,你按着胸口走了半程。', effects: [{ type: 'buff', id: 'injury' }] }
      ] }
    ]
  },
  {
    id: 'ev_echo_mirror2', title: '最后一面镜子',
    text: '未名之墟的边缘,立着一面完整的铜镜。镜里的人不模仿你,只朝你拱手,像是道别。',
    tags: ['void', 'ghost'], minMajor: 10, weight: 40, requireChainDone: 'ch_mirror',
    choices: [
      { label: '也朝他拱手', outcomes: [
        { weight: 60, text: '你们各退一步,转身,各走各的。', effects: [{ type: 'exp', secs: 1200 }] },
        { weight: 40, text: '你手抬到一半,镜里的人已经放下了。你替他累。', effects: [{ type: 'buff', id: 'wound_light' }] }
      ] },
      { label: '背过身去,不照', isDefault: true, outcomes: [
        { weight: 1, text: '身后传来极轻的一声笑,像镜子松了口气。', effects: [{ type: 'buff', id: 'insight' }] }
      ] }
    ]
  },

  // —— 余域日常六场(每区两场:倒淌的河/拦路的旧我、销名册/无人集市、最后一盏灯/漂来的名字)——
  {
    id: 'ev_backflow', title: '倒淌的河',
    text: '坠虚古渡外,河水往西流,流回天上去。搁浅的泥里,露出许多年前沉下的东西。',
    tags: ['water', 'void'], minMajor: 9, weight: 50,
    choices: [
      { label: '顺水走一程', outcomes: [
        { weight: 60, text: '水把你托向上游,省了半月脚力。', effects: [{ type: 'exp', secs: 1500 }] },
        { weight: 40, text: '逆水撞进经脉,你在岸边呕了半日才站起。', effects: [{ type: 'buff', id: 'wound_heavy' }] }
      ] },
      { label: '在泥里翻翻', isDefault: true, outcomes: [
        { weight: 60, text: '翻出一块旧界牌,背面刻着不认识的名字,牌还温着。', effects: [{ type: 'stone', tier: 11, amount: 25 }] },
        { weight: 40, text: '满手烂泥,只摸到几根泡不烂的灵草。', effects: [{ type: 'material', id: 'herb', amount: 8 }] }
      ] }
    ]
  },
  {
    id: 'ev_oldme', title: '拦路的旧我',
    text: '潮生故城门口,一个人拦住路。他长着你三百年前的脸,说话也是你的口气:「路是我的。你,是后来的。」',
    tags: ['battle', 'karma'], minMajor: 9, weight: 45,
    choices: [
      { label: '与他分个高下', outcomes: [
        { weight: 60, text: '打赢了。你从他身上摸出一件旧物 —— 是你当年丢过的那件。', effects: [{ type: 'equipment', minQualityRank: 5 }] },
        { weight: 40, text: '他比你还记得你的旧招。你带伤夺路,他没追。', effects: [{ type: 'buff', id: 'injury' }] }
      ] },
      { label: '侧身,把路让给他', isDefault: true, outcomes: [
        { weight: 1, text: '他愣住,反倒先让开了:「……后来的,先走。」', effects: [{ type: 'exp', secs: 1200 }] }
      ] }
    ]
  },
  {
    id: 'ev_namelessbook', title: '销名册',
    text: '一名执律吏摊开墨册:「你的名字在归墟里泡淡了。重新落一次册,按规矩,收笔资。」',
    tags: ['town', 'karma'], minMajor: 10, weight: 45,
    choices: [
      { label: '交笔资,重新落名', hint: '需灵石 300', cost: { stone: 300 }, outcomes: [
        { weight: 70, text: '名字落回册上,他盖了印。你周身一定,像被什么重新认了回去。', effects: [{ type: 'buff', id: 'blessed' }] },
        { weight: 30, text: '墨是劣墨,名字写上又洇开。他合册:「再淡些,也就不必登了。」石不退。', effects: [{ type: 'buff', id: 'wound_light' }] }
      ] },
      { label: '不签,淡着也好', isDefault: true, outcomes: [
        { weight: 1, text: '你摆手。他倒恭敬:「淡到没了,就自由了。」', effects: [{ type: 'buff', id: 'insight' }] }
      ] }
    ]
  },
  {
    id: 'ev_silentmarket', title: '无人集市',
    text: '一条集市开着,摊主和客人都是石像。摊上的货齐整,价牌只刻三个字:留句话。',
    tags: ['ghost', 'town'], minMajor: 10, weight: 45,
    choices: [
      { label: '留下一句话拿货', outcomes: [
        { weight: 55, text: '你说完,摊上的灵石自己落进你袋里。石像的嘴角,像高了一分。', effects: [{ type: 'stone', tier: 10, amount: 40 }] },
        { weight: 45, text: '话出口,石像的眼珠齐齐转过来。你退得很快,手心发凉。', effects: [{ type: 'buff', id: 'poison' }] }
      ] },
      { label: '什么也不留,逛一圈就走', isDefault: true, outcomes: [
        { weight: 1, text: '石像们不动。你走时,身后像有一句没听清的谢。', effects: [{ type: 'exp', secs: 900 }] }
      ] }
    ]
  },
  {
    id: 'ev_lastlamp', title: '最后一盏灯',
    text: '天地尽头一盏灯。守灯老人说:「过了这盏,就没路,也没名字了。客官,还往前?」',
    tags: ['ghost', 'void'], minMajor: 11, weight: 40,
    choices: [
      { label: '往前', outcomes: [
        { weight: 55, text: '你从灯下走过,影子留在了灯里。人,轻了。', effects: [{ type: 'exp', secs: 2000 }] },
        { weight: 45, text: '走了一夜,又走回灯下。老人像早料到,给你盛了碗热汤。', effects: [{ type: 'buff', id: 'injury' }] }
      ] },
      { label: '在灯下歇一夜', isDefault: true, outcomes: [
        { weight: 1, text: '老人拨了拨灯芯。那一夜,你什么梦都没做。', effects: [{ type: 'buff', id: 'insight' }] }
      ] }
    ]
  },
  {
    id: 'ev_driftname', title: '漂来的名字',
    text: '未名之墟的水面上漂着无数名字,捞起一个,或许是你的,或许是别人的。',
    tags: ['void', 'fortune'], minMajor: 11, weight: 45,
    choices: [
      { label: '捞一个看看', outcomes: [
        { weight: 55, text: '捞起的名字你认得 —— 是个早该忘了的故人。你替他,把名字埋了。', effects: [{ type: 'buff', id: 'blessed' }] },
        { weight: 45, text: '名字一上岸就化进你影子里,沉得你几日不爱说话。', effects: [{ type: 'buff', id: 'wound_heavy' }] }
      ] },
      { label: '不捞,看它们漂', isDefault: true, outcomes: [
        { weight: 1, text: '名字们漂过灯影,一河的灯,都不照你。', effects: [{ type: 'exp', secs: 1000 }] }
      ] }
    ]
  },

  // ── 道统赠予:loot/event/trial 三类来路里的「际遇偶得」兑现场。
  //    每场都把功法发在**所有选项的所有结果**上 —— 际遇是 once,若某条路领不到,
  //    这部功法就永远拿不到了(见 core/gongfaGain 的来路补齐)。
  {
    id: 'ev_shixu', title: '拾荒的老人',
    text: '城郊废窑边,一个拾荒老人蹲在碎瓦里翻拣,出手极准 —— 一眼就知哪片值钱。',
    tags: ['town', 'fortune', 'general'], minMajor: 3, once: true, weight: 60,
    choices: [
      { label: '替他翻一下午', isDefault: true, outcomes: [
        { weight: 100, text: '日头偏西,他把一册手抄塞给你:「记身边一切可拾可用之物 —— 这叫拾须。」', effects: [{ type: 'gongfa', id: 'gf_shixu' }] }
      ] },
      { label: '抢在他前头把好的挑走', outcomes: [
        { weight: 60, text: '他没拦你,只在你弯腰时用拐杖敲了下你后腰:「眼力给你,贪心留着自己受用。」', effects: [{ type: 'gongfa', id: 'gf_shixu' }, { type: 'buff', id: 'injury' }] },
        { weight: 40, text: '你挑了半天,他摇摇头,把那卷手抄丢过来:「拿去吧。反正你也只会挑这些。」', effects: [{ type: 'gongfa', id: 'gf_shixu' }] }
      ] }
    ]
  },
  {
    id: 'ev_wangyou', title: '饮露散人',
    text: '山泉边坐着个散人,捧一只空杯。他说他不吃东西,只饮露 —— 也从不卖什么。',
    tags: ['mountain', 'water', 'general'], minMajor: 4, once: true, weight: 55,
    choices: [
      { label: '陪他坐了三天', isDefault: true, outcomes: [
        { weight: 100, text: '第三天露水落进杯子,他把杯子推给你:「不争杀伤,只求磨死对手 —— 这是忘忧。」', effects: [{ type: 'gongfa', id: 'gf_wangyou' }] }
      ] },
      { label: '开口就讨那篇法诀', outcomes: [
        { weight: 100, text: '他也不恼,先让你在泉边吹了一夜冷风。天亮时递法诀:「记着这一夜,再谈忘忧。」', effects: [{ type: 'gongfa', id: 'gf_wangyou' }, { type: 'buff', id: 'wound_light' }] }
      ] }
    ]
  },
  {
    id: 'ev_lianhuan', title: '台下的手札',
    text: '擂台上你连胜三场。下台时,人群里有人往你袖中塞了一卷东西,转身就不见了。',
    tags: ['battle', 'town', 'general'], minMajor: 4, once: true, weight: 55,
    choices: [
      { label: '当场展开来看', isDefault: true, outcomes: [
        { weight: 100, text: '是部手札,头一页写着「一招收不住,就再来一招」—— 连环手札。', effects: [{ type: 'gongfa', id: 'gf_lianhuan' }] }
      ] },
      { label: '先追上去把赏钱还他', hint: '需灵石 200', cost: { stone: 200 }, outcomes: [
        { weight: 100, text: '人没追到,倒是把赏钱散给了台下的看客。回来再看那卷 —— 招式更顺了。', effects: [{ type: 'gongfa', id: 'gf_lianhuan' }] }
      ] }
    ]
  },
  {
    id: 'ev_jinmie', title: '最后一击',
    text: '崖上只有一个人,背影对着你:「烬灭一脉,只剩我一个了。你接我一击,这一道就不算断。」',
    tags: ['karma', 'battle', 'general'], minMajor: 6, once: true, weight: 50,
    choices: [
      { label: '受他一击', isDefault: true, outcomes: [
        { weight: 100, text: '那一击你没接住,倒在地上吐了血。他把自己烧成了灰,灰里剩下一句「毕其功于一击」。', effects: [{ type: 'gongfa', id: 'gf_jinmie' }, { type: 'buff', id: 'injury' }] }
      ] },
      { label: '劝他别死', outcomes: [
        { weight: 100, text: '他笑了笑,还是烧了:「不绝的是道,不是我。」火光里落下一卷烬灭一击。', effects: [{ type: 'gongfa', id: 'gf_jinmie' }, { type: 'buff', id: 'insight' }] }
      ] }
    ]
  },
  {
    id: 'ev_shicha', title: '看得太清的人',
    text: '破屋里坐着个闭眼的人,面前摊着一卷书,书页上没有一个字。他说:「你若睁眼看它,就再也闭不上。」',
    tags: ['ghost', 'karma', 'general'], minMajor: 6, once: true, weight: 50,
    choices: [
      { label: '睁眼看它', isDefault: true, outcomes: [
        { weight: 100, text: '字全涌进眼里 —— 是识察录。你也从此看清了太多,头疼了半月。', effects: [{ type: 'gongfa', id: 'gf_shicha' }, { type: 'buff', id: 'injury' }] }
      ] },
      { label: '问他为何闭着眼', outcomes: [
        { weight: 100, text: '「因为看得太清的,多半死得早。」他把书卷过来,替你合上:「拿去,慢慢地看。」', effects: [{ type: 'gongfa', id: 'gf_shicha' }] }
      ] }
    ]
  },
  {
    id: 'ev_wangdu', title: '濒死时的一卷',
    text: '你伏在血里,一口气提不上来。眼前忽然浮出一卷残破的书,像有人俯身递来:「拿着,就还你一口气。」',
    tags: ['ghost', 'void', 'general'], minMajor: 6, once: true, weight: 50,
    choices: [
      { label: '伸手接住', isDefault: true, outcomes: [
        { weight: 100, text: '书落进手里的同时你咳出一口血,命算是吊住了 —— 忘渡残卷,窥生死之河。', effects: [{ type: 'gongfa', id: 'gf_wangdu' }, { type: 'buff', id: 'wound_heavy' }] }
      ] },
      { label: '摇头,只求速死', outcomes: [
        { weight: 100, text: '那声音叹了口气:「不肯渡,那就自己拿着吧。」残卷塞进你怀里,人走了。', effects: [{ type: 'gongfa', id: 'gf_wangdu' }] }
      ] }
    ]
  },

  // ── 旧人记忆:随行之人同游多了,往事会自己开口(定义在 data/companions.ts,门槛同源) ──
  ...COMPANION_MEMORY_EVENTS,

  // ── 地图专属际遇(P0-5):8 张重点图 × 3 条,靠 lore_<mapId> 标签只在该图抽出 ──
  ...MAP_LORE_EVENTS,

  // ── 关卡异闻(P0-1):主线 21 关 × 10 条 + 支线 12 关 × 5 条,由「异闻格」按 region_lore_<regionId> 抽取 ──
  ...REGION_LORE,

  // ── 同游者个人线的回响(P1-2):链走完,世界留下的那点痕迹 ──
  ...COMPANION_ECHO_EVENTS,

  // ── 山野风土际遇:12 场不锁图的乡野旧事,补行旅途中的人情 ──
  ...FOLK_EVENTS

]

/** 查事件:普通际遇与奇缘链阶段都能查到(引擎只认这一个入口) */
export function eventDef(id: string): EventDef | undefined {
  return EVENTS.find((x) => x.id === id) ?? chainEventDef(id)
}
