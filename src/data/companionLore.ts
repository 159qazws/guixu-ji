import type { EventDef } from '@/types'

// 同游者个人线（P1-2）：每人 3 程，起（相遇）→ 承（知其过往）→ 合（一个不可逆选择）。
//
// 三条纪律，与 companions.ts 的红线一致：
//   ① 情谊不转属性 —— 走完个人线给的是**身份**（一条称号 + 一句随行台词），
//      称号的 mods 刻意留空，不让「把谁的故事听完」变成一条数值线；
//   ② 链只对**见过的人**开放（ChainDef.companion），没见过的人不会自己找上门；
//   ③ 「合」那一程必须有一个不可逆的选择：留 / 别 / 送，选完就真的完了。
//
// 复用既有奇缘链机制（chains.ts / eventEngine）：
// 进度存在 adventure.eventChains，跨世保留；断缘（endsChain）直接推到链尾。

export interface CompanionChainDef {
  /** 链 id，统一 cc_ 前缀 */
  id: string
  /** 所属同游者 id —— 未相遇时该链不进待走池 */
  companion: string
  name: string
  hint: string
  stages: string[]
  /** 链尾那句话：走完之后，他/她开口时你听见的东西 */
  closing: string
}

const ev = (
  id: string,
  chain: string,
  title: string,
  text: string,
  minMajor: number,
  choices: EventDef['choices']
): EventDef => ({
  id,
  title,
  text,
  tags: ['chain'],
  chain,
  minMajor,
  weight: 100,
  choices
})

const exp = (secs: number) => ({ type: 'exp' as const, secs })
const nothing = { type: 'nothing' as const }
const buff = (id: string) => ({ type: 'buff' as const, id })
const herb = (amount: number) => ({ type: 'material' as const, id: 'herb' as const, amount })
const ore = (amount: number) => ({ type: 'material' as const, id: 'ore' as const, amount })

export const COMPANION_CHAINS: CompanionChainDef[] = [
  // ── 云朗：断弦从未弹过去 ──
  {
    id: 'cc_yunlang', companion: 'c_yunlang', name: '断弦', hint: '云朗的琴上有一根弦断了很久，他从不换。',
    stages: ['ev_cc_yunlang_1', 'ev_cc_yunlang_2', 'ev_cc_yunlang_3'],
    closing: '云朗把琴搁在膝上，先不弹，只把手按在弦上。"你要听的话，我从第四段开始。"'
  },
  // ── 疏影：影子替她走路 ──
  {
    id: 'cc_shuying', companion: 'c_shuying', name: '先到的影子', hint: '疏影从不走在灯下，她的影子却总走在前面。',
    stages: ['ev_cc_shuying_1', 'ev_cc_shuying_2', 'ev_cc_shuying_3'],
    closing: '疏影如今走路慢了，影子也不再抢在前头。"累是累一点。"她说，"但踩下去是实的。"'
  },
  // ── 忘七：他记不住自己的名字，却记得每种灵草 ──
  {
    id: 'cc_wangqi', companion: 'c_wangqi', name: '错名', hint: '忘七喊过你一个不属于你的名字，喊得极自然。',
    stages: ['ev_cc_wangqi_1', 'ev_cc_wangqi_2', 'ev_cc_wangqi_3'],
    closing: '忘七还是会叫错名字。他叫完自己愣一下，然后笑："人老了，就剩下这几个念想。"'
  },
  // ── 赵华：输了三十七次，只想赢你一次 ──
  {
    id: 'cc_zhaohua', companion: 'c_zhaohua', name: '第三十八次', hint: '赵华输了很多次，每次只说两个字：再来。',
    stages: ['ev_cc_zhaohua_1', 'ev_cc_zhaohua_2', 'ev_cc_zhaohua_3'],
    closing: '赵华再来的时候不再说「再来」了。他把剑往地上一插："陪我练一趟，不算输赢。"'
  },
  // ── 青瑶：一株从不开花的草 ──
  {
    id: 'cc_qingyao', companion: 'c_qingyao', name: '不入药的那株', hint: '药圃最东边有一株草，青瑶从不许人碰。',
    stages: ['ev_cc_qingyao_1', 'ev_cc_qingyao_2', 'ev_cc_qingyao_3'],
    closing: '青瑶把那一夜的花晒干了，夹在书里。"开一次就够了。"她说，"我记性好。"'
  },
  // ── 铁岭：他爹的锤子，还有一炉没打完 ──
  {
    id: 'cc_tieling', companion: 'c_tieling', name: '砸偏的那一锤', hint: '铁岭的手开始抖了，他把它藏在身后。',
    stages: ['ev_cc_tieling_1', 'ev_cc_tieling_2', 'ev_cc_tieling_3'],
    closing: '铁岭不再打剑了，改打小东西。他说手抖的人打不了剑，但能打钉子——钉子不挑手。'
  },
  // ── 狐璃：镜子照不出她 ──
  {
    id: 'cc_huli', companion: 'c_huli', name: '不照镜的人', hint: '狐璃坐下来时总是背对镜子。',
    stages: ['ev_cc_huli_1', 'ev_cc_huli_2', 'ev_cc_huli_3'],
    closing: '狐璃还是那张脸，笑起来还是很好看。"你记得的是哪一张？"她问完，自己先笑了。'
  },
  // ── 水映：换过三个名字 ──
  {
    id: 'cc_shuiying', companion: 'c_shuiying', name: '水里的那个', hint: '水映总在水边坐着，问水里那个是不是她。',
    stages: ['ev_cc_shuiying_1', 'ev_cc_shuiying_2', 'ev_cc_shuiying_3'],
    closing: '水映后来不太看水了。她说岸上坐着的人也需要有人看着，不然她不知道自己在哪儿。'
  },
  // ── 衍大：嗓门最大，手却一直在抖 ──
  {
    id: 'cc_yanda', companion: 'c_yanda', name: '替人说话', hint: '衍大替一个不相识的摊主出了头。',
    stages: ['ev_cc_yanda_1', 'ev_cc_yanda_2', 'ev_cc_yanda_3'],
    closing: '衍大嗓门还是那么大。只是如今他喊之前，会先看你一眼——像在确认身后有人。'
  },
  // ── 慕琴：问了就下山 ──
  {
    id: 'cc_muqin', companion: 'c_muqin', name: '为什么', hint: '慕琴下山第一件事，是问一个挑水的人为什么挑水。',
    stages: ['ev_cc_muqin_1', 'ev_cc_muqin_2', 'ev_cc_muqin_3'],
    closing: '慕琴的问题越来越少了，但每一个都更难答。她说这不算退步——问得少，是因为听懂了一部分。'
  },
  // ── 小狐：衔来一只不属于你的鞋 ──
  {
    id: 'cc_xiaohu', companion: 'c_xiaohu', name: '旧鞋', hint: '小狐叼来一只磨穿了的小鞋，放在你脚边。',
    stages: ['ev_cc_xiaohu_1', 'ev_cc_xiaohu_2', 'ev_cc_xiaohu_3'],
    closing: '小狐再没叼过鞋来。它如今只在你要出门时，先跑到门口等着，尾巴扫着地。'
  },
  // ── 老龟：答应驮一个人过河 ──
  {
    id: 'cc_laogui', companion: 'c_laogui', name: '渡口七日', hint: '老龟在渡口趴了七天，一步不挪。',
    stages: ['ev_cc_laogui_1', 'ev_cc_laogui_2', 'ev_cc_laogui_3'],
    closing: '老龟还是慢，但路线换了——不再只走渡口那一条。它说河有很多段，人也有很多种等法。'
  },
]

