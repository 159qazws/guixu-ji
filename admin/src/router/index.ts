// 后台路由。
//
// 用 **createWebHashHistory**：后台按静态站点丢在 `/admin/` 下，多数静态托管的
// 兜底规则是「未命中 → index.html（200）」，history 模式下刷新 `/admin/players`
// 会先命中兜底再被前端当成合法路径 —— 看似能用，实则服务端 404 被吞、且与
// 主站 SPA 兜底互相打架。hash 路由把路径放在 `#` 后，服务端永远只看到 `/admin/`。
import { createRouter, createWebHashHistory } from 'vue-router'
import { session } from '@/api/client'

const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    {
      path: '/login',
      name: 'login',
      component: () => import('@/views/LoginView.vue'),
      meta: { public: true, title: '登录' },
    },
    {
      path: '/passwd',
      name: 'passwd',
      component: () => import('@/views/PasswdView.vue'),
      meta: { public: true, title: '修改密码' },
    },
    {
      path: '/',
      component: () => import('@/components/AppLayout.vue'),
      children: [
        { path: '', redirect: '/overview' },
        { path: 'overview', name: 'overview', component: () => import('@/views/OverviewView.vue'), meta: { title: '数据总览' } },
        { path: 'players', name: 'players', component: () => import('@/views/PlayersView.vue'), meta: { title: '玩家管理' } },
        { path: 'ops', name: 'ops', component: () => import('@/views/OpsView.vue'), meta: { title: '运营投放' } },
        { path: 'leaderboard', name: 'leaderboard', component: () => import('@/views/LeaderboardView.vue'), meta: { title: '排行榜' } },
        { path: 'worldboss', name: 'worldboss', component: () => import('@/views/WorldBossView.vue'), meta: { title: '世界 BOSS' } },
        { path: 'social', name: 'social', component: () => import('@/views/SocialView.vue'), meta: { title: '社交巡查' } },
        { path: 'admins', name: 'admins', component: () => import('@/views/AdminsView.vue'), meta: { title: '管理员' } },
        { path: 'audit', name: 'audit', component: () => import('@/views/AuditView.vue'), meta: { title: '审计日志' } },
        { path: 'config', name: 'config', component: () => import('@/views/ConfigView.vue'), meta: { title: '数值配置' } },
      ],
    },
    { path: '/:pathMatch(.*)*', redirect: '/overview' },
  ],
})

/**
 * 门禁三则：
 *   ① 没 token → 去登录（带上原路径，登录后好回去）；
 *   ② 首登未改密 → 只放行改密页（服务端同样会拦，这里只是提前引导）；
 *   ③ 已登录还想进登录页 → 直接送进后台。
 */
router.beforeEach((to) => {
  const isPublic = to.meta.public === true
  if (!isPublic && !session.token) {
    return { path: '/login', query: to.fullPath === '/' ? {} : { redirect: to.fullPath } }
  }
  if (session.token && session.mustChangePassword && to.path !== '/passwd') {
    return { path: '/passwd' }
  }
  if (to.path === '/login' && session.token && !session.mustChangePassword) {
    return { path: '/overview' }
  }
  return true
})

export default router
