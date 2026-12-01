import type { RegionDef } from '@/types'
import { REGIONS, regionDef } from '@/data/regions'
import { CHAPTERS, POSTGAME_CHAPTER_BASE, type ChapterDef } from '@/data/chapters'
import { STORY, levelBriefId, storyDef, type StoryBeat } from '@/data/story'
import { useAdventure } from '@/stores/adventure'
import { useEndgame } from '@/stores/endgame'
import { useUi } from '@/stores/ui'
import { useStorySave } from '@/stores/storySave'
import { flag } from './featureFlags'

// 主线:章节 / 编号 / 剧情触发的**唯一出口**。
//
// 关卡本身仍是 data/regions 的区域(走格子探索那套),本模块只负责:
//   · 把 chapter/index 拼成编号「1-1」
//   · 按章分组(供主线页渲染)
//   · 算出「进关/通关时该播且未看过」的剧情 id
// 不改任何战斗/掉落/事件判定。

/** 关卡编号「1-1」;非章节区域(挂机合成区)返回空串 */
export function regionCode(regionId: string): string {
  const r = regionDef(regionId)
  if (!r || r.chapter <= 0 || r.index <= 0) return ''
  return `${r.chapter}-${r.index}`
}

/** 本章全部关卡,按 index 升序 */
export function chapterRegions(chapter: number): RegionDef[] {
  return REGIONS.filter((r) => r.chapter === chapter).sort((a, b) => a.index - b.index)
}

/** 主线目录:每章 + 其关卡(章序即 CHAPTERS 顺序) */
export function chapterList(): { def: ChapterDef; regions: RegionDef[] }[] {
  return CHAPTERS.map((def) => ({ def, regions: chapterRegions(def.id) }))
}

/** 该区域是否本章末关(通关它即收束本章) */
export function isChapterLast(regionId: string): boolean {
  const r = regionDef(regionId)
  if (!r || r.chapter <= 0) return false
  const list = chapterRegions(r.chapter)
  return list.length > 0 && list[list.length - 1].id === r.id
}

/** 本章进度:已通关数 / 总关数 */
export function chapterProgress(chapter: number, cleared: readonly string[]): { cleared: number; total: number } {
  const list = chapterRegions(chapter)
  return { cleared: list.filter((r) => cleared.includes(r.id)).length, total: list.length }
}

/** 进关时应播的剧情 = 该战斗节的前置剧情(序章/过场/本关简报),未看过的才播 */
export function storyOnEnter(regionId: string, seen: readonly string[]): string[] {
  const r = regionDef(regionId)
  if (!r || r.chapter <= 0) return []
  const node = chapterTimeline(r.chapter, [], seen).find((n) => n.kind === 'battle' && n.regionId === r.id)
  return node ? node.beats.filter((id) => !seen.includes(id)) : []
}

/** 通关本章末关时应播的剧情 = 章末剧情节(余下过场 + 收束),已看过的滤掉 */
export function storyOnChapterClear(regionId: string, seen: readonly string[]): string[] {
  const r = regionDef(regionId)
  if (!r || r.chapter <= 0 || !isChapterLast(regionId)) return []
  const node = chapterTimeline(r.chapter, [], seen).find((n) => n.kind === 'story')
  return node ? node.beats.filter((id) => !seen.includes(id)) : []
}

/**
 * 剧情出队收口:取出队首(ui)并标记已看(adventure)。
 * 所有「点继续」都走这里,保证「出队」与「落档」不会只做一个。
 */
export function dismissStory(): void {
  const id = useUi().shiftStory()
  if (!id) return
  useAdventure().markStorySeen(id)
  // 剧情进度:读过一节,就把「最后阅读位置」推进到它(分支结果/终章不算小节)
  const b = storyDef(id)
  if (b && b.kind !== 'finale' && !b.branchOnly) useStorySave().setProgress(b.chapter, b.id)
}

// ── 章节时间线:战斗节为主、剧情节为辅 ──
//
// 一节 = 一次可推进的进度单位:
//   · 战斗节 —— 一个区域(1-1 这种关卡),**开打前先播前置剧情**
//     (序章/上一战后到本战前的过场/本关简报,按 order 顺序);
//   · 剧情节 —— 只收章末余下的过场与收束(每章最多一节,剧情不能单独成串)。
// 好处:展开章节看到的多数是战斗节,剧情不再是主体;每场战斗都有戏可看,
// 且剧情分段一条不丢、顺序不乱(全部 beat 各归其位,不重不漏)。

/** 本章小节种类 */
export type SectionKind = 'story' | 'battle'

/** 时间线上的一个小节 */
export interface ChapterTimelineNode {
  id: string
  kind: SectionKind
  /** 展示序号(1 起) */
  no: number
  title: string
  /** 战斗节:关卡编号「1-1」;剧情节为空串 */
  code: string
  /** 战斗节:区域 id */
  regionId?: string
  /** 本节涉及的剧情 id(战斗节 = 前置剧情;剧情节 = 本节全部段落) */
  beats: string[]
  /** 已完成:战斗节 = 已通关;剧情节 = 全部已读 */
  done: boolean
  /** 副注(如「前置剧情 4 段」「章末收束」) */
  note: string
}

/** 本章小节(原口径:纯剧情段落,按 order 升序)—— 时间线由它派生 */
export function chapterSections(chapter: number): StoryBeat[] {
  return STORY
    .filter((s) => s.chapter === chapter && s.kind !== 'finale' && !s.branchOnly)
    .sort((a, b) => a.order - b.order)
}

/** 本章小节数(纯剧情段落数) */
export function sectionCount(chapter: number): number {
  return chapterSections(chapter).length
}

