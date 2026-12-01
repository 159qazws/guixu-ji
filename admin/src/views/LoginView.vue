<script setup lang="ts">
// 登录页：账号密码（常规）/ ADMIN_TOKEN（忘密码时的救援通道）。
import { onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { DEFAULT_API_BASE, apiBase, resolvedOrigin, setApiBase } from '@/api/client'
import { useAuthStore } from '@/stores/auth'
import { errText } from '@/utils/format'

const router = useRouter()
const route = useRoute()
const auth = useAuthStore()

type Tab = 'password' | 'token'
const tab = ref<Tab>('password')

const username = ref('admin')
const password = ref('')
const token = ref('')
const remember = ref(true)

const base = ref(apiBase.value)
const msg = ref('')
const ok = ref(false)

const busy = ref(false)

onMounted(() => {
  if (auth.isLoggedIn) router.replace('/overview')
})

function saveBase(): void {
  setApiBase(base.value)
  ok.value = true
  msg.value = base.value.trim() ? '服务端地址已保存' : '已改为「自动」（本地同源 / 线上网关）'
}

function goAfterLogin(): void {
  const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : ''
  const target = auth.mustChangePassword ? '/passwd' : redirect || '/overview'
  router.replace(target)
}

async function submitPassword(): Promise<void> {
  msg.value = ''
  ok.value = false
  busy.value = true
  try {
    resolvedOrigin() // 地址有占位符/缺协议时在这里就拦下，提示更清楚
    await auth.login({ username: username.value.trim(), password: password.value, remember: remember.value })
    ok.value = true
    msg.value = '登录成功'
    goAfterLogin()
  } catch (err) {
    msg.value = errText(err)
  } finally {
    busy.value = false
  }
}

async function submitToken(): Promise<void> {
  msg.value = ''
  ok.value = false
  busy.value = true
  try {
    resolvedOrigin()
    await auth.loginWithToken(token.value.trim(), remember.value)
    ok.value = true
    msg.value = '救援通道已接入'
    router.replace('/overview')
  } catch (err) {
    msg.value = errText(err)
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="login-wrap">
    <div class="login-card">
      <h1>归墟纪</h1>
      <div class="sub">运营后台 · 仅限内部使用</div>

      <div class="tabs">
        <button class="tab" :class="{ active: tab === 'password' }" type="button" @click="tab = 'password'">
          账号密码
        </button>
        <button class="tab" :class="{ active: tab === 'token' }" type="button" @click="tab = 'token'">
          救援通道
        </button>
      </div>

      <form v-if="tab === 'password'" @submit.prevent="submitPassword">
        <div class="row">
          <div class="field">
            <label>管理员账号</label>
            <input v-model="username" class="input mono" autocomplete="username" />
          </div>
        </div>
        <div class="row">
          <div class="field">
            <label>密码</label>
            <input v-model="password" class="input" type="password" autocomplete="current-password" />
          </div>
        </div>
        <div class="row">
          <label class="check">
            <input v-model="remember" type="checkbox" />
            记住登录
          </label>
          <span class="spacer" />
          <button class="btn" type="submit" :disabled="busy || !username || !password">
            {{ busy ? '登录中…' : '登录' }}
          </button>
        </div>
        <div class="msg" :class="ok ? 'ok' : 'err'">{{ msg }}</div>
        <p class="hint">
          预置账号 <code>admin</code> / <code>123456</code>，首次登录会强制改密。
        </p>
      </form>

      <form v-else @submit.prevent="submitToken">
        <div class="row">
          <div class="field">
            <label>ADMIN_TOKEN</label>
            <input v-model="token" class="input mono" placeholder="服务端环境变量 ADMIN_TOKEN 的值" />
          </div>
        </div>
        <div class="row">
          <label class="check">
            <input v-model="remember" type="checkbox" />
            记住登录
          </label>
          <span class="spacer" />
          <button class="btn jade" type="submit" :disabled="busy || !token">
            {{ busy ? '校验中…' : '进入后台' }}
          </button>
        </div>
        <div class="msg" :class="ok ? 'ok' : 'err'">{{ msg }}</div>
        <p class="hint">
          忘记管理员密码时，用服务端 <code>ADMIN_TOKEN</code> 直接进入，再去「管理员」页重置密码。
        </p>
      </form>

      <div class="divline" />

      <div class="row">
        <div class="field grow">
          <label>服务端地址</label>
          <input v-model="base" class="input mono" :placeholder="`留空=自动（本地同源 / 线上 ${DEFAULT_API_BASE}）`" />
        </div>
        <button class="btn ghost" type="button" @click="saveBase">保存地址</button>
      </div>
      <p class="hint">
        留空时：本地调试走同源（<code>npm run server</code>），线上自动回退到云函数网关。
      </p>
    </div>
  </div>
</template>
