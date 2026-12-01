import { QUESTS, questsOfChapter, type QuestDef, type QuestGoal } from '@/data/quests'

// 章节任务链的判定层(P1-1)。只读,不改状态 —— 一切都从「已经发生的事」推出来。
//
// 为什么判定不落盘:任务条件本身就是存档里已有的事实(通关名单 / 看过哪几段 / 计数),
// 再存一份「进度」等于抄第二遍,两份还会打架(改档/转世/回档时尤其明显)。
// 唯一需要落盘的是 `done`(发过奖的那几条),理由只有发奖的幂等,不是为了「记住进度」。

/** 判定所需的状态快照 —— 由调用方从各 store 现取,本模块不认识 store */
export interface QuestState {
  /** 已通关区域 id(adv.cleared) */
  cleared: readonly string[]
  /** 已看过的剧情段 id(adv.seenStories) */
  seenStories: readonly string[]
  /** 各区历练胜场(adv.regionWins) */
  regionWins: Readonly<Record<string, number>>
  /** 累计计数(game.counters) */
  counters: Readonly<Record<string, number>>
}

/** 某条任务当前走到哪儿(用于进度条;没提到的来源一律 0) */
export function questProgress(goal: QuestGoal, s: QuestState): { cur: number; need: number } {
  switch (goal.kind) {
    case 'clear':
      return { cur: s.cleared.includes(goal.regionId) ? 1 : 0, need: 1 }
    case 'story':
      return { cur: s.seenStories.includes(goal.sectionId) ? 1 : 0, need: 1 }
    case 'wins':
      return { cur: Math.max(0, s.regionWins[goal.regionId] ?? 0), need: goal.n }
    case 'counter':
      return { cur: Math.max(0, s.counters[goal.counter] ?? 0), need: goal.n }
  }
}

export function questDone(q: QuestDef, s: QuestState): boolean {
  const { cur, need } = questProgress(q.goal, s)
  return cur >= need
}

/**
 * 本次该结算哪几条(顺序推进:本章前一条没完成,后一条不认)。
 *
 * @param done 已发奖的任务 id 表(存档里的 game.questsDone)
 * @returns 按章节、按顺序排列的新达成任务 —— 调用方逐条发奖并写回 done
 */
export function questsToClaim(s: QuestState, done: Readonly<Record<string, true>>): QuestDef[] {
  const out: QuestDef[] = []
  const chapters = [...new Set(QUESTS.map((q) => q.chapter))].sort((a, b) => a - b)
  for (const ch of chapters) {
    for (const q of questsOfChapter(ch)) {
      if (done[q.id]) continue
      // 顺序推进:这一条没达成,本章后面的都不算(哪怕条件早已满足)
      if (!questDone(q, s)) break
      out.push(q)
    }
  }
  return out
}

export interface ChapterQuestView {
  chapter: number
  total: number
  done: number
  /** 当前该做的那一条(全章做完则为 undefined) */
  next?: QuestDef
  /** 当前那条的进度(无 next 时 cur=need=0) */
  cur: number
  need: number
}

/**
 * 一章的任务现状:完成数 + 当前任务 + 进度。
 *
 * 判定「已完成」以 `done` 表为准(奖发过 = 完成),而不是实时条件 ——
 * 否则玩家看到「已完成」但奖还没发的那一瞬,会以为是 bug。
 */
export function chapterQuestView(
  chapter: number, s: QuestState, done: Readonly<Record<string, true>>
): ChapterQuestView {
  const list = questsOfChapter(chapter)
  const doneN = list.filter((q) => done[q.id]).length
  const next = list.find((q) => !done[q.id])
  if (!next) return { chapter, total: list.length, done: doneN, cur: 0, need: 0 }
  const p = questProgress(next.goal, s)
  return { chapter, total: list.length, done: doneN, next, cur: p.cur, need: p.need }
}

/** 全表任务现状(主线页章节目录用:一行「本章 3/7」) */
export function allChapterQuestViews(s: QuestState, done: Readonly<Record<string, true>>): ChapterQuestView[] {
  const chapters = [...new Set(QUESTS.map((q) => q.chapter))].sort((a, b) => a - b)
  return chapters.map((ch) => chapterQuestView(ch, s, done))
}
