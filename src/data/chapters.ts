// 主线章节表(唯一一处):章节号 → 章名/提要。
//
// 关卡归属写在 data/regions(每区的 chapter/index),本表只管「这一章叫什么、讲什么」。
// 关数不等长:第一章 2 关、第二章 3 关、第三章 4 关、第四章 3 关、第五章 3 关、
// 第六/七章各 3 关(余波线,终章既平后才开)。
// 日后加章 = 本表加一行 + regions 里排入带新 chapter 的区域 + data/story 补序章/收束。

/**
 * 余波章起始号:从这一章起,除「上一章全通」外还须终章既平(endgame.finaleCleared)。
 * 1~5 章是终章之前的主线,不受此门约束。
 */
export const POSTGAME_CHAPTER_BASE = 6

export interface ChapterDef {
  /** 章节号(1 起),与 RegionDef.chapter 对应 */
  id: number
  /** 章名(如「出山」) */
  name: string
  /** 展示标题(如「第一章 · 出山」) */
  title: string
  /** 章节目录下的一句话提要 —— 短句,只交代处境,不许抒情 */
  intro: string
}

export const CHAPTERS: ChapterDef[] = [
  { id: 1, name: '出山', title: '第一章 · 出山', intro: '师父只送到山门口。往东,别问为什么。' },
  { id: 2, name: '入世', title: '第二章 · 入世', intro: '越往里走,人越多,越不像人。' },
  { id: 3, name: '问道', title: '第三章 · 问道', intro: '人间九境走到头了。门就在那里。' },
  { id: 4, name: '登仙', title: '第四章 · 登仙', intro: '过了那道门,你就不再是人间的了。' },
  { id: 5, name: '余响', title: '第五章 · 余响', intro: '水退了。有些东西,本不该被看见。' },
  // ── 余波章(终章之后)──
  { id: 6, name: '余波', title: '第六章 · 余波', intro: '四界再无守关者。帖背的字,开始自己往外走。' },
  { id: 7, name: '未名', title: '第七章 · 未名', intro: '名字还回来了。可你还认不认得它,是另一回事。' }
]

export function chapterDef(id: number): ChapterDef | undefined {
  return CHAPTERS.find((c) => c.id === id)
}
