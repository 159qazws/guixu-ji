import { useGame } from '@/stores/game'
import { useCultivation } from '@/stores/cultivation'
import { useSettings } from '@/stores/settings'
import { useUi } from '@/stores/ui'
import { useCloud } from '@/stores/cloud'
import { TICK_MS, OFFLINE_MIN_SECONDS } from '@/data/constants'
import { flushSaveWrites } from '@/utils/storage'
import { advanceProduction, resetTickBaseline } from './tick'
import { settleOffline, sanitizeOfflineInputs } from './offline'
import type { OfflineSummary } from '@/types'

// 心跳引擎:1s 间隔、dt 驱动。start() 先离线结算再挂表(与原作同一顺序)。
// visibilitychange 隐藏时立即落盘 —— 关页丢进度是放置游戏最恶劣的 bug。
//
// P4 之后本引擎的角色:在线时它是**本地预测器** —— 按同一套 advanceProduction
// 平滑推进数字,定期由服务端对账覆盖(见 cloud.reconcile);单机时它就是权威。

/** 退出推云的节流窗口(ms):hidden 与 pagehide 常前后脚触发,别把同一份档推两遍 */
const CLOUD_PUSH_EXIT_MIN_MS = 5000

class GameEngine {
  private timer: ReturnType<typeof setInterval> | null = null
  private lastTickAt = 0
  private lastCloudPushAt = 0
  private saveAccum = 0
  running = false

  start(now = Date.now()) {
    const game = useGame()
    if (!game.started) return
    sanitizeOfflineInputs()
    useCultivation().sanitize()
    useGame().sanitize() // 成就/本世账本/图鉴收录:坏档自愈(旧档缺字段一并补齐)
    resetTickBaseline()
    // 离线结算:单机模式(默认)恒走本地,零网络请求;在线模式才交服务端权威裁定。
    // 判据统一用 requireOnline(单机下恒 false),不再自己拼 enabled && session。
    const cloud = useCloud()
    if (cloud.requireOnline) {
      void cloud.settleOffline(now).then((r) => this.reportOffline(r.summary, r.message))
    } else {
      this.reportOffline(settleOffline(now), '')
    }
    this.lastTickAt = now
    if (this.timer) clearInterval(this.timer)
    this.timer = setInterval(() => this.tickSafe(), TICK_MS)
    this.running = true
    document.addEventListener('visibilitychange', this.onVisibility)
    window.addEventListener('pagehide', this.onExit)
  }

  /** 离线结算的统一展示出口(本地与云权威共用)。message 非空=云端降级提示。 */
  private reportOffline(summary: OfflineSummary | null, message: string) {
    if (message) useUi().toast(message, 'bad')
    if (summary) {
      useUi().offlineSummary = summary
      if (summary.seconds >= 300) useUi().toast('闭关归来,查看此行收获', 'info')
    }
  }

  stop() {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
    this.running = false
    document.removeEventListener('visibilitychange', this.onVisibility)
    window.removeEventListener('pagehide', this.onExit)
    flushSaveWrites()
  }

  private onVisibility = () => {
    if (document.visibilityState === 'hidden') {
      useGame().stampActive(Date.now())
      flushSaveWrites()
      this.pushCloudOnExit()
    }
  }

  private onExit = () => {
    flushSaveWrites()
    this.pushCloudOnExit()
  }

  /**
   * 退出/切后台时把本机档推上云一次(静默、尽力而为)。
   *
   * 只在**在线模式**开云 + 已登录时发;单机模式 requireOnline 恒 false,一次都不发 ——
   * 云存档上传必须是玩家亲手点的那一下。节流一枪,免得 hidden 与 pagehide 前后脚各推一次。
   * pagehide 阶段浏览器不保证等异步完成 —— 在线模式下真正的兜底是定时上传(cloud.startAutoPush)。
   */
  private pushCloudOnExit() {
    const cloud = useCloud()
    if (!cloud.requireOnline) return
    const now = Date.now()
    if (now - this.lastCloudPushAt < CLOUD_PUSH_EXIT_MIN_MS) return
    this.lastCloudPushAt = now
    void cloud.pushQuiet()
  }

  tickSafe(now = Date.now()) {
    try {
      this.tick(now)
    } catch (err) {
      console.error('[engine] tick failed', err)
    }
  }

  tick(now = Date.now()) {
    const game = useGame()
    if (!game.started) return
    const dt = (now - this.lastTickAt) / 1000
    this.lastTickAt = now
    if (dt > OFFLINE_MIN_SECONDS) {
      // 在线模式:这段长间隔(切后台被节流、断线重连)同样交服务端裁定 ——
      // 本地自算会在服务端那份档之外凭空空出一段收益,两份档从此各算各的(P2)。
      // 单机模式 requireOnline=false,直接走下面的本地口径。
      const cloud = useCloud()
      if (cloud.requireOnline) {
        void cloud.settleOffline(now).then((r) => this.reportOffline(r.summary, r.message))
      } else {
        const s = settleOffline(now)
        if (s) useUi().offlineSummary = s
      }
      return
    }
    if (dt <= 0) return

    // 时间产出:与「服务端对账」共用同一份 advanceProduction(见 core/tick)。
    // 在线时这里是**本地预测**(保证数字顺滑),权威值由服务端定期对账覆盖。
    advanceProduction(dt, now)

    // 自动存档心跳:按 settings 的开关/频率强制落盘(节流本身也会在变更后 5s 落盘,
    // 这里保证「即使这一阵子没有任何变更」也按节奏刷新上次保存时间,并给用户可见节奏)
    const settings = useSettings()
    if (settings.autoSave) {
      this.saveAccum += dt
      if (this.saveAccum >= Math.max(5, settings.autoSaveSec)) {
        this.saveAccum = 0
        flushSaveWrites()
      }
    }
  }

  /** 手动「立即存档」:强制落盘并返回是否全部成功 */
  saveNow(): boolean {
    return flushSaveWrites()
  }
}

export const engine = new GameEngine()
