import type { EventDef } from '@/types'
import { COMPANION_CHAINS, COMPANION_LORE_EVENTS } from './companionLore'

// 奇缘链:把「事件」从孤立抽奖变成有记忆的连续剧。
// 每条链按 stages 顺序推进,进度存在 adventure.eventChains(跨世保留 —— 这是「缘分」的语义)。
// 链条身份只在 CHAINS 里写一次,不靠 id 前缀猜(原作的教训)。

export interface ChainDef {
  id: string
  name: string
  hint: string
  /** 顺序推进的事件 id;带 chain 标签的事件不会被普通事件池抽到 */
  stages: string[]
  /**
   * 该链只对某位同游者开放:没遇见过这个人,这一段就还没开始。
   * 缺省 = 面向所有人的世界奇缘。
   */
  companion?: string
}

export const CHAIN_TAG = 'chain'
/** 每次遭遇走奇缘的额外概率(奇缘优先于普通际遇) */
export const CHAIN_STAGE_CHANCE = 0.14

const ev = (
  id: string, chain: string, title: string, text: string, minMajor: number,
  choices: EventDef['choices']
): EventDef => ({ id, title, text, tags: [CHAIN_TAG], chain, minMajor, weight: 100, choices })

const nothing = { type: 'nothing' } as const

const BASE_CHAINS: ChainDef[] = [
  {
    id: 'ch_wenxin', name: '问心之路', hint: '有个老者在等你回答同一个问题。',
    stages: ['ev_wenxin_1', 'ev_wenxin_2', 'ev_wenxin_3']
  },
  {
    id: 'ch_lake', name: '湖底古剑', hint: '沉璧寒潭之下,似有金石之声。',
    stages: ['ev_lake_1', 'ev_lake_2']
  },
  {
    id: 'ch_bei', name: '北去无归', hint: '有个背碑的人在往北走,走得极慢。',
    stages: ['ev_bei_1', 'ev_bei_2', 'ev_bei_3']
  },
  {
    id: 'ch_lamp', name: '不灭之灯', hint: '山道尽头有一盏灯,已经亮了很多年。',
    stages: ['ev_lamp_1', 'ev_lamp_2']
  },
  {
    id: 'ch_debt', name: '旧债', hint: '有人拿着一张你不知道自己签过的欠条。',
    stages: ['ev_debt_1', 'ev_debt_2', 'ev_debt_3']
  },
  {
    id: 'ch_song', name: '无字之歌', hint: '山风里有调子,但没有词。',
    stages: ['ev_song_1', 'ev_song_2']
  },
  {
    id: 'ch_well', name: '枯井之底', hint: '一口枯井,底下似乎有回声。',
    stages: ['ev_well_1', 'ev_well_2', 'ev_well_3']
  },
  {
    id: 'ch_mirror', name: '照不见的人', hint: '铜镜里映不出某样东西。',
    stages: ['ev_mirror_1', 'ev_mirror_2']
  }
]

/**
 * 全部奇缘链 = 世界奇缘 + 同游者个人线(P1-2)。
 *
 * 个人线单列一张表是为了让「谁的故事」一眼可查;运行时仍走同一套链机制,
 * 不新增任何抽取/结算路径。`companion` 字段让未相遇的人不会自己找上门。
 */
export const CHAINS: ChainDef[] = [...BASE_CHAINS, ...COMPANION_CHAINS]

