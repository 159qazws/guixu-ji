import { createRouter, createWebHashHistory } from 'vue-router'
import { useGame } from '@/stores/game'
import { useCloud } from '@/stores/cloud'
import { gateRedirect } from './gate'

// hash 路由:与原作同一选择 —— 静态托管/单文件场景下不需要服务器重写。
// 7 个一级 tab(home/companion/adventure/sect/market/dongfu/inventory)+ 流程页(welcome/create)
// + 独立战斗页(adventure-battle)。
//
// 二级内容一律收进各一级 tab 的 TabHub(?tab= 深链),不再各占一条路由:
// 旧的 cultivation/character/path/souls/astrology/celestial 六条二级路由改为**重定向**
// 到对应一级 tab 的 ?tab=,既让旧书签仍可达,又保证它们渲染在 TabHub 布局内
// (而不是像原先那样「深链进入无底部布局」)。settings 不占 tab,由顶栏齿轮进入。
const routes = [
  // 登录闸门:未登录时任何路由都会被守卫改写到这里(见下方 beforeEach)
  { path: '/login', name: 'login', component: () => import('@/views/LoginView.vue') },
  { path: '/', name: 'welcome', component: () => import('@/views/WelcomeView.vue') },
  { path: '/create', name: 'create', component: () => import('@/views/CreateView.vue') },
  // —— 7 个一级 tab ——
  { path: '/home', name: 'home', component: () => import('@/views/HomeView.vue') },
  { path: '/companion', name: 'companion', component: () => import('@/views/CompanionView.vue') },
  { path: '/adventure', name: 'adventure', component: () => import('@/views/BattleView.vue') },
  { path: '/sect', name: 'sect', component: () => import('@/views/SectView.vue') },
  { path: '/market', name: 'market', component: () => import('@/views/MarketView.vue') },
  { path: '/dongfu', name: 'dongfu', component: () => import('@/views/DongfuView.vue') },
  { path: '/inventory', name: 'inventory', component: () => import('@/views/InventoryView.vue') },
  // —— 诸域·走格子探索页(主线玩法,从战斗页进入;不占 tab,底部高亮到「战斗」) ——
  { path: '/adventure/grid', name: 'adventure-grid', component: () => import('@/views/GridExploreView.vue') },
  // —— 独立战斗回放页(BOSS 二级页 / 门派禁地打完跳此页播;同样不占 tab,高亮到「战斗」) ——
  { path: '/combat', name: 'combat', component: () => import('@/views/CombatView.vue') },
  // —— 旧二级深链:重定向到一级 tab 的 ?tab=,保证深链进入渲染在 TabHub 布局内 ——
  { path: '/cultivation', redirect: { name: 'home', query: { tab: 'cultivate' } } },
  { path: '/character', redirect: { name: 'home', query: { tab: 'character' } } },
  { path: '/path', redirect: { name: 'sect' } },
  { path: '/souls', redirect: { name: 'companion', query: { tab: 'souls' } } },
  { path: '/astrology', redirect: { name: 'companion', query: { tab: 'astro' } } },
  { path: '/celestial', redirect: { name: 'adventure', query: { tab: 'celestial' } } },
  { path: '/settings', name: 'settings', component: () => import('@/views/SettingsView.vue') }
]

const router = createRouter({ history: createWebHashHistory(), routes })

// 全局守卫:登录不再是游玩前提(玩家可单机进入),只守「未建号」一条。
// 云能力由 cloud.requireOnline 自行闸门,只在用到(上传云端等)时才要求联网,
// 断线不再封锁路由 —— 玩家随时可在局内切换页面。
router.beforeEach((to) => {
  const game = useGame()
  const cloud = useCloud()
  const target = gateRedirect(String(to.name ?? ''), { loggedIn: cloud.loggedIn, started: game.started })
  if (target) return { name: target }
  return true
})

export default router
