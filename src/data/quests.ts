// 章节任务链(P1-1):每章 6~7 条,把「一路通关」拆成看得见的下一步。
//
// 三条纪律(与成就同一套):
//   ① 目标只读**已有状态**,不新造计数、不新造货币 —— 抵达看 `adv.cleared`,
//      剧情节拍看 `adv.seenStories`,历练胜场看 `adv.regionWins`,累计量看 `game.counters`。
//   ② 奖励走既有尺:`stoneByTier(阶, n)`,阶随章号走(后章给得起,前章不虚高)。
//   ③ 一条链**顺序推进**:前一条没完成,后一条不算 —— 所以玩家永远只有一个「当前任务」。
//
// 为什么不做「领取 + 待办列表」:那要新增货币/新增领取状态/新增红点,收益却只是多两次点击。
// 达成即完成、完成即发奖(与成就同一出口),玩家看到的是「我已经走过这里」,不是「我还要点一下」。

export type QuestGoal =
  /** 通关某关(boss 战胜利,记入 adv.cleared) */
  | { kind: 'clear'; regionId: string }
  /** 看过某段剧情(adv.seenStories) */
  | { kind: 'story'; sectionId: string }
  /** 某区历练胜场达到 n(adv.regionWins) */
  | { kind: 'wins'; regionId: string; n: number }
  /** 累计计数达到 n(game.counters) */
  | { kind: 'counter'; counter: string; n: number }

export interface QuestDef {
  id: string
  /** 章号,与 data/chapters 的 ChapterDef.id 对应 */
  chapter: number
  name: string
  /** 一句话「做什么」—— 写成动作,不写成数值条件 */
  hint: string
  goal: QuestGoal
  /** 灵石奖励:阶 = 章号相关,数量见各条 */
  stoneTier: number
  stoneN: number
}

const Q = (
  id: string, chapter: number, name: string, hint: string, goal: QuestGoal, stoneN: number
): QuestDef => ({
  id, chapter, name, hint, goal,
  // 阶跟章走:第 1 章给 1 阶石,第 5 章给 10 阶石(stoneByTier 随阶指数增长,故 n 递减)
  stoneTier: Math.min(12, chapter * 2),
  stoneN
})