const BASE_CHAIN_EVENTS: EventDef[] = [
  // ── 问心之路 ──
  ev('ev_wenxin_1', 'ch_wenxin', '问心·初见', '一位老者在山道旁拦下你:「小友,你求的是什么?」他并不像要听客套话。',
    1, [
      { label: '我求长生', outcomes: [{ weight: 1, text: '老者笑而不语,只在你掌心点了一下。', effects: [{ type: 'exp', secs: 200 }] }] },
      { label: '我求逍遥', outcomes: [{ weight: 1, text: '「逍遥最难。」老者摇头,却给了你一枚旧符。', effects: [{ type: 'buff', id: 'blessed' }] }] },
      { label: '我说不清', outcomes: [{ weight: 1, text: '「说不清才好。」老者大笑而去。', effects: [{ type: 'exp', secs: 300 }] }] }
    ]),
  ev('ev_wenxin_2', 'ch_wenxin', '问心·再遇', '数日后,你又在渡口撞见那老者。他问的还是那句:「你求的是什么?」——这一次,他记得你上次的答案。',
    2, [
      { label: '答案未改', outcomes: [{ weight: 1, text: '「难得。」他递来一本残卷。', effects: [{ type: 'pill', id: 'p_peiyuan', amount: 2 }] }] },
      { label: '我改了主意', outcomes: [{ weight: 1, text: '「改得好。」他反而欣慰。', effects: [{ type: 'buff', id: 'insight' }] }] },
      { label: '反问于他', hint: '与之断缘', endsChain: true, outcomes: [{ weight: 1, text: '老者不再言语。山道尽头,你回头时已无人在。', effects: [nothing] }] }
    ]),
  ev('ev_wenxin_3', 'ch_wenxin', '问心·了尘', '第三次相遇时,老者已老得不成样子。他说:「我这一生只问这一个问题。今日轮到我答了。」',
    4, [
      { label: '听他答', outcomes: [
        { weight: 70, text: '他答完便化作清风,留你一身道韵。', effects: [{ type: 'exp', secs: 1200 }, { type: 'material', id: 'herb', amount: 12 }] },
        { weight: 30, text: '答案你没听懂,但记住了那种清明。', effects: [{ type: 'buff', id: 'insight' }] }
      ] },
      { label: '替他去答', isDefault: true, outcomes: [{ weight: 1, text: '你替他答了。老者合眼而笑。', effects: [{ type: 'exp', secs: 800 }] }] }
    ]),

  // ── 湖底古剑 ──
  ev('ev_lake_1', 'ch_lake', '湖底古剑·闻声', '沉璧寒潭的水底,隐约传来一声剑鸣,像是有人在水下等你已经很久。',
    3, [
      { label: '潜入潭底', outcomes: [
        { weight: 60, text: '潭底插着一柄断剑,你拔起了它。', effects: [{ type: 'equipment', minQualityRank: 3 }] },
        { weight: 40, text: '寒气刺骨,你只捞起一截剑柄。', effects: [{ type: 'material', id: 'ore', amount: 10 }] }
      ] },
      { label: '只在岸边听', isDefault: true, outcomes: [{ weight: 1, text: '剑鸣持续了三夜。你记住了它的节奏。', effects: [{ type: 'exp', secs: 400 }] }] }
    ]),
  ev('ev_lake_2', 'ch_lake', '湖底古剑·认主', '那截剑柄开始在夜里发烫。你明白,水底还有半截在等它。',
    4, [
      { label: '回潭重潜', outcomes: [
        { weight: 75, text: '两截合一,古剑归鞘。', effects: [{ type: 'equipment', minQualityRank: 4 }, { type: 'buff', id: 'focus' }] },
        { weight: 25, text: '剑合上了,却认的不是你。你只得了它的旧鞘。', effects: [{ type: 'equipment', minQualityRank: 2 }, { type: 'buff', id: 'injury' }] }
      ] },
      { label: '把剑柄沉回潭中', hint: '与之断缘', endsChain: true, isDefault: true, outcomes: [{ weight: 1, text: '剑柄入水无声。水面平得像什么都没发生过。', effects: [nothing] }] }
    ])
  ,

  // ── 北去无归 ──
  ev('ev_bei_1', 'ch_bei', '北去无归·同行', '一个背碑的人在同一条路上走了三日,你们始终隔着百步。你追上去问他要往哪去,他说:「北。碑上刻的,是我没走完的那段。」',
    2, [
      { label: '陪他走一程', outcomes: [
        { weight: 70, text: '走了半夜,他把碑放下歇了歇。你替他扶了一把。', effects: [{ type: 'exp', secs: 400 }] },
        { weight: 30, text: '路越走越荒,你鞋底磨穿了。他从碑上抠下一块给你。', effects: [{ type: 'material', id: 'ore', amount: 8 }] }
      ] },
      { label: '问他碑上刻了什么', outcomes: [
        { weight: 1, text: '「我这一生。」他说得很平静。', effects: [{ type: 'buff', id: 'insight' }] }
      ] },
      { label: '各走各路', hint: '与之断缘', isDefault: true, endsChain: true, outcomes: [{ weight: 1, text: '你往南,他往北。回头看时,他还在百步之外。', effects: [nothing] }] }
    ]),
  ev('ev_bei_2', 'ch_bei', '北去无归·换肩', '再次遇见时,碑已经压弯了他的背。他问:「你替我背一段,成吗?」',
    3, [
      { label: '替他背一程', outcomes: [
        { weight: 80, text: '碑极重。压上肩的那一刻,你听见了碑里的字。', effects: [{ type: 'exp', secs: 900 }, { type: 'buff', id: 'injury' }] },
        { weight: 20, text: '你背不动,他还是自己扛了回去,却道了谢。', effects: [{ type: 'exp', secs: 300 }] }
      ] },
      { label: '不背', outcomes: [{ weight: 1, text: '「无妨。」他把碑挪了挪,继续走。', effects: [{ type: 'buff', id: 'injury' }] }] }
    ]),
  ev('ev_bei_3', 'ch_bei', '北去无归·到岸', '北方尽头是一道看不见的墙。他把碑立在墙下,说:「到了。碑归你,我走了。」',
    5, [
      { label: '收下碑', outcomes: [
        { weight: 1, text: '碑上手刻的名字全化了,只剩下你的。', effects: [{ type: 'equipment', minQualityRank: 4 }, { type: 'exp', secs: 2000 }] }
      ] },
      { label: '问他去哪', isDefault: true, outcomes: [{ weight: 1, text: '「哪也不去。我到了。」他坐了下来,像卸了什么东西。', effects: [{ type: 'buff', id: 'blessed' }] }] }
    ]),

  // ── 不灭之灯 ──
  ev('ev_lamp_1', 'ch_lamp', '不灭之灯·守灯人', '灯下坐着一个守灯人。他说这盏灯已经四百年没灭过,而他只是第十七代守灯的。',
    2, [
      { label: '问他灯是做什么的', outcomes: [
        { weight: 1, text: '「照路。」他说,「照的不是活人走的路。」', effects: [{ type: 'buff', id: 'insight' }] }
      ] },
      { label: '替他守一夜', outcomes: [
        { weight: 60, text: '一夜无事。你添了三次油,天亮时他叹说难得。', effects: [{ type: 'exp', secs: 600 }, { type: 'material', id: 'herb', amount: 10 }] },
        { weight: 40, text: '半夜灯忽然暗了一下,你手忙脚乱,他还是道了谢。', effects: [{ type: 'exp', secs: 300 }] }
      ] },
      { label: '不必多事', isDefault: true, outcomes: [{ weight: 1, text: '你绕了过去。灯还亮着,照着一段空路。', effects: [nothing] }] }
    ]),
  ev('ev_lamp_2', 'ch_lamp', '不灭之灯·续油', '守灯人老了。他把油勺递给你:「守灯的规矩只有一条 —— 灯不能灭。别的,你自己定。」',
    4, [
      { label: '接过油勺', outcomes: [
        { weight: 1, text: '你守了三年。三年里你什么都没做,除了看着那点光。', effects: [{ type: 'equipment', minQualityRank: 4 }, { type: 'buff', id: 'insight' }, { type: 'exp', secs: 1500 }] }
      ] },
      { label: '问他为何要守', outcomes: [
        { weight: 1, text: '「不是我守灯。」他说,「是灯在守我 —— 灯灭了,我就想不起自己是谁。」', effects: [{ type: 'buff', id: 'blessed' }] }
      ] },
      { label: '把油勺还给他', hint: '与之断缘', isDefault: true, endsChain: true, outcomes: [{ weight: 1, text: '他接了回去,没说什么。灯还是那么亮。', effects: [nothing] }] }
    ]),

  // ── 旧债 ──
  ev('ev_debt_1', 'ch_debt', '旧债·认账', '一个陌生人拦住你,摊开一张纸:「你签过这个。」上面确实是你的笔迹 —— 但你这一世从没见过他。',
    3, [
      { label: '认了,问欠多少', outcomes: [
        { weight: 1, text: '「不多。」他收起纸,「八百灵石。」', effects: [{ type: 'buff', id: 'injury' }] }
      ] },
      { label: '不认,说是伪的', outcomes: [
        { weight: 1, text: '「你上一世也是这么说的。」他笑了笑,把纸收了。', effects: [{ type: 'exp', secs: 200 }] }
      ] },
      { label: '不理,走开', hint: '与之断缘', isDefault: true, endsChain: true, outcomes: [{ weight: 1, text: '他不追。那张纸在你身后被风吹得哗哗响。', effects: [nothing] }] }
    ]),
  ev('ev_debt_2', 'ch_debt', '旧债·利钱', '他又来了:「利钱我先不收。但你要替我办一件事 —— 上一世你答应的,没做。」',
    4, [
      { label: '答应', outcomes: [
        { weight: 70, text: '事不大:替他把一枚旧符送回某处。你办了。', effects: [{ type: 'exp', secs: 700 }] },
        { weight: 30, text: '事办了一半,另一半他改了主意,让你自己留着那枚符。', effects: [{ type: 'buff', id: 'blessed' }] }
      ] },
      { label: '问他上一世的我是什么人', outcomes: [
        { weight: 1, text: '「和你差不多。」他说,「也这么问过我。」', effects: [{ type: 'buff', id: 'insight' }] }
      ] }
    ]),
  ev('ev_debt_3', 'ch_debt', '旧债·了结', '他把纸撕了:「账清。其实没有债 —— 我只是想看看,这一世的你还认不认。」',
    6, [
      { label: '问他图什么', outcomes: [
        { weight: 1, text: '「认识你的人越少,记得你的就越少。」他说完就走了。', effects: [{ type: 'equipment', minQualityRank: 4 }, { type: 'exp', secs: 2500 }] }
      ] },
      { label: '不收,要他把纸还我', isDefault: true, outcomes: [{ weight: 1, text: '他愣了下,把碎纸给你。你收好,像收了什么别的东西。', effects: [{ type: 'buff', id: 'insight' }, { type: 'exp', secs: 1200 }] }] }
    ]),

  // ── 无字之歌 ──
  ev('ev_song_1', 'ch_song', '无字之歌·听调', '山风里有调子,来回就那几句,没有词。你站着听了一炷香,风也没有停的意思。',
    1, [
      { label: '试着填词', outcomes: [
        { weight: 60, text: '你随口填了几句。风停了一瞬 —— 像是听见了。', effects: [{ type: 'exp', secs: 400 }] },
        { weight: 40, text: '填得不对。风改了个调子,把你那几句盖了过去。', effects: [{ type: 'exp', secs: 150 }] }
      ] },
      { label: '只听着,不接话', outcomes: [{ weight: 1, text: '听久了,你发现那调子其实是在数数 —— 数到九就重来。', effects: [{ type: 'buff', id: 'insight' }] }] },
      { label: '捂住耳朵走开', hint: '与之断缘', isDefault: true, endsChain: true, outcomes: [{ weight: 1, text: '你走出很远,那调子还在。但你已经不必去数它了。', effects: [nothing] }] }
    ]),
  ev('ev_song_2', 'ch_song', '无字之歌·成词', '风又起了。这一次,它停在你面前等你 —— 等着你把那九个字接上。',
    4, [
      { label: '接上', outcomes: [
        { weight: 65, text: '九个字落定,山整个静了下来。此后你走到哪里,哪里就有风跟着。', effects: [{ type: 'equipment', minQualityRank: 4 }, { type: 'buff', id: 'focus' }] },
        { weight: 35, text: '你接错了一个字。风散了,但那股静留在了你身上。', effects: [{ type: 'buff', id: 'insight' }, { type: 'exp', secs: 900 }] }
      ] },
      { label: '让它自己成', isDefault: true, outcomes: [{ weight: 1, text: '你没有开口。风等了一会儿,自己走了。', effects: [nothing] }] }
    ]),

  // ── 枯井之底 ──
  ev('ev_well_1', 'ch_well', '枯井之底·回声', '一口枯井。你朝下喊了一声,回声来得比该有的晚了一点 —— 像是有人先听了,再学给你听。',
    2, [
      { label: '再喊一声,仔细听', outcomes: [
        { weight: 1, text: '第二声的回声多了一个字,不是你喊的。', effects: [{ type: 'buff', id: 'insight' }] }
      ] },
      { label: '扔块石头下去', outcomes: [
        { weight: 70, text: '石头落得很久。到底时没有响。', effects: [{ type: 'exp', secs: 300 }] },
        { weight: 30, text: '石头没落到底 —— 半途被什么接住了。', effects: [{ type: 'material', id: 'ore', amount: 12 }] }
      ] }
    ]),
  ev('ev_well_2', 'ch_well', '枯井之底·下去', '你用绳子下了井。井壁上刻满了字,都是同一句话,用不同的笔迹写了几百遍。',
    4, [
      { label: '读那句话', outcomes: [
        { weight: 1, text: '「别下来。」 —— 你已经在下面了。', effects: [{ type: 'buff', id: 'insight' }, { type: 'exp', secs: 800 }] }
      ] },
      { label: '刻上自己那一遍', outcomes: [
        { weight: 1, text: '你刻完抬头,顶上那点天光小得可怜。', effects: [{ type: 'exp', secs: 500 }, { type: 'buff', id: 'injury' }] }
      ] },
      { label: '立刻上去', hint: '与之断缘', isDefault: true, endsChain: true, outcomes: [{ weight: 1, text: '你爬了上来,把绳子收了。井口看着和来时一样。', effects: [nothing] }] }
    ]),
  ev('ev_well_3', 'ch_well', '枯井之底·底', '井底其实还有一层。你踩下去的时候,踩到了自己刻的那一行字 —— 它已经被别人描过一遍了。',
    6, [
      { label: '继续往下', outcomes: [
        { weight: 1, text: '再往下没有井了,只有一处干干净净的石室,石室正中放着一样东西,像是留给你的。', effects: [{ type: 'equipment', minQualityRank: 5 }, { type: 'exp', secs: 3000 }] }
      ] },
      { label: '描回自己那行,上去', isDefault: true, outcomes: [{ weight: 1, text: '你把字描深了些。这一次,是你自己在下面。', effects: [{ type: 'buff', id: 'insight' }, { type: 'exp', secs: 1500 }] }] }
    ]),

  // ── 照不见的人 ──
  ev('ev_mirror_1', 'ch_mirror', '照不见的人·少一个', '一面旧铜镜。你照见自己、照见身后的树、照见路过的鸟 —— 唯独照不见站在你左边的那个人。',
    3, [
      { label: '问他是谁', outcomes: [
        { weight: 1, text: '他开口了,但镜子里的嘴没动:「我一直在这儿。」', effects: [{ type: 'buff', id: 'insight' }] }
      ] },
      { label: '把镜子给他', outcomes: [
        { weight: 1, text: '他接了,镜子里只剩一片空。他把镜子还你,道了谢。', effects: [{ type: 'exp', secs: 400 }, { type: 'buff', id: 'blessed' }] }
      ] },
      { label: '不看,走开', hint: '与之断缘', isDefault: true, endsChain: true, outcomes: [{ weight: 1, text: '你走了。走出很远才想起来 —— 你一直没听见他的脚步声。', effects: [nothing] }] }
    ]),
  ev('ev_mirror_2', 'ch_mirror', '照不见的人·换位', '这一次是你在镜子里,而他站在外面照你。他说:「轮到你了。」',
    5, [
      { label: '照下去', outcomes: [
        { weight: 1, text: '你在镜子里待了很久。出来的时候,你看得见别人看不见的东西了。', effects: [{ type: 'equipment', minQualityRank: 4 }, { type: 'buff', id: 'insight' }] }
      ] },
      { label: '把镜子摔了', outcomes: [
        { weight: 1, text: '镜碎成几片,每一片里都站着一个你,都在看别处。', effects: [{ type: 'exp', secs: 1000 }, { type: 'buff', id: 'injury' }] }
      ] }
    ])
]

