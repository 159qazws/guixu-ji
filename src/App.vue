<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useGame } from '@/stores/game'
import { useUi } from '@/stores/ui'
import { useAdventure } from '@/stores/adventure'
import { useDaily } from '@/stores/daily'
import { useSeason } from '@/stores/season'
import { useSettings } from '@/stores/settings'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { useCloud } from '@/stores/cloud'
import { useMail } from '@/stores/mail'
import { useSocial } from '@/stores/social'
import { SUB_PER_MAJOR } from '@/data/constants'
import { fmt } from '@/utils/format'
import { gnValue } from '@/utils/gnum'
import { useSmoothNumber, useSmoothRatio } from '@/composables/useSmoothNumber'
import { engine } from '@/core/engine'
import { isSinglePlayer } from '@/core/netPolicy'
import { showInterstitial, warmUpRewardedAd } from '@/core/ads'
import { NS } from '@/utils/storage'
import OfflineReturn from '@/components/OfflineReturn.vue'
import BreakthroughDialog from '@/components/BreakthroughDialog.vue'
import DeathDialog from '@/components/DeathDialog.vue'
import EventModal from '@/components/EventModal.vue'
import StoryModal from '@/components/StoryModal.vue'
import ExploreSettle from '@/components/ExploreSettle.vue'
import Toasts from '@/components/Toasts.vue'
import HintBar from '@/components/HintBar.vue'
import SplashScreen from '@/components/SplashScreen.vue'
import AdBanner from '@/components/AdBanner.vue'
import GuideDialog from '@/components/GuideDialog.vue'
import MailDialog from '@/components/MailDialog.vue'
import SocialDialog from '@/components/SocialDialog.vue'
import OfflineGate from '@/components/OfflineGate.vue'
import CloudAdoptDialog from '@/components/CloudAdoptDialog.vue'
import { pauseGate } from '@/core/pauseMenu'
import { animGovernor, applyAnimTier, detectAnimTier } from '@/core/anim'
import PauseMenu from '@/components/PauseMenu.vue'
import GlyphIcon from '@/components/GlyphIcon.vue'
import type { GlyphName } from '@/data/glyphs'
import { playSfx } from '@/core/sfx'
import { useTabDots } from '@/composables/useTabDots'
import type { TabDotKey } from '@/core/tabDots'

const game = useGame()
const ui = useUi()
const adv = useAdventure()
const daily = useDaily()
const season = useSeason()
const route = useRoute()
const router = useRouter()
const settings = useSettings()
const player = usePlayer()
const res = useResources()
const cloud = useCloud()
const mail = useMail()
const social = useSocial()

/**
 * 底部页签红点:口径集中在 core/tabDots —— 只标「此刻有可领/可处置的实质事项」。
 * 原先只给主页挂点、且把「试炼未交卷」也算进去,于是只要不答卷就天天亮着;
 * 现在领完/打完/收完即灭,并按归属散到 战斗 / 坊市 / 门派 / 洞府 等页签上。
 * 未入局时 composable 已内部熄灭,这里不必再判 game.started。
 */
const tabDots = useTabDots()
const hasDot = (key: string) => !!tabDots.tabs.value[key as TabDotKey]

// ---------- 顶部常驻信息条(§1.3) ----------
//
// 数值全部接真实字段,不造假:等级＝大境界×每阶层数+层+1;境界＝realmName;
// 修为/灵石走 useSmoothNumber(这两个是持续增长的,滚动起来才不硬跳);
// 金币/钻石/侠义/名声是事务性变化,直读即可。VIP 项目尚无会员系统 → 只留「未启」占位。
const level = computed(() => player.major * SUB_PER_MAJOR + player.sub + 1)
const expSmooth = useSmoothNumber(computed(() => gnValue(player.exp)), { jumpAbove: 1e14 })
const stoneSmooth = useSmoothNumber(computed(() => gnValue(res.spiritStone)), { jumpAbove: 1e14 })
const realmPct = useSmoothRatio(computed(() => {
  const req = gnValue(player.expReq)
  return req > 0 ? Math.min(1, gnValue(player.exp) / req) : 0
}))

