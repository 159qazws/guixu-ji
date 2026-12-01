import { useAdventure } from '@/stores/adventure'
import { useStorySave, STORY_SLOT_COUNT, type StorySlot } from '@/stores/storySave'
import { chapterDef } from '@/data/chapters'
import { storyDef } from '@/data/story'

// 剧情存档:编排逻辑(store 只管数据,sanitize 自愈)。
//
// 读档语义 = 完整回滚(用户口径):把「关卡通关 / 区域解锁 / 格子探索在途 / 已看剧情」
// 与「剧情分支 / 进度」一并回滚到存档时刻。生命周期随世清空(见 core/reincarnation)。

/** 最后一个「小节」类已看剧情(排除终章与分支结果),没有则空串 */
function lastSeenSection(seen: readonly string[]): string {
  for (let i = seen.length - 1; i >= 0; i--) {
    const b = storyDef(seen[i])
    if (b && b.kind !== 'finale' && !b.branchOnly) return seen[i]
  }
  return ''
}

/** 存档位标签:「第X章 · 小节名」 */
export function labelForSlot(slot: StorySlot): string {
  const c = chapterDef(slot.chapter)
  const sec = slot.sectionId ? storyDef(slot.sectionId)?.title ?? '' : ''
  const parts: string[] = []
  if (c) parts.push(c.title)
  if (sec) parts.push(sec)
  return parts.length ? parts.join(' · ') : '未命名进度'
}

/** 组装当前进度快照(剧情域 + 完整回滚所需的进度域) */
export function snapshotCurrent(id: number, now = Date.now()): StorySlot {
  const adv = useAdventure()
  const story = useStorySave()
  const fallback = lastSeenSection(adv.seenStories)
  const sectionId = story.progress.sectionId || fallback
  const chapter = story.progress.sectionId
    ? story.progress.chapter
    : (sectionId ? storyDef(sectionId)?.chapter ?? 0 : 0)
  const slot: StorySlot = {
    id,
    savedAt: now,
    label: '',
    chapter: chapter || 1,
    sectionId,
    choices: { ...story.liveChoices },
    unlocked: [...adv.seenStories],
    cleared: [...adv.cleared],
    unlockedRegions: [...adv.unlocked],
    grid: adv.grid ? (JSON.parse(JSON.stringify(adv.grid)) as StorySlot['grid']) : null
  }
  slot.label = labelForSlot(slot)
  return slot
}

/** 存档到某一位(覆盖) */
export function saveStorySlot(id: number, now = Date.now()): boolean {
  if (!Number.isInteger(id) || id < 1 || id > STORY_SLOT_COUNT) return false
  useStorySave().writeSlot(id, snapshotCurrent(id, now))
  return true
}

/** 清空某一位 */
export function clearStorySlot(id: number): void {
  useStorySave().clearSlot(id)
}

/** 读档:完整回滚进度到该存档时刻 */
export function loadStorySlot(id: number): boolean {
  const story = useStorySave()
  const slot = story.slotAt(id)
  if (!slot) return false
  const adv = useAdventure()
  adv.cleared = [...slot.cleared]
  adv.unlocked = [...slot.unlockedRegions]
  adv.seenStories = [...slot.unlocked]
  adv.grid = slot.grid ? (JSON.parse(JSON.stringify(slot.grid)) as StorySlot['grid']) : null
  story.liveChoices = { ...slot.choices }
  story.progress = { chapter: slot.chapter, sectionId: slot.sectionId }
  return true
}