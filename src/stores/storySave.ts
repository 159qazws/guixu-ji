import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { GridRunState } from '@/types'
import { persistConfig } from '@/utils/storage'
import { CHAPTERS, chapterDef } from '@/data/chapters'
import { storyDef } from '@/data/story'
import { regionDef } from '@/data/regions'

// 剧情存储分片(guixu.story):galgame 式多存档位 + 章节拖拽排序偏好。
//
// 与既有的单一云存档无关 —— 这是「剧情域」的独立存档:
//   · 存档位记录 剧情进度 / 选项分支 / 已解锁内容,外加一份进度快照(完整回滚用)
//   · 章节排序是纯 UI 偏好(未完成章可拖,已完成章自动沉底)
// 生命周期:随世清空(见 core/reincarnation)—— 与 adventure.eventMemories 同口径。

export const STORY_SLOT_COUNT = 6

/** 一个存档位:剧情域 + 完整回滚所需的进度快照 */
export interface StorySlot {
  id: number
  savedAt: number
  label: string
  /** 剧情进度:所在章 */
  chapter: number
  /** 剧情进度:最后阅读的小节 beat id(可为空) */
  sectionId: string
  /** 选项分支记录:beatId -> choiceId */
  choices: Record<string, string>
  /** 已解锁内容(已看剧情 id 快照) */
  unlocked: string[]
  /** 进度快照(完整回滚):已通关关卡 */
  cleared: string[]
  /** 进度快照(完整回滚):已解锁区域 */
  unlockedRegions: string[]
  /** 进度快照(完整回滚):诸域格子探索在途 */
  grid: GridRunState | null
}

const defaultOrder = (): number[] => CHAPTERS.map((c) => c.id)
const emptySlots = (): (StorySlot | null)[] => Array.from({ length: STORY_SLOT_COUNT }, () => null)

/** 只留合法 beatId -> choiceId(该 beat 真有这个选项) */
function sanitizeChoices(v: unknown): Record<string, string> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return {}
  const out: Record<string, string> = {}
  for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
    if (typeof val !== 'string') continue
    if (storyDef(k)?.choices?.some((c) => c.id === val)) out[k] = val
  }
  return out
}

/** 只留通过校验的字符串 id,去重 */
function sanitizeIdList(v: unknown, ok: (x: string) => boolean): string[] {
  if (!Array.isArray(v)) return []
  return [...new Set(v.filter((x): x is string => typeof x === 'string' && ok(x)))]
}

export const useStorySave = defineStore('storySave', () => {
  const slots = ref<(StorySlot | null)[]>(emptySlots())
  /** 当前分支记录(游戏内选择的历史) */
  const liveChoices = ref<Record<string, string>>({})
  /** 当前剧情进度:最后阅读的小节 */
  const progress = ref<{ chapter: number; sectionId: string }>({ chapter: 0, sectionId: '' })
  /** 章节自定义排序(章号数组) */
  const chapterOrder = ref<number[]>(defaultOrder())

  /** 记一笔选择(游戏内走到分支处调用) */
  function recordChoice(beatId: string, choiceId: string) {
    liveChoices.value = { ...liveChoices.value, [beatId]: choiceId }
  }

  /** 更新当前剧情进度(每次读/播完一小节调用) */
  function setProgress(chapter: number, sectionId: string) {
    progress.value = { chapter, sectionId }
  }

  function slotAt(id: number): StorySlot | null {
    return slots.value.find((s) => s?.id === id) ?? null
  }

  /** 写一个存档位(覆盖同名位;非法 id 夹回合法区间) */
  function writeSlot(id: number, slot: StorySlot) {
    if (!Number.isInteger(id) || id < 1 || id > STORY_SLOT_COUNT) return
    const next = [...slots.value]
    const idx = next.findIndex((s) => s?.id === id)
    const at = idx >= 0 ? idx : id - 1
    next[at] = { ...slot, id }
    slots.value = next
  }

  /** 清空一个存档位 */
  function clearSlot(id: number) {
    slots.value = slots.value.map((s) => (s?.id === id ? null : s))
  }

  /** 设定章节排序:去重、只留真实章号、缺失章按章表顺序补全 */
  function setChapterOrder(ids: number[]) {
    const seen = new Set<number>()
    const out: number[] = []
    for (const id of ids) {
      if (Number.isInteger(id) && chapterDef(id) && !seen.has(id)) {
        seen.add(id)
        out.push(id)
      }
    }
    for (const c of CHAPTERS) if (!seen.has(c.id)) out.push(c.id)
    chapterOrder.value = out
  }

  /** 转世清空(随世):存档位、分支记录、进度、排序全部归零 */
  function resetForRebirth() {
    slots.value = emptySlots()
    liveChoices.value = {}
    progress.value = { chapter: 0, sectionId: '' }
    chapterOrder.value = defaultOrder()
  }

  /** 坏档自愈:逐项校验,坏值一律置空/夹回,绝不炸店 */
  function sanitize() {
    const out = emptySlots()
    if (Array.isArray(slots.value)) {
      for (const raw of slots.value) {
        if (!raw || typeof raw !== 'object') continue
        const s = raw as Partial<StorySlot>
        const id = Number.isInteger(s.id) ? (s.id as number) : 0
        if (id < 1 || id > STORY_SLOT_COUNT) continue
        out[id - 1] = {
          id,
          savedAt: Number.isFinite(s.savedAt) ? (s.savedAt as number) : 0,
          label: typeof s.label === 'string' ? s.label : '',
          chapter: typeof s.chapter === 'number' && chapterDef(s.chapter) ? s.chapter : 1,
          sectionId: typeof s.sectionId === 'string' && storyDef(s.sectionId) ? s.sectionId : '',
          choices: sanitizeChoices(s.choices),
          unlocked: sanitizeIdList(s.unlocked, (x) => !!storyDef(x)),
          cleared: sanitizeIdList(s.cleared, (x) => !!regionDef(x)),
          unlockedRegions: sanitizeIdList(s.unlockedRegions, (x) => !!regionDef(x)),
          grid: s.grid && typeof s.grid === 'object' ? (s.grid as GridRunState) : null
        }
      }
    }
    slots.value = out

    liveChoices.value = sanitizeChoices(liveChoices.value)

    const p = progress.value
    progress.value = {
      chapter: p && typeof p.chapter === 'number' && chapterDef(p.chapter) ? p.chapter : 0,
      sectionId: p && typeof p.sectionId === 'string' && storyDef(p.sectionId) ? p.sectionId : ''
    }

    setChapterOrder(Array.isArray(chapterOrder.value) ? chapterOrder.value : [])
  }

  return {
    slots, liveChoices, progress, chapterOrder,
    recordChoice, setProgress, slotAt, writeSlot, clearSlot, setChapterOrder,
    resetForRebirth, sanitize
  }
}, {
  persist: {
    ...persistConfig('story'),
    afterHydrate: () => { useStorySave().sanitize() }
  }
})