// 图标一律走 data/glyphs 的水墨矢量集,不再用 ☗ ❁ ⚔ 这类 unicode 字符:
// 那套字符看平台字体脸色(安卓缺字即豆腐块),且在 20px 下笔画糊成一团。
const coins = computed(() => [
  { key: 'jinbi', label: '金币', icon: 'coin' as GlyphName, tone: 'gold', text: fmt(gnValue(res.currencyOf('jinbi'))) },
  { key: 'zuanshi', label: '钻石', icon: 'gem' as GlyphName, tone: 'gem', text: fmt(gnValue(res.currencyOf('zuanshi'))) },
  { key: 'lingshi', label: '灵石', icon: 'stone' as GlyphName, tone: 'stone', text: fmt(stoneSmooth.shown.value) },
  { key: 'xiayi', label: '侠义', icon: 'xia' as GlyphName, tone: 'xia', text: fmt(gnValue(res.currencyOf('xiayi'))) },
  { key: 'mingsheng', label: '名声', icon: 'fame' as GlyphName, tone: 'fame', text: fmt(gnValue(res.fame)) }
])

// ---------- 底部 7 个一级 tab(§1.2) ----------
//
// activeNames 只需列真实存在的一级路由名:旧的二级深链(cultivation/character/path/souls/
// astrology/celestial)已在 router 里 redirect 到对应一级 tab 的 ?tab=,落地后 route.name
// 就是一级名,高亮自然命中。adventure-battle / combat 都是独立战斗页,仍高亮到「战斗」。
interface BottomTab { key: string; name: string; label: string; icon: GlyphName; activeNames: string[] }
const tabs: BottomTab[] = [
  { key: 'home', name: 'home', label: '主页', icon: 'home', activeNames: ['home'] },
  { key: 'companion', name: 'companion', label: '伙伴', icon: 'companion', activeNames: ['companion'] },
  { key: 'battle', name: 'adventure', label: '战斗', icon: 'battle', activeNames: ['adventure', 'adventure-grid', 'combat'] },
  { key: 'sect', name: 'sect', label: '门派', icon: 'sect', activeNames: ['sect'] },
  { key: 'market', name: 'market', label: '坊市', icon: 'market', activeNames: ['market'] },
  { key: 'dongfu', name: 'dongfu', label: '洞府', icon: 'dongfu', activeNames: ['dongfu'] },
  { key: 'bag', name: 'inventory', label: '行囊', icon: 'bag', activeNames: ['inventory'] }
]

// 局内外壳(顶栏 / 底栏 / 玩法弹窗)只在「已建号 + 不在局外页」时渲染。
// login 也属局外页:未登录时守卫会把人送过来,此时绝不能露出局内框架。
const showShell = computed(() => game.started && route.name !== 'login' && route.name !== 'welcome' && route.name !== 'create')
const isTabActive = (t: BottomTab) => t.activeNames.includes(route.name as string)
const currentLabel = computed(() => {
  const t = tabs.find((x) => x.activeNames.includes(route.name as string))
  if (t) return t.label
  if (route.name === 'settings') return '设置'
  return '归墟纪'
})
const pendingEvent = computed(() => adv.pendingEventId)

// ---------- 暂停菜单(界面层挂起,不碰 engine) ----------
//
// 开之前必须过闸:身死 / 破境 / 离线归来 / 剧情 / 转世 / 图例这些本来就是模态,
// 再叠一层暂停菜单会变成两块遮罩互相压。被闸住时给一句能读的原因,不做「点了没反应」。
const pauseOpen = ref(false)
const pauseState = computed(() => pauseGate({
  offline: !!ui.offlineSummary,
  breakthrough: !!(ui.breakthrough || player.tribRun),
  story: ui.storyQueue.length > 0,
  death: ui.deathDialog,
  reincarnation: !!ui.reincarnation,
  guide: ui.guideOpen
}))
function openPause() {
  if (!pauseState.value.ok) { ui.toast(pauseState.value.hint, 'bad'); return }
  playSfx('click')
  pauseOpen.value = true
}
/** 三处去向都是「先收起再动作」:菜单先关,免得目标页打开时还压着一层 */
function pauseTo(where: 'guide' | 'settings' | 'home') {
  pauseOpen.value = false
  if (where === 'guide') ui.openGuide()
  else if (where === 'settings') goSettings()
  else void router.push({ name: 'home' })
}

// ---------- 邮件(运营发奖) ----------
//
// 入口挂在顶栏信封上:邮件是全局事务,不占底部 7 个一级 tab。
// 在线模式下进到局内就拉一次,让红点在玩家点开前亮起来;
// 单机模式启动即零联网:邮件只显示本机信,玩家点开弹窗时才动(且 store 内也会早退)。
// 好友簿同此:单机模式不预拉,玩家点开「仙友」那一刻才联网。
const mailOpen = ref(false)
function openMail() {
  playSfx('click')
  mailOpen.value = true
}
watch(showShell, (on) => {
  if (!on || isSinglePlayer()) return
  void mail.refresh()
  if (cloud.requireOnline) void social.refreshFriends()
}, { immediate: true })