export const COMPANION_LORE_EVENTS: EventDef[] = [
  // ── 云朗 ──
  ev('ev_cc_yunlang_1', 'cc_yunlang', '断弦·第三段',
    '云朗把琴横在膝上，弹到第三段时，中间那根断弦的位置忽然响了一声。他自己也愣住，伸手按住弦，半天没动。他说这把琴是从一个死人手里接下来的，那人死的时候手还按在这根弦上，掰都掰不开。', 0, [
    { label: '问那人是谁', outcomes: [{ weight: 1, text: '「教琴的人。」他说完就不弹了。', effects: [exp(260)] }] },
    { label: '让他再弹一次', outcomes: [{ weight: 1, text: '他重弹了一遍，那一声没再出现，但他记住了那一声的样子。', effects: [buff('insight')] }] },
    { label: '听不下去，起身走开', hint: '与之断缘', isDefault: true, endsChain: true, outcomes: [{ weight: 1, text: '你把琴声留在身后。走出很远，还有一根弦在响。', effects: [nothing] }] }
  ]),
  ev('ev_cc_yunlang_2', 'cc_yunlang', '断弦·师父',
    '「是我师父。」他说得很轻，像怕吵醒谁，「他死在渡口，船还没靠岸。我去收尸那天，琴就放在他腿上，一根弦断了，别处都好好的。」他笑了笑，「我弹了这么多年，只弹到第三段，第四段我记不住——他没教完。」', 1, [
    { label: '让他从第三段接着往下弹', outcomes: [{ weight: 1, text: '他试了半个时辰，弹出来的东西不成调，可他自己听得入神。', effects: [exp(520)] }] },
    { label: '说记不住也没关系', outcomes: [{ weight: 1, text: '「不行。」他说得很干脆，「我得替他记着。」', effects: [nothing] }] },
    { label: '问他恨不恨师父没教完', isDefault: true, outcomes: [{ weight: 1, text: '「恨过。」他低头看弦，「后来想，他也不知道自己会死在渡口。」', effects: [buff('insight')] }] }
  ]),
  ev('ev_cc_yunlang_3', 'cc_yunlang', '断弦·终章',
    '他这一次弹到了第四段。不是记住的，是自己接上去的。弹完他把琴递给你：「你替我拿着。我要去趟渡口。」你问他去做什么，他说：「告诉他，我弹完了。」', 2, [
    { label: '收下琴，等他回来', isDefault: true, outcomes: [{ weight: 1, text: '琴很轻。他走的时候没有回头，脚步比平时快。', effects: [buff('blessed')] }] },
    { label: '把琴还给他，各走各的', hint: '与之断缘', endsChain: true, outcomes: [{ weight: 1, text: '他没接，只说：「那你替我记着第四段。」然后走了。', effects: [nothing] }] },
    { label: '陪他去渡口', outcomes: [{ weight: 1, text: '渡口没有人。他对着水面把那段弹完了，弹完就坐下了。', effects: [exp(900), herb(6)] }] }
  ]),

  // ── 疏影 ──
  ev('ev_cc_shuying_1', 'cc_shuying', '先到的影子',
    '夜路上只有你们两人。疏影走在你前面半步，影子却已经贴到了前面的墙上，比她的脚步快出一大截。你停下，那影子也停，停得比她本人早了半息。她回头看你，说：「别盯着看。它不习惯被人看。」', 2, [
    { label: '问她那是什么', outcomes: [{ weight: 1, text: '「是我。」她说，「走快了半步的我。」', effects: [exp(240)] }] },
    { label: '装作没看见', isDefault: true, outcomes: [{ weight: 1, text: '你把目光移开。影子立刻贴回她脚边，像什么都没发生。', effects: [nothing] }] },
    { label: '不想深究，转身走', hint: '与之断缘', endsChain: true, outcomes: [{ weight: 1, text: '你走得很快。回头时，墙上的影子还在原地站着。', effects: [nothing] }] }
  ]),
  ev('ev_cc_shuying_2', 'cc_shuying', '先到的影子·替脚',
    '「我十三岁那年走丢过。」她说，「在山里走了六天，走不动了，是它替我走的。回来后我就发现，它比我走得快。」她顿了顿，「后来每逢我撑不住，它就先走一段，在墙那边等我。」', 3, [
    { label: '问她撑不住的时候多不多', outcomes: [{ weight: 1, text: '她没答，只把袖子往下拉了拉，遮住腕上的一道旧痕。', effects: [buff('insight')] }] },
    { label: '说这不算坏事', outcomes: [{ weight: 1, text: '「是啊。」她笑得很轻，「有人替脚，是好事。」', effects: [exp(300)] }] },
    { label: '不接话，陪她走完这段夜路', isDefault: true, outcomes: [{ weight: 1, text: '一路无话。墙上那道影子始终走在前面，没有回头。', effects: [exp(420)] }] }
  ]),
  ev('ev_cc_shuying_3', 'cc_shuying', '先到的影子·还影',
    '她说她要把影子还回去。法子在山上一个旧庙里，还回去她就是个普通人了，走路会累，天黑会怕。「你想好了？」你问。她看着墙：「它替我走了二十年。该让它歇了。」', 4, [
    { label: '陪她上山', isDefault: true, outcomes: [{ weight: 1, text: '庙里的灯很暗。她把影子留在门槛内，走出来时脚步很沉。', effects: [buff('blessed')] }] },
    { label: '劝她留着', outcomes: [{ weight: 1, text: '她想了很久，最后说：「再等等吧。」影子在墙上松了口气。', effects: [nothing] }] },
    { label: '说这是她自己的事，不必同去', hint: '与之断缘', endsChain: true, outcomes: [{ weight: 1, text: '她一个人上了山。你在山下等到天亮，墙上的影子不见了。', effects: [nothing] }] }
  ]),

  // ── 忘七 ──
  ev('ev_cc_wangqi_1', 'cc_wangqi', '错名',
    '老修士远远看见你，扬声喊了一个名字。那名字你不认得，他却喊得极自然，像喊了几十年。走近了他才停住，眯着眼打量你：「……你不是他。」他并不尴尬，只是把手里那株草又捏紧了些。', 3, [
    { label: '问那是谁', outcomes: [{ weight: 1, text: '「一个后生。」他答得很快，然后就不说了。', effects: [exp(260)] }] },
    { label: '应一声，看他什么反应', outcomes: [{ weight: 1, text: '他眼睛亮了一下，随即又暗下去：「听错了。你不是他。」', effects: [buff('insight')] }] },
    { label: '不接话，走过去', isDefault: true, outcomes: [{ weight: 1, text: '你们擦肩而过。走出十几步，他又在后头喊了一声，喊的还是那个名字。', effects: [nothing] }] }
  ]),
  ev('ev_cc_wangqi_2', 'cc_wangqi', '错名·徒弟',
    '「我徒弟。」他说，「死了，死了很多年。」他把草递给你看，「这草能止血，是他先认出来的，我到现在还记不住它的名字——别的我都忘，就这件事没忘。」他想了想，「你要是不嫌，我就先叫你那个名字吧。」', 4, [
    { label: '说可以', outcomes: [{ weight: 1, text: '他叫了一声，声音很轻，像是怕叫重了。', effects: [buff('blessed')] }] },
    { label: '告诉他你的真名', outcomes: [{ weight: 1, text: '他念了两遍，念完摇头：「记不住。还是那个顺口。」', effects: [exp(340)] }] },
    { label: '说随你', isDefault: true, outcomes: [{ weight: 1, text: '他点点头，把草收进袖子里，走了。', effects: [nothing] }] }
  ]),
  ev('ev_cc_wangqi_3', 'cc_wangqi', '错名·应声',
    '他病了一场，醒来后连灵草都认不全了。他拉着你的袖子，又叫了一声那个名字。这一次你听出来，他不是认错——他就是想有个人应。', 5, [
    { label: '应下这一声', isDefault: true, outcomes: [{ weight: 1, text: '他笑了，笑得像个孩子：「哎。你回来了。」', effects: [buff('blessed')] }] },
    { label: '告诉他，你终究不是那个人', outcomes: [{ weight: 1, text: '他愣了很久，收回手：「我知道。」然后他把袖子里那株草给了你。', effects: [herb(10)] }] },
    { label: '替他记下所有灵草的名字', hint: '与之断缘', endsChain: true, outcomes: [{ weight: 1, text: '你写满了一整本。他捧着看了很久，说：「这个好，这个不怕忘。」', effects: [exp(700)] }] }
  ]),

  // ── 赵华 ──
  ev('ev_cc_zhaohua_1', 'cc_zhaohua', '第三十八次',
    '赵华把剑往地上一插：「再来。」这已经是第三十八次了，他输了三十七次，一次没赢过，每次输了都只说这两个字。他的衣服换过，剑换过，招式也换过，只有这两个字没换。', 1, [
    { label: '陪他打', outcomes: [{ weight: 1, text: '又是三十七招。他输了，但还是那两个字：「再来。」', effects: [exp(320)] }] },
    { label: '问他图什么', outcomes: [{ weight: 1, text: '他愣了一下，像是第一次被问这个问题：「图赢。」', effects: [buff('insight')] }] },
    { label: '说没意思，不打了', hint: '与之断缘', isDefault: true, endsChain: true, outcomes: [{ weight: 1, text: '他把剑收了，站在那儿没动，很久才说：「哦。」', effects: [nothing] }] }
  ]),
  ev('ev_cc_zhaohua_2', 'cc_zhaohua', '第三十八次·族里那回',
    '「我家里人不记得我赢过。」他坐在地上擦剑，「他们只记得我输的那一次——那是当着全族的面，我爹在场。」他擦得很用力，「所以我得赢一次，赢谁都行。」他抬头看你，「可我只想赢你。」', 2, [
    { label: '让他赢一次', outcomes: [{ weight: 1, text: '他赢了，脸上却没有笑。他把剑收了，说：「不算。」', effects: [nothing] }] },
    { label: '说我会认真打', isDefault: true, outcomes: [{ weight: 1, text: '「好。」他站起来，「那就别留手。」', effects: [exp(460)] }] },
    { label: '问他赢了你又怎样', outcomes: [{ weight: 1, text: '他擦剑的手停住：「……不知道。先赢了再说。」', effects: [buff('insight')] }] }
  ]),
  ev('ev_cc_zhaohua_3', 'cc_zhaohua', '第三十八次·第四十回',
    '第四十次，他打得很凶。招式里有几处不该有的破绽，像是把自己整个人押了上来。你忽然明白，他不是想赢，他是想看看自己到底能走到哪一步。', 3, [
    { label: '认真打赢', isDefault: true, outcomes: [{ weight: 1, text: '他倒在尘土里，喘着气笑了：「服了。」这是他第一次说这两个字。', effects: [buff('blessed')] }] },
    { label: '让这一场平手收住', outcomes: [{ weight: 1, text: '两剑相抵，谁也没再进。他看了你很久，收剑：「行。这算打过了。」', effects: [exp(600), ore(6)] }] },
    { label: '收剑，说这一场不算', hint: '与之断缘', endsChain: true, outcomes: [{ weight: 1, text: '他站在原地，剑还举着。你没回头。此后他再没提过「再来」。', effects: [nothing] }] }
  ]),

  // ── 青瑶 ──
  ev('ev_cc_qingyao_1', 'cc_qingyao', '不入药的那株',
    '药圃最东边有一株草，长在别人都不种的位置。青瑶蹲在那儿看它，看了很久，手上还捏着要给别的草松土的小铲。你走过去，她头也不抬：「别踩它。」', 2, [
    { label: '问这株是什么', outcomes: [{ weight: 1, text: '「不知道。」她说，「书上也写得不清楚。」', effects: [exp(240)] }] },
    { label: '蹲下来一起看', isDefault: true, outcomes: [{ weight: 1, text: '看了小半个时辰，草没动，你们也没动。', effects: [herb(5)] }] },
    { label: '绕过去，做别的', outcomes: [{ weight: 1, text: '你在另一头松土。她还在那儿蹲着。', effects: [nothing] }] }
  ]),
  ev('ev_cc_qingyao_2', 'cc_qingyao', '不入药的那株·等花',
    '「给我娘种的。」她说，「她说这草开花时是白的，开一夜就谢。她没等到。」她用铲子尖拨了拨土，「我一直不知道它什么时候开。书上也写得不清楚。」', 3, [
    { label: '答应陪她等到花开', isDefault: true, outcomes: [{ weight: 1, text: '她抬头看了你一眼，很快又低下去：「那你可别嫌久。」', effects: [buff('blessed')] }] },
    { label: '说也许可以查典籍', outcomes: [{ weight: 1, text: '「查过了。」她笑了笑，「书上的字我认得，就是没写。」', effects: [exp(320)] }] },
    { label: '说人各有命', outcomes: [{ weight: 1, text: '她没接话，铲子尖在土里戳了个小坑，又填上了。', effects: [nothing] }] }
  ]),
  ev('ev_cc_qingyao_3', 'cc_qingyao', '不入药的那株·开了一夜',
    '那天夜里它开了。白得几乎不像活物，只有一朵，开在最低的那根枝上。青瑶坐在旁边，一直坐到天亮，花谢了也没动。露水从花瓣上滚下来，落在她手背上。', 4, [
    { label: '陪她坐到天亮', isDefault: true, outcomes: [{ weight: 1, text: '天亮时她说了句「谢谢你」，声音有点哑。', effects: [buff('blessed')] }] },
    { label: '摘下来给她', outcomes: [{ weight: 1, text: '她接过去，捏在手里，捏得花瓣都皱了：「这样不好。它本来是开着的。」', effects: [herb(12)] }] },
    { label: '悄悄走开，让她一个人待着', hint: '与之断缘', endsChain: true, outcomes: [{ weight: 1, text: '你走到药圃门口回头看了一眼。她还坐在那儿，背很直。', effects: [nothing] }] }
  ]),

  // ── 铁岭 ──
  ev('ev_cc_tieling_1', 'cc_tieling', '砸偏的那一锤',
    '铁岭的锤子砸偏了。不是砸在铁上，是砸在砧子边沿，火星溅了一地。他握着锤柄的手在抖，抖得握都费劲。他盯着那只手看了很久，然后把它藏到身后：「没事。这锤子我拿了四十年，手生了。」', 3, [
    { label: '问他手怎么了', outcomes: [{ weight: 1, text: '「老毛病。」他把袖子拉下来盖住手腕，「不碍事。」', effects: [exp(280)] }] },
    { label: '递水给他', isDefault: true, outcomes: [{ weight: 1, text: '他接过去喝了一口，手抖得水洒在衣襟上。他没擦。', effects: [nothing] }] },
    { label: '不问，看他继续打', outcomes: [{ weight: 1, text: '他又砸偏了两次，第三次终于砸在了铁上。', effects: [ore(8)] }] }
  ]),
  ev('ev_cc_tieling_2', 'cc_tieling', '砸偏的那一锤·他爹的锤',
    '「这锤是我爹打的。」他把锤子翻过来给你看，柄上有一道旧裂，用铜箍了一圈，「他打了一辈子，想打出一把能镇住山的剑，没打成。死前把锤给我，说了一句：接着打。」', 4, [
    { label: '问他还差多少火', outcomes: [{ weight: 1, text: '「不知道。」他说，「我爹也不知道。他要知道，就打下了。」', effects: [buff('insight')] }] },
    { label: '说镇山的剑未必打得出来', outcomes: [{ weight: 1, text: '「打不出来也得打。」他把锤放回砧上，「不然我爹那句话算什么。」', effects: [exp(420)] }] },
    { label: '什么都不说，替他把炉火拨旺', isDefault: true, outcomes: [{ weight: 1, text: '火苗起来的时候，他看了你一眼，什么也没说。', effects: [ore(10)] }] }
  ]),
  ev('ev_cc_tieling_3', 'cc_tieling', '砸偏的那一锤·最后一炉',
    '他点起了炉子。火比平时旺，人也比平时直。他说他打最后一炉，打不成就算了，手不重要了。铁在火里慢慢变白，白得像要化掉，砧子底下的水盆开始冒气。', 5, [
    { label: '替他掌钳，陪他打完这一炉', isDefault: true, outcomes: [{ weight: 1, text: '锤声一直响到后半夜。剑有没有镇住山不知道，但他打完时笑了。', effects: [buff('blessed')] }] },
    { label: '让他先治手，剑可以慢一点', outcomes: [{ weight: 1, text: '他想了很久，把火压了下去：「也行。反正山也不急着镇。」', effects: [exp(600)] }] },
    { label: '接过来，替他打这一炉', hint: '与之断缘', endsChain: true, outcomes: [{ weight: 1, text: '他站在旁边看你打，一句话没说。锤子比你想的重得多。', effects: [ore(16)] }] }
  ]),

  // ── 狐璃 ──
  ev('ev_cc_huli_1', 'cc_huli', '不照镜·背对',
    '客栈的铜镜擦得很亮。狐璃坐下来，背对着镜子，把头发往肩后拨了拨，从头到尾没往镜里看一眼。你提醒她镜子在这儿，她笑了一下：「我知道。」', 4, [
    { label: '问她为什么', outcomes: [{ weight: 1, text: '「照了也没什么好看的。」她说得极自然，自然得像真话。', effects: [exp(280)] }] },
    { label: '把镜子转过去', isDefault: true, outcomes: [{ weight: 1, text: '她伸手按住镜面，力气不大，却很稳：「别转。」', effects: [nothing] }] },
    { label: '不再问，坐下喝茶', outcomes: [{ weight: 1, text: '你们喝了一壶茶。镜子里映着半间屋子，只有她那一侧是空的。', effects: [buff('insight')] }] }
  ]),
  ev('ev_cc_huli_2', 'cc_huli', '不照镜·空镜',
    '你终于还是看见了。镜子照出半间屋子、一张桌、一把椅，照不出坐在椅子上的她。她顺着你的目光看过去，一点也不慌：「本来就没有。我这张脸是给自己看的，不是给镜子看的。」', 5, [
    { label: '问她那张脸是什么做的', outcomes: [{ weight: 1, text: '「你想看什么，它就是什么。」她说，「所以我不敢让你看太久。」', effects: [buff('insight')] }] },
    { label: '说我不在乎', outcomes: [{ weight: 1, text: '她安静了一会儿，说：「你在乎的话，反而简单些。」', effects: [exp(400)] }] },
    { label: '沉默着把镜子收起来', isDefault: true, outcomes: [{ weight: 1, text: '镜子收进箱底。她看着你收，一直没出手帮。', effects: [nothing] }] }
  ]),
  ev('ev_cc_huli_3', 'cc_huli', '不照镜·一面镜',
    '你要去很远的地方一趟。她替你理了理衣领，忽然问：「回来的时候，你还认得我吗？」她笑着，眼睛弯起来，和第一次见时一模一样，可你忽然不确定自己记得的到底是哪一张脸。', 6, [
    { label: '说认得', isDefault: true, outcomes: [{ weight: 1, text: '她点点头，把你衣领最后一点褶皱抹平：「那我就放心了。」', effects: [buff('blessed')] }] },
    { label: '说别问了，等我回来', outcomes: [{ weight: 1, text: '她推了你一把，笑着说快走吧。你走了很远，还听见她在原地笑。', effects: [exp(700)] }] },
    { label: '说我也许认不出了', hint: '与之断缘', endsChain: true, outcomes: [{ weight: 1, text: '她的手停在你衣领上，然后慢慢收回去：「那也好。省得我等你。」', effects: [nothing] }] }
  ]),

  // ── 水映 ──
  ev('ev_cc_shuiying_1', 'cc_shuiying', '水里的那个',
    '水映坐在溪边，一直看着水里。她忽然问你：「你看那个，是我吗？」水里的人和她一样，也正抬头看着岸上。风一吹，水皱了，那张脸碎成很多块，又慢慢合起来。', 5, [
    { label: '说是', outcomes: [{ weight: 1, text: '她点点头，眼睛还盯着水面：「可我觉得她比我清楚。」', effects: [exp(300)] }] },
    { label: '说不是', outcomes: [{ weight: 1, text: '她愣了愣，转头看你，像是头一次听见这个说法。', effects: [buff('insight')] }] },
    { label: '说这问题我答不了', isDefault: true, outcomes: [{ weight: 1, text: '「答不了也没什么。」她笑了笑，「我也是问自己。」', effects: [nothing] }] }
  ]),
  ev('ev_cc_shuiying_2', 'cc_shuiying', '水里的那个·三个名字',
    '「我换过三个名字。」她说，「第一个是家里人叫的，第二个是师父给的，第三个是我自己挑的。现在这三个我都不太确定了——你说，哪一个才是我？」', 6, [
    { label: '叫出她第一个名字', outcomes: [{ weight: 1, text: '她听见了，肩膀动了一下，很久才说：「……原来还有人记得。」', effects: [buff('blessed')] }] },
    { label: '说现在的名字就好', isDefault: true, outcomes: [{ weight: 1, text: '「现在这个是我自己挑的。」她重复了一遍，像在确认。', effects: [exp(420)] }] },
    { label: '说你不需要名字', outcomes: [{ weight: 1, text: '「那就是没有地方回去。」她说完，把手伸进水里搅了搅。', effects: [nothing] }] }
  ]),
  ev('ev_cc_shuiying_3', 'cc_shuiying', '水里的那个·水定了',
    '那天水面很静，一点风也没有。她坐在边上，没有看水，而是看着你。你忽然发现，这是你认识她以来，她第一次看向水面以外的地方。', 7, [
    { label: '与她对坐，就这么坐着', isDefault: true, outcomes: [{ weight: 1, text: '坐了半日。水面始终没动，她也没动。', effects: [buff('blessed')] }] },
    { label: '说水里的那个也很好', outcomes: [{ weight: 1, text: '她摇头：「她不会累，也不会走。可我想走。」', effects: [exp(560)] }] },
    { label: '起身离开，留她一个人', hint: '与之断缘', endsChain: true, outcomes: [{ weight: 1, text: '你走出很远，回头看了一眼。她还坐着，已经又看向水里了。', effects: [nothing] }] }
  ]),

  // ── 衍大 ──
  ev('ev_cc_yanda_1', 'cc_yanda', '替人说话',
    '集市上有个摊主被人围着推搡。衍大挤进去，嗓门大得半条街都听见：「他秤是准的，我天天在这儿买。」他其实不认得那摊主，说完自己也脸红，站在那儿不知道该把手往哪放。', 1, [
    { label: '站到他旁边', outcomes: [{ weight: 1, text: '他看见你，腰杆一下就直了，嗓门又高了两分。', effects: [exp(320)] }] },
    { label: '问他不认得为何管', outcomes: [{ weight: 1, text: '「不认得。」他挠头，「就是看不下去。」', effects: [buff('insight')] }] },
    { label: '在人群外看着', isDefault: true, outcomes: [{ weight: 1, text: '人散了。他一个人站在摊子前，替人家把翻倒的筐扶正。', effects: [nothing] }] }
  ]),
  ev('ev_cc_yanda_2', 'cc_yanda', '替人说话·手在抖',
    '「我小时候也被人围着过。」他挠头，「没人替我说话。后来我自己学会了喊，喊得比谁都响。」他笑了笑，「其实喊完手是抖的，你没看见。」', 2, [
    { label: '说下次我替你喊', outcomes: [{ weight: 1, text: '他摆手说不用，可后来每次喊完，都会往你那边看一眼。', effects: [buff('blessed')] }] },
    { label: '说你不必每次都喊', outcomes: [{ weight: 1, text: '「总得有人喊。」他说，「不然那人得多闷。」', effects: [exp(380)] }] },
    { label: '拍拍他的肩', isDefault: true, outcomes: [{ weight: 1, text: '他愣了一下，然后咧嘴笑了，笑得很大声。', effects: [nothing] }] }
  ]),
  ev('ev_cc_yanda_3', 'cc_yanda', '替人说话·这一次轮到他',
    '这一次他被人围着。人群里有几句很难听的话，他站在原地，嗓门明明那么大，却一个字也没喊出来。你看见他的手在袖子里抖，抖得连袖子都跟着动。', 3, [
    { label: '替他把话说尽', isDefault: true, outcomes: [{ weight: 1, text: '你说完，人群散了。他站在原地看你，眼睛有点红。', effects: [buff('blessed')] }] },
    { label: '和他一起喊', outcomes: [{ weight: 1, text: '两个声音叠在一起，比一个人喊管用得多。', effects: [exp(600), ore(5)] }] },
    { label: '站在他身后，什么也不说', hint: '与之断缘', endsChain: true, outcomes: [{ weight: 1, text: '他回头看见了你，忽然就不抖了，自己把话喊了出来。', effects: [exp(500)] }] }
  ]),

  // ── 慕琴 ──
  ev('ev_cc_muqin_1', 'cc_muqin', '为什么·挑水的人',
    '慕琴从仙门出来，下山第一件事是拦住一个挑水的老人：「你为什么挑水？」老人说家里没水。她又问：「为什么家里没水？」老人愣了，挑着桶走了。她站在原地，还没问完。', 6, [
    { label: '问她为什么这么问', outcomes: [{ weight: 1, text: '「仙门里没人问。」她说，「我想知道山下是不是也不问。」', effects: [exp(340)] }] },
    { label: '替老人答一句', outcomes: [{ weight: 1, text: '她听完，认真记下了，像记一条很重要的道理。', effects: [buff('insight')] }] },
    { label: '说这样问没人受得住', isDefault: true, outcomes: [{ weight: 1, text: '「那我轻一点问。」她说得很认真，不像在开玩笑。', effects: [nothing] }] },
    { label: '不接话，让她自己问下去', hint: '与之断缘', endsChain: true, outcomes: [{ weight: 1, text: '她追着那老人走远了。你站在原地，听着她的问题被风吹散。', effects: [nothing] }] }
  ]),
  ev('ev_cc_muqin_2', 'cc_muqin', '为什么·问了就下山',
    '「仙门里没人问为什么。」她说，「师父说，问了就下山。所以我下山了。」她看着远处，「我想知道的事很多：剑为什么能斩，人为什么怕死，我为什么会是现在的我。」', 7, [
    { label: '说我也答不上来', outcomes: [{ weight: 1, text: '「答不上来才好。」她说，「答上来了就不用下山了。」', effects: [buff('insight')] }] },
    { label: '说这些问不完', outcomes: [{ weight: 1, text: '「问不完就问到问不动为止。」她说得很快，像早想好了。', effects: [exp(520)] }] },
    { label: '问她最想问哪一个', isDefault: true, outcomes: [{ weight: 1, text: '她想了很久，最后问：「你为什么会在这儿？」', effects: [nothing] }] }
  ]),
  ev('ev_cc_muqin_3', 'cc_muqin', '为什么·最后一问',
    '她要回去了，或者不回去——她还没定。行李放在脚边，收了又打开，打开了又收。临走前她停在门口，回头问你：「你为什么不拦我？」', 8, [
    { label: '因为我拦不住', outcomes: [{ weight: 1, text: '「对。」她点头，「你答得比我想的诚实。」', effects: [exp(700)] }] },
    { label: '因为你该自己走', outcomes: [{ weight: 1, text: '她看了你很久，然后笑了：「这个答案我记下了。」', effects: [buff('blessed')] }] },
    { label: '因为我想你在走之前问完', isDefault: true, outcomes: [{ weight: 1, text: '她愣住，然后低声道：「那我大概问不完了。」', effects: [nothing] }] }
  ]),

  // ── 小狐 ──
  ev('ev_cc_xiaohu_1', 'cc_xiaohu', '旧鞋·衔来',
    '小狐衔来一样东西放在你脚边，是一只很小的鞋，鞋面磨穿了，底上还沾着干掉多年的泥。它退后两步坐下，尾巴压在地上，抬头看你，像在等你说这鞋是谁的。', 0, [
    { label: '蹲下摸摸它的头', outcomes: [{ weight: 1, text: '它把头往你手心顶了顶，眼睛还盯着那只鞋。', effects: [exp(240)] }] },
    { label: '问它在哪儿找的', outcomes: [{ weight: 1, text: '它站起来，往东边跑了两步，又回头等你。', effects: [buff('insight')] }] },
    { label: '把鞋放下，走开', isDefault: true, outcomes: [{ weight: 1, text: '它叼起鞋跟了几步，见你不回头，就在原地坐下了。', effects: [nothing] }] }
  ]),
  ev('ev_cc_xiaohu_2', 'cc_xiaohu', '旧鞋·跟了三年',
    '你顺着它跑的方向走了很久，在一处塌了的旧院子里找到一只同款的鞋。小狐在院子里转圈，转得很快。附近的人说，这院子三年前住过一户人家，孩子走丢过，后来举家搬走了。', 1, [
    { label: '说也许那孩子还活着', outcomes: [{ weight: 1, text: '它停下来，抬头看你，尾巴慢慢摇了一下。', effects: [buff('blessed')] }] },
    { label: '说它该走了', outcomes: [{ weight: 1, text: '它没动，只是把两只鞋往一起推了推。', effects: [exp(300)] }] },
    { label: '什么也不说，陪它站一会儿', isDefault: true, outcomes: [{ weight: 1, text: '院子里很静。风把塌下来的门板吹得响了一声。', effects: [nothing] }] }
  ]),
  ev('ev_cc_xiaohu_3', 'cc_xiaohu', '旧鞋·两只',
    '它把两只鞋并排放在门槛上，自己蹲在旁边。门槛很低，鞋很小，摆得很正，鞋尖朝里。它没有看你，也没有看别处，只看着那两只鞋。', 2, [
    { label: '收下它，带它走', isDefault: true, outcomes: [{ weight: 1, text: '它跟上来，走了几步又回头看了一眼门槛。然后就没再回头。', effects: [buff('blessed')] }] },
    { label: '让它留在这里守着', outcomes: [{ weight: 1, text: '它坐了回去。你走出很远，还能看见门槛上那个小小的影子。', effects: [exp(600)] }] },
    { label: '把鞋埋了，再带它走', hint: '与之断缘', endsChain: true, outcomes: [{ weight: 1, text: '土盖上去的时候，它一直看着。埋完它自己跳进坑边，把土踩实了。', effects: [exp(500), herb(6)] }] }
  ]),

  // ── 老龟 ──
  ev('ev_cc_laogui_1', 'cc_laogui', '渡口七日',
    '老龟在渡口趴了七天，一步没挪。有人要渡河，它也不让路。你问它等谁，它慢慢把头转过来：「一个人。我答应过驮他过去。他上岸的时候说，回来的那天还在这儿等我。」', 3, [
    { label: '问它等了多久', outcomes: [{ weight: 1, text: '「记不清了。」它说，「水涨过四次。」', effects: [exp(320)] }] },
    { label: '陪它趴一会儿', isDefault: true, outcomes: [{ weight: 1, text: '你坐在它旁边。日头从这边挪到那边，河一直响。', effects: [nothing] }] },
    { label: '说人都走远了', outcomes: [{ weight: 1, text: '「答应过的事，走远了也是答应过的。」它说。', effects: [buff('insight')] }] }
  ]),
  ev('ev_cc_laogui_2', 'cc_laogui', '渡口七日·对岸的斧声',
    '「那人在对岸盖了房子。」老龟说，「我听见了斧头声。后来没声了。我没过去看。」它顿了顿，壳上的水早就干了，「我要是过去了，他回来就找不到我了。」', 4, [
    { label: '说我去替你看看', outcomes: [{ weight: 1, text: '你过了河。房子还在，门是关的，门口晾着一件旧衣。', effects: [buff('insight')] }] },
    { label: '说它傻', outcomes: [{ weight: 1, text: '「傻。」它重复了一遍，好像觉得这个词不错。', effects: [exp(420)] }] },
    { label: '说这才是守约', isDefault: true, outcomes: [{ weight: 1, text: '它没说话，把脖子缩回去一半。河风很大，它就那么待着。', effects: [nothing] }] }
  ]),
  ev('ev_cc_laogui_3', 'cc_laogui', '渡口七日·过河',
    '你要过河。老龟慢慢挪到水边，把背露出来：「上来。这河我熟。」它的背上有一层薄薄的青苔，踩上去很稳，稳得不像活物，也不像在动。', 5, [
    { label: '上它的背', isDefault: true, outcomes: [{ weight: 1, text: '过河用了很久。它一句话也没说，只在快靠岸时偏了一下头。', effects: [buff('blessed')] }] },
    { label: '说不用，我自己过', outcomes: [{ weight: 1, text: '它把脖子缩回去，让开了路，看着你下水。', effects: [exp(600)] }] },
    { label: '请它驮到对岸，再一起回来', hint: '与之断缘', endsChain: true, outcomes: [{ weight: 1, text: '它照做了。回来的路上它说：「你是第一个让我回去的。」', effects: [exp(800), ore(6)] }] }
  ])
]

