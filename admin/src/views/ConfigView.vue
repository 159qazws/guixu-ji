<script setup lang="ts">
// 数值配置：白名单 key 的运行时覆盖（服务端按 spec 夹取，未覆盖即回落默认值）。
import { computed, onMounted, ref } from 'vue'
import { adminGetConfig, adminGetRelease, adminSaveConfig, adminSaveRelease } from '@/api/endpoints'
import type { ConfigEntry, ReleaseConfig } from '@/api/types'
import { errText } from '@/utils/format'

const entries = ref<ConfigEntry[]>([])
/** key → 输入框里的字符串（与拉回来的数值分开存，避免编辑中被回写覆盖）。 */
const edits = ref<Record<string, string>>({})
const loading = ref(false)
const saving = ref(false)
const msg = ref('')
const ok = ref(false)

// 版本闸：客户端启动时问服务端「我还能玩吗 / 该不该更新」，这里只改判定依据。
const release = ref<ReleaseConfig>({ minClientVersion: '1.0.0', latestClientVersion: '1.0.0', note: '', url: '' })
const releaseSaving = ref(false)
const releaseMsg = ref('')
const releaseOk = ref(false)

async function load(): Promise<void> {
  loading.value = true
  msg.value = ''
  ok.value = false
  try {
    const [res, rel] = await Promise.all([adminGetConfig(), adminGetRelease()])
    entries.value = res.entries
    edits.value = Object.fromEntries(res.entries.map((e) => [e.key, String(e.value)]))
    release.value = rel.release
  } catch (err) {
    msg.value = errText(err)
  } finally {
    loading.value = false
  }
}

async function saveRelease(): Promise<void> {
  releaseMsg.value = ''
  releaseOk.value = false
  releaseSaving.value = true
  try {
    const res = await adminSaveRelease(release.value)
    release.value = res.release
    releaseOk.value = true
    releaseMsg.value = '已保存并全服生效'
  } catch (err) {
    releaseMsg.value = errText(err)
  } finally {
    releaseSaving.value = false
  }
}

onMounted(load)

/** 只有「值 ≠ 默认」的 key 才提交 —— 与默认值相同的项提交上去只会把默认值也标成「已覆盖」。 */
const pending = computed<Record<string, number>>(() => {
  const out: Record<string, number> = {}
  for (const e of entries.value) {
    const n = Number(edits.value[e.key])
    if (Number.isFinite(n) && n !== e.def) out[e.key] = n
  }
  return out
})

function resetAll(): void {
  for (const e of entries.value) edits.value[e.key] = String(e.def)
}

async function save(): Promise<void> {
  msg.value = ''
  ok.value = false
  for (const e of entries.value) {
    if (!Number.isFinite(Number(edits.value[e.key]))) {
      msg.value = `「${e.label}」不是合法数字`
      return
    }
  }
  saving.value = true
  try {
    const res = await adminSaveConfig(pending.value)
    entries.value = res.entries
    edits.value = Object.fromEntries(res.entries.map((e) => [e.key, String(e.value)]))
    ok.value = true
    msg.value = Object.keys(pending.value).length ? '已保存并全服生效' : '已全部恢复默认'
  } catch (err) {
    msg.value = errText(err)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="panel">
    <div class="panel-hd">
      <h3>数值配置</h3>
      <span class="spacer" />
      <button class="btn ghost sm" type="button" :disabled="loading" @click="load">
        {{ loading ? '加载中…' : '重新加载' }}
      </button>
      <button class="btn ghost sm" type="button" @click="resetAll">全部填回默认</button>
      <button class="btn" type="button" :disabled="saving" @click="save">
        {{ saving ? '保存中…' : '保存整表' }}
      </button>
    </div>
    <p class="hint">
      只认白名单内的 key，值超范围会被**夹到** [min, max]。这里做的是**整表替换**：
      未提交（等于默认值）的项会回落默认；客户端启动时拉取生效。
    </p>
    <div class="msg" :class="ok ? 'ok' : 'err'">{{ msg }}</div>

    <div class="table-wrap">
      <table class="table">
        <thead>
          <tr><th>配置项</th><th>key</th><th class="num">默认</th><th>生效值</th><th class="num">范围</th><th>状态</th></tr>
        </thead>
        <tbody>
          <tr v-for="e in entries" :key="e.key">
            <td class="wrap">
              <div>{{ e.label }}</div>
              <div class="hint">{{ e.desc }}</div>
            </td>
            <td class="mono">{{ e.key }}</td>
            <td class="num">{{ e.def }}</td>
            <td>
              <input
                v-model="edits[e.key]"
                class="input sm mono"
                type="number"
                :min="e.min"
                :max="e.max"
                :step="e.step"
              />
            </td>
            <td class="num">{{ e.min }} ~ {{ e.max }}</td>
            <td>
              <span v-if="Number(edits[e.key]) !== e.def" class="tag gold">已覆盖</span>
              <span v-else class="tag">默认</span>
            </td>
          </tr>
          <tr v-if="!entries.length"><td colspan="6" class="empty">加载中…</td></tr>
        </tbody>
      </table>
    </div>

    <details class="shard">
      <summary>预览将提交的覆盖表（仅非默认项）</summary>
      <pre class="pre">{{ JSON.stringify(pending, null, 2) }}</pre>
    </details>
  </div>

  <div class="panel">
    <div class="panel-hd">
      <h3>版本管理</h3>
      <span class="spacer" />
      <button class="btn ghost sm" type="button" :disabled="loading" @click="load">
        {{ loading ? '加载中…' : '重新加载' }}
      </button>
      <button class="btn" type="button" :disabled="releaseSaving" @click="saveRelease">
        {{ releaseSaving ? '保存中…' : '保存版本配置' }}
      </button>
    </div>
    <p class="hint">
      客户端启动时带版本号询问 /api/version：低于「最低可用版本」强制更新，且无法进入游戏；
      低于「最新版本」只提示一次（可「稍后再试」）。改完即时生效，无需重新发版。
      H5 包体的更新方式是重新进入游戏，下载地址可留空。
    </p>
    <div class="msg" :class="releaseOk ? 'ok' : 'err'">{{ releaseMsg }}</div>

    <div class="row">
      <div class="field grow">
        <label>最低可用版本（低于它强制更新）</label>
        <input v-model="release.minClientVersion" class="input mono" placeholder="1.0.0" />
      </div>
      <div class="field grow">
        <label>最新版本（低于它提示一次）</label>
        <input v-model="release.latestClientVersion" class="input mono" placeholder="1.0.1" />
      </div>
    </div>
    <div class="row">
      <div class="field grow">
        <label>更新说明（可选，弹窗正文）</label>
        <input v-model="release.note" class="input" maxlength="200" placeholder="例：修复剧情弹窗无法关闭的问题" />
      </div>
    </div>
    <div class="row">
      <div class="field grow">
        <label>下载 / 商店地址（可选，http(s)）</label>
        <input v-model="release.url" class="input" maxlength="300" placeholder="留空则只显示「重新进入游戏」" />
      </div>
    </div>
  </div>
</template>