// ---------- 随一级 tab 切换的 AI 水墨底图 ----------
//
// 键值直接映射 style.css 里的 .app-shell[data-bg='...'] 规则。素材共 5 张,这里用到 4 个键:
// home(主页;伙伴/门派/行囊等复用,保持整体统一)、battle、market、dongfu;
// 第 5 张 bg_tribulation 只用在突破/渡劫弹窗里(BreakthroughDialog 内单引)。
// default 落到 home:伙伴/门派/行囊以及修炼/人物等二级页都归到这张最淡的底上。
const bgKey = computed(() => {
  switch (route.name) {
    case 'adventure':
    case 'adventure-grid':
    case 'combat':
      return 'battle'
    case 'market':
      return 'market'
    case 'dongfu':
      return 'dongfu'
    default:
      return 'home'
  }
})

function goSettings() { router.push({ name: 'settings' }) }

/** 切页签是手势:顺手一记木鱼(音效关着时这里一行都不会执行) */
function onTab() { playSfx('click') }

// 开屏只播一次:本次会话已看过就不再放(刷新页面才会再见)。
// 键名走存档同一命名空间(utils/storage 的 NS),不再硬编码第二份 'guixu'。
//
// sessionStorage 在部分手机容器里是**直接抛** SecurityError 的(不可信来源 / 隐私模式 /
// 沙箱内嵌),而这段跑在 setup 里 —— 一抛整个组件就挂载失败,表现同样是「纯黑且连开屏
// 都不播」。开屏标记只是体验优化:取不到就当没看过,绝不能让它挡住启动。
const SPLASH_KEY = `${NS}.splashSeen`
function splashSeen(): boolean {
  try { return sessionStorage.getItem(SPLASH_KEY) === '1' } catch { return false }
}
function markSplashSeen(): void {
  try { sessionStorage.setItem(SPLASH_KEY, '1') } catch { /* 存不下就算了,顶多下次再放一遍 */ }
}
const showSplash = ref(!splashSeen())

// ---------- 开屏广告 ----------
// 视觉开屏(动画)走完即弹一次插屏;本次不放开屏(同会话内已看过)则启动那一拍直接弹。
// 环境不支持 / 广告位未配 / 距上次不足 2 分钟 → showInterstitial 自己拦下并静默返回 false,
// 既不阻塞启动、也不改落点。与「历练结算」共用同一条插屏出口,不另造第二套。
function showLaunchAd() {
  showInterstitial()
}
function onSplashDone() {
  markSplashSeen()
  showSplash.value = false
  showLaunchAd()
}

// fx-reduced 同时镜像到 <html>:开屏/传送门都 Teleport 到 body,.app-shell 上的类
// 当不了它们的祖先;html 上有同类后,它们各自的 .fx-reduced 降级规则才接得到。
function syncReducedFx(on: boolean) {
  document.documentElement.classList.toggle('fx-reduced', on)
}
syncReducedFx(settings.reduceFx)
watch(() => settings.reduceFx, syncReducedFx)

// 动效档位落到 <html>:CSS 用 .anim-lite / .anim-off 统一降级(见 style.css 动效治理层)。
// 系统「减少动效」偏好可能在运行中改变,跟着重判 —— 否则得重启才生效。
function syncAnimTier() {
  applyAnimTier(settings.reduceFx ? 'off' : detectAnimTier())
}
syncAnimTier()
watch(() => settings.reduceFx, syncAnimTier)
const motionQuery = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null
const onMotionChange = () => syncAnimTier()
motionQuery?.addEventListener?.('change', onMotionChange)

// 切后台:动画全站停转 + 清空治理器占位。
// 页面隐藏时浏览器只是不再出画面,合成层仍在推进 —— 在 WebView 里就是纯耗电;
// 回来时拿过期占位当「还在播」也会把下一记反馈吞掉。
function syncAppHidden() {
  const el = document.documentElement
  if (document.hidden) {
    animGovernor.reset()
    el.dataset.appHidden = '1'
  } else {
    delete el.dataset.appHidden
  }
}
document.addEventListener('visibilitychange', syncAppHidden)
syncAppHidden()