/**
 * 链事件全集 = 世界奇缘 + 同游者个人线。
 *
 * ⚠️ 顺序很重要:`eventEngine` 与 `chainEventDef` 都按 id 查表,
 * 两条链的事件 id 前缀不同(ev_ 与 ev_cc_),不会互相遮蔽;
 * 但同一条链的 stages 顺序**只由 ChainDef.stages 决定**,与这里的排列无关。
 */
export const CHAIN_EVENTS: EventDef[] = [...BASE_CHAIN_EVENTS, ...COMPANION_LORE_EVENTS]

export function chainDef(id: string): ChainDef | undefined {
  return CHAINS.find((c) => c.id === id)
}

/** 反查:某事件属于哪条链第几程 —— 链条身份只此一处 */
export function chainOfEvent(eventId: string): { chain: ChainDef; stage: number } | null {
  for (const c of CHAINS) {
    const idx = c.stages.indexOf(eventId)
    if (idx >= 0) return { chain: c, stage: idx }
  }
  return null
}

export function chainEventDef(id: string): EventDef | undefined {
  return CHAIN_EVENTS.find((e) => e.id === id)
}

/**
 * 链事件全集。
 *
 * ⚠️ 当前**无人调用**:注释原写「惰性拼接,避免与 data/events 形成循环导入」,
 * 但实际只返回 `CHAIN_EVENTS` 一个数组(并没有与 EVENTS 拼接),且全项目零调用。
 * 名字与实现也对不上 —— 它并不返回「所有事件」。
 * 若要接上:应改为 `[...CHAIN_EVENTS, ...EVENTS]` 并在需要「全部际遇」的地方使用
 * (但要留意循环导入);否则可删。
 * 已登记 ROADMAP §4.3;清理阶段按约定**只标注不删除**。
 */
export function allEvents(): EventDef[] {
  // 惰性拼接,避免与 data/events 形成循环导入
  return [...CHAIN_EVENTS]
}
