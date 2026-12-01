// 山野风土际遇:从各地旧俗、水神、山魈、傩面、悬棺、河灯里化出的 12 场短际遇。
//
// 设计约束:
//   · 只用 EventEffect 白名单,不引入新系统;
//   · 全部挂在既有 tag 上(general/mountain/water/ghost/town/karma/fortune),
//     由际遇池按地图权重抽,不锁死在某一张图;
//   · 每场仍是「贪 or 稳」:有代价选项,也有不拿东西的稳选项。
//
// 与 regionLore 的区别:regionLore 是关卡里的异闻格,必须走进那张图;
// 这里是行旅途中随处可能撞见的乡野事,补的是「这个地方的人怎么活」。

import type { EventDef } from '@/types'

export const FOLK_EVENTS: EventDef[] = [
  {
    id: 'ev_folk_shanjiao', title: '山魈讨名',
    text: '雾里钻出一只独脚山魈,不抢东西,只伸手指着你的嘴:「名字,借一个。」',
    tags: ['mountain', 'ghost', 'general'], weight: 55,
    choices: [
      { label: '报上真名', outcomes: [
        { weight: 60, text: '山魈把你的名字在舌尖滚了一遍,雾竟散了半里。它临走丢下一句:「记下了,下次还你。」', effects: [{ type: 'exp', secs: 240 }, { type: 'buff', id: 'blessed' }] },
        { weight: 40, text: '它借了名就跑。你站在原地,一时想不起自己叫什么,只觉得山里处处都在喊你。', effects: [{ type: 'buff', id: 'injury' }] }
      ] },
      { label: '摇头,不答', isDefault: true, outcomes: [
        { weight: 100, text: '山魈盯了你半晌,从怀里摸出一枚旧铜钱塞过来:「小气。拿去,买路。」', effects: [{ type: 'stone', tier: 2, amount: 12 }] }
      ] }
    ]
  },
  {
    id: 'ev_folk_saltwell', title: '盐井白龙',
    text: '废盐井里盘着一条白龙,井盐堆成小山。它不伤人,只把井栏压得咯吱响。',
    tags: ['water', 'general'], weight: 60,
    choices: [
      { label: '舀一瓢井水', outcomes: [
        { weight: 65, text: '水苦得发涩,咽下去却有一线灵气直沉丹田。井底白龙翻了个身,像笑。', effects: [{ type: 'buff', id: 'vital' }, { type: 'exp', secs: 180 }] },
        { weight: 35, text: '水里有盐晶,割了嗓子。你咳了半天,倒把一口浊气咳了出来。', effects: [{ type: 'buff', id: 'poison' }, { type: 'exp', secs: 120 }] }
      ] },
      { label: '帮它修井栏', isDefault: true, outcomes: [
        { weight: 100, text: '你把断木重新架好,白龙从井口探出半截身子,吐出一小袋井盐:「拿去做菜,别拿去卖。」', effects: [{ type: 'stone', tier: 3, amount: 25 }] }
      ] }
    ]
  },
  {
    id: 'ev_folk_ironox', title: '铁牛镇水',
    text: '河堤上卧着一头铁牛,牛角被摸得发亮,牛腹下刻着「镇」字。水声再大,它也不动。',
    tags: ['water', 'mountain'], weight: 55,
    choices: [
      { label: '摸一摸牛角', outcomes: [
        { weight: 55, text: '牛角里传出一声闷响,像谁在河底应了一句。你掌心发烫,摸出一层细铁砂。', effects: [{ type: 'material', id: 'ore', amount: 5 }] },
        { weight: 45, text: '铁牛忽然低头,牛角挑破你的衣袖。堤下河水退了半尺,像给你让路。', effects: [{ type: 'buff', id: 'wound_light' }, { type: 'exp', secs: 180 }] }
      ] },
      { label: '给牛轴上油', isDefault: true, outcomes: [
        { weight: 100, text: '油顺着牛腿流进土里。守堤的老人说,这牛一年只响一次,你赶上了。', effects: [{ type: 'exp', secs: 300 }] }
      ] }
    ]
  },
  {
    id: 'ev_folk_lamp', title: '河灯借命',
    text: '河面漂来一盏无主河灯,灯芯是黑的,灯纸里却裹着一缕温热的气息。',
    tags: ['water', 'ghost', 'karma'], weight: 60,
    choices: [
      { label: '捞起那盏灯', outcomes: [
        { weight: 55, text: '灯纸一入手就散了,里面是一小把碎银和一根别人的头发。河面有人轻轻叹了口气。', effects: [{ type: 'stone', tier: 3, amount: 22 }, { type: 'buff', id: 'wound_light' }] },
        { weight: 45, text: '灯芯烫了你的手,也烫开了心窍。你忽然想起一个从未见过的名字。', effects: [{ type: 'buff', id: 'insight' }] }
      ] },
      { label: '放一盏自己的灯', isDefault: true, outcomes: [
        { weight: 100, text: '你把灯推回河心,灯顺着水走了很远。岸上有人替你念了一句往生。', effects: [{ type: 'exp', secs: 360 }, { type: 'buff', id: 'blessed' }] }
      ] }
    ]
  },
  {
    id: 'ev_folk_chess', title: '烂柯棋局',
    text: '山洞口摆着一局未收的棋,黑白子都落了灰。两个石人对坐,谁也没抬头。',
    tags: ['mountain', 'fortune', 'void'], minMajor: 3, weight: 50,
    choices: [
      { label: '观棋一局', outcomes: [
        { weight: 100, text: '你看得入神,等回过神,洞口的光已经换了方向。棋子上的灰少了一层。', effects: [{ type: 'exp', secs: 720 }, { type: 'buff', id: 'insight' }] }
      ] },
      { label: '替黑子落一子', outcomes: [
        { weight: 60, text: '石人终于抬头。黑子落处,棋盘裂开一道缝,缝里滚出一枚温热的玉子。', effects: [{ type: 'equipment', minQualityRank: 3 }] },
        { weight: 40, text: '你落错了。白子自己动起来,把你的手背敲出一道青痕。', effects: [{ type: 'buff', id: 'injury' }] }
      ] }
    ]
  },
  {
    id: 'ev_folk_tea', title: '茶马旧道',
    text: '山道上迎面来了一队马帮,铃铛一路响。领头的把马缰一勒:「顺路?捎你一程。」',
    tags: ['town', 'mountain', 'general'], weight: 65,
    choices: [
      { label: '随马帮走一程', outcomes: [
        { weight: 100, text: '马帮走的是老路,避开了两处塌方。到岔口时,领头的塞给你一小袋碎银:「脚钱。」', effects: [{ type: 'exp', secs: 300 }, { type: 'stone', tier: 2, amount: 18 }] }
      ] },
      { label: '买一包老茶', hint: '需灵石 30', cost: { stone: 30 }, outcomes: [
        { weight: 100, text: '茶是老茶,苦后回甘。你分给马帮一壶,领头的又回赠你两枚丹药。', effects: [{ type: 'pill', id: 'p_juqi', amount: 2 }, { type: 'buff', id: 'focus' }] }
      ] }
    ]
  },
  {
    id: 'ev_folk_coffin', title: '悬棺还骨',
    text: '崖壁的悬棺被风雨掀开一角,一截白骨垂在外面,脚上还系着半根红绳。',
    tags: ['karma', 'ghost', 'mountain'], weight: 55,
    choices: [
      { label: '把骨头送回去', outcomes: [
        { weight: 100, text: '你攀上崖壁,把骨头重新放平。红绳自己系好,崖下传来一声很轻的「多谢」。', effects: [{ type: 'exp', secs: 480 }, { type: 'buff', id: 'blessed' }] }
      ] },
      { label: '取棺中陪葬', outcomes: [
        { weight: 55, text: '棺里有一柄短刀,刀鞘上刻着别人的姓。你拔刀时,崖壁落了一层碎石。', effects: [{ type: 'equipment', minQualityRank: 3 }] },
        { weight: 45, text: '手刚伸进去,棺盖就合了。你抽回手,指节上多了一道红绳勒出的印。', effects: [{ type: 'buff', id: 'wound_heavy' }] }
      ] }
    ]
  },
  {
    id: 'ev_folk_nuo', title: '傩面借脸',
    text: '村口挂着一排傩面,眉眼都朝下。最旧的那张忽然抬起眼,与你对了个正着。',
    tags: ['ghost', 'karma', 'general'], weight: 55,
    choices: [
      { label: '戴上那张面', outcomes: [
        { weight: 65, text: '面具贴上脸的一瞬,你听见许多人在同时说话。心跳慢了,眼睛却亮了。', effects: [{ type: 'buff', id: 'focus' }, { type: 'exp', secs: 240 }] },
        { weight: 35, text: '面具不肯下来。你撕了半刻,才把自己的脸从里面剥出来,满头是汗。', effects: [{ type: 'buff', id: 'injury' }] }
      ] },
      { label: '把面烧了', isDefault: true, outcomes: [
        { weight: 100, text: '火里发出一声短促的尖叫。灰烬里剩下一小撮草,闻着像安魂香。', effects: [{ type: 'material', id: 'herb', amount: 3 }, { type: 'exp', secs: 180 }] }
      ] }
    ]
  },
  {
    id: 'ev_folk_waitstone', title: '望夫石',
    text: '崖边立着一块人形石,石面被风吹出衣褶。石脚摆着几双磨破的鞋,都朝同一个方向。',
    tags: ['mountain', 'karma'], weight: 55,
    choices: [
      { label: '陪她坐一夜', outcomes: [
        { weight: 100, text: '夜里石像轻轻挪了一下,像给你让出半个位置。天亮时,你心口那块硬石头松了。', effects: [{ type: 'exp', secs: 480 }, { type: 'buff', id: 'insight' }] }
      ] },
      { label: '在石上刻字', outcomes: [
        { weight: 55, text: '你刻下「归」字。石面渗出一层细盐,像谁终于落了一滴泪。', effects: [{ type: 'stone', tier: 3, amount: 26 }] },
        { weight: 45, text: '刻到最后一笔,石像转过头。你手一抖,刻痕划进掌心。', effects: [{ type: 'buff', id: 'wound_light' }] }
      ] }
    ]
  },
  {
    id: 'ev_folk_paperhorse', title: '纸马夜行',
    text: '半夜里一队纸马从街上走过,马蹄无声,马背上驮着纸扎的箱笼。',
    tags: ['ghost', 'void', 'general'], weight: 55,
    choices: [
      { label: '跟着纸马走', outcomes: [
        { weight: 55, text: '纸马停在一处荒宅前,箱笼自己开了。里面是一柄旧器,柄上还缠着纸钱。', effects: [{ type: 'equipment', minQualityRank: 2 }] },
        { weight: 45, text: '你跟得太近,纸马回头喷出一口纸灰。你迷了眼,再睁开时,街上只剩自己。', effects: [{ type: 'buff', id: 'poison' }] }
      ] },
      { label: '替它点眼', isDefault: true, outcomes: [
        { weight: 100, text: '你给头马点了两点朱砂。纸马朝你低了低头,从箱笼里抖出一小包东西。', effects: [{ type: 'material', id: 'herb', amount: 6 }, { type: 'exp', secs: 180 }] }
      ] }
    ]
  },
  {
    id: 'ev_folk_stele', title: '碑下旧纸',
    text: '路旁立着一块无字碑,碑面光洁,隐约能照出人影。碑座下压着一叠旧纸。',
    tags: ['mountain', 'karma', 'fortune'], weight: 55,
    choices: [
      { label: '拓一张碑文', outcomes: [
        { weight: 70, text: '纸上什么都没拓出来,只有一道很淡的影子。你把纸收好,忽然记起一段不属于自己的往事。', effects: [{ type: 'buff', id: 'insight' }] },
        { weight: 30, text: '拓到一半,碑面映出你老去的样子。你手一抖,纸破了。', effects: [{ type: 'buff', id: 'injury' }] }
      ] },
      { label: '砸碑取石', outcomes: [
        { weight: 100, text: '碑断成两截。石心里裹着一小块星砂,碑下却传出闷闷的一声哭。', effects: [{ type: 'material', id: 'ore', amount: 3 }, { type: 'buff', id: 'wound_heavy' }] }
      ] }
    ]
  },
  {
    id: 'ev_folk_rain', title: '雨师借伞',
    text: '雨里站着一个人,浑身干爽,脚下却积了一圈水。他看着你手里的伞:「借一借?」',
    tags: ['water', 'fortune', 'general'], weight: 60,
    choices: [
      { label: '把伞借给他', isDefault: true, outcomes: [
        { weight: 100, text: '他撑开伞,雨忽然绕开你落。临走时他在你肩上拍了一下:「这场雨,算我请的。」', effects: [{ type: 'buff', id: 'shielded' }, { type: 'exp', secs: 240 }] }
      ] },
      { label: '不借,看他淋雨', outcomes: [
        { weight: 60, text: '他笑了笑,走进雨里。雨追着他下,却一滴也没落到你身上。你反而看清了雨走的路径。', effects: [{ type: 'exp', secs: 420 }, { type: 'buff', id: 'blessed' }] },
        { weight: 40, text: '雨突然大了。你撑伞回身,伞面已经被打穿几个洞。', effects: [{ type: 'buff', id: 'wound_light' }] }
      ] }
    ]
  }
]


