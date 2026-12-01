<script setup lang="ts">
// 管理员账号：列表 / 新增 / 删除（不能删自己）。
import { onMounted, ref } from 'vue'
import { adminCreateAdmin, adminDeleteAdmin, adminListAdmins } from '@/api/endpoints'
import type { AdminEntry } from '@/api/types'
import { useAuthStore } from '@/stores/auth'
import { errText, fmtTime } from '@/utils/format'

const auth = useAuthStore()

const entries = ref<AdminEntry[]>([])
const loading = ref(false)
const msg = ref('')
const ok = ref(false)

const newName = ref('')
const newPassword = ref('')
const createBusy = ref(false)

async function load(): Promise<void> {
  loading.value = true
  msg.value = ''
  ok.value = false
  try {
    const res = await adminListAdmins()
    entries.value = res.entries
  } catch (err) {
    msg.value = errText(err)
  } finally {
    loading.value = false
  }
}

onMounted(load)

async function create(): Promise<void> {
  msg.value = ''
  ok.value = false
  createBusy.value = true
  try {
    await adminCreateAdmin({ username: newName.value.trim(), password: newPassword.value })
    ok.value = true
    msg.value = `已新增管理员 ${newName.value.trim()}`
    newName.value = ''
    newPassword.value = ''
    await load()
  } catch (err) {
    msg.value = errText(err)
  } finally {
    createBusy.value = false
  }
}

async function remove(name: string): Promise<void> {
  if (!window.confirm(`确认删除管理员「${name}」？该账号将立刻失去后台权限。`)) return
  msg.value = ''
  ok.value = false
  try {
    await adminDeleteAdmin(name)
    ok.value = true
    msg.value = `已删除 ${name}`
    await load()
  } catch (err) {
    msg.value = errText(err)
  }
}

const isSelf = (name: string): boolean => auth.mode === 'password' && auth.username === name
</script>

<template>
  <div class="panel">
    <div class="panel-hd">
      <h3>管理员账号</h3>
      <span class="spacer" />
      <button class="btn ghost sm" type="button" :disabled="loading" @click="load">
        {{ loading ? '刷新中…' : '刷新' }}
      </button>
    </div>
    <p class="hint">
      管理员与玩家共用账号表，用 <code>admin:</code> 前缀划线，因此玩家侧永远认不出这些账号。
      忘记密码时走服务端的 <code>ADMIN_TOKEN</code> 救援通道（登录页「救援通道」页签）。
    </p>
    <div class="msg" :class="ok ? 'ok' : 'err'">{{ msg }}</div>

    <div class="table-wrap">
      <table class="table">
        <thead>
          <tr><th>账号</th><th>创建时间</th><th>密码更新时间</th><th>状态</th><th>操作</th></tr>
        </thead>
        <tbody>
          <tr v-for="a in entries" :key="a.username">
            <td class="mono">
              {{ a.username }}
              <span v-if="isSelf(a.username)" class="tag gold" style="margin-left: 6px">当前登录</span>
            </td>
            <td>{{ fmtTime(a.createdAt) }}</td>
            <td>{{ fmtTime(a.passwordUpdatedAt) }}</td>
            <td>
              <span v-if="a.mustChangePassword" class="tag ban">待改初始密码</span>
              <span v-else class="tag ok">正常</span>
            </td>
            <td>
              <button
                class="btn danger sm"
                type="button"
                :disabled="isSelf(a.username)"
                :title="isSelf(a.username) ? '不能删除当前登录的管理员' : '删除'"
                @click="remove(a.username)"
              >
                删除
              </button>
            </td>
          </tr>
          <tr v-if="!entries.length"><td colspan="5" class="empty">暂无管理员</td></tr>
        </tbody>
      </table>
    </div>
  </div>

  <div class="panel">
    <div class="panel-hd"><h3>新增管理员</h3></div>
    <form class="row" @submit.prevent="create">
      <div class="field">
        <label>账号（不能含空格/冒号）</label>
        <input v-model="newName" class="input mono" placeholder="如 ops01" />
      </div>
      <div class="field">
        <label>初始密码（至少 6 位）</label>
        <input v-model="newPassword" class="input" type="password" autocomplete="new-password" />
      </div>
      <button class="btn" type="submit" :disabled="createBusy || !newName || !newPassword">
        {{ createBusy ? '创建中…' : '创建' }}
      </button>
    </form>
    <p class="hint">
      新账号首次登录会被强制改密（服务端拦截，改密前看不到任何数据）。
    </p>
  </div>
</template>