export const QUESTS: QuestDef[] = [
  // ════════ 第一章 · 出山 ════════
  Q('q1_open', 1, '山门之外', '读完「序章 · 出山」。', { kind: 'story', sectionId: 'st_ch1_open' }, 3),
  Q('q1_train', 1, '先练手', '在苍梧林海历练胜三场。', { kind: 'wins', regionId: 'r_qingyun', n: 3 }, 3),
  Q('q1_wolf', 1, '断角的狼', '在苍梧林海斩了那头狼。', { kind: 'clear', regionId: 'r_qingyun' }, 4),
  Q('q1_beggar', 1, '碑下的人', '读到「老乞丐」那段。', { kind: 'story', sectionId: 'st_ch1_i3' }, 4),
  Q('q1_snake', 1, '盘蛇古径', '在盘蛇古径历练胜三场。', { kind: 'wins', regionId: 'r_snakemount', n: 3 }, 4),
  Q('q1_exit', 1, '出林', '在盘蛇古径斩了蟒山君。', { kind: 'clear', regionId: 'r_snakemount' }, 6),
  Q('q1_road', 1, '路是走出来的', '累计历练 12 次。', { kind: 'counter', counter: 'explores', n: 12 }, 6),

  // ════════ 第二章 · 入世 ════════
  Q('q2_open', 2, '入世', '读完「序章 · 入世」。', { kind: 'story', sectionId: 'st_ch2_open' }, 3),
  Q('q2_ash', 2, '焦土', '在焚天焦土历练胜五场。', { kind: 'wins', regionId: 'r_ashfield', n: 5 }, 3),
  Q('q2_ghoul', 2, '万骸', '在焚天焦土斩了万骸之主。', { kind: 'clear', regionId: 'r_ashfield' }, 4),
  Q('q2_fisher', 2, '渔人的话', '读到「渔人的话」那段。', { kind: 'story', sectionId: 'st_ch2_i3' }, 4),
  Q('q2_moon', 2, '潭底两轮月', '在沉璧寒潭斩了九尾天狐。', { kind: 'clear', regionId: 'r_moonlake' }, 5),
  Q('q2_valley', 2, '涧里三天', '在蚀魂幽涧斩了心魔之主。', { kind: 'clear', regionId: 'r_shadowvale' }, 6),
  Q('q2_bosses', 2, '关主连斩', '累计诛杀五名守关首领。', { kind: 'counter', counter: 'bossKills', n: 5 }, 6),

  // ════════ 第三章 · 问道 ════════
  Q('q3_open', 3, '门在那里', '读完「序章 · 问道」。', { kind: 'story', sectionId: 'st_ch3_open' }, 3),
  Q('q3_blood', 3, '浮屠血街', '在浮屠血街斩了罗刹鬼王。', { kind: 'clear', regionId: 'r_bloodcity' }, 4),
  Q('q3_rift', 3, '裂天', '在裂天之痕斩了噬界巨口。', { kind: 'clear', regionId: 'r_voidrift' }, 5),
  Q('q3_mw', 3, '明王的账', '读到「明王的账」那段。', { kind: 'story', sectionId: 'st_ch3_i5' }, 4),
  Q('q3_dharma', 3, '无量法场', '在无量法场斩了劫火明王。', { kind: 'clear', regionId: 'r_dharma' }, 5),
  Q('q3_gate', 3, '过关要留一样', '在问道雄关斩了仙门守将。', { kind: 'clear', regionId: 'r_xianmen' }, 6),
  Q('q3_bosses', 3, '十关已破', '累计诛杀十名守关首领。', { kind: 'counter', counter: 'bossKills', n: 10 }, 8),

  // ════════ 第四章 · 登仙 ════════
  Q('q4_open', 4, '过了那道门', '读完「序章 · 登仙」。', { kind: 'story', sectionId: 'st_ch4_open' }, 3),
  Q('q4_river', 4, '倒悬天河', '在倒悬天河斩了河汉将军。', { kind: 'clear', regionId: 'r_galaxy' }, 4),
  Q('q4_dao', 4, '衔烛之渊', '在衔烛之渊斩了道之回声。', { kind: 'clear', regionId: 'r_daochasm' }, 5),
  Q('q4_guixu', 4, '归墟之眼', '在归墟之眼斩了大罗之影。', { kind: 'clear', regionId: 'r_guixu' }, 6),
  Q('q4_break', 4, '再破大关', '累计渡过四重大关天劫。', { kind: 'counter', counter: 'realms_advanced', n: 4 }, 8),
  Q('q4_shore', 4, '对岸', '读到「对岸」那段。', { kind: 'story', sectionId: 'st_ch4_i12' }, 5),

  // ════════ 第五章 · 余响 ════════
  Q('q5_open', 5, '水退了', '读完「序章 · 余响」。', { kind: 'story', sectionId: 'st_ch5_open' }, 3),
  Q('q5_ferry', 5, '坠虚古渡', '在坠虚古渡斩了劫波渡主。', { kind: 'clear', regionId: 'r_zhuixu' }, 5),
  Q('q5_city', 5, '潮生故城', '在潮生故城斩了潮生侯。', { kind: 'clear', regionId: 'r_chaosheng' }, 5),
  Q('q5_name', 5, '最后一个名字', '读到「最后一个名字」那段。', { kind: 'story', sectionId: 'st_ch5_i10' }, 5),
  Q('q5_weiming', 5, '未名之墟', '在未名之墟斩了未名者。', { kind: 'clear', regionId: 'r_weiming' }, 6),
  Q('q5_bosses', 5, '关山踏遍', '累计诛杀十五名守关首领。', { kind: 'counter', counter: 'bossKills', n: 15 }, 8),
  Q('q5_close', 5, '余响', '读完「收束 · 余响」。', { kind: 'story', sectionId: 'st_ch5_close' }, 10),

  // ════════ 第六章 · 余波 ════════
  // 终章既平才开;这一章不催人赶路,只把帖背的字一段段认回来。
  Q('q6_open', 6, '水退了', '读完「序章 · 余波」。', { kind: 'story', sectionId: 'st_ch6_open' }, 10),
  Q('q6_ink', 6, '帖背的字', '读完「余波 · 帖背的字」。', { kind: 'story', sectionId: 'st_postgame_ink' }, 10),
  Q('q6_tiebei', 6, '断桅', '在帖背滩斩了守船人。', { kind: 'clear', regionId: 'r_tiebei' }, 10),
  Q('q6_name', 6, '一个姓', '读完「余波 · 一个姓」。', { kind: 'story', sectionId: 'st_postgame_name' }, 10),
  Q('q6_xingpu', 6, '谱上的空牌', '在姓谱镇斩了守姓者。', { kind: 'clear', regionId: 'r_xingpu' }, 12),
  Q('q6_zhaoyin', 6, '灯全灭了', '在招引滩斩了引潮人。', { kind: 'clear', regionId: 'r_zhaoyin' }, 12),
  Q('q6_close', 6, '往东', '读完「收束 · 余波」。', { kind: 'story', sectionId: 'st_ch6_close' }, 12),

  // ════════ 第七章 · 未名 ════════
  Q('q7_open', 7, '井里的字', '读完「序章 · 未名」。', { kind: 'story', sectionId: 'st_ch7_open' }, 10),
  Q('q7_mingjing', 7, '一样的脸', '在名井斩了借名人。', { kind: 'clear', regionId: 'r_mingjing' }, 12),
  Q('q7_echo', 7, '师父的声音', '读到「回声」那段。', { kind: 'story', sectionId: 'st_ch7_i3' }, 10),
  Q('q7_kongbai', 7, '软墙', '在空白巷斩了空白之墙。', { kind: 'clear', regionId: 'r_kongbai' }, 12),
  Q('q7_lamp', 7, '灯芯', '读到「灯芯」那段。', { kind: 'story', sectionId: 'st_ch7_i5' }, 10),
  Q('q7_dongtou', 7, '留下什么', '在东头斩了提灯人。', { kind: 'clear', regionId: 'r_dongtou' }, 12),
  Q('q7_close', 7, '未名', '读完「收束 · 未名」。', { kind: 'story', sectionId: 'st_ch7_close' }, 12)
]

export function questsOfChapter(chapter: number): QuestDef[] {
  return QUESTS.filter((q) => q.chapter === chapter)
}

export function questDef(id: string): QuestDef | undefined {
  return QUESTS.find((q) => q.id === id)
}
