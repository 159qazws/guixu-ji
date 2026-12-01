import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { CombatResult, OfflineSummary, ReincarnationView } from '@/types'
import type { ExploreTally } from '@/stores/adventure'
import { sanitizeSeenHints } from '@/data/hints'
import { persistConfig } from '@/utils/storage'

// UI 分片原则:弹窗与 toast 是一次性会话,不落存档。唯一的例外是 seenHints ——
// 情境提示「只出一次」必须跨会话作数,否则每刷新一遍又来一遍,轻提示就成了唠叨。
// 因此用 pick 只持久化这一个字段,其余照旧是会话态。
export interface Toast { id: number; text: string; tone: 'info' | 'good' | 'bad' }

export interface BreakthroughView {
  majorStep: boolean
  ok: boolean
  rate: number
  targetName: string
  /** 成功可得(预告):钻石数 / 渡劫功法名 / 本次顺带解锁的称号名 */
  rewards?: { diamonds: number; gongfa?: string; newTitles?: string[] }
  /** 失败代价(预告):硬失败折损比 / 道伤秒数 / 弃劫折损比 */
  failure?: { expLossPct: number; injurySec: number; yieldExpLossPct: number }
  /** 失败去处提示:去哪补上短板、怎么再来(取自 stages 的 current 节点) */
  hint?: string
  /** 结算后的连败计数(小关下次将用的保底档:bonus 为成功率加项) */
  streak?: { count: number; bonus: number }
  /** 结算后的劫痕计数(大关下次渡劫将用的气血池加项) */
  scar?: { count: number; bonus: number }
  /** 成功时的连渡次数(仅成功才有读数,给正向反馈) */
  winStreak?: number
  /** 是否由引劫读条到期自动结算(界面据此改标题语气) */
  auto?: boolean
  tribulation?: { kind: string; waves: number; lines: string[]; minPool: number; yielded?: boolean; decisionFired?: boolean }
}

export const useUi = defineStore('ui', () => {
  let seq = 0
  const toasts = ref<Toast[]>([])
  const MAX_TOASTS = 4
  const TOAST_MS = 4200
  const offlineSummary = ref<OfflineSummary | null>(null)
  const breakthrough = ref<BreakthroughView | null>(null)
  const deathDialog = ref(false)
  const reincarnation = ref<ReincarnationView | null>(null)
  const battleReplay = ref<CombatResult | null>(null)
  /** 历练结算弹窗(退出或满 1 小时时填入;不持久化) */
  const settlement = ref<ExploreTally | null>(null)
  /**
   * 主线剧情播放队列:队首即当前该播的一段(见 data/story)。
   * 会话态,不持久化 —— 已看过的记在 adventure.seenStories,刷新不会重播。
   */
  const storyQueue = ref<string[]>([])

  // ---------- 指引弹窗:全局可开 ----------
  //
  // 各页的「图例与说明」原址只留一行入口(GuideLink),点一下就落到「图例」栏并高亮对应条。
  // 因此开放态与要定位的条目 id 抬到 store —— 入口不必各页自挂弹窗,App 层只此一份。
  const guideOpen = ref(false)
  const guideFocus = ref('')

  /** 开指引;给了 focus 就切到「图例」栏并高亮该条 */
  function openGuide(focus = '') {
    guideFocus.value = focus
    guideOpen.value = true
  }
  function closeGuide() {
    guideOpen.value = false
    guideFocus.value = ''
  }

  // ---------- 情境轻提示:一次性看过即永不再出 ----------

  const seenHints = ref<Record<string, boolean>>({})

  /** 看过一条提示(点「知道了」即标记,此后永不再出) */
  function markHint(id: string) {
    seenHints.value = { ...seenHints.value, [id]: true }
  }

  /** 坏档自愈:只留合法的已看标记(字符串键 + 严格 true),其余一律丢弃 */
  function sanitizeHints() {
    seenHints.value = sanitizeSeenHints(seenHints.value)
  }

  function dismiss(id: number) {
    toasts.value = toasts.value.filter((t) => t.id !== id)
  }

  /** 入队若干剧情 id;同一段剧情不重复入队 —— 未关闭前反复进关/重开本关不会叠出多份 */
  function pushStory(ids: string[]) {
    if (!ids.length) return
    const next = [...storyQueue.value]
    for (const id of ids) if (!next.includes(id)) next.push(id)
    storyQueue.value = next
  }

  /** 出队首:返回被取出的 id(空队返回空串);「标记已看」由 core/mainline.dismissStory 负责 */
  function shiftStory(): string {
    const [head, ...rest] = storyQueue.value
    storyQueue.value = head === undefined ? [] : rest
    return head ?? ''
  }

  function toast(text: string, tone: Toast['tone'] = 'info') {
    // 关键:捕获本条 id,否则 setTimeout 里读到的 seq 已被后续 toast 推进,会错删/漏删导致堆积
    const id = ++seq
    toasts.value.push({ id, text, tone })
    if (toasts.value.length > MAX_TOASTS) {
      // 超出上限:丢掉最早的,只保留最近几条
      toasts.value = toasts.value.slice(-MAX_TOASTS)
    }
    setTimeout(() => dismiss(id), TOAST_MS)
  }

  return {
    toasts, offlineSummary, breakthrough, deathDialog, reincarnation, battleReplay, settlement,
    storyQueue, pushStory, shiftStory,
    guideOpen, guideFocus, openGuide, closeGuide,
    seenHints, markHint, sanitizeHints,
    toast, dismiss
  }
}, {
  persist: {
    ...persistConfig('ui'),
    // 只持久化「看过哪些提示」这一个字段;弹窗/toast 仍是会话态,不入档。
    pick: ['seenHints'],
    // 读档后立即自愈:坏档不把提示系统卡死
    afterHydrate: () => { useUi().sanitizeHints() }
  }
})
