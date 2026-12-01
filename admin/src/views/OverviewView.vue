<script setup lang="ts">
// 数据总览：注册 / 活跃 / 留存 / 日趋势 + 最近注册。
import { computed, onMounted, ref } from 'vue'
import { adminRecentUsers, adminStats } from '@/api/endpoints'
import type { AdminStats, PlayerEntry } from '@/api/types'
import { errText, fmtDayLabel, fmtNum, fmtPct, fmtTime } from '@/utils/format'

const stats = ref<AdminStats | null>(null)
const recent = ref<PlayerEntry[]>([])
const loading = ref(false)
const msg = ref('')

async function load(): Promise<void> {
  loading.value = true
  msg.value = ''
  try {
    const [s, r] = await Promise.all([adminStats(), adminRecentUsers(20)])
    stats.value = s
    recent.value = r.entries
  } catch (err) {
    msg.value = errText(err)
  } finally {
    loading.value = false
  }
}

onMounted(load)

/** 趋势图纵轴基数（新增与活跃共用，才看得出量级差）。 */
const chartMax = computed(() => {
  const s = stats.value
  if (!s) return 1
  let max = 1
  for (const p of s.series) max = Math.max(max, p.newUsers, p.active)
  return max
})

const chart = computed(() =>
  (stats.value?.series ?? []).map((p) => ({
    ...p,
    label: fmtDayLabel(p.day),
    newH: Math.round((p.newUsers / chartMax.value) * 100),
    actH: Math.round((p.active / chartMax.value) * 100),
  })),
)
</script>

<template>
  <div class="panel">
    <div class="panel-hd">
      <h3>核心指标</h3>
      <span class="spacer" />
      <span class="hint">{{ stats ? `数据时间 ${fmtTime(stats.now)}` : '' }}</span>
      <button class="btn ghost sm" type="button" :disabled="loading" @click="load">
        {{ loading ? '刷新中…' : '刷新' }}
      </button>
    </div>
    <div class="msg err">{{ msg }}</div>

    <div v-if="stats" class="cards">
      <div class="card gold"><div class="k">总注册</div><div class="v">{{ fmtNum(stats.total) }}</div><div class="x">游客 {{ fmtNum(stats.byKind.guest) }} · Tap {{ fmtNum(stats.byKind.tap) }}</div></div>
      <div class="card jade"><div class="k">今日新增</div><div class="v">{{ fmtNum(stats.newToday) }}</div><div class="x">近 7 日 {{ fmtNum(stats.newLast7d) }}</div></div>
      <div class="card blue"><div class="k">DAU（今日）</div><div class="v">{{ fmtNum(stats.dau) }}</div><div class="x">WAU {{ fmtNum(stats.wau) }} · MAU {{ fmtNum(stats.mau) }}</div></div>
      <div class="card"><div class="k">有云存档</div><div class="v">{{ fmtNum(stats.withSave) }}</div><div class="x">真进过游戏的人数</div></div>
      <div class="card"><div class="k">次日留存</div><div class="v">{{ fmtPct(stats.retention.d1.rate) }}</div><div class="x">样本 {{ fmtNum(stats.retention.d1.cohort) }}</div></div>
      <div class="card"><div class="k">7 日留存</div><div class="v">{{ fmtPct(stats.retention.d7.rate) }}</div><div class="x">样本 {{ fmtNum(stats.retention.d7.cohort) }}</div></div>
    </div>
    <div v-else class="empty">加载中…</div>
  </div>

  <div class="panel">
    <div class="panel-hd"><h3>近两周趋势</h3></div>
    <div v-if="chart.length" class="chart">
      <div v-for="p in chart" :key="p.day" class="col" :title="`${p.label} 新增 ${p.newUsers} / 活跃 ${p.active}`">
        <div class="bars">
          <div class="b new" :style="{ height: `${Math.max(2, p.newH)}%` }" />
          <div class="b act" :style="{ height: `${Math.max(2, p.actH)}%` }" />
        </div>
        <div class="lbl">{{ p.label }}</div>
      </div>
    </div>
    <div v-else class="empty">暂无数据</div>
    <div class="legend">
      <span><i style="background: var(--gold)" />新增注册</span>
      <span><i style="background: var(--jade)" />活跃人数</span>
    </div>
  </div>

  <div class="panel">
    <div class="panel-hd"><h3>最近注册</h3></div>
    <div class="table-wrap">
      <table class="table">
        <thead>
          <tr>
            <th>昵称</th>
            <th>userId</th>
            <th>类型</th>
            <th>注册时间</th>
            <th>最后活跃</th>
            <th class="num">活跃天数</th>
            <th>状态</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="p in recent" :key="p.userId">
            <td>{{ p.name || '（无名）' }}</td>
            <td class="mono">{{ p.userId }}</td>
            <td><span class="tag" :class="p.kind === 'tap' ? 'tap' : ''">{{ p.kind }}</span></td>
            <td>{{ fmtTime(p.createdAt) }}</td>
            <td>{{ fmtTime(p.activeAt) }}</td>
            <td class="num">{{ fmtNum(p.activeDays) }}</td>
            <td><span v-if="p.banned" class="tag ban">已封禁</span><span v-else class="tag ok">正常</span></td>
          </tr>
          <tr v-if="!recent.length"><td colspan="7" class="empty">暂无数据</td></tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
