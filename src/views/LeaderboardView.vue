<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useCloud } from '@/stores/cloud'
import { usePlayer } from '@/stores/player'
import { useSeason } from '@/stores/season'
import { useUi } from '@/stores/ui'
import { fmt } from '@/utils/format'
import { realmLabelOf } from '@/core/cloud/leaderboard'
import { activeSeason, seasonEnabled, seasonTierOf } from '@/core/season'
import type { LeaderboardMetric } from '@/core/cloud/types'
import InkEmpty from '@/components/InkEmpty.vue'
import GxBars from '@/components/GxBars.vue'

// 榜单(主页二级页签)。只读云服务,不改任何玩法数值。
// 单机模式也允许读取公开榜,但必须先检查设备联网:
//   · 未联网 → 不发请求、不显示任何榜单(也不拿本地推演充数);
//   · 请求失败 / 超时 → 同样清榜,给出「暂不显示 + 重新检测」;
//   · 连上网络 → 正常展示服务端实时榜。

const cloud = useCloud()
const player = usePlayer()
const sea = useSeason()
const ui = useUi()
const router = useRouter()

/** 还没改过名 → 榜上跟一堆人重名,顺手把人引到改名入口 */
const unnamed = computed(() => !player.name || player.name === '无名散修')

function goRename() {
  router.push({ name: 'home', query: { tab: 'character' } })
}
function goCloud() {
  router.push({ name: 'settings' })
}

const METRICS: { key: LeaderboardMetric; label: string }[] = [
  { key: 'tower', label: '镇塔' },
  { key: 'power', label: '战力' },
  { key: 'realm', label: '境界' }
]
const metric = ref<LeaderboardMetric>('tower')
const metricLabel = computed(() => METRICS.find((m) => m.key === metric.value)?.label ?? '')
/** 本季入口:只读当前赛季定义与赛季进度,不在这里改任何进度 */
const seasonStrip = computed(() => {
  if (!seasonEnabled()) return null
  const def = activeSeason(Date.now())
  if (!def) return null
  return { id: def.id, name: def.name, theme: def.theme, tier: seasonTierOf(sea.exp, def), maxTier: def.maxTier }
})
function goSeason() {
  router.push({ name: 'home', query: { tab: 'season' } })
}
/** 在线模式且云开关没开：榜单读取仍被策略拦住，给回设置页的入口。 */
const cloudReadBlocked = computed(() => !cloud.singlePlayer && !cloud.enabled)
/** 只展示「当前指标、本次网络请求成功」的那一份；离线/加载中一律为空。 */
const entries = computed(() => {
  if (cloudReadBlocked.value || cloud.leaderboardState !== 'idle') return []
  const real = cloud.leaderboard && cloud.leaderboard.metric === metric.value ? cloud.leaderboard.entries : []
  return real
})

function refresh() {
  void cloud.loadLeaderboard(metric.value)
}

async function submit() {
  if (!cloud.requireOnline) {
    ui.toast('单机模式不联网上榜,榜上只读', 'info')
    return
  }
  if (!cloud.loggedIn) {
    ui.toast('请先在设置页登录账号', 'bad')
    return
  }
  const r = await cloud.submitScore()
  ui.toast(r.ok ? '已上榜' : r.reason, r.ok ? 'good' : 'bad')
}

/** 浏览器网络状态变化时自主重检：连上立刻拉榜，断开立刻清榜。 */
function onBrowserOnline() {
  refresh()
}
function onBrowserOffline() {
  cloud.markLeaderboardOffline()
}

onMounted(() => {
  refresh()
  window.addEventListener('online', onBrowserOnline)
  window.addEventListener('offline', onBrowserOffline)
})
onBeforeUnmount(() => {
  window.removeEventListener('online', onBrowserOnline)
  window.removeEventListener('offline', onBrowserOffline)
})
watch(metric, refresh)

/**
 * 本榜数值的可读化:境界榜存的是「大境×10+层」的序号,直接摆数字没人看得懂,
 * 故还原成「金丹·三层」(与服务端同一条序号口径)。
 */