/**
 * 本章时间线:战斗节 + 至多一个章末剧情节。
 * 归位规则:一段剧情落在「其后第一个关卡简报」之前;末关之后无人接的,归章末剧情节。
 */
export function chapterTimeline(
  chapter: number, cleared: readonly string[], seen: readonly string[]
): ChapterTimelineNode[] {
  const beats = chapterSections(chapter)
  if (beats.length === 0) return []
  const regions = chapterRegions(chapter)
  const buckets = new Map<string, StoryBeat[]>()
  for (const r of regions) buckets.set(r.id, [])
  const tail: StoryBeat[] = []
  for (const b of beats) {
    if (b.kind === 'level-brief' && b.regionId && buckets.has(b.regionId)) {
      buckets.get(b.regionId)!.push(b)
      continue
    }
    const host = regions.find((r) => {
      const brief = storyDef(levelBriefId(r.chapter, r.index))
      return !!brief && b.order <= brief.order
    })
    if (host) buckets.get(host.id)!.push(b)
    else tail.push(b)
  }
  const nodes: ChapterTimelineNode[] = regions.map((r) => {
    const group = buckets.get(r.id) ?? []
    return {
      id: `battle:${r.id}`,
      kind: 'battle' as const,
      no: 0,
      title: r.name,
      code: regionCode(r.id),
      regionId: r.id,
      beats: group.map((b) => b.id),
      done: cleared.includes(r.id),
      note: group.length > 0 ? `前置剧情 ${group.length} 段` : ''
    }
  })
  if (tail.length > 0) {
    const close = tail[tail.length - 1]
    nodes.push({
      id: `story:ch${chapter}`,
      kind: 'story',
      no: 0,
      title: close.kind === 'chapter-close' ? close.title : '章末',
      code: '',
      beats: tail.map((b) => b.id),
      done: tail.every((b) => seen.includes(b.id)),
      note: '章末收束'
    })
  }
  return nodes.map((n, i) => ({ ...n, no: i + 1 }))
}

export type ChapterStatus = '未解锁' | '未开始' | '进行中' | '已完成'

/**
 * 余波章内容是否开放:终章归墟已平 + 运营开关没被关停。
 * 章页与「诸域」区域入口共用这一处判定,避免从区域链绕过终章硬前置。
 */
export function postgameContentOpen(): boolean {
  return useEndgame().finaleCleared && flag('content.postgame')
}

/**
 * 本章是否已解锁:第 1 章常开,其余须**上一章全部通关**。
 * 余波章(第六章起)另加一道门:终局页的归墟必须已经平定 ——
 * 它不是「下一章」,是终章之后的余波,没打完终章就没有余波可言。
 */
export function chapterUnlocked(chapter: number, cleared: readonly string[]): boolean {
  if (chapter <= 1) return true
  const prev = chapterProgress(chapter - 1, cleared)
  if (!(prev.total > 0 && prev.cleared >= prev.total)) return false
  if (chapter >= POSTGAME_CHAPTER_BASE) return postgameContentOpen()
  return true
}

/** 该区域是否卡在余波章门槛上(非余波章区域恒为 false) */
export function postgameRegionLocked(region: RegionDef): boolean {
  return region.chapter >= POSTGAME_CHAPTER_BASE && !postgameContentOpen()
}

/** 余波章区域的门槛说明(区域入口与章页共用同一句) */
export function postgameLockReason(region: RegionDef): string {
  if (!postgameRegionLocked(region)) return ''
  return flag('content.postgame') ? '需先往终局页平定归墟' : '余波内容暂未开放'
}

/** 章节状态:未解锁 > 已完成 > 进行中 > 未开始 */
export function chapterStatus(chapter: number, cleared: readonly string[], seen: readonly string[]): ChapterStatus {
  if (!chapterUnlocked(chapter, cleared)) return '未解锁'
  const { cleared: n, total } = chapterProgress(chapter, cleared)
  if (total > 0 && n >= total) return '已完成'
  if (n > 0) return '进行中'
  const hasSeen = STORY.some((s) => s.chapter === chapter && s.kind !== 'finale' && !s.branchOnly && seen.includes(s.id))
  return hasSeen ? '进行中' : '未开始'
}

/** 播一组剧情(战斗节的前置剧情 / 章末剧情节):未解锁、未开始的章一律不许 */
export function playStoryBeats(chapter: number, ids: readonly string[]): boolean {
  const adv = useAdventure()
  const st = chapterStatus(chapter, adv.cleared, adv.seenStories)
  if (st === '未开始' || st === '未解锁') return false
  const queue = ids.filter((id) => {
    const b = storyDef(id)
    return !!b && b.kind !== 'finale' && !b.branchOnly
  })
  if (queue.length === 0) return false
  useUi().pushStory(queue)
  return true
}

/**
 * 点小节进入剧情:小节 id 必须是本章真实存在的一段,播它一段(回看也走这里)。
 * 与 playStoryBeats 同一出口,只是把「按 id 找一段」这一步收在服务层。
 */
export function playSection(chapter: number, sectionId: string): boolean {
  const sec = chapterSections(chapter).find((s) => s.id === sectionId)
  return sec ? playStoryBeats(chapter, [sec.id]) : false
}

/**
 * 选一个选项:记录分支 + 出队当前段(落档)+ 有 next 则续播分支结果。
 * 与 dismissStory 同一条「出队 + 落档」纪律,只是多记一笔选择。
 */
export function chooseStory(beatId: string, choiceId: string): boolean {
  const b = storyDef(beatId)
  const choice = b?.choices?.find((c) => c.id === choiceId)
  if (!b || !choice) return false
  useStorySave().recordChoice(beatId, choiceId)
  dismissStory()
  if (choice.next && storyDef(choice.next)) useUi().pushStory([choice.next])
  return true
}
