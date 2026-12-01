<script setup lang="ts">
import { computed, onUnmounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAdventure } from '@/stores/adventure'
import { useEndgame } from '@/stores/endgame'
import { useGame } from '@/stores/game'
import { useUi } from '@/stores/ui'
import { useStorySave, STORY_SLOT_COUNT } from '@/stores/storySave'
import { POSTGAME_CHAPTER_BASE } from '@/data/chapters'
import { regionDef } from '@/data/regions'
import {
  chapterList, chapterTimeline, chapterStatus, chapterUnlocked, chapterSections, playSection, playStoryBeats,
  type ChapterStatus, type ChapterTimelineNode
} from '@/core/mainline'
import { chapterQuestView, type ChapterQuestView } from '@/core/quest'
import { sideProgress } from '@/core/sideQuest'
import { levelBriefId, storyDef, type StoryBeat } from '@/data/story'
import { canEnter } from '@/core/exploration'
import { startGridRegion } from '@/core/gridExplore'
import { flag } from '@/core/featureFlags'
import { saveStorySlot, loadStorySlot, clearStorySlot } from '@/core/storySave'
import GlyphIcon from '@/components/GlyphIcon.vue'
import NamedMapPanel from '@/components/NamedMapPanel.vue'
import GxFlow from '@/components/GxFlow.vue'
import GxRing from '@/components/GxRing.vue'
import type { GlyphName } from '@/data/glyphs'

// 诸域 · 交互式剧情章节管理界面。
//
// 两重视图:
//   · 章节 —— 未开始/进行中居上(可拖拽排序),已完成自动折叠沉到最底部;点章节展开小节,
//             点小节经 core/mainline.playSection(唯一出口)进入对应剧情。
//   · 剧情存储 —— galgame 式多存档位:记录剧情进度 / 选项分支 / 已解锁内容,读档完整回滚进度。
//
// 进入关卡仍走 core/gridExplore.startGridRegion(唯一出口);本页只做渲染与传意图。

const adv = useAdventure()
const game = useGame()
const ui = useUi()
const endgame = useEndgame()
const storySave = useStorySave()
const router = useRouter()

const view = ref<'chapters' | 'storage'>('chapters')
const expanded = ref<Record<number, boolean>>({})
const finishedOpen = ref(false)

// ---------- 章节视图:分组(未完成在上 / 已完成沉底) ----------

interface ChapterCard {
  def: ReturnType<typeof chapterList>[number]['def']
  regions: ReturnType<typeof chapterList>[number]['regions']
  status: ChapterStatus
  nodes: ChapterTimelineNode[]
  sections: StoryBeat[]
  quest: ChapterQuestView
}

const chapterView = computed(() => {
  const order = storySave.chapterOrder
  const rank = (id: number) => {
    const i = order.indexOf(id)
    return i < 0 ? 999 : i
  }
  // 任务判据全部来自既有状态:通关名单 / 看过哪几段 / 各区胜场 / 计数器。
  // 不另存进度 —— 见 core/quest.ts 的说明。
  const qstate = {
    cleared: adv.cleared,
    seenStories: adv.seenStories,
    regionWins: adv.regionWins,
    counters: game.counters
  }
  // 余波章受功能开关管:关停时整章不渲染(入口不留半成品)
  const shown = chapterList().filter(({ def }) => def.id < POSTGAME_CHAPTER_BASE || flag('content.postgame'))
  const all: ChapterCard[] = shown.map(({ def, regions }) => {
    const status = chapterStatus(def.id, adv.cleared, adv.seenStories)
    const nodes = chapterTimeline(def.id, adv.cleared, adv.seenStories)
    const quest = chapterQuestView(def.id, qstate, game.questsDone)
    return { def, regions, status, nodes, sections: chapterSections(def.id), quest }
  })
  return {
    unfinished: all.filter((c) => c.status !== '已完成').sort((a, b) => rank(a.def.id) - rank(b.def.id)),
    finished: all.filter((c) => c.status === '已完成').sort((a, b) => rank(a.def.id) - rank(b.def.id))
  }
})

