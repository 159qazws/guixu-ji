import { createApp } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { guixuPersist } from '@/utils/persistPlugin'
import { useGame } from '@/stores/game'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { useUi } from '@/stores/ui'
import { engine } from '@/core/engine'
import { gnValue } from '@/utils/gnum'
import { buildDeepLinkQuery, buildScreen, isBattleDemo, primaryTabs, resolveDeepLink } from './screenModel'
import { buildBattleModel, demoBattleModel } from './battleModel'
import { runCommand } from './commandModel'
import { buildOverlayModel } from './overlayModel'

/**
 * Godot 表现层的核心桥。
 *
 * 迁移方向已定:逻辑层(store + core + data)继续留在 TypeScript,只把表现层换成 Godot。
 * 于是 Godot 需要一个稳定的、跨语言的读写口 —— 就是这里。
 *
 * 三条纪律:
 *  1. **只做搬运,不做业务**。这里不允许出现第二套结算、加成、价格或存档格式,
 *     一切数值仍从既有的 store / core 出口读取。
 *  2. **跨语言只走 JSON 字符串**。JavaScriptBridge 的 Variant 互转有隐式差异
 *     (Dictionary 与 JS 对象的键序/数值精度),字符串是唯一不会骗人的形态。
 *  3. **不做自动轮询**。刷新节奏由 Godot 侧 Timer 决定,这里只提供 snapshot;
 *     否则两套时钟会互相踩。
 *
 * 与 Vue 版的关系:
 *  · 同一份持久化分片(`guixu.*`),同一份 injected persistPlugin —— 旧档零迁移;
 *  · Godot 页面**独占**一个 pinia 实例。一页里不要同时挂 Vue 应用,
 *    否则两个 pinia 会各自 hydrate 同一批分片、各自回写。
 */

/**
 * 线协议版本:Godot 侧启动时校验,不匹配就拒绝跑而不是静默读错字段。
 * v2(Phase 4):新增写通道 `command(name, argsJson)`。
 * v3(Phase 5):新增弹层只读视图 `overlayJson()`。
 */
export const BRIDGE_VERSION = 3

export interface BridgeSnapshot {
  v: number
  /** 是否已开局(未开局时引擎不推进,Godot 应停在开屏/建角界面) */
  started: boolean
  dead: boolean
  name: string
  realm: string
  major: number
  sub: number
  exp: number
  expReq: number
  expFull: boolean
  ageYears: number
  lifespan: number
  /** GNum 原样透传:灵石量级会冲过 double 整数,m/e 拆开给 Godot 自己格式化 */
  stone: { m: number; e: number }
  fame: { m: number; e: number }
  qi: number
  qiCap: number
  qiRatio: number
  herb: number
  ore: number
  wudao: number
  dust: number
  toasts: { id: number; text: string; tone: string }[]
  saveVersion: number
}

export interface CoreBridge {
  bootJson(): string
  snapshotJson(): string
  tick(nowMs?: number): void
  start(nowMs?: number): void
  stop(): void
  flushJson(): string
  toast(text: string, tone?: string): void
  dismiss(id: number): void
  /** Phase 2:按路径取「屏幕模型」(页签 + 只读列表) */
  screenJson(path?: string): string
  /** Phase 2:解析当前 URL 的 ?p= / ?tab= / ?book=,返回规范化路径 */
  deepLinkJson(): string
  /** Phase 2:切页时回写 URL(只改 query,不触发路由) */
  setDeepLink(path: string): void
  /** Phase 2:一级页签清单(供 Godot 画底部栏,顺序已冻结) */
  tabsJson(): string
  /** Phase 3:当前待播战报(只读);seed >= 0 时改为生成自检战报 */
  battleJson(seed?: number): string
  /**
   * Phase 4:写通道。只认白名单命令(见 commandModel),未知命令返回 `unknown_action`。
   * argsJson 必须是 JSON 对象字符串;解析失败返回 `bad_args`,绝不抛异常穿过桥。
   */
  command(name: string, argsJson?: string): string
  /** Phase 5:当前弹层只读视图(模态栈、暂停闸门、音频偏好、开屏是否已看) */
  overlayJson(): string
}

const TONES = new Set(['info', 'good', 'bad'])

function nowMs(): number {
  return Date.now()
}

/**
 * 解析 URL 里的深链。真正的归一逻辑在 `screenModel.resolveDeepLink`(纯函数,可单测),
 * 这里只负责从浏览器取 search/hash —— 非浏览器环境没有 location,直接落到默认路径。
 */
function readDeepLink(): string[] {
  const loc = typeof window === 'undefined' ? null : window.location
  if (!loc) return ['home']
  return resolveDeepLink(loc.search || '', loc.hash || '')
}

/** `?demo=battle`:进页即播一段自检战报(只用于验证滚动/伤害数字,不落盘) */
function readBattleDemo(): boolean {
  const loc = typeof window === 'undefined' ? null : window.location
  if (!loc) return false
  return isBattleDemo(loc.search || '', loc.hash || '')
}