function valueText(v: number, m: LeaderboardMetric): string {
  if (m === 'realm') return realmLabelOf(v)
  return fmt(v)
}

/** 行内附注:无论在哪一榜,都把该玩家的战力与境界一并摊开(不再发第二次请求) */
function noteText(power: number, realmIdx: number): string {
  return `战力 ${fmt(power)} · ${realmLabelOf(realmIdx)}`
}

/** 三甲与其余分段:三甲给更大的名次与更厚的行,其余仍按名次紧凑排 */
const podium = computed(() => entries.value.slice(0, 3))
const rest = computed(() => entries.value.slice(3))

/**
 * 前五构成图:条长按榜首归一,只读上面那份 entries —— 不为图表另算一遍。
 * 三甲用白色条,其余压成灰条,与下方列表的名次色同一套读法。
 */
const topRows = computed(() => entries.value.slice(0, 5).map((e) => ({
  key: e.userId,
  label: `${e.rank}. ${e.name || '无名散修'}`,
  value: e.value,
  display: valueText(e.value, metric.value),
  tone: e.rank <= 3 ? ('ink' as const) : ('mute' as const),
  hint: noteText(e.power, e.realmIdx)
})))
</script>

<template>
  <div class="space-y-4">
    <div class="hub-tabs" role="tablist">
      <button
        v-for="m in METRICS" :key="m.key"
        class="hub-tab" role="tab"
        :aria-current="m.key === metric"
        @click="metric = m.key"
      >{{ m.label }}</button>
    </div>

    <!-- 赛季入口:榜与季是同一套长线目标,但不把榜单数据混进赛季进度 -->
    <button
      v-if="seasonStrip"
      class="leaderboard-season"
      type="button"
      :aria-label="`查看本季 ${seasonStrip.name}`"
      @click="goSeason"
    >
      <span class="leaderboard-season-tag">本季</span>
      <span class="min-w-0">
        <span class="leaderboard-season-name">{{ seasonStrip.name }}</span>
        <span class="leaderboard-season-theme">{{ seasonStrip.theme }}</span>
      </span>
      <span class="leaderboard-season-tier">第 {{ seasonStrip.tier }}/{{ seasonStrip.maxTier }} 档</span>
      <span class="leaderboard-season-go">去赛季 ›</span>
    </button>

    <section class="card text-sm">
      <div class="flex items-start justify-between gap-2">
        <div class="min-w-0">
          <h3 class="card-title">{{ metricLabel }}榜</h3>
          <p class="leaderboard-sub">公开只读 · 每次进入都重新检测网络</p>
        </div>
        <div class="flex shrink-0 gap-2">
          <button v-if="cloudReadBlocked" class="btn btn-sm" @click="goCloud">去设置</button>
          <button v-else class="btn btn-sm" :disabled="cloud.leaderboardState === 'loading'" @click="refresh">
            刷新
          </button>
          <button v-if="cloud.requireOnline" class="btn btn-primary btn-sm" :disabled="cloud.busy" @click="submit">上榜</button>
        </div>
      </div>

      <!-- 榜单存的是「上报那一刻的本名」:顶着默认名上榜,整榜都是无名散修 -->
      <div
        v-if="cloud.requireOnline && unnamed"
        class="flex items-center justify-between gap-2 rounded border border-sunset/40 bg-sunset/10 px-2 py-1.5 text-[11px]"
      >
        <span class="text-ink/70">你还是「无名散修」,榜上认不出你</span>
        <button class="btn btn-xs" @click="goRename">去改名</button>
      </div>

      <!-- 前五构成:先给形状,再给名次表 —— 条只表达差距,数字仍在右端 -->
      <div
        v-if="entries.length && cloud.leaderboardState === 'idle'"
        class="gx-inset space-y-1"
        data-block="leaderboard-bars"
      >
        <div class="flex items-baseline justify-between text-[10px] text-mute">
          <span>前五 · {{ metricLabel }}</span>
          <span>条长按榜首归一</span>
        </div>
        <GxBars :rows="topRows" :label="`${metricLabel}榜前五`" />
      </div>

      <!-- 在线模式但云开关未开：策略本身不允许出网，回到设置页打开 -->
      <div
        v-if="cloudReadBlocked"
        class="leaderboard-state"
      >
        <span class="leaderboard-state-mark">云</span>
        <div class="leaderboard-state-text">
          <b>云同步未开启</b>
          <span>榜单读取也被一并拦住,去设置页打开云同步。</span>
        </div>
        <button class="btn btn-xs shrink-0" @click="goCloud">去设置</button>
      </div>

      <!-- 未联网:整块不展示榜单，避免旧数据或本地推演被误认成实时榜 -->
      <div
        v-else-if="cloud.leaderboardState === 'offline'"
        data-leaderboard-offline="1"
        class="leaderboard-state leaderboard-state--mute"
      >
        <span class="leaderboard-state-mark">断</span>
        <div class="leaderboard-state-text">
          <b>当前未联网</b>
          <span>榜单暂不显示。网络恢复后会自动重新读取。</span>
        </div>
        <button class="btn btn-xs shrink-0" @click="refresh">重新检测</button>
      </div>
      <div
        v-else-if="cloud.leaderboardState === 'error'"
        class="leaderboard-state leaderboard-state--bad"
      >
        <span class="leaderboard-state-mark">!</span>
        <div class="leaderboard-state-text">
          <b>榜单暂时取不到</b>
          <span>{{ cloud.lastError || '网络或榜单服务暂不可用' }}</span>
        </div>
        <button class="btn btn-xs shrink-0" @click="refresh">重试</button>
      </div>
      <p v-else-if="cloud.leaderboardState === 'loading'" class="text-ink/50">正在检查网络并读取榜单…</p>
      <InkEmpty
        v-else-if="entries.length === 0"
        :text="cloud.requireOnline ? '此榜尚无人留名,可先按「上榜」。' : '此榜尚无人留名。'"
      />

      <div v-else class="space-y-2" data-block="leaderboard-list">
        <ol class="space-y-1.5" aria-label="前三名">
          <li
            v-for="e in podium" :key="e.userId"
            class="leaderboard-row leaderboard-row--top"
            :data-rank="e.rank"
          >
            <b class="leaderboard-rank" :class="`leaderboard-rank--${e.rank}`">{{ e.rank }}</b>
            <span class="min-w-0">
              <span class="leaderboard-name">{{ e.name || '无名散修' }}</span>
              <span class="leaderboard-note">{{ noteText(e.power, e.realmIdx) }}</span>
            </span>
            <span class="leaderboard-value">{{ valueText(e.value, metric) }}</span>
          </li>
        </ol>

        <div v-if="rest.length" class="leaderboard-divider"><span>其余 {{ rest.length }} 位</span></div>

        <ol v-if="rest.length" class="space-y-1" aria-label="其余名次">
          <li
            v-for="e in rest" :key="e.userId"
            class="leaderboard-row"
            :data-rank="e.rank"
          >
            <b class="leaderboard-rank">{{ e.rank }}</b>
            <span class="min-w-0">
              <span class="leaderboard-name leaderboard-name--rest">{{ e.name || '无名散修' }}</span>
              <span class="leaderboard-note">{{ noteText(e.power, e.realmIdx) }}</span>
            </span>
            <span class="leaderboard-value leaderboard-value--rest">{{ valueText(e.value, metric) }}</span>
          </li>
        </ol>
      </div>
    </section>
  </div>