/** 支线关(P1-5):与章节并列的一栏,不进章节卡、不计章末收束 */
const sideRows = computed(() => sideProgress(adv.cleared, adv.unlocked))
const sideDone = computed(() => sideRows.value.filter((x) => x.cleared).length)
const sideOpen = ref(false)

// ---------- 对战列表(参考 PokeIdle:紧凑挑战卡,整卡点击即入战) ----------

/** 全部章节(未完成在前,已完成在后) */
const allChapters = computed(() => [...chapterView.value.unfinished, ...chapterView.value.finished])
const totalBattles = computed(() => allChapters.value.reduce((n, c) => n + c.regions.length, 0))
const doneBattles = computed(() => allChapters.value.reduce((n, c) => n + battleDone(c), 0))
const doneChapters = computed(() => chapterView.value.finished.length)
/** 当前该打的一章:第一条尚未锁定的未完成章 */
const nextChapter = computed(() => chapterView.value.unfinished.find((c) => !isLocked(c)) ?? null)
const overallPct = computed(() =>
  totalBattles.value ? Math.round((doneBattles.value / totalBattles.value) * 100) : 0
)

/** 下一节:卡片上只交代这一步,不把整章摊开 */
function nextNodeOf(c: ChapterCard): ChapterTimelineNode | undefined {
  return c.nodes.find((n) => !n.done)
}
function nextLine(c: ChapterCard): string {
  const n = nextNodeOf(c)
  if (!n) return '本章已尽 · 可复战'
  return `${n.kind === 'battle' ? '下一战' : '下一段'} · ${n.title}`
}
function chapterProgress(c: ChapterCard): number {
  return battleDone(c) / Math.max(1, c.regions.length)
}
function ctaLabel(c: ChapterCard): string {
  if (isLocked(c)) return '未解锁'
  if (c.status === '已完成') return '详情'
  return c.status === '未开始' ? '挑战' : '继续'
}
function statusPillCls(s: ChapterStatus): string {
  if (s === '已完成') return 'bg-sunset/15 text-sunset'
  if (s === '进行中') return 'bg-sunset/10 text-sunset-soft'
  if (s === '未解锁') return 'bg-hairline/60 text-ink/30'
  return 'bg-canvas-card/70 text-ink/55'
}

/** 整卡点击:未解锁只提示原因;已完成收进详情;其余直接续上下一节 */
function onChapterCard(c: ChapterCard) {
  if (isLocked(c)) {
    ui.toast(lockReason(c) || '尚未解锁', 'info')
    return
  }
  if (c.status === '已完成') {
    toggle(c.def.id)
    return
  }
  continueChapter(c)
}

function statusMeta(s: ChapterStatus): { glyph: GlyphName; cls: string } {
  if (s === '已完成') return { glyph: 'check', cls: 'text-sunset' }
  if (s === '进行中') return { glyph: 'star', cls: 'text-sunset-soft/80' }
  return { glyph: 'lock', cls: s === '未解锁' ? 'text-ink/25' : 'text-ink/35' }
}

/** 上一章标题与进度(未解锁提示用) */
function prevProgress(id: number): { title: string; cleared: number; total: number } {
  const prev = chapterList().find((x) => x.def.id === id - 1)
  if (!prev) return { title: `第 ${id - 1} 章`, cleared: 0, total: 0 }
  return {
    title: prev.def.title,
    cleared: prev.regions.filter((r) => adv.cleared.includes(r.id)).length,
    total: prev.regions.length
  }
}

function toggle(id: number) {
  expanded.value = { ...expanded.value, [id]: !expanded.value[id] }
}

/** 章节是否仍未解锁(第 2 章起须上一章全通;余波章另须终局已平) */
function isLocked(c: ChapterCard): boolean {
  return !chapterUnlocked(c.def.id, adv.cleared)
}

/** 未解锁的具体原因:先说上一章,上一章通了再说终局 */
function lockReason(c: ChapterCard): string {
  const prev = prevProgress(c.def.id)
  if (prev.cleared < prev.total) return `需先通关「${prev.title}」· 已通 ${prev.cleared}/${prev.total} 关`
  if (c.def.id >= POSTGAME_CHAPTER_BASE && !endgame.finaleCleared) return '需先往终局页平定归墟'
  return ''
}