// ---------- 联网:心跳 + 自动上云(仅在线模式) ----------
//
// 单机模式(默认)requireOnline 恒 false:这里只会走 stop 分支 —— 没有心跳、没有后台
// 推档,联网只发生在玩家主动「上传云存档」或打开「仙友」的那一下。
// 在线模式维持旧行为:登录/开云即起,登出/关云即停;不再断线封锁界面。

// 心跳:requireOnline 翻转时起停(仅在线模式会翻到 true)。
// immediate 让「带着已存会话冷启动」这一档也立刻开始探测(单机模式恒 false,不会触发)。
// 存档自动上云与心跳同生共死:开云+已登录即起,关云/登出即停(单机零请求)。
watch(() => cloud.requireOnline, (on) => {
  if (on) {
    cloud.startHeartbeat()
    cloud.startAutoPush()
  } else {
    cloud.stopHeartbeat()
    cloud.stopAutoPush()
  }
}, { immediate: true })

onMounted(async () => {
  // 战令任务的日 / 周账:必须先于 daily.ensure 开账 —— 基线要在「每日归位」记账那一刻之前立好,
  // 否则本次登录会被基线一并吞掉。进度从这一刻起算;跨日 / 跨周重拨。
  season.ensureTasks()
  daily.ensure()
  // 容器内一键登录已交给登录页(LoginView)做 —— 未登录时玩家可直接单机进入,
  // 登录后由 LoginView 开启云功能并取 code;此处不再重复发起。
  // 后台可调数值(倍率/次数):只在线模式下拉一次运行时配置。
  // 单机模式启动这一拍**零网络请求**,数值一律按 data/constants 默认值跑。
  if (!isSinglePlayer()) void cloud.loadRemoteConfig()
  // 广告预热:容器里先把激励视频建好并 load 起来,别等玩家点了才现下素材
  warmUpRewardedAd()
  // 开屏广告:本次不放开屏时在启动这一拍就弹;放开屏时改由 onSplashDone 触发
  if (!showSplash.value) showLaunchAd()
  // 权威对齐(仅在线模式):开云 + 已登录时,先把服务端档拉到本地再点火。
  // 单机模式绝不采纳云端档 —— 本机那份才是唯一权威,启动不碰网络。
  if (!isSinglePlayer() && cloud.requireOnline) {
    const before = game.started
    await cloud.adoptAuthority()
    if (game.started !== before) void router.replace({ name: game.started ? 'home' : 'welcome' })
  }
  // 引擎始终可开:单机模式按本地口径推进;在线模式断线也不停表,重连后再对账。
  if (game.started && !engine.running) engine.start()
})
onUnmounted(() => {
  engine.stop()
  cloud.stopHeartbeat()
  cloud.stopAutoPush()
  document.documentElement.classList.remove('fx-reduced')
  document.removeEventListener('visibilitychange', syncAppHidden)
  motionQuery?.removeEventListener?.('change', onMotionChange)
  delete document.documentElement.dataset.appHidden
})

// 氛围层只在「局内 + 开屏已过 + 未降级」时渲染:
// welcome/create 页与 6.4s 开屏期间它整层被盖住,原来 16 个元素仍在后台跑无限动画;
// reduceFx 下干脆不挂载(CSS animation:none 也会留下带 will-change 的合成层)。
const ambienceOn = computed(() => showShell.value && !showSplash.value && !settings.reduceFx)

// 全局氛围层:14 粒浮尘的排布。用固定「伪随机」(sin 散列)而不是 Math.random,
// 让每次进来构图一致 —— 截图对比、回归排查都省心。
const motes = Array.from({ length: 14 }, (_, i) => {
  const rnd = (n: number) => {
    const x = Math.sin(i * 127.1 + n * 311.7) * 43758.5453
    return x - Math.floor(x)
  }
  return {
    left: (rnd(1) * 96).toFixed(1) + '%',
    top: (52 + rnd(2) * 48).toFixed(1) + '%',
    size: 3 + Math.round(rnd(3) * 4),
    dur: (14 + rnd(4) * 14).toFixed(1) + 's',
    delay: (-rnd(5) * 20).toFixed(1) + 's',
    dx: Math.round(rnd(6) * 44 - 22) + 'px',
    o: (0.16 + rnd(7) * 0.3).toFixed(2)
  }
})
</script>

