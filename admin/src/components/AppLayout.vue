<script setup lang="ts">
// 后台外壳：左侧固定导航 + 顶栏（当前页名 / 服务端地址 / 退出）。
import { computed } from 'vue'
import { RouterLink, RouterView, useRoute, useRouter } from 'vue-router'
import { DEFAULT_API_BASE, origin } from '@/api/client'
import { useAuthStore } from '@/stores/auth'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

const title = computed(() => String(route.meta.title ?? '归墟纪 · 运营后台'))

/** 顶栏显示「现在连的是哪」——跨域/混合内容排查全靠它。 */
const baseLabel = computed(() => {
  const o = origin()
  if (o) return o
  const host = location.hostname
  if (host === 'localhost' || host === '127.0.0.1') return '同源（本地）'
  return DEFAULT_API_BASE
})

const NAV = [
  { group: '概览', items: [{ to: '/overview', label: '数据总览' }] },
  {
    group: '玩家',
    items: [
      { to: '/players', label: '玩家管理' },
      { to: '/ops', label: '运营投放' },
    ],
  },
  {
    group: '竞技',
    items: [
      { to: '/leaderboard', label: '排行榜' },
      { to: '/worldboss', label: '世界 BOSS' },
    ],
  },
  { group: '社区', items: [{ to: '/social', label: '社交巡查' }] },
  {
    group: '系统',
    items: [
      { to: '/admins', label: '管理员' },
      { to: '/audit', label: '审计日志' },
      { to: '/config', label: '数值配置' },
    ],
  },
]

function logout(): void {
  auth.logout()
  router.replace('/login')
}
</script>

<template>
  <div class="shell">
    <aside class="side">
      <div class="side-brand">
        <h1>归墟纪</h1>
        <div class="sub">运营后台</div>
      </div>
      <nav class="side-nav">
        <template v-for="g in NAV" :key="g.group">
          <div class="nav-group-title">{{ g.group }}</div>
          <RouterLink v-for="it in g.items" :key="it.to" class="nav-link" :to="it.to">
            <span class="dot" />
            <span>{{ it.label }}</span>
          </RouterLink>
        </template>
      </nav>
      <div class="side-foot">
        <div class="mono" style="word-break: break-all">{{ auth.username || '—' }}</div>
        <div>{{ auth.mode === 'token' ? '救援通道' : '账号会话' }}</div>
      </div>
    </aside>

    <div class="main">
      <header class="topbar">
        <h2>{{ title }}</h2>
        <span class="spacer" />
        <span class="hint mono" :title="baseLabel">{{ baseLabel }}</span>
        <router-link class="link" to="/passwd">改密码</router-link>
        <button class="btn ghost sm" type="button" @click="logout">退出</button>
      </header>
      <main class="page">
        <RouterView />
      </main>
    </div>
  </div>
</template>
