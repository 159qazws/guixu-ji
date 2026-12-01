<script setup lang="ts">
// 世界 BOSS：全服血条 / 本期伤害榜 / 重开本期。
import { computed, onMounted, ref } from 'vue'
import { adminReopenWorldBoss, adminWorldBoss } from '@/api/endpoints'
import type { WorldAdminView } from '@/api/types'
import { errText, fmtNum, fmtTime } from '@/utils/format'

const data = ref<WorldAdminView | null>(null)
const loading = ref(false)
const msg = ref('')
const ok = ref(false)
const busy = ref(false)

async function load(): Promise<void> {
  loading.value = true
  msg.value = ''
  ok.value = false
  try {
    data.value = await adminWorldBoss()
  } catch (err) {
    msg.value = errText(err)
  } finally {
    loading.value = false
  }
}

onMounted(load)

const view = computed(() => data.value?.view ?? null)
/** 血条宽度：hpPermille 是千分比（0~1000）。 */
const hpWidth = computed(() => {
  const p = view.value?.hpPermille
  return typeof p === 'number' ? Math.max(0, Math.min(100, p / 10)) : 0
})

async function reopen(): Promise<void> {
  if (!window.confirm('确认重开本期世界 BOSS？会清空本期所有人的伤害与尝试次数。')) return
  msg.value = ''
  ok.value = false
  busy.value = true
  try {
    const res = await adminReopenWorldBoss()
    ok.value = true
    msg.value = `已重开第 ${res.cycleId} 期，清零 ${res.cleared} 条伤害`
    await load()
  } catch (err) {
    msg.value = errText(err)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="panel">
    <div class="panel-hd">
      <h3>本期战况</h3>
      <span class="spacer" />
      <button class="btn ghost sm" type="button" :disabled="loading" @click="load">
        {{ loading ? '刷新中…' : '刷新' }}
      </button>
      <button class="btn danger" type="button" :disabled="busy" @click="reopen">
        {{ busy ? '处理中…' : '重开本期' }}
      </button>
    </div>
    <div class="msg" :class="ok ? 'ok' : 'err'">{{ msg }}</div>

    <div v-if="data" class="cards">
      <div class="card gold"><div class="k">期次</div><div class="v">{{ data.cycleId }}</div><div class="x">{{ view?.defeated ? `已被 ${data.row?.killerName || view?.killerName || '——'} 击破` : '进行中' }}</div></div>
      <div class="card blue"><div class="k">参战人数</div><div class="v">{{ fmtNum(data.participants) }}</div><div class="x">在线 {{ fmtNum(data.onlineCount) }}</div></div>
      <div class="card jade"><div class="k">每日次数</div><div class="v">{{ view?.attemptsPerBoss ?? '—' }}</div><div class="x">每人每日上限</div></div>
      <div class="card"><div class="k">开战时间</div><div class="v" style="font-size: 14px">{{ fmtTime(data.row?.startedAt) }}</div><div class="x">已结算至 {{ data.row?.settledCycle || '——' }} 日</div></div>
    </div>

    <div v-if="view" style="margin-top: 14px">
      <div class="hint">
        全服血条：{{ fmtNum(view.hp) }} / {{ fmtNum(view.maxHp) }}（固定值，不随人数伸缩；当前千分比 {{ view.hpPermille }}‰）
      </div>
      <div class="hpbar" style="margin-top: 6px"><i :style="{ width: `${hpWidth}%` }" /></div>
    </div>
    <div v-else-if="!data && !loading" class="empty">暂无数据</div>
  </div>

  <div class="panel">
    <div class="panel-hd"><h3>本期伤害榜</h3></div>
    <div class="table-wrap">
      <table class="table">
        <thead>
          <tr><th class="num">#</th><th>昵称</th><th>userId</th><th class="num">伤害</th><th class="num">尝试次数</th><th>最后出手</th></tr>
        </thead>
        <tbody>
          <tr v-for="(h, i) in data?.hits ?? []" :key="h.userId">
            <td class="num">{{ i + 1 }}</td>
            <td>{{ h.name || '（无名）' }}</td>
            <td class="mono">{{ h.userId }}</td>
            <td class="num">{{ fmtNum(h.damage) }}</td>
            <td class="num">{{ fmtNum(h.attempts) }}</td>
            <td>{{ fmtTime(h.lastAt) }}</td>
          </tr>
          <tr v-if="!(data?.hits ?? []).length"><td colspan="6" class="empty">本期尚无人出手</td></tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