function inProgress(regionId: string): boolean {
  return adv.grid?.regionId === regionId
}
function lockedReason(regionId: string): string {
  const r = regionDef(regionId)
  return r && !canEnter(r).ok ? canEnter(r).reason : ''
}
function briefLine(chapter: number, index: number): string {
  return storyDef(levelBriefId(chapter, index))?.lines[0] ?? ''
}

/** 战斗节:本章已通 / 总关数 */
function battleDone(c: ChapterCard): number {
  return c.regions.filter((r) => adv.cleared.includes(r.id)).length
}

/** 小节一行提要:战斗节取关卡简报首句,剧情节取本节首段首句 */
function nodeLine(n: ChapterTimelineNode): string {
  if (n.kind === 'battle') {
    const r = n.regionId ? regionDef(n.regionId) : undefined
    return r ? briefLine(r.chapter, r.index) : ''
  }
  return storyDef(n.beats[0])?.lines[0] ?? ''
}

/** 点小节:战斗节进关(开打前自动播前置剧情);剧情节按顺序播整组 */
function onNode(c: ChapterCard, n: ChapterTimelineNode) {
  if (isLocked(c)) {
    ui.toast(lockReason(c) || '尚未解锁', 'info')
    return
  }
  if (n.kind === 'battle' && n.regionId) {
    enter(n.regionId)
    return
  }
  if (!playStoryBeats(c.def.id, n.beats)) ui.toast('本章尚未开始 —— 先前往第一关', 'info')
}

/** 回看战斗节的前置剧情(已读内容,可反复看) */
function replayPrelude(c: ChapterCard, n: ChapterTimelineNode) {
  if (n.beats.length === 0) return
  if (!playStoryBeats(c.def.id, n.beats)) ui.toast('本章尚未开始 —— 先前往第一关', 'info')
}

/** 回看单段剧情小节:按小节 id 走服务层唯一出口 */
function replaySection(c: ChapterCard, sectionId: string) {
  if (!playSection(c.def.id, sectionId)) ui.toast('本章尚未开始 —— 先前往第一关', 'info')
}

/**
 * 章节路线:把本章节点按序铺成步进图 —— 已过 / 当前 / 未至三档。
 * 只按节点自带的 done 标记分档,不另算进度;点节点仍走 onNode 同一个出口。
 */
function flowSteps(c: ChapterCard) {
  const nextId = c.nodes.find((n) => !n.done)?.id
  return c.nodes.map((n) => ({
    id: n.id,
    label: n.code || `第${n.no}节`,
    hint: n.kind === 'battle' ? '战斗' : '剧情',
    state: n.done ? ('done' as const) : n.id === nextId ? ('current' as const) : ('todo' as const)
  }))
}
function pickFlow(c: ChapterCard, id: string) {
  const n = c.nodes.find((x) => x.id === id)
  if (n) onNode(c, n)
}

/** 章节头的「继续 / 开始」:一步续上下一节 —— 战斗节进关,剧情节播完 */
function continueChapter(c: ChapterCard) {
  if (isLocked(c)) return
  const next = c.nodes.find((n) => !n.done)
  if (next) {
    onNode(c, next)
    return
  }
  const target = c.regions.find((r) => !adv.cleared.includes(r.id)) ?? c.regions[0]
  if (target) enter(target.id)
}

function enter(regionId: string) {
  if (inProgress(regionId)) {
    router.push({ name: 'adventure-grid' })
    return
  }
  if (!startGridRegion(regionId)) {
    const r = regionDef(regionId)
    if (r) ui.toast(canEnter(r).reason || '无法前往', 'bad')
    return
  }
  router.push({ name: 'adventure-grid' })
}

// ---------- 拖拽排序(pointer 事件:鼠标与触摸通用) ----------
//
// 只排「未完成/进行中」这一组:已完成章自动沉底,不参与排序。
// 松手时把该组新顺序写回 storySave.chapterOrder(其余章序保持)。

const dragId = ref<number | null>(null)
const dragOverId = ref<number | null>(null)

