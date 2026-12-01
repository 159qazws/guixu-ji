<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useActivities } from '@/stores/activities'
import { useCloud } from '@/stores/cloud'
import { useDaily } from '@/stores/daily'
import { useDivine } from '@/stores/divine'
import { useDongfu } from '@/stores/dongfu'
import { usePlayer } from '@/stores/player'
import { useSeason } from '@/stores/season'
import { useSect } from '@/stores/sect'
import { useUi } from '@/stores/ui'
import { buildTodayList, todayAllClear, type TodayItem } from '@/core/today'
import { dayNumberOf } from '@/core/daily'
import { canFreeDraw } from '@/core/divine'
import { sectTaskProgress } from '@/core/sectService'
import { readBtTrial } from '@/core/btTrial'
import { seasonBossEnabled } from '@/core/seasonBoss'
import { currentSeason } from '@/data/season'
import { SEASON_TASKS } from '@/data/seasonTasks'
import { THEME_BOSS_DAILY, themeBossOfSeason } from '@/data/seasonBoss'
import { playSfx } from '@/core/sfx'

/**
 * 主页「今日可做」聚合条。
 *
 * 判定口径只有 core/today.buildTodayList 一份 —— 本组件只负责:
 *   ① 从各 store 取摊平后的原始值(不在这里写第二套判定);
 *   ② 按 target 跳转(同页走 ?tab=,由 TabHub 的 sync 接住;跨页走 router.push)。
 *
 * 不读网络:世界 BOSS 只在云功能在线时给一个入口,快照仍由战斗页自己拉。
 */
const route = useRoute()
const router = useRouter()
const daily = useDaily()
const season = useSeason()
const act = useActivities()
const divine = useDivine()
const dongfu = useDongfu()
const sect = useSect()
const player = usePlayer()
const cloud = useCloud()
const ui = useUi()

const now = ref(Date.now())
let timer: ReturnType<typeof setInterval> | null = null

onMounted(() => {
  // 日界 / 赛季周期先对齐,再让下面的 computed 读数(签到、任务基线、讨伐次数都靠它)
  daily.ensure(now.value)
  season.align(now.value)
  season.ensureTasks(now.value)
  season.ensureBoss(now.value)
  timer = setInterval(() => {
    now.value = Date.now()
    daily.ensure(now.value)
    season.ensureTasks(now.value)
    season.ensureBoss(now.value)
  }, 30000)
})
onUnmounted(() => { if (timer) clearInterval(timer) })

/** 本赛季主题讨伐的今日剩余次数(非赛季 / 未达标 / 开关关闭一律 0) */
const seasonBossLeft = computed(() => {
  if (!seasonBossEnabled()) return 0
  const def = currentSeason(now.value)
  if (!def) return 0
  const boss = themeBossOfSeason(def.id)
  if (!boss || player.major < boss.minMajor) return 0
  const today = dayNumberOf(now.value)
  // 未对齐到今日 = ensureBoss 会给满,这里按满额预览,不写任何字段
  return season.bossDay === today ? season.bossLeft : THEME_BOSS_DAILY
})

/** 本赛季战令里「已达成未领」的条数 */
const seasonTaskClaimable = computed(() => {
  if (!currentSeason(now.value)) return 0
  return SEASON_TASKS.filter((t) =>
    !season.claimedTasks.includes(t.id) && season.taskProgressOf(t, now.value) >= t.target
  ).length
})

const btTrialReady = computed(() => {
  const v = readBtTrial()
  return v.available && !v.cleared
})

const todayItems = computed<TodayItem[]>(() => {
  const day = dayNumberOf(now.value)
  return buildTodayList({
    signinPending: daily.lastClaimDay !== day,
    festivalGift: act.festivalGiftCanClaim,
    questClaimable: daily.questClaimable,
    sectTaskClaimable: sect.acceptedTasks.filter((id) => sectTaskProgress(id).done).length,
    seasonTaskClaimable: seasonTaskClaimable.value,
    btUnstable: player.btUnstable,
    btTrialReady: btTrialReady.value,
    seasonBossLeft: seasonBossLeft.value,
    cropsReady: dongfu.plots.filter((p) => !!p.seedId && now.value >= p.readyAt).length,
    quizPending: !daily.quizFinished,
    paperPending: !daily.riddleFinished || !daily.coupletFinished,
    memorialPending: daily.memorialDay !== day,
    divineFree: canFreeDraw(divine.lastFreeDay, now.value),
    worldBossOnline: cloud.requireOnline
  })
})

