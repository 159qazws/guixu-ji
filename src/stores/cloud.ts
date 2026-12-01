import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { flushSaveWrites, persistConfig } from '@/utils/storage'
import { getCloudProvider } from '@/core/cloud'
import { applyImportPayload, buildExportPayload, validateImportPayload } from '@/utils/save'
import type { SaveBundle } from '@/utils/save'
import { resyncStoresFromStorage } from '@/utils/persistPlugin'
import { SAVE_SCHEMA_VERSION } from '@/utils/saveMigration'
import { emptyProfile, getDeviceId, loadSession, saveSession } from '@/core/cloud/session'
import { requestTapLoginCode, tapMiniLoginSupported } from '@/core/tapLogin'
import { planAuthority, planSync, pullSave, pushSave, type AuthorityAction, type SyncAction } from '@/core/cloud/sync'
import { buildLocalScore } from '@/core/cloud/leaderboard'
import type {
  ActFeedback, LeaderboardEntry, LeaderboardMetric, Session, WorldBossChallengeResult
} from '@/core/cloud/types'
import type { WorldBossView } from '@/core/worldBoss'
import type { SeasonView } from '@/core/season'
import { SEASON_OFFLINE_HINT } from '@/data/season'
import { WORLD_BOSS_OFFLINE_HINT } from '@/data/bossTypes'
import { realmDef, SUB_NAMES } from '@/data/realms'
import { settleOffline as settleOfflineLocal, applyServerWrites } from '@/core/offline'
import { applyRemoteConfig, clearRemoteConfig } from '@/core/remoteConfig'
import { applyFeatureFlags, clearFeatureFlags } from '@/core/featureFlags'
import { HEARTBEAT_MS, RECONNECT_MS, isOffline } from '@/core/net'
import { isSinglePlayer, netChannelAllowed } from '@/core/netPolicy'
import { CLIENT_VERSION, type ReleaseInfo } from '@/data/release'
import { useGame } from '@/stores/game'
import { useUi } from '@/stores/ui'
import { useSeason } from '@/stores/season'
import type { OfflineSummary } from '@/types'

// 云同步 store:登录态 / 同步状态 / 最近同步时间 / 榜单缓存。
//
// **单机模式(默认)**:本机存档是唯一权威,云端只作备份。除「手动上传云存档」
// 与「仙友聊天」两条通道外,store 内所有出网口早退(见 core/netPolicy),玩家
// 的日常行为与没有这个 store 完全一致:零心跳、零后台推档、零服务端裁定。
//
// **在线模式(构建期 VITE_GAME_MODE=online)**:恢复旧的全量在线链路 ——
// enabled=false 时依旧全部早退,只有 enabled=true 才走 provider。
//
// 持久化只落「开关 + 最近同步时间」这两个非敏感字段;会话(token)由
// core/cloud/session 独立存放,不进 guixu.* 分片(避免随导出存档外泄)。

export interface TapFlow {
  deviceCode: string
  qrcodeUrl: string
  interval: number
  expiresIn: number
  status: string
  polling: boolean
}

interface LeaderboardCache {
  metric: LeaderboardMetric
  entries: LeaderboardEntry[]
  fetchedAt: number
}

/**
 * 存档进度摘要 —— 给「要不要用云端档覆盖本机」的确认弹窗看的对照。
 * 只取几个能一眼看懂的高位指标(境界 / 转世 / 道果),不做全量对比。
 */
export interface ProgressDigest {
  realm: string
  major: number
  sub: number
  rebirths: number
  daoFruit: number
}

/** 服务端胜、等玩家拍板的待采纳档 */
export interface PendingAdopt {
  bundle: SaveBundle
  savedAt: number
  local: ProgressDigest
  remote: ProgressDigest
}

function toCount(v: unknown): number {
  const n = Number(v)
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0
}

/** 从 player 分片(原始 JSON 串)读一份进度摘要;坏档/缺字段一律按初值兜底,绝不让摘要把确认弹窗带崩 */
function digestPlayerShard(raw: string | undefined): ProgressDigest {
  let major = 0
  let sub = 0
  let rebirths = 0
  let daoFruit = 0
  if (raw) {
    try {
      const o = JSON.parse(raw) as {
        major?: unknown
        sub?: unknown
        reincarnation?: { count?: unknown; daoFruit?: unknown }
      }
      major = toCount(o.major)
      sub = toCount(o.sub)
      rebirths = toCount(o.reincarnation?.count)
      daoFruit = toCount(o.reincarnation?.daoFruit)
    } catch {
      // 坏档:按初值兜底
    }
  }
  return {
    realm: `${realmDef(major).name}·${SUB_NAMES[Math.min(sub, SUB_NAMES.length - 1)]}`,
    major,
    sub,
    rebirths,
    daoFruit
  }
}

/**
 * 本机这批档算不算「有真进度」。
 * 只有真有进度才拦下服务端覆盖去问玩家;空档(换设备首登)照旧直接采纳 ——
 * 那一档正是「服务端唯一真源」最要紧的一档,不该弹窗。
 */
function hasRealProgress(d: ProgressDigest): boolean {
  return d.major > 0 || d.sub > 0 || d.rebirths > 0 || d.daoFruit > 0
}

function errMsg(e: unknown): string {
  return e instanceof Error && e.message ? e.message : '网络异常'
}

/**
 * 存档自动上云间隔(ms)。
 *
 * 比心跳(15s)宽得多:推档是重活(整份 bundle 序列化 + 上行),60s 一次足够;
 * 也不与心跳同频 —— 那个只探活,这个才动档,两件事不必绑在一起。
 */
export const AUTO_PUSH_MS = 60000