function onDragStart(e: PointerEvent, id: number) {
  dragId.value = id
  dragOverId.value = id
  ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
  window.addEventListener('pointermove', onDragMove)
  window.addEventListener('pointerup', onDragEnd)
  window.addEventListener('pointercancel', onDragEnd)
}
function onDragMove(e: PointerEvent) {
  if (dragId.value == null) return
  const hit = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)
    ?.closest('[data-chapter-id]') as HTMLElement | null
  if (!hit) return
  const id = Number(hit.dataset.chapterId)
  if (Number.isInteger(id)) dragOverId.value = id
}
function onDragEnd() {
  const from = dragId.value
  const to = dragOverId.value
  cleanupDrag()
  if (from != null && to != null && from !== to) reorder(from, to)
}
function cleanupDrag() {
  dragId.value = null
  dragOverId.value = null
  window.removeEventListener('pointermove', onDragMove)
  window.removeEventListener('pointerup', onDragEnd)
  window.removeEventListener('pointercancel', onDragEnd)
}
onUnmounted(cleanupDrag)

/** 把 fromId 移到 toId 的位置(仅未完成组;已完成组顺序保持) */
function reorder(fromId: number, toId: number) {
  const order = [...storySave.chapterOrder]
  const statusOf = (id: number) => chapterStatus(id, adv.cleared, adv.seenStories)
  const unfinished = order.filter((id) => statusOf(id) !== '已完成')
  const rest = order.filter((id) => statusOf(id) === '已完成')
  const a = unfinished.indexOf(fromId)
  const b = unfinished.indexOf(toId)
  if (a < 0 || b < 0) return
  const [moved] = unfinished.splice(a, 1)
  unfinished.splice(b, 0, moved)
  storySave.setChapterOrder([...unfinished, ...rest])
}

// ---------- 剧情存储视图(galgame 多存档位) ----------

const slotList = computed(() =>
  Array.from({ length: STORY_SLOT_COUNT }, (_, i) => {
    const id = i + 1
    return { id, slot: storySave.slots.find((s) => s?.id === id) ?? null }
  })
)

function slotTime(at: number): string {
  if (!at) return '——'
  return new Date(at).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
}

function doSave(id: number) {
  if (saveStorySlot(id)) ui.toast(`已存入第 ${id} 位`, 'good')
}

function doLoad(id: number) {
  if (typeof window !== 'undefined' && !window.confirm('读档会回滚关卡与探索进度到存档时刻,确定?')) return
  if (loadStorySlot(id)) ui.toast(`已读取第 ${id} 位`, 'good')
}

function doClear(id: number) {
  if (typeof window !== 'undefined' && !window.confirm(`确定删除第 ${id} 位存档?`)) return
  clearStorySlot(id)
  ui.toast(`已清空第 ${id} 位`, 'info')
}
</script>