/**
 * 建一座桥。每次调用都是**独立的一代 pinia**:
 *  Godot 页面正常只建一次;测试里每例新建一座,天然隔离。
 *
 * 注意:**建桥即 hydrate**。不要改成惰性 —— 惰性会让「先取 store、后建桥」
 * 这类顺序错误绑到上一代 pinia 上,表现为快照莫名空白,排查成本极高。
 */
export function createBridge(): CoreBridge {
  let booted = false

  function boot() {
    if (booted) return
    const app = createApp({})
    const pinia = createPinia()
    // 顺序与 utils/test-setup.ts 一致:先 use 安装,插件才真正进 _p;
    // 不挂载也不 createApp 之外的 DOM 操作,启动期不会碰 document。
    app.use(pinia)
    pinia.use(guixuPersist)
    setActivePinia(pinia)
    // 逐店实例化:persist 插件在**建店时**读档,不建店就不会 hydrate。
    // 先建 HUD 要的这几店,其余(修行/洞府/云)等首拍 tick 时按需建店。
    useGame()
    usePlayer()
    useResources()
    useUi()
    booted = true
  }

  function snapshot(): BridgeSnapshot {
    boot()
    const game = useGame()
    const player = usePlayer()
    const res = useResources()
    const ui = useUi()
    return {
      v: BRIDGE_VERSION,
      started: game.started,
      dead: player.dead,
      name: player.name,
      realm: player.realmName,
      major: player.major,
      sub: player.sub,
      exp: gnValue(player.exp),
      expReq: gnValue(player.expReq),
      expFull: player.expFull,
      ageYears: player.ageYears,
      lifespan: player.lifespanMax,
      stone: { m: res.spiritStone.m, e: res.spiritStone.e },
      fame: { m: res.fame.m, e: res.fame.e },
      qi: res.qi,
      qiCap: player.qiCapValue,
      qiRatio: res.qiRatio,
      herb: res.herb,
      ore: res.ore,
      wudao: res.wudao,
      dust: res.dust,
      toasts: ui.toasts.map((t) => ({ id: t.id, text: t.text, tone: t.tone })),
      saveVersion: game.saveVersion
    }
  }

  boot()

  return {
    bootJson() {
      return JSON.stringify({ ok: true, v: BRIDGE_VERSION })
    },
    snapshotJson() {
      return JSON.stringify(snapshot())
    },
    /** 由 Godot 的 _process / Timer 驱动:dt 仍由引擎按真实时间算,不另立时钟 */
    tick(at = nowMs()) {
      boot()
      engine.tick(at)
    },
    /** 引擎自带 1s 心跳(setInterval);Godot 侧只用 tick 时不必调它 */
    start(at = nowMs()) {
      boot()
      engine.start(at)
    },
    stop() {
      engine.stop()
    },
    flushJson() {
      boot()
      return JSON.stringify({ ok: engine.saveNow() })
    },
    toast(text: string, tone = 'info') {
      boot()
      useUi().toast(String(text), (TONES.has(tone) ? tone : 'info') as 'info' | 'good' | 'bad')
    },
    dismiss(id: number) {
      boot()
      useUi().dismiss(Number(id))
    },
    screenJson(path = '') {
      boot()
      const parts = String(path).split('/').filter((x) => x.length > 0)
      return JSON.stringify(buildScreen(parts, nowMs()))
    },
    deepLinkJson() {
      boot()
      return JSON.stringify({ path: readDeepLink(), demoBattle: readBattleDemo() })
    },
    setDeepLink(path: string) {
      boot()
      const loc = typeof window === 'undefined' ? null : window.location
      const hist = typeof window === 'undefined' ? null : window.history
      if (!loc || !hist) return
      const search = buildDeepLinkQuery(String(path).split('/'))
      const next = `${loc.pathname}${search ? `?${search}` : ''}${loc.hash}`
      // replace 而不是 push:切页签不该把浏览器历史塞满,行为与 Vue 的 resetScroll 一致
      hist.replaceState(null, '', next)
    },
    tabsJson() {
      boot()
      return JSON.stringify({ v: BRIDGE_VERSION, tabs: primaryTabs() })
    },
    battleJson(seed = -1) {
      boot()
      const n = Number(seed)
      // seed >= 0 只用于自检:同种子同输入逐条一致,不碰任何存档分片
      return JSON.stringify(n >= 0 ? demoBattleModel(Math.floor(n), nowMs()) : buildBattleModel())
    },
    command(name: string, argsJson = '{}') {
      boot()
      let args: Record<string, unknown> = {}
      try {
        const parsed: unknown = JSON.parse(String(argsJson || '{}'))
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          return JSON.stringify({ ok: false, command: String(name), reason: 'bad_args', result: null, toasts: [] })
        }
        args = parsed as Record<string, unknown>
      } catch {
        return JSON.stringify({ ok: false, command: String(name), reason: 'bad_args', result: null, toasts: [] })
      }
      return JSON.stringify(runCommand(String(name), args, nowMs()))
    },
    overlayJson() {
      boot()
      return JSON.stringify(buildOverlayModel())
    }
  }
}
