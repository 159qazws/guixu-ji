<script setup lang="ts">
// 玩家管理：检索 / 筛选 / 导出 + 详情（含 23 片富化）/ 白名单改档 / 封禁。
import { onMounted, ref } from 'vue'
import {
  adminExportPlayers, adminPlayer, adminPlayerBan, adminPlayerOps, adminPlayers,
} from '@/api/endpoints'
import type { PlayerDetail, PlayerEntry, PlayerOps } from '@/api/types'
import GrantEditor from '@/components/GrantEditor.vue'
import { errText, fmtGNum, fmtNum, fmtTime } from '@/utils/format'

const q = ref('')
const kind = ref('')
const banned = ref('')
const sort = ref('created')
const limit = ref(50)

const entries = ref<PlayerEntry[]>([])
const total = ref(0)
const loading = ref(false)
const listMsg = ref('')
const listOk = ref(false)

async function search(): Promise<void> {
  loading.value = true
  listMsg.value = ''
  listOk.value = false
  try {
    const res = await adminPlayers({
      q: q.value.trim(), kind: kind.value, banned: banned.value, sort: sort.value, limit: limit.value,
    })
    entries.value = res.entries
    total.value = res.total
  } catch (err) {
    listMsg.value = errText(err)
  } finally {
    loading.value = false
  }
}

onMounted(search)

