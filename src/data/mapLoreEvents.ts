import type { EventDef } from '@/types'

// 地图专属际遇(P0-5):8 张重点挂机图 × 3 条。
//
// 为什么单独成表而不是塞进 events.ts:这 24 条**只在该图抽到**(靠 `lore_<mapId>` 标签,
// 由 data/tables/mapEncounters 挂到对应图上),与「走哪儿都可能撞上」的通用际遇不是一类东西。
// 独立成表后,加图不会让 events.ts 继续膨胀,也方便 contentDensity.spec 单独对账。
//
// 写法纪律:每条都与该图的 `lore`(地志)同源 —— 地志写「这里发生过什么」,
// 际遇写「你在这儿碰上什么」;短句、落到具体物件、不点题。
// 效果只走 EventEffect 白名单;「贪 or 稳」仍是二选一,贪的那支带代价。
//
// 标签命名:lore_<mapId>,与 mapEncounters 里追加的同名标签一一对应。

export const MAP_LORE_EVENTS: EventDef[] = [
  // ── 大道宗 · 山门前跪出的凹痕 ──
  {
    id: 'ev_lore_daodaozong_1', title: '阶上的雨水',
    text: '阶面凹处积着一汪雨水,水里浮着极淡的灵光。守门弟子说,这是历代人跪出来的,喝一口能省半月功。',
    tags: ['lore_daodaozong'], weight: 70,
    choices: [
      { label: '俯身饮下', isDefault: true, outcomes: [
        { weight: 70, text: '水入喉如线,丹田自己转了一圈。', effects: [{ type: 'exp', secs: 300 }] },
        { weight: 30, text: '水底沉着别人的血,你呕了半宿。', effects: [{ type: 'buff', id: 'poison' }] }
      ] },
      { label: '绕阶而上', outcomes: [
        { weight: 100, text: '石阶很长,你一级一级走完了。', effects: [{ type: 'exp', secs: 120 }] }
      ] }
    ]
  },
  {
    id: 'ev_lore_daodaozong_2', title: '山门外的蒲团',
    text: '山门侧一只蒲团晒得发白,边角压着半块干粮。守门弟子说,那人在等一位再没回来的师兄。',
    tags: ['lore_daodaozong'], weight: 60,
    choices: [
      { label: '把自己的干粮压在旁边', outcomes: [
        { weight: 100, text: '守门弟子朝你点了点头,没说话。', effects: [{ type: 'buff', id: 'blessed' }, { type: 'exp', secs: 180 }] }
      ] },
      { label: '掀开蒲团看看底下', outcomes: [
        { weight: 60, text: '底下是一小袋陈皮,还干着。', effects: [{ type: 'material', id: 'herb', amount: 5 }] },
        { weight: 40, text: '底下是一只死掉的雀,翅上系着红线。', effects: [{ type: 'nothing' }] }
      ] }
    ]
  },
  {
    id: 'ev_lore_daodaozong_3', title: '第七块砖',
    text: '第七块阶砖比旁的松。守门弟子换过三回,每回不出两月又被踩松。',
    tags: ['lore_daodaozong'], weight: 55,
    choices: [
      { label: '掀起来看', cost: { stone: 10 }, outcomes: [
        { weight: 60, text: '砖下是个小龛,供着几枚旧钱。', effects: [{ type: 'stone', tier: 1, amount: 45 }] },
        { weight: 40, text: '龛里是空的,砖角刮破了手。', effects: [{ type: 'buff', id: 'wound_light' }] }
      ] },
      { label: '踩实了走', isDefault: true, outcomes: [
        { weight: 100, text: '砖在脚下响了半声,没再动。', effects: [{ type: 'exp', secs: 150 }] }
      ] }
    ]
  },

  // ── 乱葬岗 · 坟头朝同一方向 ──
  {
    id: 'ev_lore_luanzanggang_1', title: '朝东的坟',
    text: '无碑的坟头都朝北,你数到第四十七座,只有这一座朝东。土是新的。',
    tags: ['lore_luanzanggang'], weight: 70,
    choices: [
      { label: '把它扶正', outcomes: [
        { weight: 50, text: '土落回原处,风停了一瞬。', effects: [{ type: 'buff', id: 'blessed' }] },
        { weight: 50, text: '土里翻出一股甜腥气。', effects: [{ type: 'buff', id: 'poison' }] }
      ] },
      { label: '不碰', isDefault: true, outcomes: [
        { weight: 100, text: '你记下这个方向,继续走。', effects: [{ type: 'exp', secs: 200 }] }
      ] }
    ]
  },
  {
    id: 'ev_lore_luanzanggang_2', title: '没人烧的纸',
    text: '一叠纸钱压在石下,边缘还硬。风一吹,纸角齐齐指向坟群深处。',
    tags: ['lore_luanzanggang'], weight: 65,
    choices: [
      { label: '点一把火', outcomes: [
        { weight: 70, text: '火苗立着烧,烧完地上没灰。', effects: [{ type: 'exp', secs: 400 }] },
        { weight: 30, text: '火往手上扑,燎掉一层皮。', effects: [{ type: 'buff', id: 'injury' }] }
      ] },
      { label: '顺着纸角的方向走', outcomes: [
        { weight: 55, text: '坟群深处挂着一件旧甲。', effects: [{ type: 'equipment', minQualityRank: 2 }] },
        { weight: 45, text: '走到头只有一堵新土。', effects: [{ type: 'nothing' }] }
      ] }
    ]
  },
  {
    id: 'ev_lore_luanzanggang_3', title: '守夜的人',
    text: '一个老人坐在坟间,说自己守了三百年,今夜想歇一歇,请你替他数到天亮。',
    tags: ['lore_luanzanggang'], weight: 50,
    choices: [
      { label: '替他守到天亮', cost: { stone: 20 }, outcomes: [
        { weight: 100, text: '天亮时老人不见了,坟前的灯还亮着。', effects: [{ type: 'buff', id: 'focus' }, { type: 'exp', secs: 300 }] }
      ] },
      { label: '劝他去歇,自己走', isDefault: true, outcomes: [
        { weight: 60, text: '他摆摆手,说还不到时候。', effects: [{ type: 'exp', secs: 120 }] },
        { weight: 40, text: '他抬头看你,眼睛是两枚铜钱。', effects: [{ type: 'buff', id: 'wound_light' }] }
      ] }
    ]
  },

  // ── 奈何桥 · 回头的人影留在桥面 ──
  {
    id: 'ev_lore_naiheqiao_1', title: '桥上的影子',
    text: '桥面薄薄一层人影,踩上去会陷。你脚下那一道,回头看了你一眼。',
    tags: ['lore_naiheqiao'], weight: 70,
    choices: [
      { label: '也回头', outcomes: [
        { weight: 40, text: '你看见自己还站在桥头,没有过来。', effects: [{ type: 'buff', id: 'insight' }] },
        { weight: 60, text: '脖子僵住了,转了半刻才转回来。', effects: [{ type: 'buff', id: 'wound_heavy' }] }
      ] },
      { label: '只看前方', isDefault: true, outcomes: [
        { weight: 100, text: '桥很长,你一直没停。', effects: [{ type: 'exp', secs: 260 }] }
      ] }
    ]
  },
  {
    id: 'ev_lore_naiheqiao_2', title: '不肯过桥的人',
    text: '桥头坐着一个女子,手里攥着半枚玉佩。她说另一半还在人间,等人给她送过来。',
    tags: ['lore_naiheqiao'], weight: 60,
    choices: [
      { label: '替她找那半枚', cost: { stone: 30 }, outcomes: [
        { weight: 65, text: '玉在桥墩缝里,合上时严丝合缝。', effects: [{ type: 'equipment', minQualityRank: 3 }] },
        { weight: 35, text: '你翻了一夜,只找回一手泥。', effects: [{ type: 'buff', id: 'injury' }] }
      ] },
      { label: '陪她坐一会儿', isDefault: true, outcomes: [
        { weight: 100, text: '她说了很多话,你一句没记住,心里却静了。', effects: [{ type: 'exp', secs: 320 }, { type: 'buff', id: 'insight' }] }
      ] }
    ]
  },
  {
    id: 'ev_lore_naiheqiao_3', title: '桥尾的秤',
    text: '桥尾摆着一杆秤,秤盘空着,秤砣却是满的。管秤的人说:称的是舍下的。',
    tags: ['lore_naiheqiao'], weight: 55,
    choices: [
      { label: '往秤上放些灵石', cost: { stone: 40 }, outcomes: [
        { weight: 70, text: '秤盘沉了下去,又弹回来,多出一小堆。', effects: [{ type: 'stone', tier: 2, amount: 150 }] },
        { weight: 30, text: '秤没动,灵石也没了。', effects: [{ type: 'nothing' }] }
      ] },
      { label: '空手走过', isDefault: true, outcomes: [
        { weight: 100, text: '管秤的人没抬头。', effects: [{ type: 'exp', secs: 200 }] }
      ] }
    ]
  },

  // ── 万魔窟 · 窟口的空药瓶 ──
  {
    id: 'ev_lore_wanmoku_1', title: '瓶山',
    text: '空药瓶堆到一人高,瓶底都刻着同一个字:活。刻得很深,有的刻穿了两层。',
    tags: ['lore_wanmoku'], weight: 70,
    choices: [
      { label: '翻找', outcomes: [
        { weight: 60, text: '瓶堆深处还有几瓶没开过的。', effects: [{ type: 'pill', id: 'p_peiyuan', amount: 2 }] },
        { weight: 40, text: '碎瓶划破了手,伤口发黑。', effects: [{ type: 'buff', id: 'poison' }] }
      ] },
      { label: '不去碰', isDefault: true, outcomes: [
        { weight: 100, text: '你绕开瓶山,往里走。', effects: [{ type: 'exp', secs: 260 }] }
      ] }
    ]
  },
  {
    id: 'ev_lore_wanmoku_2', title: '第九窟的门',
    text: '门缝里透出药味。门上那行字还在:进来别应声。字下面又添了一行小字:已经晚了。',
    tags: ['lore_wanmoku'], weight: 65,
    choices: [
      { label: '推门进去', outcomes: [
        { weight: 55, text: '窟里没人,石台上放着一件东西。', effects: [{ type: 'equipment', minQualityRank: 3 }] },
        { weight: 45, text: '门后有人贴着你站了很久,你不敢回头。', effects: [{ type: 'buff', id: 'wound_heavy' }] }
      ] },
      { label: '记住这句话就走', outcomes: [
        { weight: 100, text: '你把这行字记在心里,记了一路。', effects: [{ type: 'exp', secs: 380 }] }
      ] }
    ]
  },
  {
    id: 'ev_lore_wanmoku_3', title: '有人叫你',
    text: '窟里传出你的名字,念得很慢,像在核对是哪三个字。',
    tags: ['lore_wanmoku'], weight: 60,
    choices: [
      { label: '应一声', outcomes: [
        { weight: 30, text: '应声之后,身上轻了一截,像卸了什么。', effects: [{ type: 'buff', id: 'blessed' }] },
        { weight: 70, text: '应声之后,你忘了自己下一句要说什么。', effects: [{ type: 'buff', id: 'poison' }] }
      ] },
      { label: '咬住舌头不出声', isDefault: true, outcomes: [
        { weight: 100, text: '那声音叫了七遍,停了。你满嘴是血。', effects: [{ type: 'exp', secs: 420 }] }
      ] }
    ]
  },

  // ── 沉船墓场 · 四十艘船朝同一处 ──
  {
    id: 'ev_lore_chenchuan_1', title: '半块船牌',
    text: '退潮后露出一块船牌,正面刻着「顺风」,背面是一个没写完的名字。',
    tags: ['lore_chenchuanmuchang'], weight: 70,
    choices: [
      { label: '收进包袱', outcomes: [
        { weight: 100, text: '牌子比看上去沉,像压着一船货。', effects: [{ type: 'material', id: 'ore', amount: 6 }] }
      ] },
      { label: '挂回船头', outcomes: [
        { weight: 70, text: '风从背后推了你一把,很轻。', effects: [{ type: 'buff', id: 'blessed' }] },
        { weight: 30, text: '挂上去的瞬间,牌子又掉了下来。', effects: [{ type: 'nothing' }] }
      ] }
    ]
  },
  {
    id: 'ev_lore_chenchuan_2', title: '船头都朝东',
    text: '四十艘船头朝东。你顺着看过去,海面什么也没有,只有一片比别处更暗的水。',
    tags: ['lore_chenchuanmuchang'], weight: 60,
    choices: [
      { label: '下水去看看', outcomes: [
        { weight: 50, text: '暗水里沉着半截桅杆,上面挂着东西。', effects: [{ type: 'equipment', minQualityRank: 3 }] },
        { weight: 50, text: '水比想的冷,你抽筋了,险些没上来。', effects: [{ type: 'buff', id: 'injury' }] }
      ] },
      { label: '在岸上等退潮', isDefault: true, outcomes: [
        { weight: 60, text: '潮水退下去,沙里露出几枚旧钱。', effects: [{ type: 'stone', tier: 2, amount: 90 }] },
        { weight: 40, text: '潮没退,天先黑了。', effects: [{ type: 'nothing' }] }
      ] }
    ]
  },
  {
    id: 'ev_lore_chenchuan_3', title: '船底的刻痕',
    text: '一艘倒扣的船底刻满横线,数到第八十条就断了,断口很齐。',
    tags: ['lore_chenchuanmuchang'], weight: 55,
    choices: [
      { label: '接着刻一道', outcomes: [
        { weight: 100, text: '刻完才发现自己的手在抖。', effects: [{ type: 'exp', secs: 300 }] }
      ] },
      { label: '把船翻过来', cost: { stone: 15 }, outcomes: [
        { weight: 45, text: '船舱里是一具抱膝而坐的枯骨,怀里护着个匣子。', effects: [{ type: 'pill', id: 'p_juqi', amount: 3 }] },
        { weight: 55, text: '船太沉,你被压住了半条腿。', effects: [{ type: 'buff', id: 'wound_heavy' }] }
      ] }
    ]
  },

  // ── 地狱 · 缺了一半的石碑 ──
  {
    id: 'ev_lore_diyu_1', title: '缺字的碑',
    text: '石碑上「回头是岸」被凿去后两字。凿痕很旧,又像刚刚才凿的。',
    tags: ['lore_diyu'], weight: 65,
    choices: [
      { label: '伸手摸凿痕', outcomes: [
        { weight: 50, text: '指尖发烫,眼前过了一段不属于你的路。', effects: [{ type: 'buff', id: 'insight' }] },
        { weight: 50, text: '石屑扎进指腹,拔不干净。', effects: [{ type: 'buff', id: 'wound_light' }] }
      ] },
      { label: '绕碑过去', isDefault: true, outcomes: [
        { weight: 100, text: '碑后没有路,你还是走了过去。', effects: [{ type: 'exp', secs: 400 }] }
      ] }
    ]
  },
  {
    id: 'ev_lore_diyu_2', title: '刀山下来的挑夫',
    text: '一个挑夫从刀山上下来,担子两头各挂一把卷刃的刀。他说上面还有人在挑。',
    tags: ['lore_diyu'], weight: 60,
    choices: [
      { label: '买他一把刀', cost: { stone: 60 }, outcomes: [
        { weight: 100, text: '刀卷了刃,分量却是实的。', effects: [{ type: 'equipment', minQualityRank: 3 }] }
      ] },
      { label: '帮他挑一程', isDefault: true, outcomes: [
        { weight: 60, text: '担子压得肩骨响,他道了谢。', effects: [{ type: 'exp', secs: 600 }] },
        { weight: 40, text: '走不到百步,你肩上见血。', effects: [{ type: 'buff', id: 'injury' }] }
      ] }
    ]
  },
  {
    id: 'ev_lore_diyu_3', title: '空着的那口锅',
    text: '第九口油锅是空的,锅底沉着几枚铜钱。看锅的小鬼说,那人不肯上来。',
    tags: ['lore_diyu'], weight: 50,
    choices: [
      { label: '伸手去捞', outcomes: [
        { weight: 40, text: '钱捞上来了,烫得能烙字。', effects: [{ type: 'stone', tier: 3, amount: 200 }] },
        { weight: 60, text: '锅底比看上去深,你半条手臂没了知觉。', effects: [{ type: 'buff', id: 'wound_heavy' }] }
      ] },
      { label: '不捞,走', isDefault: true, outcomes: [
        { weight: 60, text: '小鬼送你到锅边,说你是第一个不捞的。', effects: [{ type: 'buff', id: 'blessed' }] },
        { weight: 40, text: '小鬼没说话,只是记下了你的样子。', effects: [{ type: 'nothing' }] }
      ] }
    ]
  },

  // ── 渡劫台 · 第十道只劈了半截 ──
  {
    id: 'ev_lore_dujietai_1', title: '半截的沟',
    text: '第十道沟只劈了半截。后来的人在这里立了一块无字石。',
    tags: ['lore_dujietai'], weight: 65,
    choices: [
      { label: '补完这道沟', cost: { stone: 50 }, outcomes: [
        { weight: 60, text: '石屑飞起来,沟接着往下裂开了。', effects: [{ type: 'exp', secs: 900 }] },
        { weight: 40, text: '雷气还没散,顺着石头爬上你的手。', effects: [{ type: 'buff', id: 'wound_heavy' }] }
      ] },
      { label: '在无字石前坐一夜', isDefault: true, outcomes: [
        { weight: 100, text: '一夜无事,天亮时石上有了一层薄露。', effects: [{ type: 'buff', id: 'insight' }, { type: 'exp', secs: 400 }] }
      ] }
    ]
  },
  {
    id: 'ev_lore_dujietai_2', title: '雷击木',
    text: '台边一株雷击木还立着,树心空了,空心里积着一层亮晶晶的灰。',
    tags: ['lore_dujietai'], weight: 60,
    choices: [
      { label: '刮下那层灰', outcomes: [
        { weight: 55, text: '灰落进瓷瓶,瓶壁立刻暖了。', effects: [{ type: 'material', id: 'ore', amount: 12 }] },
        { weight: 45, text: '灰沾上皮肤就化了,化处发麻。', effects: [{ type: 'buff', id: 'poison' }] }
      ] },
      { label: '不惊动它', outcomes: [
        { weight: 60, text: '你朝树行了一礼,风把树梢压低了一点。', effects: [{ type: 'buff', id: 'blessed' }] },
        { weight: 40, text: '树没动。你也没动。', effects: [{ type: 'nothing' }] }
      ] }
    ]
  },
  {
    id: 'ev_lore_dujietai_3', title: '排队的人',
    text: '台前排着一列人,都不说话。队伍往前走得很慢,没人回头。',
    tags: ['lore_dujietai'], weight: 55,
    choices: [
      { label: '排在队尾', outcomes: [
        { weight: 50, text: '轮到你时天已经亮了,台上什么也没有,你却觉得过了什么。', effects: [{ type: 'exp', secs: 1200 }] },
        { weight: 50, text: '队伍走得很慢,有人踩了你的脚,一直没有挪开。', effects: [{ type: 'buff', id: 'injury' }] }
      ] },
      { label: '数清人数就走', isDefault: true, outcomes: [
        { weight: 100, text: '七十三人。你把这个数忘了,又想起来。', effects: [{ type: 'exp', secs: 500 }] }
      ] }
    ]
  },

  // ── 诸天之眼 · 闭着的眼与眼皮上的刻痕 ──
  {
    id: 'ev_lore_zhutianzhiyan_1', title: '眼皮上的字',
    text: '凑近看,眼皮上的刻痕是一行行小字,记的全是名字和数目。',
    tags: ['lore_zhutianzhiyan'], weight: 60,
    choices: [
      { label: '找自己的名字', outcomes: [
        { weight: 40, text: '在很后面找到了,数目还没写完。', effects: [{ type: 'buff', id: 'insight' }] },
        { weight: 60, text: '找到一半,眼睛动了一下。', effects: [{ type: 'buff', id: 'wound_heavy' }] }
      ] },
      { label: '退开', isDefault: true, outcomes: [
        { weight: 100, text: '退到十步外,那些字才不再往脑子里钻。', effects: [{ type: 'exp', secs: 800 }] }
      ] }
    ]
  },
  {
    id: 'ev_lore_zhutianzhiyan_2', title: '守眼的人',
    text: '一个瞎子守着这只眼。他说眼睛睁过一次,那天所有人都忘了自己是谁。',
    tags: ['lore_zhutianzhiyan'], weight: 55,
    choices: [
      { label: '问他那天看见了什么', cost: { stone: 80 }, outcomes: [
        { weight: 50, text: '他讲了半句就不讲了,你也没再问。', effects: [{ type: 'buff', id: 'insight' }] },
        { weight: 50, text: '他转过头来,眼窝里是两片空白。', effects: [{ type: 'nothing' }] }
      ] },
      { label: '陪他坐一会儿', isDefault: true, outcomes: [
        { weight: 100, text: '他递给你一小撮盐,说路上用得上。', effects: [{ type: 'material', id: 'herb', amount: 8 }, { type: 'exp', secs: 600 }] }
      ] }
    ]
  },
  {
    id: 'ev_lore_zhutianzhiyan_3', title: '没打结的线',
    text: '眼的边缘有一圈极细的缝线,线头还没打结,垂着。',
    tags: ['lore_zhutianzhiyan'], weight: 50,
    choices: [
      { label: '去拉那个线头', outcomes: [
        { weight: 30, text: '线一松,眼皮合得更紧了,像松了口气。', effects: [{ type: 'buff', id: 'blessed' }] },
        { weight: 70, text: '线那头系着东西,你一拉,它醒了半分。', effects: [{ type: 'buff', id: 'wound_heavy' }] }
      ] },
      { label: '把线头掖回去', isDefault: true, outcomes: [
        { weight: 60, text: '掖好之后,一切照旧。', effects: [{ type: 'exp', secs: 1000 }] },
        { weight: 40, text: '手指碰到线的一瞬,忘了自己为什么抬手。', effects: [{ type: 'nothing' }] }
      ] }
    ]
  }
]
