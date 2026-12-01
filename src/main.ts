import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import router from './router'
import { useUi } from './stores/ui'
import { discardPendingWrites, NS, subscribeSaveWriteFailure } from './utils/storage'
import { guixuPersist } from './utils/persistPlugin'
import { installDebugHandle } from './utils/debugEntry'
import { buildExportPayload } from './utils/save'
import { maybeAutoSnapshot } from './utils/saveSnapshots'
import { checkupSaveBundle } from './core/saveCheckup'
import './style.css'

// 启动顺序(承原作):pinia 装持久化插件 → 挂载。**引擎点火已移到 App.vue 的 onMounted**:
// P2 起,开云 + 已登录时必须先把服务端权威档对齐到本地,再让引擎跑首拍离线结算 ——
// 点火点因此只能有一处,且必须在权威对齐之后(main 里先点会抢在对齐前面)。

// 持久化插件:pinia-plugin-persistedstate 的等价精简实现,全项目唯一一份在
// utils/persistPlugin.ts(main 与 vitest 共用,杜绝两份漂移)。
// 全项目 14 个 store 的 persist 配置只用到 key / storage / pick / afterHydrate。

const app = createApp(App)
const pinia = createPinia()
pinia.use(guixuPersist)
app.use(pinia)
app.use(router)

// ---------- 致命错误自救层 ----------
//
// 背景:h5 包跑在 TapTap 内嵌 WebView 里,任何一处启动/渲染期异常都会让 Vue 整棵树
// 挂载失败 —— 表现是「纯黑且连开屏都不播」,玩家只能干瞪眼(线上已发生过一次:
// CombatPanel 在缺 Array.prototype.at 的老内核上崩,且战斗路由留在 hash,重进必黑)。
//
// 这层只做两件事:把真实报错说出来(便于玩家截图反馈)、给一个能自救的出口(清档重启)。
// 它不依赖 Vue / 样式表 / 任何库,自身也绝不抛错 —— 兜底层自己崩了就没意义了。
// 必须在 mount 之前挂上,才接得住启动期的异常。
let booted = false
let shieldShown = false

/** index.html 里那段独立看门狗留下的启动状态(见该文件的注释) */
type BootState = { ok: boolean; err: string; stage: string }

function bootState(): BootState | undefined {
  return (window as Window & { __GX_BOOT?: BootState }).__GX_BOOT
}

/**
 * 告诉 index.html 的启动看门狗「包已经跑起来了」。
 * 它只在整包**解析期**就失败(main.ts 一行都没执行)时才会出手 —— 那种情况下
 * 这里永远不会被调用,看门狗 12s 后把真实错误写到屏幕上,而不是让玩家干看黑屏。
 */
function markBootOk() {
  const w = bootState()
  if (w) { w.ok = true; w.stage = 'mounted' }
}

/** 记录启动进度:整包没跑完时,看门狗面板上的「停在」就指向最后一处已执行的代码 */
function markBootStage(stage: string) {
  const w = bootState()
  if (w && !w.ok) w.stage = stage
}

// 这行执行到,说明 bundle 已经**解析并开始执行** —— 与「停在 html」(整包没跑)一眼可分
markBootStage('main-module')

/** 清掉本机全部 guixu.* 分片(含待写队列,免得刚清完又被写回) */
function clearSave() {
  try { discardPendingWrites() } catch { /* ignore */ }
  try {
    for (const k of Object.keys(localStorage)) {
      if (k.startsWith(`${NS}.`)) localStorage.removeItem(k)
    }
  } catch { /* 隐私模式:清不动就算了,重启后照旧 */ }
}

/**
 * 弹出可自救的兜底面板。
 * atBoot=true(启动期就挂)→ 不给「继续」(页面本就是坏的),只留重载/清档。
 * atBoot=false(跑起来之后才出错)→ 多一个「继续」,免得一次可恢复的小错把玩家挡住。
 */