export const useCloud = defineStore('cloud', () => {
  /** 云同步总开关,默认关 */
  const enabled = ref(false)
  const session = ref<Session | null>(loadSession())
  const busy = ref(false)
  const lastSyncAt = ref(0)
  /**
   * 本机最后一次见到的**服务端存档版本号**(服务端存的 savedAt)。
   *
   * 权威判定(P2)的基准:不能用本地 savedAt —— buildExportPayload 每次都写 Date.now(),
   * 本地永远「更新」,服务端永远轮不到胜。要比的是「服务端这份档我见过没有」:
   * 服务端比它新 ⇒ 期间有人动过云档(运营改档 / 换设备 / 以后的 P4 服务端产出)⇒ 服务端胜。
   * 每次采纳/推送后写回本机。
   */
  const serverStamp = ref(0)
  /**
   * serverStamp 归属的账号 userId。
   *
   * 登出**不清 serverStamp**:同一账号重登要沿用基准。否则会退化成「本机没见过服务端」,
   * planAuthority 直接判 push,把本机这份旧档无条件上推 —— 盖掉服务端那份更全的档,
   * 玩家体感又是「回档」。只有换账号(owner 对不上)才清零:那是另一份档,基准不通用。
   */
  const serverStampOwner = ref('')

  /** 会话建立/切换时把基准归到当前账号:同账号沿用,换账号清零 */
  function bindStampOwner(userId: string) {
    if (!userId || serverStampOwner.value === userId) return
    // 旧档没有 owner 字段(升级后首次登录):认领但**不清零** —— 免得升级瞬间把基准丢掉
    const legacyClaim = serverStampOwner.value === ''
    serverStampOwner.value = userId
    if (!legacyClaim) serverStamp.value = 0
  }
  bindStampOwner(session.value?.userId ?? '')

  const lastError = ref('')
  /** 推送被拒:云端有更新的档(仅提示,不自动覆盖本地) */
  const conflict = ref<{ serverSavedAt: number } | null>(null)
  /** 拉取到、等待玩家确认载入的云端档(绝不自动写入) */
  const pendingPull = ref<{ bundle: SaveBundle; savedAt: number } | null>(null)
  /**
   * 服务端胜、等待玩家拍板的云端档(权威链路的止血点)。
   *
   * adoptAuthority 判定要采纳服务端档时:本机若非空档,不再**无声覆盖**本机进度,
   * 而是落在这里,由确认弹窗把两份进度摆给玩家看(「莫名其妙回档」正是无声覆盖造成的)。
   */
  const pendingAdopt = ref<PendingAdopt | null>(null)
  /** 榜单缓存 */
  const leaderboard = ref<LeaderboardCache | null>(null)
  const leaderboardState = ref<'idle' | 'loading' | 'error' | 'offline'>('idle')
  /** TapTap 设备码流程态 */
  const tap = ref<TapFlow | null>(null)
  /**
   * 版本闸:服务端判定的更新提示。null = 未拉到 / 云关闭 —— 闸不渲染。
   * 拉不到不是错误:版本闸不能把单机玩法锁死。
   */
  const update = ref<ReleaseInfo | null>(null)
  /**
   * 已点过「稍后再试」的 latest 版本号:同一版不再弹,升到新版会自然重新提示。
   * 存字符串而非布尔 —— 布尔会让「下一版也永不提示」。
   */
  const updateDismissedLatest = ref('')
  const updateDismissed = computed(() => !!update.value && updateDismissedLatest.value === update.value.latestClientVersion)

  const loggedIn = computed(() => session.value !== null)
  const displayName = computed(() => session.value?.profile.nickname || session.value?.userId || '')

  /** 单机模式(默认):云存档只作备份,本机是唯一权威 */
  const singlePlayer = computed(() => isSinglePlayer())

  /**
   * 在线链路是否生效:**非单机 + 开云 + 已登录**。
   *
   * 单机模式下恒为 false —— 心跳、后台推档、服务端动作裁定、云端离线结算、
   * 世界 BOSS / 赛季快照、断线遮罩、本地导入锁都挂在它上面;恒 false 等于把这套
   * 在线链路一次性关死,不必在每个调用点各写一遍判断。
   *
   * 在线模式下语义不变:未开云 / 未登录时仍不要求在线(单机入口照旧可用)。
   */
  const requireOnline = computed(() => !isSinglePlayer() && enabled.value && session.value !== null)

  /**
   * 单机模式的「按需联网」:玩家主动触发白名单动作(登录 / 上传云存档 / 仙友)时,
   * 才把云开关拨上。在线模式不做任何事 —— 那边仍由玩家在设置页显式开关。
   */
  function ensureNetwork() {
    if (isSinglePlayer() && !enabled.value) enabled.value = true
  }

  let tapTimer: ReturnType<typeof setTimeout> | null = null
  let beatTimer: ReturnType<typeof setTimeout> | null = null
  let beatOn = false

  /**
   * 心跳:在线时 15s 一次(保活 + 采样),离线时缩到 3s(尽快把玩家放回来)。
   *
   * 存活态**只由传输层裁定** —— httpProvider 拿到 Response 就报在线、只有 fetch 抛错才报断网。
   * 所以这里对业务错误(比如 401)一律吞掉:那是「服务端活着但拒绝了会话」,不是断网。
   */
  function scheduleBeat() {
    if (!beatOn) return
    if (beatTimer) clearTimeout(beatTimer)
    beatTimer = setTimeout(() => { void beatOnce() }, isOffline() ? RECONNECT_MS : HEARTBEAT_MS)
  }

  async function beatOnce() {
    if (!beatOn || !requireOnline.value) return
    try {
      await getCloudProvider().me(session.value!.token)
    } catch {
      // 意图为空:断网判定已在 httpProvider 里完成,这里再判一次会与传输层打架
    } finally {
      scheduleBeat()
    }
  }

  /** 由 App.vue 在 requireOnline 翻转时驱动:登录/开云即起,登出/关云即停 */
  function startHeartbeat() {
    // 单机模式没有心跳:只有玩家主动触发白名单动作时才联网
    if (isSinglePlayer()) return
    if (beatOn) return
    beatOn = true
    scheduleBeat()
  }

  function stopHeartbeat() {
    beatOn = false
    if (beatTimer) clearTimeout(beatTimer)
    beatTimer = null
  }

  /** 遮罩层「立即重连」:不等退避,立刻打一次 */
  async function retryNow() {
    if (!requireOnline.value) return
    beatOn = true
    await beatOnce()
  }

  // ---------- 存档自动上云(退出推一次 + 定时推) ----------
  //
  // 两条口径都只在 requireOnline(开云 + 已登录)时生效 —— 单机玩家一次请求都不发,
  // 与心跳同一道闸门;关云 / 登出即停表。
  //
  // 为什么另起一条通道,而不是复用 uploadNow:
  //   · 自动通道不抢 busy,也不会把「云端更新」写进 conflict 让界面凭空冒出一个待处理状态;
  //   · 冲突一律**静默跳过**,留给下次启动的 adoptAuthority 正式对齐 —— 那是唯一会弹窗的出口。
  //   · 推送仍带 serverStamp 作基准:服务端若在这期间被人动过(换设备 / 运营改档)会直接判冲突,
  //     不会误盖云端那份更全的档(服务端 decideSavePut 见 server/save.mjs)。
  let pushTimer: ReturnType<typeof setInterval> | null = null

  /** 静默推一次存档。返回是否推成功(失败/冲突都返回 false,但不抛错、不改 UI 状态)。 */
  async function pushQuiet(): Promise<boolean> {
    if (!requireOnline.value || busy.value) return false
    try {
      // 先落盘:待写队列里的最新状态要进 bundle,否则推上去的是几秒前的旧档
      flushSaveWrites()
      const r = await pushSave(getCloudProvider(), session.value!, buildExportPayload(), serverStamp.value)
      if (r.status === 'ok') {
        serverStamp.value = r.savedAt
        lastSyncAt.value = Date.now()
        return true
      }
      // 冲突:云端这份本机没见过。静默跳过,不写 conflict。
      return false
    } catch {
      // 网络异常:静默。心跳会把在线态探回来,下个周期再推。
      return false
    }
  }

  /** 由 App.vue 在 requireOnline 翻转时驱动(与心跳同生共死) */
  function startAutoPush() {
    // 单机模式不做后台自动上云:上传必须是玩家亲手点的那一下
    if (isSinglePlayer()) return
    if (pushTimer) return
    pushTimer = setInterval(() => { void pushQuiet() }, AUTO_PUSH_MS)
  }

  function stopAutoPush() {
    if (pushTimer) clearInterval(pushTimer)
    pushTimer = null
  }

  function setEnabled(on: boolean) {
    enabled.value = on
    if (!on) {
      cancelTap()
      conflict.value = null
      pendingPull.value = null
      pendingAdopt.value = null
      stopHeartbeat()
      stopAutoPush()
      // 关掉云功能 = 回到单机：让数值配置也回落到 constants 默认值（否则会留下运营改过的倍率）
      clearRemoteConfig()
      // 功能开关同理打回默认，避免留下运营开过的灰度
      clearFeatureFlags()
    }
  }

  async function loginGuest() {
    ensureNetwork() // 单机模式:登录本身就是白名单动作,按下即联网
    if (!enabled.value) return { ok: false, reason: '云同步未开启' }
    busy.value = true
    lastError.value = ''
    try {
      const res = await getCloudProvider().guestLogin(getDeviceId())
      session.value = { token: res.sessionToken, userId: res.userId, kind: res.kind, profile: res.profile }
      bindStampOwner(res.userId)
      saveSession(session.value)
      return { ok: true, reason: '' }
    } catch (e) {
      lastError.value = errMsg(e)
      return { ok: false, reason: lastError.value }
    } finally {
      busy.value = false
    }
  }

  async function startTapLogin() {
    ensureNetwork() // 单机模式:登录即联网(白名单动作)
    if (!enabled.value) return { ok: false, reason: '云同步未开启' }
    cancelTap()
    busy.value = true
    lastError.value = ''
    try {
      const start = await getCloudProvider().tapDeviceStart()
      tap.value = { ...start, status: 'pending', polling: true }
      schedulePoll()
      return { ok: true, reason: '' }
    } catch (e) {
      lastError.value = errMsg(e)
      tap.value = null
      return { ok: false, reason: lastError.value }
    } finally {
      busy.value = false
    }
  }

  function schedulePoll() {
    if (!tap.value) return
    const wait = (tap.value.status === 'slow_down' ? tap.value.interval * 2 : tap.value.interval) * 1000
    tapTimer = setTimeout(() => { void pollTapOnce() }, Math.max(1000, wait))
  }

  async function pollTapOnce() {
    const flow = tap.value
    if (!enabled.value || !flow) return
    try {
      const r = await getCloudProvider().tapDevicePoll(flow.deviceCode)
      if (r.status === 'ok' && r.sessionToken && r.userId) {
        session.value = { token: r.sessionToken, userId: r.userId, kind: 'tap', profile: r.profile ?? emptyProfile() }
        bindStampOwner(r.userId)
        saveSession(session.value)
        cancelTap()
        return
      }
      if (r.status === 'expired') {
        tap.value = { ...flow, status: 'expired', polling: false }
        return
      }
      tap.value = { ...flow, status: r.status }
      schedulePoll()
    } catch (e) {
      lastError.value = errMsg(e)
      tap.value = { ...flow, status: 'error', polling: false }
    }
  }

  function cancelTap() {
    if (tapTimer) clearTimeout(tapTimer)
    tapTimer = null
    tap.value = null
  }

  /**
   * 容器内一键登录（进游戏自动静默）。
   *
   * 只在 TapTap 小游戏容器里、且内核提供 tap.login 时才走得下去:
   * 取一次性 code → provider.tapMiniLogin(code) → 服务端 code2Session 换 openid 签发会话。
   * 非容器 / 内核没给 / 玩家取消 / 服务端判无效 —— 一律静默返回,不弹窗不抛错,
   * 设置页始终保留「游客登录」与「TapTap 扫码」两条人工通道兜底。
   *
   * 红线:enabled=false 时在**任何网络调用之前**早退,单机玩家依旧零请求。
   */
  async function autoTapMiniLogin() {
    ensureNetwork() // 单机模式:登录即联网(白名单动作)
    if (!enabled.value) return { ok: false, reason: '云同步未开启' }
    if (session.value) return { ok: false, reason: '已登录' }
    if (!tapMiniLoginSupported()) return { ok: false, reason: '当前不在 TapTap 容器' }
    const code = await requestTapLoginCode()
    if (!code) return { ok: false, reason: '登录未完成' }
    busy.value = true
    lastError.value = ''
    try {
      const res = await getCloudProvider().tapMiniLogin(code)
      session.value = { token: res.sessionToken, userId: res.userId, kind: res.kind, profile: res.profile }
      bindStampOwner(res.userId)
      saveSession(session.value)
      return { ok: true, reason: '' }
    } catch (e) {
      lastError.value = errMsg(e)
      return { ok: false, reason: lastError.value }
    } finally {
      busy.value = false
    }
  }

  function logout() {
    cancelTap()
    stopHeartbeat()
    stopAutoPush()
    session.value = null
    saveSession(null)
    conflict.value = null
    pendingPull.value = null
    pendingAdopt.value = null
    lastError.value = ''
    // 这里**不清 serverStamp**:同一账号重登要沿用基准(清了会让本机旧档被无条件上推)。
    // 换账号的清零交给 bindStampOwner —— 它比 userId,owner 对不上才清。
  }

  /**
   * 手动上传:先落盘,再整体推送当前 SaveBundle。
   *
   * 单机模式下这是**唯一**允许的云存档动作(白名单 save-upload):
   *   · 本机是唯一权威,云端只是备份,故强制覆盖(不带 baseStamp)—— 否则服务端
   *     拿着一份更旧/更新时刻不同的档会以「云端更新」拒收,玩家点了上传却传不上去;
   *   · 按下即视为同意联网(ensureNetwork),不必再让玩家先去设置页开云。
   */
  async function uploadNow() {
    ensureNetwork()
    if (!enabled.value) return { ok: false, reason: '联网功能未开启' }
    if (!session.value) return { ok: false, reason: '尚未登录' }
    busy.value = true
    lastError.value = ''
    try {
      const bundle = buildExportPayload()
      const baseStamp = isSinglePlayer() ? undefined : serverStamp.value
      const r = await pushSave(getCloudProvider(), session.value, bundle, baseStamp)
      if (r.status === 'ok') {
        lastSyncAt.value = Date.now()
        serverStamp.value = r.savedAt
        conflict.value = null
        return { ok: true, reason: '' }
      }
      conflict.value = { serverSavedAt: r.serverSavedAt }
      return { ok: false, reason: '云端有更新的存档' }
    } catch (e) {
      lastError.value = errMsg(e)
      return { ok: false, reason: lastError.value }
    } finally {
      busy.value = false
    }
  }

  /**
   * 手动下载:只拉到 pendingPull,等玩家确认;绝不自动覆盖。
   *
   * 单机模式不开这条口 —— 需求口径是「只有上传云存档会联网」,拉档 / 用云档覆盖
   * 本机会让「本机唯一权威」破功;要恢复请把 netPolicy 里的通道放回来。
   */
  async function downloadNow() {
    if (isSinglePlayer()) return { ok: false, reason: '单机模式仅支持上传云存档' }
    if (!enabled.value) return { ok: false, reason: '云同步未开启' }
    if (!session.value) return { ok: false, reason: '尚未登录' }
    busy.value = true
    lastError.value = ''
    try {
      const r = await pullSave(getCloudProvider(), session.value)
      if (r.status === 'empty') return { ok: false, reason: '云端还没有存档' }
      if (r.status === 'invalid') return { ok: false, reason: `云端存档不可用:${r.reason}` }
      pendingPull.value = { bundle: r.bundle, savedAt: r.savedAt }
      return { ok: true, reason: '' }
    } catch (e) {
      lastError.value = errMsg(e)
      return { ok: false, reason: lastError.value }
    } finally {
      busy.value = false
    }
  }

  /** 玩家确认载入:应用前再过一次校验(下载已校验,这里兜底),成功才清 pendingPull */
  function confirmLoadCloud(): { ok: boolean; reason: string } {
    const p = pendingPull.value
    if (!p) return { ok: false, reason: '没有待载入的云端存档' }
    const r = applyImportPayload(p.bundle)
    if (r.ok) {
      serverStamp.value = p.savedAt
      pendingPull.value = null
      lastSyncAt.value = Date.now()
    }
    return r
  }

  function discardPendingPull() {
    pendingPull.value = null
  }

  /**
   * 玩家确认:采纳云端档 —— 服务端胜的那一步真正落地。
   * 复用 adoptBundle(含 validateImportPayload 兜底),坏档不写、保持本机不动。
   */
  function confirmAdopt(): { ok: boolean; reason: string } {
    const p = pendingAdopt.value
    if (!p) return { ok: false, reason: '没有待确认的云端存档' }
    const r = adoptBundle(p.bundle, p.savedAt)
    if (r.ok) pendingAdopt.value = null
    return { ok: r.ok, reason: r.reason }
  }

  /**
   * 玩家拒绝:保留本机进度,并把本机进度推上云 ——
   * 否则每次启动都会被同一份云端档拦一次(服务端那份依旧「更新」)。
   *
   * 推送仍被拒(云端这份确实更新)时不谎报成功:本机进度一点不动,
   * 只是没法替玩家把云档覆盖掉,留给设置页手动处理。
   */
  async function discardAdopt(): Promise<{ ok: boolean; reason: string }> {
    const p = pendingAdopt.value
    if (!p) return { ok: false, reason: '没有待确认的云端存档' }
    pendingAdopt.value = null
    if (!requireOnline.value) return { ok: true, reason: '已保留本机存档' }
    busy.value = true
    lastError.value = ''
    try {
      flushSaveWrites()
      // 刻意**不带 baseStamp**(强制推送):玩家已明确选择「保留本机」,
      // 带基准只会又被服务端以「云端更新」拒回,等于没兑现玩家的选择。
      const r = await pushSave(getCloudProvider(), session.value!, buildExportPayload())
      if (r.status === 'ok') {
        serverStamp.value = r.savedAt
        lastSyncAt.value = Date.now()
        conflict.value = null
        return { ok: true, reason: '已保留本机存档' }
      }
      conflict.value = { serverSavedAt: r.serverSavedAt }
      return { ok: false, reason: '云端仍较新,本机存档已保留' }
    } catch (e) {
      lastError.value = errMsg(e)
      return { ok: false, reason: lastError.value }
    } finally {
      busy.value = false
    }
  }

  /**
   * 采纳服务端档时**不回灌**的分片。
   *
   * cloud 分片装的是「本机运行态」(云开关 / 上次同步时间 / 服务端版本号),不是游戏进度:
   * 按服务端那份覆盖回来,轻则把云同步关掉(requireOnline 翻转、心跳停、遮罩弹),
   * 重则把玩家踢回登录页。游戏进度的分片照旧整体回灌。
   */
  const ADOPT_EXCLUDED_SHARDS = ['cloud']

  /**
   * 采纳服务端档:校验 → 落盘 → 软重载各 store(与「导入存档」同一手法)。
   * 坏档一律不写:服务端那份档坏掉时,宁可保持本地不动,也不能把玩家洗成空档。
   */
  function adoptBundle(bundle: SaveBundle, serverSavedAt: number): { ok: boolean; action: AuthorityAction; reason: string } {
    const validated = validateImportPayload(bundle)
    if (typeof validated === 'string') return { ok: false, action: 'adopt', reason: `云端存档不可用:${validated}` }
    const shards = { ...validated.shards }
    for (const id of ADOPT_EXCLUDED_SHARDS) delete shards[id]
    const r = applyImportPayload({ ...validated, shards })
    if (!r.ok) return { ok: false, action: 'adopt', reason: r.reason }
    resyncStoresFromStorage()
    serverStamp.value = serverSavedAt
    lastSyncAt.value = Date.now()
    conflict.value = null
    pendingPull.value = null
    pendingAdopt.value = null
    return { ok: true, action: 'adopt', reason: '' }
  }

  /**
   * 服务端胜的分岔口。
   *
   * 本机是空档(换设备首登)→ 照旧直接采纳,不弹窗;
   * 本机有真进度 → **不无声覆盖**,落 pendingAdopt 等玩家拍板(确认弹窗据此渲染)。
   */
  function adoptOrDefer(
    bundle: SaveBundle,
    savedAt: number,
    local: SaveBundle
  ): { ok: boolean; action: AuthorityAction; reason: string; deferred?: boolean } {
    const localDigest = digestPlayerShard(local.shards.player)
    if (!hasRealProgress(localDigest)) return adoptBundle(bundle, savedAt)
    pendingAdopt.value = {
      bundle,
      savedAt,
      local: localDigest,
      remote: digestPlayerShard(bundle.shards.player)
    }
    return { ok: true, action: 'adopt', reason: '云端存档较新,待你确认', deferred: true }
  }

  /**
   * P2 权威对齐:把本地与**服务端存档**摆平,服务端胜。
   *
   * 只在 requireOnline(开云 + 已登录)时生效;单机玩家一次网络请求都不会发。
   *   · adopt(服务端这份我没见过,期间被人动过)→ 若本机是空档直接采纳;
   *     本机有进度则落 pendingAdopt,由确认弹窗让玩家拍板(**不再无声覆盖**,防回档);
   *   · push(服务端没动过,或本机还没记过版本号)→ 把本地新进度上推。
   *     过渡期客户端仍是产出的源头,不上推会让服务端一直拿着一份落后一整局的档
   *     去算离线收益,两份档从此各算各的;
   *   · 推送被拒(服务端在这期间又变新)→ 按 adopt 处置(同样走确认)。
   * 判定依据见 sync.ts 的 planAuthority —— 比的是「服务端版本号」,不是本地 savedAt。
   */
  async function adoptAuthority(): Promise<{ ok: boolean; action: AuthorityAction | 'skip'; reason: string; deferred?: boolean }> {
    // 单机模式:绝不按服务端档覆盖本机(这是「单机」与「在线权威」的分界线)
    if (isSinglePlayer()) return { ok: false, action: 'skip', reason: '单机模式不采纳云端存档' }
    if (!requireOnline.value) return { ok: false, action: 'skip', reason: '未开启强制在线' }
    if (busy.value) return { ok: false, action: 'skip', reason: '正在同步' }
    busy.value = true
    lastError.value = ''
    try {
      // 先落盘:待写队列里的最新状态要进 bundle,否则上推的是 5 秒前的旧档
      flushSaveWrites()
      const provider = getCloudProvider()
      const token = session.value!.token
      const server = await provider.getSave(token)
      const local = buildExportPayload()

      // 本机没有档(换设备登录后第一次进来):服务端有就整份采纳 ——
      // 这正是「服务端唯一真源」最要紧的一档,比对版本号那套在这里派不上用场。
      if (Object.keys(local.shards).length === 0) {
        if (server) return adoptBundle(server.bundle, server.savedAt)
        return { ok: true, action: 'skip', reason: '' }
      }

      const action = planAuthority(server ? server.savedAt : null, serverStamp.value)
      if (action === 'adopt' && server) return adoptOrDefer(server.bundle, server.savedAt, local)

      // baseStamp 交服务端做冲突守卫:服务端 sSavedAt > 本机见过的版本 ⇒ 期间被人动过 ⇒ 拒收
      const r = await pushSave(provider, session.value!, local, serverStamp.value)
      if (r.status === 'ok') {
        serverStamp.value = r.savedAt
        lastSyncAt.value = Date.now()
        return { ok: true, action, reason: '' }
      }
      // 推送被拒 = 服务端在这期间又变新了:权威模式下采纳它(本机有进度则先问玩家)
      const latest = await provider.getSave(token)
      if (latest) return adoptOrDefer(latest.bundle, latest.savedAt, local)
      conflict.value = { serverSavedAt: r.serverSavedAt }
      return { ok: false, action: 'push', reason: '云端有更新的存档' }
    } catch (e) {
      lastError.value = errMsg(e)
      return { ok: false, action: 'skip', reason: lastError.value }
    } finally {
      busy.value = false
    }
  }

  /**
   * 一键同步:拉云端元信息 → 按 savedAt 取新决策。
   * 云端新 → 放进 pendingPull 等确认;本地新/无档 → 直接推送;相等 → 已同步。
   * 强制在线时改走权威口径(见 adoptAuthority):云端被人动过即采纳,
   * 但本机有进度时会先落 pendingAdopt 让玩家确认,不再无声覆盖。
   */
  async function syncNow(): Promise<{ action: SyncAction; reason: string }> {
    // 单机模式没有「双向同步」这回事:本机是唯一权威,云端只是备份目标
    if (isSinglePlayer()) return { action: 'in-sync', reason: '单机模式仅支持上传云存档' }
    if (!enabled.value) return { action: 'in-sync', reason: '云同步未开启' }
    if (!session.value) return { action: 'in-sync', reason: '尚未登录' }
    if (requireOnline.value) {
      const r = await adoptAuthority()
      if (r.action === 'skip') return { action: 'in-sync', reason: r.reason || '本地暂无存档' }
      if (r.action === 'adopt') {
        if (r.deferred) return { action: 'pull', reason: '云端存档较新,请确认是否载入' }
        return { action: 'pull', reason: r.ok ? '已按服务端存档对齐' : r.reason }
      }
      return { action: 'push', reason: r.ok ? (r.action === 'first-push' ? '已首次上传' : '已推送本地更新') : r.reason }
    }
    busy.value = true
    lastError.value = ''
    try {
      const provider = getCloudProvider()
      const server = await provider.getSave(session.value.token)
      const local = buildExportPayload()
      const plan = planSync(local.savedAt, server ? server.savedAt : null)
      if (plan.action === 'pull' && server) {
        pendingPull.value = { bundle: server.bundle, savedAt: server.savedAt }
        return { action: 'pull', reason: '云端更新,是否载入' }
      }
      if (plan.action === 'in-sync') return { action: 'in-sync', reason: '本地与云端一致' }
      const r = await pushSave(provider, session.value, local, serverStamp.value)
      if (r.status === 'ok') {
        lastSyncAt.value = Date.now()
        return { action: 'push', reason: plan.action === 'first-push' ? '已首次上传' : '已推送本地更新' }
      }
      conflict.value = { serverSavedAt: r.serverSavedAt }
      return { action: 'push', reason: '云端有更新的存档' }
    } catch (e) {
      lastError.value = errMsg(e)
      return { action: 'in-sync', reason: lastError.value }
    } finally {
      busy.value = false
    }
  }

  /**
   * 离线结算(云权威链路)。
   *
   * - 云功能关闭 / 未登录:走现有本地结算,**零网络请求**,行为与单机完全一致;
   * - 强制在线:先做一次权威对齐(adoptAuthority),再交服务端裁定,
   *   把服务端回吐的 writes 走既有写回路径落回 store;
   * - 服务端不可达 / 报错:**不降级本地结算**(P2 的「禁用本地离线结算」)。
   *   本地算一份、服务端算一份,两份档就分家了;服务端会在下趟请求里按它记的
   *   lastActiveAt 把这段窗口一次补齐,玩家并不漏收益。
   */
  async function settleOffline(now: number): Promise<{ summary: OfflineSummary | null; source: 'cloud' | 'local' | 'none'; message: string }> {
    // 单机模式恒走本地口径:云端结算会把服务端那份档的增量写回本机,
    // 等于让云端参与权威 —— 与「本机唯一权威」冲突,故不开口。
    if (!requireOnline.value) {
      return { summary: settleOfflineLocal(now), source: 'local', message: '' }
    }
    const sess = session.value
    if (!sess) return { summary: settleOfflineLocal(now), source: 'local', message: '' }
    try {
      // ① 权威对齐:先把两份档摆平再结算。
      //    服务端结算吃的是**它自己那份档**,不回放请求里的 bundle;若本地已经领先
      //    一整局,服务端会拿着旧档算收益,再把增量回放到另一份档上 —— 越滚越远。
      await adoptAuthority()
      // 服务端胜的档还在等玩家拍板:先别拿服务端那份去结算 —— 那会抢在确认之前
      // 把 writes 落回本机,等于绕过弹窗又覆盖了一次。本趟闭关留待玩家决定后补算。
      if (pendingAdopt.value) return { summary: null, source: 'none', message: '云端存档待确认,本趟闭关留待下次补算' }
      // ② 服务端裁定
      const bundle = buildExportPayload()
      const res = await getCloudProvider().settleOffline(sess.token, { bundle, clientNow: now })
      if (res.ok) {
        if (res.writes) applyServerWrites(now, res.writes)
        useGame().stampActive(now)
        // 结算会重写服务端那份档并把 savedAt 推到当下:版本号必须跟着走,
        // 否则下趟对齐会拿「我没见过的新版本」去比,白白多采纳一次。
        const stamp = Number(res.savedAt ?? res.serverNow ?? 0)
        if (Number.isFinite(stamp) && stamp > 0) serverStamp.value = stamp
        return { summary: res.summary, source: 'cloud', message: '' }
      }
      // 服务端未结算(维护中 / 限流等):不封锁游玩,按本地口径结算,等网络恢复再对账
      return { summary: settleOfflineLocal(now), source: 'local', message: '' }
    } catch (e) {
      lastError.value = errMsg(e)
      // 网络不可达:不强制在线,按本地口径结算;重连后由 adoptAuthority / pushQuiet 对账
      return { summary: settleOfflineLocal(now), source: 'local', message: '' }
    }
  }

  /**
   * 把服务端回吐的分片落回本地。
   *
   * 先 flushSaveWrites:**applyImportPayload 内部会 discardPendingWrites**,若队列里还压着
   * 本地改动(例如刚 markHint 的 seenHints),那些改动会被无声丢掉;先落盘再重灌才安全。
   */
  function applyActShards(shards: Record<string, string>, savedAt: number) {
    if (!shards || Object.keys(shards).length === 0) return
    flushSaveWrites()
    applyImportPayload({ magic: 'guixu-save', version: SAVE_SCHEMA_VERSION, savedAt: Number(savedAt) || Date.now(), shards })
    resyncStoresFromStorage()
    // 服务端每次裁定都会把它的档推进到当下:版本号跟着走,免得下趟对齐白白多采纳一次
    const stamp = Number(savedAt)
    if (Number.isFinite(stamp) && stamp > 0) serverStamp.value = stamp
  }

  /** 把服务端抄回来的一次性 UI 反馈原样呈现(与服务端跑动作时产生的 toast/弹窗同形) */
  function applyActFeedback(fb: ActFeedback | null) {
    if (!fb) return
    const ui = useUi()
    for (const t of fb.toasts) ui.toast(t.text, t.tone)
    if (fb.breakthrough) ui.breakthrough = fb.breakthrough as never
    if (fb.battleReplay) ui.battleReplay = fb.battleReplay as never
    if (fb.reincarnation) ui.reincarnation = fb.reincarnation as never
    if (fb.settlement) ui.settlement = fb.settlement as never
    if (fb.deathDialog) ui.deathDialog = true
  }

  /**
   * 动作裁定(P3)。
   *
   * 调用方给三样东西:动作 id、参数、**本地实现**。语义:
   *   · requireOnline=false(单机 / mock)→ 直接跑本地实现,零网络请求;
   *   · 在线 → 只把「意图」发服务端,拿回被改动的分片就地落盘 + 呈现反馈,返回服务端裁定结果;
   *   · 服务端不认识该动作(unsupported,客户端比服务端新)→ 退回本地实现(过渡期安全阀);
   *   · 服务端不可达 / 业务失败 → **不跑本地实现**,返回 undefined —— 权威模式下令可无产出,
   *     也不能让本地自行裁定(否则本地那份档会与服务端分家)。
   *
   * 返回的 result 与服务端同形(就是同一个函数在服务端的返回值)。
   */
  async function act<T>(action: string, params: Record<string, unknown> | undefined, local: () => T): Promise<T | undefined> {
    if (!requireOnline.value) return local()
    try {
      const r = await getCloudProvider().act(session.value!.token, { action, params })
      if (!r.ok) {
        if (r.unsupported) return local()
        lastError.value = r.reason
        return undefined
      }
      applyActShards(r.shards, r.savedAt)
      applyActFeedback(r.feedback)
      lastSyncAt.value = Date.now()
      return r.result as T
    } catch (e) {
      lastError.value = errMsg(e)
      return undefined
    }
  }

  /**
   * 世界 BOSS(全服合力讨伐):拉本期快照。
   *
   * **仅在线可用** —— 世界账(血条 / 伤害榜 / 每日次数)在服务端,本地无从推算,
   * 故离线(未开云 / 未登录)一律回 null,界面据此把入口置灰「需联网 · 多人玩法」。
   */
  async function getWorldBoss(): Promise<WorldBossView | null> {
    if (!requireOnline.value) return null
    try {
      const r = await getCloudProvider().getWorldBoss(session.value!.token)
      return r.view
    } catch (e) {
      lastError.value = errMsg(e)
      return null
    }
  }

  /**
   * 挑战一次世界 BOSS:只发意图,战斗与发奖全由服务端裁定。
   *
   * 走既有的 act 通道(与突破/坊市同一份权威链路),因此服务端回吐的分片会被
   * applyActShards 落回本地;战报(result)由调用方搬去独立战斗页播。
   * 离线 / mock(无服务端)时如实回「需联网 · 多人玩法」,绝不本地自行裁定。
   */
  async function challengeWorldBoss(): Promise<WorldBossChallengeResult> {
    if (!requireOnline.value) return { ok: false, reason: WORLD_BOSS_OFFLINE_HINT }
    const r = await act<WorldBossChallengeResult>('worldboss.challenge', undefined, () => ({ ok: false, reason: WORLD_BOSS_OFFLINE_HINT }))
    return r ?? { ok: false, reason: lastError.value || WORLD_BOSS_OFFLINE_HINT }
  }

  /**
   * 赛季(长线运营):拉本人当前赛季快照。
   *
   * **仅在线可用** —— 赛季进度落在服务端存档分片,离线(未开云 / 未登录)一律回 null,
   * 界面据此把入口置灰「需联网 · 赛季玩法」。单机玩家一次请求都不发(requireOnline 闸门)。
   */
  async function getSeason(): Promise<SeasonView | null> {
    if (!requireOnline.value) return null
    try {
      const r = await getCloudProvider().getSeason(session.value!.token)
      return r.view
    } catch (e) {
      lastError.value = errMsg(e)
      return null
    }
  }

  /** 领取一档赛季奖励:在线走 act 权威链;离线走本地兜底(记已领 + 经邮件投递)。 */
  async function claimSeason(tier: number, track: 'free' | 'paid'): Promise<{ ok: boolean; reason: string }> {
    const local = () => useSeason().claim(tier, track)
    if (!requireOnline.value) return local()
    const r = await act<{ ok: boolean; reason: string }>('season.claim', { tier, track }, local)
    return r ?? { ok: false, reason: lastError.value || SEASON_OFFLINE_HINT }
  }

  /**
   * 购高级通行证:在线走 act('season.buyPass')(服务端 mock 验凭据);离线走本地兜底。
   * 真机接入(TapTap / 自有通道)前,凭据为占位串;接入后由支付通道回填真实订单号。
   */
  async function buySeasonPass(): Promise<{ ok: boolean; reason: string }> {
    const local = () => useSeason().buyPass()
    if (!requireOnline.value) return local()
    const receipt = `${session.value?.userId ?? 'local'}:${Date.now()}`
    const r = await act<{ ok: boolean; reason: string }>('season.buyPass', { receipt }, local)
    return r ?? { ok: false, reason: lastError.value || SEASON_OFFLINE_HINT }
  }

  /**
   * 领一项战令任务:在线走 act('season.taskClaim')(达成判定 + 经验折算均在服务端裁定);
   * 离线走本地兜底(store.claimTask,经验仍经 accrue 唯一出口)。客户端只发意图,不自算经验。
   *
   * 领之前先 pushQuiet:任务的「周期基线」由客户端在进面板那刻建立(落在 season 分片),
   * 服务端若还拿着上一次同步的旧账,会把已达判成未达 —— 所以先把本机的日 / 周账送上去对齐。
   */
  async function claimSeasonTask(id: string): Promise<{ ok: boolean; reason: string; gain: number }> {
    const local = () => useSeason().claimTask(id)
    if (!requireOnline.value) return local()
    await pushQuiet()
    const r = await act<{ ok: boolean; reason: string; gain: number }>('season.taskClaim', { id }, local)
    return r ?? { ok: false, reason: lastError.value || SEASON_OFFLINE_HINT, gain: 0 }
  }

  /**
   * 拉运行时数值配置(公开口,与登录态无关):后台改的倍率/次数在**下次启动**生效。
   *
   * - enabled=false 时在**任何网络调用之前**早退,单机玩家依旧零请求;
   * - 拉取失败一律静默降级 —— 数值配置不是游戏必需品,拉不到就按 constants 默认值跑;
   * - 整表替换(applyRemoteConfig 内部先清回默认再逐 key 夹取),所以后台**删掉**某个覆盖也能生效;
   * - 同一张表里可带 flags(功能开关覆盖),一并整表替换 —— 未覆盖的开关回落到 spec 默认值。
   */
  async function loadRemoteConfig(): Promise<string[]> {
    // 单机模式不拉运营配置:数值一律按 data/constants 的默认值跑,
    // 免得后台改过的倍率 / 次数悄悄改掉单机体验
    if (!netChannelAllowed('config') || !enabled.value) return []
    try {
      const r = await getCloudProvider().getConfig()
      applyFeatureFlags(r.flags)
      return applyRemoteConfig(r.config)
    } catch (e) {
      lastError.value = errMsg(e)
      return []
    }
  }

  /**
   * 版本闸:问一次服务端「本机这个版本还能不能玩」。
   *
   * · enabled=false / 拉取失败 → **静默**、update 保持原值(通常是 null),闸不渲染;
   * · 服务端回 force/hint 即写进 update,由 UpdateGate 决定挡还是提示;
   * · 幂等,启动与登录各问一次都不亏。
   */
  async function checkVersion(): Promise<void> {
    // 单机模式不设版本闸:拉不到服务端结论时每次启动都白跑一次请求,且可能把
    // 离线玩家挡在门外
    if (!netChannelAllowed('version') || !enabled.value) return
    try {
      update.value = await getCloudProvider().getVersion(CLIENT_VERSION)
    } catch {
      // 版本闸拉不到不是错误:不挡单机玩法
    }
  }

  /** 提示型的「稍后再试」:按当前 latest 记已读,同一版不再弹 */
  function dismissUpdate(): void {
    if (update.value) updateDismissedLatest.value = update.value.latestClientVersion
  }

  /** 设备层是否联网。浏览器不支持 navigator.onLine 时按「可尝试」处理，交给请求本身裁定。 */
  function deviceOnline(): boolean {
    try {
      if (typeof navigator === 'undefined') return true
      // Node / 非浏览器容器里 navigator 可能没有 onLine：按「可尝试」处理，交给请求裁定。
      return typeof navigator.onLine === 'boolean' ? navigator.onLine : true
    } catch {
      return true
    }
  }

  /** 断网时立刻清空榜单：不保留旧榜、不拿本地虚影充数，界面据此整块隐藏。 */
  function markLeaderboardOffline(reason = '当前设备未联网') {
    leaderboard.value = null
    leaderboardState.value = 'offline'
    lastError.value = reason
  }

  async function loadLeaderboard(metric: LeaderboardMetric = 'tower') {
    // 榜单是公开只读口：单机模式也允许联网读取；在线模式仍需玩家开云。
    if (!netChannelAllowed('leaderboard-read')) {
      leaderboard.value = null
      leaderboardState.value = 'idle'
      return
    }
    if (!isSinglePlayer() && !enabled.value) {
      leaderboard.value = null
      leaderboardState.value = 'idle'
      return
    }

    // 先看设备有没有网：断网时不发请求，也不展示上一榜的旧数据。
    if (!deviceOnline()) {
      markLeaderboardOffline()
      return
    }

    leaderboardState.value = 'loading'
    lastError.value = ''
    try {
      const r = await getCloudProvider().getLeaderboard(metric, 50)
      leaderboard.value = { metric, entries: r.entries, fetchedAt: Date.now() }
      leaderboardState.value = 'idle'
    } catch (e) {
      // 请求失败（断网 / DNS / 超时 / 服务不可达）一律清榜：宁可显示「暂不显示」，
      // 也不把旧榜或本地推演的名字伪装成实时榜单。
      leaderboard.value = null
      const raw = errMsg(e)
      lastError.value = /failed to fetch|networkerror|load failed|timeout|aborted|timed out/i.test(raw)
        ? '网络或榜单服务暂不可用'
        : raw
      leaderboardState.value = deviceOnline() ? 'error' : 'offline'
    }
  }

  async function submitScore() {
    if (!netChannelAllowed('leaderboard')) return { ok: false, reason: '单机模式不联网上榜' }
    if (!enabled.value) return { ok: false, reason: '云同步未开启' }
    if (!session.value) return { ok: false, reason: '尚未登录' }
    busy.value = true
    lastError.value = ''
    try {
      const score = buildLocalScore()
      const r = await getCloudProvider().postLeaderboard(session.value.token, score)
      if (r.ok) await loadLeaderboard(leaderboard.value?.metric ?? 'tower')
      return { ok: r.ok, reason: r.ok ? '' : '上榜失败' }
    } catch (e) {
      lastError.value = errMsg(e)
      return { ok: false, reason: lastError.value }
    } finally {
      busy.value = false
    }
  }

  return {
    enabled, session, busy, lastSyncAt, serverStamp, lastError, conflict, pendingPull, pendingAdopt,
    leaderboard, leaderboardState, tap, loggedIn, displayName, requireOnline, singlePlayer,
    setEnabled, ensureNetwork, loginGuest, startTapLogin, pollTapOnce, cancelTap, logout,
    autoTapMiniLogin,
    startHeartbeat, stopHeartbeat, retryNow,
    pushQuiet, startAutoPush, stopAutoPush,
    uploadNow, downloadNow, confirmLoadCloud, discardPendingPull, confirmAdopt, discardAdopt, syncNow, adoptAuthority,
    settleOffline, act, loadLeaderboard, markLeaderboardOffline, loadRemoteConfig, submitScore,
    update, updateDismissed, checkVersion, dismissUpdate,
    getWorldBoss, challengeWorldBoss, getSeason, claimSeason, buySeasonPass, claimSeasonTask
  }
}, {
  persist: {
    ...persistConfig('cloud'),
    pick: ['enabled', 'lastSyncAt', 'serverStamp', 'serverStampOwner', 'updateDismissedLatest']
  }
})