async function exportCsv(): Promise<void> {
  listMsg.value = ''
  listOk.value = false
  try {
    const res = await adminExportPlayers({ q: q.value.trim(), kind: kind.value, banned: banned.value, sort: sort.value })
    // 路由层统一回 JSON，CSV 文本在 body.text 里 —— 这里转 Blob 触发下载。
    // 前置 BOM 让 Excel 认 UTF-8，否则中文昵称会变乱码。
    const blob = new Blob([`\ufeff${res.text}`], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = res.filename
    a.click()
    URL.revokeObjectURL(url)
    listOk.value = true
    listMsg.value = `已导出 ${res.count} 条`
  } catch (err) {
    listMsg.value = errText(err)
  }
}

// ───────────────────────── 详情 ─────────────────────────

const detail = ref<PlayerDetail | null>(null)
const detailBusy = ref(false)
const detailMsg = ref('')
const richBusy = ref(false)

async function open(userId: string): Promise<void> {
  detailBusy.value = true
  detailMsg.value = ''
  detail.value = null
  try {
    const res = await adminPlayer(userId)
    detail.value = res
    ban.value = res.player.banned
    banReason.value = res.player.bannedReason
    banMsg.value = ''
    grantKey.value += 1
    opsMsg.value = ''
    opsOk.value = false
  } catch (err) {
    detailMsg.value = errText(err)
  } finally {
    detailBusy.value = false
  }
}

async function loadRich(): Promise<void> {
  const id = detail.value?.player.userId
  if (!id) return
  richBusy.value = true
  detailMsg.value = ''
  try {
    detail.value = await adminPlayer(id, { rich: true })
  } catch (err) {
    detailMsg.value = errText(err)
  } finally {
    richBusy.value = false
  }
}

// ───────────────────────── 改档 / 发奖 ─────────────────────────

/** 由 GrantEditor 组装的 ops；换 key 即清空表单。 */
const opsForm = ref<PlayerOps>({})
const grantKey = ref(0)
const opsMsg = ref('')
const opsOk = ref(false)
const opsBusy = ref(false)

async function submitOps(): Promise<void> {
  const id = detail.value?.player.userId
  if (!id) return
  opsMsg.value = ''
  opsOk.value = false
  if (!Object.keys(opsForm.value).length) {
    opsMsg.value = '没有要提交的改动'
    return
  }
  opsBusy.value = true
  try {
    const res = await adminPlayerOps(id, opsForm.value)
    opsOk.value = true
    opsMsg.value = `已应用：${res.applied.join('、')}。玩家下次同步会看到「云端更新」。`
    grantKey.value += 1
    detail.value = await adminPlayer(id)
  } catch (err) {
    opsMsg.value = errText(err)
  } finally {
    opsBusy.value = false
  }
}

// ───────────────────────── 封禁 ─────────────────────────

const ban = ref(false)
const banReason = ref('')
const banMsg = ref('')
const banOk = ref(false)
const banBusy = ref(false)

async function submitBan(): Promise<void> {
  const id = detail.value?.player.userId
  if (!id) return
  banMsg.value = ''
  banOk.value = false
  banBusy.value = true
  try {
    const res = await adminPlayerBan(id, { banned: ban.value, reason: banReason.value })
    ban.value = res.banned
    banOk.value = true
    if (detail.value) detail.value.player = res.player
    banMsg.value = res.banned ? '已封禁（立即生效，旧 token 一并失效）' : '已解封'
    await search()
  } catch (err) {
    banMsg.value = errText(err)
  } finally {
    banBusy.value = false
  }
}
</script>

<template>
  <div class="panel">
    <div class="panel-hd"><h3>玩家检索</h3></div>
    <form class="row" @submit.prevent="search">
      <div class="field grow">
        <label>关键词（userId / 昵称，留空=最近注册）</label>
        <input v-model="q" class="input" placeholder="guest-xxx / 昵称" />
      </div>
      <div class="field">
        <label>类型</label>
        <select v-model="kind" class="select">
          <option value="">全部</option>
          <option value="guest">游客</option>
          <option value="tap">TapTap</option>
        </select>
      </div>
      <div class="field">
        <label>状态</label>
        <select v-model="banned" class="select">
          <option value="">全部</option>
          <option value="0">正常</option>
          <option value="1">已封禁</option>
        </select>
      </div>
      <div class="field">
        <label>排序</label>
        <select v-model="sort" class="select">
          <option value="created">按注册时间</option>
          <option value="active">按最后活跃</option>
          <option value="name">按昵称</option>
        </select>
      </div>
      <div class="field">
        <label>条数</label>
        <input v-model.number="limit" class="input sm" type="number" min="1" max="200" />
      </div>
      <button class="btn" type="submit" :disabled="loading">{{ loading ? '查询中…' : '查询' }}</button>
      <button class="btn ghost" type="button" @click="exportCsv">导出 CSV</button>
    </form>
    <div class="msg" :class="listOk ? 'ok' : 'err'">{{ listMsg }}</div>
    <p class="hint">共 {{ fmtNum(total) }} 名玩家；列表最多回 200 条，全量请用「导出 CSV」。</p>
  </div>

  <div class="split">
    <div class="panel">
      <div class="panel-hd"><h3>名单</h3></div>
      <div class="table-wrap">
        <table class="table clickable">
          <thead>
            <tr><th>昵称</th><th>userId</th><th>类型</th><th>注册</th><th>最后活跃</th><th>状态</th></tr>
          </thead>
          <tbody>
            <tr
              v-for="p in entries"
              :key="p.userId"
              :class="{ selected: detail?.player.userId === p.userId }"
              @click="open(p.userId)"
            >
              <td>{{ p.name || '（无名）' }}</td>
              <td class="mono">{{ p.userId }}</td>
              <td><span class="tag" :class="p.kind === 'tap' ? 'tap' : ''">{{ p.kind }}</span></td>
              <td>{{ fmtTime(p.createdAt) }}</td>
              <td>{{ fmtTime(p.activeAt) }}</td>
              <td><span v-if="p.banned" class="tag ban">封禁</span><span v-else class="tag ok">正常</span></td>
            </tr>
            <tr v-if="!entries.length"><td colspan="6" class="empty">无匹配玩家</td></tr>
          </tbody>
        </table>
      </div>
    </div>

    <div class="sticky">
      <div class="panel">
        <div class="panel-hd">
          <h3>玩家详情</h3>
          <span class="spacer" />
          <button
            v-if="detail && detail.hasSave"
            class="btn ghost sm"
            type="button"
            :disabled="richBusy"
            @click="loadRich"
          >
            {{ richBusy ? '解析中…' : (detail.rich ? '重新解析' : '加载全部存档分片') }}
          </button>
        </div>
        <div v-if="detailBusy" class="empty">载入中…</div>
        <div v-else-if="!detail" class="empty">从左侧点一个玩家查看详情</div>
        <template v-else>
          <div class="kv">
            <div><div class="k">昵称</div><div class="v">{{ detail.player.name || '（无名）' }}</div></div>
            <div><div class="k">userId</div><div class="v mono">{{ detail.player.userId }}</div></div>
            <div><div class="k">类型</div><div class="v">{{ detail.player.kind }}</div></div>
            <div><div class="k">注册</div><div class="v">{{ fmtTime(detail.player.createdAt) }}</div></div>
            <div><div class="k">最后活跃</div><div class="v">{{ fmtTime(detail.player.activeAt) }}</div></div>
            <div><div class="k">活跃天数</div><div class="v">{{ fmtNum(detail.player.activeDays) }}</div></div>
          </div>
          <div class="divline" />
          <template v-if="detail.hasSave && detail.save">
            <div class="kv">
              <div><div class="k">存档版本</div><div class="v">{{ detail.save.version ?? '—' }}</div></div>
              <div><div class="k">存档时间</div><div class="v">{{ fmtTime(detail.save.savedAt) }}</div></div>
              <div><div class="k">灵石</div><div class="v">{{ fmtGNum(detail.save.spiritStone) }}</div></div>
              <div><div class="k">名声</div><div class="v">{{ fmtGNum(detail.save.fame) }}</div></div>
              <div><div class="k">境界</div><div class="v">大 {{ detail.save.major ?? '—' }} / 层 {{ detail.save.sub ?? '—' }}</div></div>
              <div><div class="k">物品数</div><div class="v">{{ fmtNum(detail.save.items) }}</div></div>
            </div>
          </template>
          <div v-else class="empty">该玩家还没有云存档</div>

          <template v-if="detail.rich">
            <div class="divline" />
            <div class="hint">共解析 {{ detail.rich.digest.length }} 片；按体积降序：</div>
            <details v-for="d in detail.rich.digest" :key="d.name" class="shard">
              <summary>
                <span class="mono">{{ d.name }}</span>
                <span class="tag" :class="d.ok ? 'ok' : 'ban'" style="margin-left: 8px">{{ d.type }}</span>
                <span class="hint" style="margin-left: 8px">{{ d.bytes }} B · {{ d.topKeys }} 键</span>
              </summary>
              <pre class="pre">{{ JSON.stringify(detail.rich.shards[d.name], null, 2) }}</pre>
            </details>
          </template>
        </template>
        <div class="msg err">{{ detailMsg }}</div>
      </div>
    </div>
  </div>

  <template v-if="detail">
    <div class="panel">
      <div class="panel-hd"><h3>改档 / 发奖</h3></div>
      <p class="hint">
        只改**云端**存档并把存档时间推到当下（玩家下次同步会看到「云端更新，是否载入」）；
        服务端绝不自动覆盖玩家本地档。要求该玩家已有云存档。
      </p>
      <GrantEditor :key="grantKey" v-model:ops="opsForm" show-stone show-add-stone show-realm />
      <div class="row" style="margin-top: 12px">
        <button class="btn" type="button" :disabled="opsBusy || !detail.hasSave" @click="submitOps">
          {{ opsBusy ? '提交中…' : '应用改动' }}
        </button>
        <span v-if="!detail.hasSave" class="hint">该玩家无云存档，无法改档</span>
      </div>
      <div class="msg" :class="opsOk ? 'ok' : 'err'">{{ opsMsg }}</div>
      <details class="shard">
        <summary>预览将要提交的 ops（JSON）</summary>
        <pre class="pre">{{ JSON.stringify(opsForm, null, 2) }}</pre>
      </details>
    </div>

    <div class="panel">
      <div class="panel-hd"><h3>封禁 / 解封</h3></div>
      <div class="row">
        <label class="check"><input v-model="ban" type="checkbox" /> 封禁该账号</label>
        <div class="field grow">
          <label>封禁理由（解封时会被清掉）</label>
          <input v-model="banReason" class="input" :disabled="!ban" placeholder="如：使用第三方脚本" />
        </div>
        <button class="btn danger" type="button" :disabled="banBusy" @click="submitBan">
          {{ banBusy ? '提交中…' : (ban ? '执行封禁' : '解封') }}
        </button>
      </div>
      <div class="msg" :class="banOk ? 'ok' : 'err'">{{ banMsg }}</div>
    </div>
  </template>
</template>