<template>
  <div class="space-y-3">
    <section class="card border-sunset/40" data-battle-list-head>
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0">
          <div class="text-sm text-sunset-soft">诸域 · 剧情章节</div>
          <div class="text-[11px] leading-relaxed text-ink/50">点一章直接续上下一节;未解锁章须先通上一章,路线与任务收在「详情」里。</div>
        </div>
        <div class="shrink-0 text-right">
          <div class="tnum text-xl leading-none text-sunset">
            {{ doneBattles }}<span class="text-xs text-ink/40">/{{ totalBattles }}</span>
          </div>
          <div class="mt-0.5 text-[10px] text-ink/40">已通战斗关</div>
        </div>
      </div>
      <div class="mt-2 h-1.5 overflow-hidden rounded-full bg-hairline">
        <div class="h-full rounded-full bg-sunset/70 transition-[width] duration-300" :style="{ width: overallPct + '%' }" />
      </div>
      <div class="mt-1 flex items-center justify-between gap-2 text-[10px] text-ink/40">
        <span class="tnum">章节 {{ doneChapters }}/{{ allChapters.length }}</span>
        <span v-if="nextChapter" class="min-w-0 truncate">当前 · {{ nextChapter.def.title }}</span>
        <span v-else>全章已通</span>
      </div>
      <div class="mt-2 flex gap-1.5">
        <button
          class="btn btn-sm flex-1" :class="view === 'chapters' ? 'btn-primary' : ''"
          @click="view = 'chapters'"
        >章节</button>
        <button
          class="btn btn-sm flex-1" :class="view === 'storage' ? 'btn-primary' : ''"
          @click="view = 'storage'"
        >剧情存储</button>
      </div>
    </section>

    <Transition name="fade" mode="out-in">
      <!-- ── 章节视图 ── -->
      <div v-if="view === 'chapters'" key="chapters" class="space-y-3">
        <section
          v-for="c in chapterView.unfinished" :key="c.def.id"
          class="card chapter-card card--interactive space-y-1.5"
          :data-chapter-id="c.def.id"
          :data-chapter-card="c.def.id"
          :class="[
            dragId === c.def.id ? 'opacity-50' : '',
            dragId != null && dragOverId === c.def.id && dragId !== c.def.id ? 'ring-1 ring-sunset/60' : '',
            nextChapter?.def.id === c.def.id ? 'border-sunset/40' : '',
            isLocked(c) ? 'opacity-60' : ''
          ]"
          @click="onChapterCard(c)"
        >
          <div class="flex items-start gap-2.5">
            <!-- 章徽:大序号 + 状态角标(PokeIdle 对手卡的头像位) -->
            <div class="relative shrink-0">
              <div class="grid h-11 w-11 place-items-center rounded-full border border-sunset/25 bg-canvas-card/70">
                <span class="tnum text-base" :class="isLocked(c) ? 'text-ink/30' : 'text-sunset'">{{ c.def.id }}</span>
              </div>
              <span class="absolute -bottom-1 -right-1 rounded-full bg-canvas px-1 py-0.5 text-[9px]" :class="statusMeta(c.status).cls">
                <GlyphIcon :name="statusMeta(c.status).glyph" :size="10" />
              </span>
            </div>

            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-1.5">
                <span class="truncate text-sm" :class="isLocked(c) ? 'text-ink/45' : 'text-ink/85'">{{ c.def.title }}</span>
                <span class="rounded-full px-1.5 py-0.5 text-[10px]" :class="statusPillCls(c.status)">{{ c.status }}</span>
                <span v-if="nextChapter?.def.id === c.def.id" class="rounded-full bg-sunset/15 px-1.5 py-0.5 text-[10px] text-sunset">当前</span>
              </div>
              <div class="truncate text-[11px] text-ink/45">{{ c.def.intro }}</div>
              <div class="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px]">
                <span v-if="isLocked(c)" class="text-sunset-soft/70" data-lock-reason>{{ lockReason(c) }}</span>
                <span v-else class="min-w-0 truncate text-ink/55" data-next-node>{{ nextLine(c) }}</span>
                <span class="tnum shrink-0 text-ink/35">战斗 {{ battleDone(c) }}/{{ c.regions.length }}</span>
                <span class="tnum shrink-0 text-ink/35">剧情 {{ c.sections.length }} 段</span>
              </div>
              <div class="mt-1 h-1 overflow-hidden rounded-full bg-hairline">
                <div
                  class="h-full rounded-full bg-sunset/70 transition-[width] duration-300"
                  :style="{ width: Math.round(chapterProgress(c) * 100) + '%' }"
                />
              </div>
            </div>

            <div class="flex shrink-0 flex-col items-end gap-1">
              <button
                class="btn btn-sm"
                :class="!isLocked(c) && c.status !== '已完成' ? 'btn-primary' : ''"
                :disabled="isLocked(c)"
                @click.stop="onChapterCard(c)"
              >{{ ctaLabel(c) }}</button>
              <span class="text-[10px] text-ink/30">
                {{ c.quest.next ? `任务 ${c.quest.done}/${c.quest.total}` : '任务已尽' }}
              </span>
            </div>
          </div>

          <div class="flex items-center justify-between gap-2">
            <button v-if="!isLocked(c)" class="text-[10px] text-ink/40" @click.stop="toggle(c.def.id)">
              {{ expanded[c.def.id] ? '收起详情 ▴' : '路线 / 任务详情 ▾' }}
            </button>
            <span v-else class="text-[10px] text-ink/30">通关上一章后开启</span>
            <button
              v-if="c.status !== '已完成'"
              class="shrink-0 cursor-grab select-none px-1 text-[10px] text-ink/30 active:cursor-grabbing"
              aria-label="拖动排序"
              title="拖动排序"
              @click.stop
              @pointerdown.stop.prevent="onDragStart($event, c.def.id)"
            >≡ 拖动</button>
          </div>

          <Transition name="expand">
            <div v-if="expanded[c.def.id] && !isLocked(c)" class="space-y-1 overflow-hidden" @click.stop>
              <!-- 本章任务:一次只显示一条(顺序推进),做完显示「已全部完成」 -->
              <div v-if="c.quest.next" class="rounded border border-hairline bg-canvas-card/40 px-2 py-1">
                <div class="flex items-center justify-between gap-1 text-[11px]">
                  <span class="min-w-0 truncate text-ink/70">任务 · {{ c.quest.next.name }}</span>
                  <span class="tnum shrink-0 text-ink/40">{{ c.quest.done }}/{{ c.quest.total }}</span>
                </div>
                <div class="mt-0.5 text-[11px] leading-relaxed text-ink/45">{{ c.quest.next.hint }}</div>
                <div class="mt-1 h-1 overflow-hidden rounded-full bg-hairline">
                  <div
                    class="h-full rounded-full bg-sunset/70 transition-[width] duration-300"
                    :style="{ width: Math.min(100, (c.quest.cur / Math.max(1, c.quest.need)) * 100) + '%' }"
                  />
                </div>
              </div>
              <div v-else class="text-[11px] text-sunset/70">本章任务已尽 · {{ c.quest.total }}/{{ c.quest.total }}</div>

              <!-- 章节路线:一眼看清走到哪一节;点节点直达(与下方列表同一出口) -->
              <div class="gx-inset space-y-1" data-block="chapter-flow">
                <div class="flex items-center justify-between gap-2">
                  <span class="text-[10px] text-ink/40">章节路线 · 点节点直达</span>
                  <GxRing
                    :value="battleDone(c) / Math.max(1, c.regions.length)"
                    :size="40" :thickness="2.5"
                    label="本章战斗进度"
                    :text="`${battleDone(c)}/${c.regions.length}`"
                  />
                </div>
                <GxFlow :steps="flowSteps(c)" :label="`${c.def.title} 章节路线`" @select="pickFlow(c, $event)" />
              </div>

              <!-- 章节时间线:战斗节为主,开打前自动播前置剧情;剧情节只有章末一节 -->
              <div
                v-for="n in c.nodes" :key="n.id"
                class="rounded border border-hairline bg-canvas-card/40 px-2 py-1"
                :data-section="n.kind"
              >
                <div class="flex items-center justify-between gap-1.5">
                  <button class="min-w-0 flex-1 text-left" @click="onNode(c, n)">
                    <span
                      class="tnum mr-1 rounded px-1 py-0.5 text-[10px]"
                      :class="n.kind === 'battle' ? 'bg-sunset/15 text-sunset-soft' : 'bg-canvas-card/70 text-ink/50'"
                    >{{ n.kind === 'battle' ? '战斗' : '剧情' }}</span>
                    <span class="tnum mr-1 text-[10px] text-ink/40">第{{ n.no }}节</span>
                    <span v-if="n.code" class="tnum mr-1 text-[11px] text-sunset-soft">{{ n.code }}</span>
                    <span class="text-[12px]" :class="n.done ? 'text-ink/75' : 'text-ink/55'">{{ n.title }}</span>
                    <span v-if="n.note" class="ml-1 text-[10px] text-ink/40">{{ n.note }}</span>
                    <GlyphIcon v-if="n.done" name="check" :size="11" class="ml-0.5 align-middle text-sunset/70" />
                    <span v-if="n.regionId && inProgress(n.regionId)" class="ml-1 text-[10px] text-sunset-soft">· 探索中</span>
                  </button>
                  <button
                    v-if="n.kind === 'battle' && n.regionId"
                    class="btn btn-sm shrink-0"
                    :disabled="!!lockedReason(n.regionId)"
                    @click="enter(n.regionId)"
                  >
                    {{ inProgress(n.regionId) ? '继续' : (adv.cleared.includes(n.regionId) ? '复战' : '前往') }}
                  </button>
                  <button v-else class="btn btn-sm shrink-0" @click="onNode(c, n)">播放</button>
                </div>
                <div class="mt-0.5 text-[11px] leading-relaxed text-ink/45">{{ nodeLine(n) }}</div>
                <div v-if="n.kind === 'battle' && lockedReason(n.regionId!)" class="text-[10px] text-sunset-soft/70">
                  {{ lockedReason(n.regionId!) }}
                </div>
                <button
                  v-if="n.kind === 'battle' && n.beats.length"
                  class="mt-0.5 text-[10px] text-ink/40 underline decoration-ink/20"
                  @click="replayPrelude(c, n)"
                >开打前剧情 · {{ n.beats.length }} 段(回看)</button>
              </div>

              <!-- 本章剧情小节:逐段回看,点击走 core/mainline.playSection(唯一出口) -->
              <details v-if="c.sections.length" class="rounded border border-hairline bg-canvas-card/40 px-2 py-1">
                <summary class="cursor-pointer text-[10px] text-ink/40">剧情小节 · {{ c.sections.length }} 段(回看)</summary>
                <div class="mt-1 space-y-0.5">
                  <div v-for="s in c.sections" :key="s.id" class="flex items-center justify-between gap-2 text-[10px] text-ink/45">
                    <span class="min-w-0 truncate">{{ s.title }}</span>
                    <button class="shrink-0 text-ink/40 underline decoration-ink/20" @click="replaySection(c, s.id)">回看</button>
                  </div>
                </div>
              </details>
            </div>
          </Transition>
        </section>

        <!-- 已完成章节:自动折叠,统一置于最底部;整卡同款,点卡看小节 -->
        <section v-if="chapterView.finished.length" class="card space-y-1.5" data-finished-list>
          <button class="flex w-full items-center justify-between text-xs" @click="finishedOpen = !finishedOpen">
            <span class="text-ink/55">已完成章节 · {{ chapterView.finished.length }} 章</span>
            <span class="text-ink/35">{{ finishedOpen ? '收起 ▾' : '展开 ▸' }}</span>
          </button>
          <template v-if="finishedOpen">
            <div
              v-for="c in chapterView.finished" :key="c.def.id"
              class="chapter-row cursor-pointer rounded border border-hairline bg-canvas-card/40 px-2 py-1.5 transition-colors hover:border-sunset/25"
              :data-chapter-id="c.def.id"
              :data-chapter-card="c.def.id"
              @click="onChapterCard(c)"
            >
              <div class="flex items-center gap-2">
                <div class="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-sunset/20 bg-canvas/60">
                  <GlyphIcon name="check" :size="12" class="text-sunset" />
                </div>
                <div class="min-w-0 flex-1">
                  <div class="flex flex-wrap items-center gap-1.5">
                    <span class="truncate text-sm text-ink/70">{{ c.def.title }}</span>
                    <span class="rounded-full px-1.5 py-0.5 text-[10px]" :class="statusPillCls(c.status)">{{ c.status }}</span>
                  </div>
                  <div class="tnum text-[10px] text-ink/40">战斗 {{ battleDone(c) }}/{{ c.regions.length }} 关 · 剧情 {{ c.sections.length }} 段</div>
                </div>
                <button class="btn btn-sm shrink-0" @click.stop="toggle(c.def.id)">
                  {{ expanded[c.def.id] ? '收起 ▾' : '小节 ▸' }}
                </button>
              </div>
              <Transition name="expand">
                <div v-if="expanded[c.def.id]" class="mt-1 space-y-1 overflow-hidden" @click.stop>
                  <div
                    v-for="n in c.nodes" :key="n.id"
                    class="flex items-center justify-between rounded border border-hairline bg-canvas/40 px-2 py-1"
                  >
                    <button class="min-w-0 flex-1 text-left" @click="onNode(c, n)">
                      <span class="tnum mr-1.5 rounded bg-canvas-card/70 px-1 py-0.5 text-[10px] text-sunset/80">第{{ n.no }}节</span>
                      <span class="text-[11px] text-ink/45">{{ n.kind === 'battle' ? '战斗' : '剧情' }}</span>
                      <span class="ml-1 text-[12px] text-ink/70">{{ n.title }}</span>
                    </button>
                    <button class="btn btn-sm shrink-0" @click="onNode(c, n)">{{ n.kind === 'battle' ? '前往' : '播放' }}</button>
                  </div>
                </div>
              </Transition>
            </div>
          </template>
        </section>

        <!-- ── 支线关(P1-5):每阶一张,独立于主线链 ── -->
        <section v-if="sideRows.length" class="card space-y-1.5" data-side-list="1">
          <button class="flex w-full items-center justify-between text-xs" @click="sideOpen = !sideOpen">
            <span class="text-ink/55">支线 · {{ sideDone }}/{{ sideRows.length }}</span>
            <span class="text-ink/35">{{ sideOpen ? '收起 ▾' : '展开 ▸' }}</span>
          </button>
          <template v-if="sideOpen">
            <div v-for="s in sideRows" :key="s.region.id"
                 class="border-t border-hairline pt-1.5"
                 :class="s.open ? '' : 'opacity-60'"
                 data-side="1">
              <div class="flex items-center justify-between gap-2">
                <div class="min-w-0">
                  <div class="text-sm">
                    <span class="tnum mr-1.5 rounded bg-canvas-card/70 px-1 py-0.5 text-[11px] text-sunset-soft">支线 {{ s.region.tier }}</span>
                    {{ s.region.name }}
                    <GlyphIcon v-if="s.cleared" name="check" :size="11" class="ml-0.5 align-middle text-sunset" label="已通关" />
                  </div>
                  <div class="text-[11px] leading-relaxed text-ink/50">{{ s.region.desc }}</div>
                  <div v-if="!s.open && s.gate" class="text-[10px] text-sunset-soft/70">需先通关「{{ s.gate.name }}」</div>
                </div>
                <button class="btn btn-sm shrink-0" :disabled="!s.open" @click="enter(s.region.id)">
                  {{ s.cleared ? '复战' : '前往' }}
                </button>
              </div>
            </div>
          </template>
        </section>

        <!-- ── 名场地图(§10.2):主线节点场景 + 地狱难度层 ── -->
        <NamedMapPanel />
      </div>

      <!-- ── 剧情存储视图:galgame 多存档位 ── -->
      <div v-else key="storage" class="space-y-3">
        <p class="px-1 text-[11px] text-ink/45">
          存档位记录剧情进度、选项分支与已解锁内容;读档会把关卡与探索进度一并回滚到存档时刻。
        </p>
        <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <section v-for="s in slotList" :key="s.id" class="card space-y-1.5">
            <div class="flex items-center justify-between">
              <span class="text-xs text-sunset/85">第 {{ s.id }} 位</span>
              <GlyphIcon name="scroll" :size="13" class="text-sunset/60" />
            </div>
            <template v-if="s.slot">
              <div class="text-sm text-ink/80">{{ s.slot.label }}</div>
              <div class="text-[11px] text-ink/50">{{ slotTime(s.slot.savedAt) }}</div>
              <div class="text-[11px] text-ink/45">
                分支 {{ Object.keys(s.slot.choices).length }} 条 · 已解锁 {{ s.slot.unlocked.length }} 节
              </div>
              <div class="flex gap-1.5 pt-0.5">
                <button class="btn btn-sm flex-1" @click="doLoad(s.id)">读档</button>
                <button class="btn btn-sm flex-1" @click="doSave(s.id)">覆盖</button>
                <button class="btn btn-sm flex-1" @click="doClear(s.id)">删除</button>
              </div>
            </template>
            <template v-else>
              <div class="py-1 text-sm text-ink/35">空档位</div>
              <div class="text-[11px] text-ink/35">尚无记录</div>
              <button class="btn btn-sm mt-0.5 w-full" @click="doSave(s.id)">存档到此位</button>
            </template>
          </section>
        </div>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
/* 小节展开/收起:高度 + 淡入。fx-reduced / prefers-reduced-motion 下瞬时切换。 */
.expand-enter-active,
.expand-leave-active {
  transition: max-height 0.28s cubic-bezier(0.2, 1, 0.4, 1), opacity 0.2s ease;
  max-height: 1200px;
}
.expand-enter-from,
.expand-leave-to {
  opacity: 0;
  max-height: 0;
}
@media (prefers-reduced-motion: reduce) {
  .expand-enter-active,
  .expand-leave-active { transition: none; }
}
:global(.fx-reduced) .expand-enter-active,
:global(.fx-reduced) .expand-leave-active { transition: none; }
</style>