<template>
  <!-- fx-reduced:游戏内「减少动效」开关。挂在最外层,让 style.css 一条规则关掉全部新增动画。
       与系统的 prefers-reduced-motion 并存 —— 那个管全局,这个管游戏内。 -->
  <div class="app-shell font-kai text-ink" :class="settings.reduceFx && 'fx-reduced'" :data-bg="bgKey">
    <!-- AI 水墨底图:压在外壳底色之上、内容(z-index:1)之下,随一级 tab 换图。
         :key=bgKey 让换 tab 时整层重建,从而重放 0.45s 的淡入;蒙版在其 ::after 上。 -->
    <div class="app-bg" :key="bgKey" aria-hidden="true" />

    <!-- 全局水墨氛围:两团慢漂的淡墨雾 + 几粒上浮的微尘。
         纯装饰层,不接事件、不占层级(内容已抬到 z-1);fx-reduced 时整体静止。
         v-if:局外页/开屏期间整层不可见就不挂载,避免 16 个无限动画在遮盖层下空跑;
         reduceFx 下同样不渲染(见 ambienceOn 注释)。 -->
    <div v-if="ambienceOn" class="ink-ambience" aria-hidden="true">
      <div class="ink-mist" style="left: -22%; top: 3%" />
      <div class="ink-mist mist-b" style="left: -8%; top: 57%" />
      <i
        v-for="(m, i) in motes" :key="i"
        :style="{ left: m.left, top: m.top, width: m.size + 'px', height: m.size + 'px', '--dur': m.dur, '--delay': m.delay, '--dx': m.dx, '--o': m.o }"
      />
    </div>

    <!-- 顶部常驻信息条(§1.3):等级 · 境界(带进度条) · 修为 · 金币 · 钻石 · 灵石 · 侠义 · 名声 · VIP。
         水墨卷轴/墨条质感,修为与灵石走既有平滑信号,持续增长时不硬跳。 -->
    <header v-if="showShell" class="top-bar">
      <div class="tb-top">
        <span class="tb-brand">归墟纪</span>
        <span class="tb-page">{{ currentLabel }}</span>
        <span class="tb-realm">{{ player.realmName }}</span>
        <span class="tb-lv">Lv.{{ level }}</span>
        <button class="tb-mail" type="button" aria-label="邮件" @click="openMail">
          ✉
          <i v-if="mail.unread > 0" class="ink-dot tb-mail-dot" aria-hidden="true" />
        </button>
        <button class="tb-gear" type="button" aria-label="设置" @click="goSettings">⚙</button>
        <!-- 暂停菜单:界面层挂起(引擎照走),开之前先过闸(见 core/pauseMenu) -->
        <button
          class="tb-gear tb-pause" type="button" aria-label="暂停菜单"
          :title="pauseState.ok ? '暂停菜单' : pauseState.hint" @click="openPause"
        >❚❚</button>
      </div>
      <div
        class="tb-bar" role="progressbar" aria-label="境界进度"
        :aria-valuenow="Math.round(realmPct.shown.value * 100)" aria-valuemin="0" aria-valuemax="100"
      >
        <div class="bar-fill bar-sheen" :style="{ width: realmPct.shown.value * 100 + '%' }" />
      </div>
      <div class="tb-coins">
        <span class="tb-coin tb-coin-exp" :aria-label="`修为 ${fmt(expSmooth.shown.value)}`">
          <GlyphIcon class="tb-glyph" name="exp" :size="11" /><span class="tb-coin-label">修为</span><b class="tnum">{{ fmt(expSmooth.shown.value) }}</b>
        </span>
        <span v-for="c in coins" :key="c.key" class="tb-coin" :class="'tb-coin-' + c.tone" :aria-label="`${c.label} ${c.text}`">
          <GlyphIcon class="tb-glyph" :name="c.icon" :size="11" /><span class="tb-coin-label">{{ c.label }}</span><b class="tnum">{{ c.text }}</b>
        </span>
        <!-- 会员(§14)尚未落地:只留占位标识,不编造等级数据 -->
        <span class="tb-vip" title="会员体系尚未开启">VIP 未启</span>
      </div>
    </header>

    <!-- 内容区:唯一可竖向滚动的面板 -->
    <main class="scroll-pane" :class="showShell ? 'scroll-pane--shell' : ''">
      <RouterView v-slot="{ Component }">
        <Transition name="fade" mode="out-in">
          <component :is="Component" />
        </Transition>
      </RouterView>
    </main>

    <!-- 底部 Banner:平台原生浮层,钉在标签栏上方。它不产出可见 DOM,
         放 nav 之前只为语义顺位;真正的位置由 AdBanner 量出标签栏高度后交给平台。 -->
    <AdBanner v-if="showShell" />

    <!-- 底部标签栏(竖屏手游惯例):7 个一级 tab,一行排开 -->
    <nav v-if="showShell" class="bottom-nav">
      <RouterLink
        v-for="t in tabs" :key="t.key" :to="{ name: t.name }"
        class="tab-btn" :aria-current="isTabActive(t)" @click="onTab"
      >
        <GlyphIcon class="tab-ico" :name="t.icon" :size="20" />
        <span>{{ t.label }}</span>
        <i v-if="hasDot(t.key)" class="ink-dot tab-badge" aria-hidden="true" />
      </RouterLink>
    </nav>

    <!--
      开屏:时长交给组件自己的默认值(9.2s),这里**不要**再传 :duration。
      原先传了 :duration="2000",把整段五幕压在 2 秒里 —— 飞剑要 3.6s 才起飞,
      于是玩家从头到尾根本看不到那一幕(「动画没显示完全」的根因就在这里)。
      要调快慢请改组件里的 duration / BEAT,保持单一来源。
    -->
    <SplashScreen v-if="showSplash" @done="onSplashDone" />
    <Toasts />
    <!-- 断线封锁层:强制在线的执行者。刻意不放在 showShell 里 ——
         断线时无论停在哪一页(含 welcome/create)都必须被盖住。内部 Teleport 到 body。 -->
    <OfflineGate />
    <!-- 云端存档待确认:服务端胜要覆盖本机前先问玩家,防「莫名其妙回档」。
         与断线层同处 showShell 之外 —— 停在哪一页(含 welcome/create)都得能拍板。 -->
    <CloudAdoptDialog />
    <!-- 情境轻提示:只在局内出现,且永远压在弹窗之下(z-30 < 弹窗 z-40) -->
    <HintBar v-if="showShell" />
    <!-- 玩法类弹窗只在「已在局中」时渲染;welcome/create 等局外页面绝不能被残留的际遇/结算弹窗盖住 -->
    <template v-if="showShell">
      <OfflineReturn v-if="ui.offlineSummary" />
      <BreakthroughDialog v-if="ui.breakthrough || player.tribRun" />
      <DeathDialog v-if="ui.deathDialog" />
      <EventModal v-if="pendingEvent" :event-id="pendingEvent" />
      <!-- 主线剧情:序章/关卡简报/章节收束逐段播放;队列由 core/mainline 单点入队 -->
      <StoryModal v-if="ui.storyQueue.length" :story-id="ui.storyQueue[0]" />
      <ExploreSettle />
      <!-- 指引:全站唯一一份,各页的图例入口(GuideLink)都开它,故挂在外壳而非某一页 -->
      <GuideDialog :open="ui.guideOpen" :focus="ui.guideFocus" @close="ui.closeGuide()" />
      <!-- 暂停菜单:界面挂起,不冻引擎;三处去向都先收起再动作 -->
      <PauseMenu
        :open="pauseOpen" @close="pauseOpen = false"
        @guide="pauseTo('guide')" @settings="pauseTo('settings')" @home="pauseTo('home')"
      />
      <!-- 邮件:运营发奖的投递箱,顶栏信封进入;奖励手动领取 -->
      <MailDialog :open="mailOpen" @close="mailOpen = false" />
      <!-- 仙友:世界频道/好友/私聊/赠礼,主页仙友条进入;数据服务端权威 -->
      <SocialDialog :open="social.open" @close="social.closeDialog()" />
    </template>

    <!-- 横屏提示:手机横放时盖屏引导转回竖屏 -->
    <div class="rotate-hint">
      <span class="text-4xl">⟲</span>
      <p class="text-sm text-bronze-bright">归墟纪以竖屏修行</p>
      <p class="text-xs text-ink/50">请旋转设备至竖屏</p>
    </div>
  </div>
</template>

<style scoped>
/* 页签红点:只给定位与描边,视觉走全局 .ink-dot(tab-btn 已 relative)。
   口径见 core/tabDots —— 有可领/可处置事项才挂,处理完即灭。 */
.tab-badge {
  position: absolute;
  top: 3px;
  left: calc(50% + 9px);
  box-shadow: 0 0 0 2px rgb(216 122 122 / 0.18);
}
</style>