const TONE_LABEL: Record<TodayItem['tone'], string> = { claim: '可领', do: '可做', info: '入口' }

/** 今日圆满:全清判定的唯一出口在 core/today,这里只读结论 */
const perfectClear = computed(() => todayAllClear(todayItems.value))
const perfectClaimed = computed(() => daily.perfectDay === dayNumberOf(now.value))
const perfectMissing = computed(() => todayItems.value.filter((it) => it.tone !== 'info').length)

function claimPerfect() {
  playSfx('click')
  const r = daily.claimPerfectDay(perfectClear.value, now.value)
  if (!r.ok) { ui.toast(r.reason, 'bad'); return }
  ui.toast('今日圆满 · 灵石与道韵已入账', 'good')
}

/**
 * 折叠态:默认收起。
 * 这张清单最多十几条,展开就顶掉整屏内容(把下面的页签全推出视口)—— 主页是「入口」,
 * 不是「待办墙」,故默认只占一行,想看再展开。刻意不持久化:每次进主页都收着,
 * 免得昨天展开过,今天又被整屏挡住。
 */
const collapsed = ref(true)
const summary = computed(() => (todayItems.value.length > 0 ? `${todayItems.value.length} 项待办` : '已清'))
function toggle() {
  playSfx('click')
  collapsed.value = !collapsed.value
}

function go(it: TodayItem) {
  playSfx('click')
  const { path, tab } = it.target
  if (route.path === path) {
    if (tab) router.replace({ path, query: { ...route.query, tab } })
    return
  }
  router.push({ path, query: tab ? { tab } : {} })
}
</script>

<template>
  <section class="card today-card" data-today>
    <button
      type="button"
      class="today-head"
      data-today-toggle
      :aria-expanded="!collapsed"
      @click="toggle"
    >
      <span class="card-title">今日可做</span>
      <span class="today-head-right">
        <span class="text-[11px] text-mute">{{ summary }}</span>
        <span class="today-caret" data-today-caret>{{ collapsed ? '展开' : '收起' }}</span>
      </span>
    </button>

    <div v-if="!collapsed && todayItems.length > 0" class="space-y-1.5" data-today-body>
      <button
        v-for="it in todayItems"
        :key="it.id"
        type="button"
        class="gx-item gx-item--row today-row"
        :data-today-item="it.id"
        @click="go(it)"
      >
        <span class="today-kicker" :data-tone="it.tone">{{ TONE_LABEL[it.tone] }}</span>
        <span class="min-w-0 flex-1 text-left">
          <span class="today-title">{{ it.title }}</span>
          <span class="today-detail">{{ it.detail }}</span>
        </span>
        <span class="today-go">前往</span>
      </button>
    </div>

    <p v-else-if="!collapsed" class="gx-note" data-today-empty>
      今日诸事已毕 —— 修行、游历、静待时辰皆可。
    </p>

    <!-- 今日圆满:待办全清后的一次性彩头(判定在 core/today,不在界面重算) -->
    <div v-if="!collapsed" class="today-perfect" data-today-perfect>
      <span class="today-perfect-name">今日圆满</span>
      <span class="today-perfect-detail">
        <template v-if="perfectClaimed">已领 · 明日再续</template>
        <template v-else-if="!perfectClear">还差 {{ perfectMissing }} 项</template>
        <template v-else>待办已清 · 灵石与道韵 +2</template>
      </span>
      <button
        v-if="!perfectClaimed"
        type="button"
        class="btn btn-xs shrink-0"
        data-today-perfect-claim
        :disabled="!perfectClear"
        @click="claimPerfect"
      >领取</button>
    </div>
  </section>
</template>
