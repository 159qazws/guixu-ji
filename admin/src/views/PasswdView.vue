<script setup lang="ts">
// 改密页。两种身份进来看到的不一样：
//   · 账号会话：必须填旧密码；改完即解除「首登强制改密」。
//   · 救援通道（ADMIN_TOKEN）：没有旧密码可验，改为指定要重置的管理员账号名。
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { errText } from '@/utils/format'

const router = useRouter()
const auth = useAuthStore()

const isTokenMode = computed(() => auth.mode === 'token')
const forced = computed(() => auth.mustChangePassword)

const oldPassword = ref('')
const username = ref('admin')
const newPassword = ref('')
const confirm = ref('')
const msg = ref('')
const ok = ref(false)
const busy = ref(false)

async function submit(): Promise<void> {
  msg.value = ''
  ok.value = false
  if (newPassword.value !== confirm.value) {
    msg.value = '两次输入的新密码不一致'
    return
  }
  busy.value = true
  try {
    await auth.changePassword(
      isTokenMode.value
        ? { newPassword: newPassword.value, username: username.value.trim() }
        : { newPassword: newPassword.value, oldPassword: oldPassword.value },
    )
    ok.value = true
    msg.value = '密码已更新'
    router.replace('/overview')
  } catch (err) {
    msg.value = errText(err)
  } finally {
    busy.value = false
  }
}

function back(): void {
  router.replace(forced.value ? '/login' : '/overview')
}
</script>

<template>
  <div class="login-wrap">
    <div class="login-card">
      <h1>修改密码</h1>
      <div class="sub">{{ forced ? '首次登录需修改初始密码后才能使用后台' : '定期更换密码，保证后台安全' }}</div>

      <form @submit.prevent="submit">
        <div v-if="isTokenMode" class="row">
          <div class="field">
            <label>要重置的管理员账号</label>
            <input v-model="username" class="input mono" placeholder="admin" />
          </div>
        </div>
        <div v-else class="row">
          <div class="field">
            <label>旧密码</label>
            <input v-model="oldPassword" class="input" type="password" autocomplete="current-password" />
          </div>
        </div>
        <div class="row">
          <div class="field">
            <label>新密码（至少 6 位）</label>
            <input v-model="newPassword" class="input" type="password" autocomplete="new-password" />
          </div>
        </div>
        <div class="row">
          <div class="field">
            <label>确认新密码</label>
            <input v-model="confirm" class="input" type="password" autocomplete="new-password" />
          </div>
        </div>
        <div class="row">
          <button class="btn ghost" type="button" @click="back">返回</button>
          <span class="spacer" />
          <button class="btn" type="submit" :disabled="busy || !newPassword">
            {{ busy ? '提交中…' : '确认修改' }}
          </button>
        </div>
        <div class="msg" :class="ok ? 'ok' : 'err'">{{ msg }}</div>
      </form>

      <p v-if="isTokenMode" class="hint">
        救援通道重置密码**不需要旧密码**，这正是「忘记密码」时的唯一出路。
      </p>
    </div>
  </div>
</template>