function showShield(err: unknown, atBoot: boolean) {
  if (shieldShown) return
  shieldShown = true
  // 自救层已经接住了这个错 —— 通知 index.html 的启动看门狗别再补一层面板
  markBootOk()
  try {
    const raw = err instanceof Error ? `${err.name}: ${err.message}` : String(err ?? '未知错误')
    const msg = raw.slice(0, 300).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c] ?? c)
    const btn = 'flex:1;padding:12px 16px;border-radius:10px;border:1px solid #6b5a3e;background:#1d1a15;color:#e8e2d6;font-size:14px;cursor:pointer'
    const wrap = document.createElement('div')
    wrap.setAttribute('data-crash-shield', '1')
    wrap.style.cssText = 'position:fixed;inset:0;z-index:2147483647;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:28px;background:#141210;color:#e8e2d6;font-family:system-ui,-apple-system,sans-serif;text-align:center'
    wrap.innerHTML =
      `<div style="font-size:17px">${atBoot ? '游戏启动失败' : '游戏出了点问题'}</div>` +
      `<div style="font-size:12px;line-height:1.6;opacity:.6;max-width:30em;word-break:break-all">${msg}</div>` +
      `<div style="display:flex;gap:10px;width:100%;max-width:30em;margin-top:6px">` +
        `<button data-act="reload" style="${btn}">重新加载</button>` +
        `<button data-act="reset" style="${btn}">修复存档并重启</button>` +
      `</div>` +
      (atBoot ? '' : `<button data-act="close" style="${btn};flex:none;width:auto;padding:10px 18px;border-color:#3a342a">继续</button>`) +
      `<div style="font-size:11px;line-height:1.6;opacity:.35;max-width:30em">修复存档会清空本机进度;若是反复出现,请先截图反馈以便定位</div>`
    wrap.addEventListener('click', (ev) => {
      const act = (ev.target as HTMLElement | null)?.dataset?.act
      if (act === 'reload') location.reload()
      else if (act === 'reset') { clearSave(); location.reload() }
      else if (act === 'close') wrap.remove()
    })
    document.body.appendChild(wrap)
  } catch { /* 兜底层自身绝不抛 */ }
}

// 全局异常:构建配置刻意保留 console.error,便于线上抓错;同时抬出自救面板。
app.config.errorHandler = (err) => {
  console.error('[app]', err)
  showShield(err, !booted)
}
// 脚本解析/执行期的同步异常(import 期抛错、未捕获的 throw)走这里 ——
// 这类错误会让整包 JS 不执行,只有它才接得住「纯黑」。
window.addEventListener('error', (e: ErrorEvent) => showShield(e.error ?? e.message, !booted))
// 未处理的 Promise 拒绝:启动期算致命;跑起来之后网络抖动等噪声不惊动玩家,只记日志。
window.addEventListener('unhandledrejection', (e: PromiseRejectionEvent) => {
  if (booted) { console.error('[app] unhandledrejection', e.reason); return }
  showShield(e.reason, true)
})

markBootStage('pre-mount')
try {
  app.mount('#app')
} catch (err) {
  // Vue 内部多数渲染异常会先被 errorHandler 接走;这里是万一漏网的同步抛错
  console.error('[app] mount', err)
  showShield(err, true)
}
booted = true
markBootOk()

// F-31 启动快照:只留「体检通过」的档,坏档不会把上一份好快照轮换掉。
// 同一天/同版本重复启动不重复写;版本变化时无条件留一份「版本更新前」。
try {
  const bootBundle = buildExportPayload()
  if (checkupSaveBundle(bootBundle).ok) maybeAutoSnapshot(bootBundle)
} catch { /* 快照失败绝不挡启动 */ }

// 仅开发用的调试入口(ROADMAP §5.3):dev 构建**且** URL 带 ?debug=1 才会真正挂上
// window.__guixu_debug。放 mount 之后 —— 它读的是已经初始化完的 store。
//
// 为什么外面还要再包一层 DEV 判断:
//   installDebugHandle 内部虽也有同样的闸,但那是一次**无条件函数调用** ——
//   打包器没法证明它可以删,于是模块里的 DEBUG_GLOBAL 字符串、快照函数、
//   空壳分支全都会被保留进生产包(实测 dist 产物里确实还在)。
//   包一层之后,生产构建里这段在编译期即为假,整块连同 import 一起被 tree-shake 掉。
if (import.meta.env.DEV) installDebugHandle()

// 存档写入失败(配额满/隐私模式)要冒出来一次,而不是静默丢进度;去抖防刷屏
let warnedSaveFail = false
subscribeSaveWriteFailure(() => {
  if (warnedSaveFail) return
  warnedSaveFail = true
  useUi().toast('存档写入失败:存储空间不足或处于隐私模式,进度可能无法保留', 'bad')
})
