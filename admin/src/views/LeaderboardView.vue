<script setup lang="ts">
// 排行榜：爬塔 / 战力 / 境界三榜总览 + 单人成绩清零。
import { computed, onMounted, ref } from 'vue'
import { adminLeaderboard, adminResetScore } from '@/api/endpoints'
import type { LeaderRow, LeaderboardView } from '@/api/types'
import { errText, fmtNum } from '@/utils/format'

type Metric = 'tower' | 'power' | 'realm'

const metric = ref<Metric>('tower')
const limit = ref(50)
const data = ref<LeaderboardView | null>(null)
const loading = ref(false)
const msg = ref('')
const ok = ref(false)

const TABS: { key: Metric; label: string }[] = [
  { key: 'tower', label: '爬塔层数' },
  { key: 'power', label: '战力' },
  { key: 'realm', label: '境界' },
]

async function load(): Promise<void> {
  loading.value = true
  msg.value = ''
  ok.value = false
  try {
    data.value = await adminLeaderboard(limit.value)
  } catch (err) {
    msg.value = errText(err)
  } finally {
    loading.value = false
  }
}

onMounted(load)

const rows = computed<LeaderRow[]>(() => data.value?.[metric.value] ?? [])

const unit = computed(() => (metric.value === 'realm' ? '境界序号' : metric.value === 'tower' ? '层' : '战力'))

async function reset(row: LeaderRow): Promise<void> {
  if (!window.confirm(`确认清零「${row.name || row.userId}」的三榜成绩？（保留昵称）`)) return
  msg.value = ''
  ok.value = false
  try {
    await adminResetScore(row.userId)
    ok.value = true
    msg.value = `已清零 ${row.name || row.userId}`
    await load()
  } catch (err) {
    msg.value = errText(err)
  }
}
</script>

<template>
  <div class="panel">
    <div class="panel-hd">
      <h3>排行榜</h3>
      <span class="spacer" />
      <div class="field">
        <label>每榜条数</label>
        <input v-model.number="limit" class="input sm" type="number" min="1" max="200" />
      </div>
      <button class="btn" type="button" :disabled="loading" @click="load">{{ loading ? '加载中…' : '加载' }}</button>
    </div>
    <div class="tabs">
      <button
        v-for="t in TABS" :key="t.key"
        class="tab" :class="{ active: metric === t.key }"
        type="button" @click="metric = t.key"
      >
        {{ t.label }}
      </button>
    </div>
    <div class="hint">共 {{ fmtNum(data?.total) }} 条成绩记录（同一玩家在每个维度只保留最好成绩）</div>
    <div class="msg" :class="ok ? 'ok' : 'err'">{{ msg }}</div>
  </div>

  <div class="panel">
    <div class="table-wrap">
      <table class="table">
        <thead>
          <tr><th class="num">名次</th><th>昵称</th><th>userId</th><th class="num">{{ unit }}</th><th>操作</th></tr>
        </thead>
        <tbody>
          <tr v-for="r in rows" :key="r.userId">
            <td class="num">{{ r.rank }}</td>
            <td>{{ r.name || '（无名）' }}</td>
            <td class="mono">{{ r.userId }}</td>
            <td class="num">{{ fmtNum(r.value) }}</td>
            <td><button class="btn danger sm" type="button" @click="reset(r)">清零</button></td>
          </tr>
          <tr v-if="!rows.length"><td colspan="5" class="empty">暂无成绩</td></tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