/**
 * 回响：个人线走完（含断缘）之后，世界留下的那一点痕迹。
 *
 * 既有守卫要求「每条链都有一场回响」（core/echoMemory.spec）—— 这个人讲完了他的事,
 * 世界总该有点不一样。事件**不带 chain 标签**、走普通池,靠 `requireChainDone` 开门:
 * 没走完就不该看见这些痕迹,否则等于提前剧透。
 */
export const COMPANION_ECHO_EVENTS: EventDef[] = [
  {
    id: 'ev_echo_cc_yunlang', title: '渡口琴匣',
    text: '渡口的石头上多了个空琴匣，没上锁，也没有人。旁边撑船的说，前几日有人在这儿弹了一整夜的琴，弹完把琴收进匣子就走了。',
    tags: ['general', 'water'], minMajor: 2, weight: 50, requireChainDone: 'cc_yunlang',
    choices: [
      { label: '把匣子盖上', isDefault: true, outcomes: [{ weight: 1, text: '匣子里很干净。你盖上时听见里面轻轻响了一声，像弦。', effects: [exp(600)] }] },
      { label: '坐在石头听一会儿', outcomes: [{ weight: 1, text: '水面很平。你没有听见琴声，但坐了很久。', effects: [buff('insight')] }] }
    ]
  },
  {
    id: 'ev_echo_cc_shuying', title: '规规矩矩的影子',
    text: '客栈的灯下，墙上的影子都规规矩矩跟着人走：人抬手它抬手，人停下它停下。你看了很久，才想起从前见过一个影子抢在人前面。',
    tags: ['general', 'town'], minMajor: 4, weight: 45, requireChainDone: 'cc_shuying',
    choices: [
      { label: '在墙边站一会儿', isDefault: true, outcomes: [{ weight: 1, text: '你的影子老老实实贴在脚边，一步也没抢。', effects: [buff('blessed')] }] },
      { label: '问老板娘那个女子去哪了', outcomes: [{ weight: 1, text: '「上山了。」老板娘说，「走的时候脚步很沉，倒像个正常人。」', effects: [exp(700)] }] }
    ]
  },
  {
    id: 'ev_echo_cc_wangqi', title: '插着木牌的草',
    text: '山道边的草药被人一棵一棵插了木牌，牌上写着名字，字迹抖得厉害，有几个还写错了，划掉重写。牌是新的，泥还没干。',
    tags: ['general', 'wild'], minMajor: 4, weight: 45, requireChainDone: 'cc_wangqi',
    choices: [
      { label: '把写错的牌子翻过来重写', isDefault: true, outcomes: [{ weight: 1, text: '你替他把错字描正。写完了才发现，自己也不知写对没有。', effects: [herb(10)] }] },
      { label: '顺着木牌往上走一段', outcomes: [{ weight: 1, text: '牌一直插到山口。最后一棵草没插牌，只压着一块石头。', effects: [exp(650)] }] }
    ]
  },
  {
    id: 'ev_echo_cc_zhaohua', title: '两道剑痕',
    text: '镇口那片空地上多了两道剑痕，一道深一道浅，并排着，位置分毫不差 —— 像是两个人各自在同一个地方站过。',
    tags: ['general', 'town'], minMajor: 2, weight: 50, requireChainDone: 'cc_zhaohua',
    choices: [
      { label: '在两道痕迹中间站一站', isDefault: true, outcomes: [{ weight: 1, text: '风从两侧过。你忽然明白那两剑为什么会落在同一个位置。', effects: [exp(600)] }] },
      { label: '把浅的那道填上', outcomes: [{ weight: 1, text: '填到一半你停了手，把土又拨了回去。', effects: [buff('insight')] }] }
    ]
  },
  {
    id: 'ev_echo_cc_qingyao', title: '开一夜的白花',
    text: '山坡上多了一小片白花，不种在圃里，零零散散长着。附近的人说这花只在夜里开，天亮就谢，谁也没看清过它开的模样。',
    tags: ['general', 'wild'], minMajor: 4, weight: 45, requireChainDone: 'cc_qingyao',
    choices: [
      { label: '守一夜', isDefault: true, outcomes: [{ weight: 1, text: '花开了。白得不像是活物。天亮时谢尽，你在原地又坐了一会儿。', effects: [buff('insight')] }] },
      { label: '采几枝晒干', outcomes: [{ weight: 1, text: '晒干后白色退了，只剩极浅的黄。你收进药囊。', effects: [herb(12)] }] }
    ]
  },
  {
    id: 'ev_echo_cc_tieling', title: '没开刃的剑',
    text: '镇上的铁匠铺关了门，门轴上积了灰。门口横放着一把没开刃的剑，剑身比寻常的长出半尺，剑柄上箍着一圈旧铜。',
    tags: ['general', 'town'], minMajor: 5, weight: 45, requireChainDone: 'cc_tieling',
    choices: [
      { label: '把剑扶正，靠在门边', isDefault: true, outcomes: [{ weight: 1, text: '剑很沉。扶正时你听见门里有人咳了一声，再听就没了。', effects: [exp(700)] }] },
      { label: '拿起来掂一掂', outcomes: [{ weight: 1, text: '比看着重得多。你放下时小心地让它落回原位。', effects: [ore(12)] }] }
    ]
  },
  {
    id: 'ev_echo_cc_huli', title: '换过的铜镜',
    text: '客栈的铜镜换了新的，亮得有些过分，站在前面能看清眉梢。老板娘说旧的那面照不出人，早该换了。',
    tags: ['general', 'town'], minMajor: 6, weight: 45, requireChainDone: 'cc_huli',
    choices: [
      { label: '在镜前站一会儿', isDefault: true, outcomes: [{ weight: 1, text: '镜子里的人和你一样，正在看镜子。你忽然不太确定这一点。', effects: [buff('insight')] }] },
      { label: '问旧镜去哪了', outcomes: [{ weight: 1, text: '「砸了。」老板娘说，「砸的时候一点声都没有。」', effects: [exp(700)] }] }
    ]
  },
  {
    id: 'ev_echo_cc_shuiying', title: '磨平的石头',
    text: '溪边那块常被人坐的石头被磨平了一块，正好一个人的坐痕。水面很静，什么也没映出来。',
    tags: ['general', 'water'], minMajor: 7, weight: 45, requireChainDone: 'cc_shuiying',
    choices: [
      { label: '在那块坐痕上坐下', isDefault: true, outcomes: [{ weight: 1, text: '石头是温的。你坐了一会儿，没有看水。', effects: [buff('blessed')] }] },
      { label: '把手伸进水里', outcomes: [{ weight: 1, text: '水很凉。你看见自己的手，很清楚地看见。', effects: [exp(700)] }] }
    ]
  },
  {
    id: 'ev_echo_cc_yanda', title: '少了的吵架声',
    text: '集市还是那么吵，但吵架的少了。有人蹲在摊子前替不认识的人讲价，嗓门大得半条街都听得见，讲完自己先红了脸。',
    tags: ['general', 'town'], minMajor: 2, weight: 50, requireChainDone: 'cc_yanda',
    choices: [
      { label: '过去搭一句', isDefault: true, outcomes: [{ weight: 1, text: '他回头看见你，嗓门又高了两分，这回脸不红了。', effects: [buff('blessed')] }] },
      { label: '在旁边看着', outcomes: [{ weight: 1, text: '他讲赢了，把手在衣角上擦了擦，才想起来要装作不在意。', effects: [exp(600)] }] }
    ]
  },
  {
    id: 'ev_echo_cc_muqin', title: '石阶上的字',
    text: '山门的石阶上有人用剑刻了一行小字：「为什么」。字刻得很深，刻完之后没有下文，像是刻的人还在等谁答。',
    tags: ['general', 'mountain'], minMajor: 8, weight: 40, requireChainDone: 'cc_muqin',
    choices: [
      { label: '在旁边刻一个问号', isDefault: true, outcomes: [{ weight: 1, text: '刻完你看了很久。两个问号并排着，看着比一个更像话。', effects: [buff('insight')] }] },
      { label: '用手把字摸一遍', outcomes: [{ weight: 1, text: '石头发凉。你摸到最后一笔时，那笔收得很急。', effects: [exp(800)] }] }
    ]
  },
  {
    id: 'ev_echo_cc_xiaohu', title: '门槛上的两只鞋',
    text: '那座塌了的旧院子，门槛上放着两只很小的鞋，摆得很正，鞋尖朝里。没有人动它们，也没有人收走。',
    tags: ['general', 'wild'], minMajor: 2, weight: 50, requireChainDone: 'cc_xiaohu',
    choices: [
      { label: '蹲下把鞋摆正', isDefault: true, outcomes: [{ weight: 1, text: '本来就摆得很正。你还是伸手扶了一下。', effects: [buff('blessed')] }] },
      { label: '在门槛上坐一会儿', outcomes: [{ weight: 1, text: '院子里长了草，风一过就响。你听见很远的地方有铃铛声。', effects: [exp(620)] }] }
    ]
  },
  {
    id: 'ev_echo_cc_laogui', title: '换了撑篙的',
    text: '渡口的船换了个撑篙的年轻人。他说从前有只老龟在这儿趴了很久，谁劝都不走，后来不知去哪了，只在滩上留了一道很深的印子。',
    tags: ['general', 'water'], minMajor: 4, weight: 50, requireChainDone: 'cc_laogui',
    choices: [
      { label: '去滩上看那道印子', isDefault: true, outcomes: [{ weight: 1, text: '印子很深，边缘已经长出了新草。你顺着它走了几步，方向是上游。', effects: [exp(650)] }] },
      { label: '问那龟还会回来吗', outcomes: [{ weight: 1, text: '「不知道。」年轻人撑开船，「它答应过人的事，总归是办完了。」', effects: [buff('insight')] }] }
    ]
  }
]
