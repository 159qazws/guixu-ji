<script setup lang="ts">
// 审计日志：所有后台写操作的留痕，可按动作 / 操作人过滤。
import { onMounted, ref } from 'vue'
import { adminAudit } from '@/api/endpoints'
import type { AuditEntry } from '@/api/types'
import { errText, fmtNum, fmtTime } from '@/utils/format'

const action = ref('')
const actor = ref('')
const limit = ref(100)

const entries = ref<AuditEntry[]>([])
const total = ref(0)
const loading = ref(false)
const msg = ref('')

async function load(): Promise<void> {
  loading.value = true
  msg.value = ''
  try {
    const res = await adminAudit({ action: action.value.trim(), actor: actor.value.trim(), limit: limit.value })
    entries.value = res.entries
    total.value = res.total
  } catch (err) {
    msg.value = errText(err)
  } finally {
    loading.value = false
  }
}

onMounted(load)

/** 常见动作前缀，点一下即填进过滤框（服务端按子串匹配）。 */
const PRESETS = ['admin', 'player', 'mail', 'grant', 'config', 'leaderboard', 'worldboss', 'chat']
</script>

<template>
  <div class="panel">
    <div class="panel-hd"><h3>审计日志</h3></div>
    <form class="row" @submit.prevent="load">
      <div class="field">
        <label>动作（子串匹配）</label>
        <input v-model="action" class="input mono" placeholder="如 player.ops" />
      </div>
      <div class="field">
        <label>操作人</label>
        <input v-model="actor" class="input mono" placeholder="管理员账号 / ADMIN_TOKEN" />
      </div>
      <div class="field">
        <label>条数</label>
        <input v-model.number="limit" class="input sm" type="number" min="1" max="500" />
      </div>
      <button class="btn" type="submit" :disabled="loading">{{ loading ? '查询中…' : '查询' }}</button>
    </form>
    <div class="tabs" style="margin-top: 10px">
      <button class="tab" type="button" @click="action = ''; load()">全部</button>
      <button v-for="p in PRESETS" :key="p" class="tab" type="button" @click="action = p; load()">{{ p }}</button>
    </div>
    <div class="msg err">{{ msg }}</div>
    <div class="hint">匹配 {{ fmtNum(entries.length) }} 条 / 库中共 {{ fmtNum(total) }} 条（上限 500 条，先进先出）</div>
  </div>

  <div class="panel">
    <div class="table-wrap">
      <table class="table">
        <thead>
          <tr><th>时间</th><th>操作人</th><th>动作</th><th>对象</th><th>摘要</th></tr>
        </thead>
        <tbody>
          <tr v-for="e in entries" :key="e.id">
            <td>{{ fmtTime(e.at) }}</td>
            <td class="mono">{{ e.actor || '—' }}</td>
            <td><span class="tag gold">{{ e.action }}</span></td>
            <td class="mono wrap">{{ e.target }}</td>
            <td class="wrap">{{ e.summary }}</td>
          </tr>
          <tr v-if="!entries.length"><td colspan="5" class="empty">暂无记录</td></tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