</template>

<style scoped>
/* 榜单页的层级只在“三甲 / 其余 / 空态”上做文章,不重做整套视觉:
   三甲用更厚的行与暖金描边,其余退回发丝行;空态/错误态用独立状态块。 */
.leaderboard-sub {
  margin-top: 2px;
  color: rgb(255 255 255 / 0.38);
  font-size: 10px;
  letter-spacing: 0.02em;
}
/* 赛季入口:一条窄带,不抢榜单主体;点击回主页赛季页 */
.leaderboard-season {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 0.55rem;
  width: 100%;
  padding: 0.5rem 0.65rem;
  border: 1px solid rgb(196 158 74 / 0.26);
  border-radius: 8px;
  background: linear-gradient(90deg, rgb(196 158 74 / 0.08), transparent 62%);
  text-align: left;
}
.leaderboard-season:active { transform: scale(0.99); }
.leaderboard-season-tag {
  padding: 1px 6px;
  border: 1px solid rgb(196 158 74 / 0.34);
  border-radius: 9999px;
  color: #d9bd83;
  font-size: 10px;
  letter-spacing: 0.08em;
}
.leaderboard-season-name { display: block; color: rgb(255 255 255 / 0.82); font-size: 12px; }
.leaderboard-season-theme { display: block; color: rgb(255 255 255 / 0.4); font-size: 10px; }
.leaderboard-season-tier {
  color: rgb(255 255 255 / 0.55);
  font-family: var(--gx-font-mono);
  font-size: 10px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.leaderboard-season-go { color: #d9bd83; font-size: 11px; white-space: nowrap; }
.leaderboard-state {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  padding: 0.5rem 0.6rem;
  border: 1px solid var(--gx-hairline);
  border-radius: 8px;
  background: rgb(255 255 255 / 0.03);
}
.leaderboard-state--mute { border-color: rgb(255 255 255 / 0.18); }
.leaderboard-state--bad { border-color: rgb(210 120 90 / 0.36); background: rgb(210 120 90 / 0.08); }
.leaderboard-state-mark {
  display: grid;
  place-items: center;
  flex: none;
  width: 26px;
  height: 26px;
  border: 1px solid var(--gx-hairline-strong);
  border-radius: 9999px;
  color: rgb(255 255 255 / 0.6);
  font-family: var(--gx-font-mono);
  font-size: 11px;
}
.leaderboard-state-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1;
  gap: 1px;
  font-size: 11px;
  color: rgb(255 255 255 / 0.5);
}
.leaderboard-state-text b { font-size: 12px; font-weight: 500; color: rgb(255 255 255 / 0.82); }
.leaderboard-row {
  display: grid;
  grid-template-columns: 1.8rem minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.6rem;
  padding: 0.42rem 0.6rem;
  border: 1px solid rgb(255 255 255 / 0.08);
  border-radius: 8px;
}
.leaderboard-row--top {
  padding: 0.62rem 0.65rem;
  border-color: rgb(196 158 74 / 0.32);
  background: linear-gradient(90deg, rgb(196 158 74 / 0.1), rgb(196 158 74 / 0.015));
}
.leaderboard-rank {
  color: rgb(255 255 255 / 0.36);
  font-family: var(--gx-font-mono);
  font-size: 11px;
  font-weight: 500;
  text-align: right;
  font-variant-numeric: tabular-nums;
}
.leaderboard-rank--1 { color: #e8c87a; font-size: 16px; }
.leaderboard-rank--2 { color: #cfd3d8; font-size: 14px; }
.leaderboard-rank--3 { color: #b58a62; font-size: 13px; }
.leaderboard-name {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: rgb(255 255 255 / 0.9);
  font-size: 13px;
}
.leaderboard-name--rest { color: rgb(255 255 255 / 0.72); font-size: 12px; }
.leaderboard-note {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: rgb(255 255 255 / 0.4);
  font-size: 10px;
}
.leaderboard-value {
  color: #e8c87a;
  font-family: var(--gx-font-mono);
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.leaderboard-value--rest { color: rgb(255 255 255 / 0.62); font-size: 12px; }
.leaderboard-divider {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  color: rgb(255 255 255 / 0.3);
  font-size: 10px;
}
.leaderboard-divider::before,
.leaderboard-divider::after { content: ''; height: 1px; flex: 1; background: rgb(255 255 255 / 0.1); }
</style>
