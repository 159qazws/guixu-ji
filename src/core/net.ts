import { ref } from 'vue'

// 网络存活态 —— 「在线 / 离线」的唯一真源,强制在线的地基。
//
// 为什么不做成 Pinia store:
//   上报方是 httpProvider(任何一次 fetch 抛错都要把「断网」捎进来),而
//   stores/cloud → core/cloud/index → httpProvider 已经是一条链,再反向 import store 就成环。
//   这里用裸 ref(与 core/remoteConfig 同一手法:core 层不依赖 store),谁都能 import。
//
// 判离线的口径:
//   · **只有 fetch 本身抛错**(DNS/断网/被拦截)才算失败 —— 4xx/5xx 说明服务端活着,是「在线」;
//   · 连续失败到 OFFLINE_FAIL_THRESHOLD 次才判离线,单次抖动(切网、瞬断)不误伤;
//   · 任意一次成功立即回在线(带指数退避的自动重连由 cloud store 的心跳驱动)。
//
// 这是纯表现层状态:**不持久化** —— 刷新页面时一律从 idle 重新探测,
// 免得旧档里留一个 'offline' 把玩家永久锁在门外。

export type NetPhase = 'idle' | 'online' | 'offline'

/** 连续失败到几次判离线(单次抖动不误判) */
export const OFFLINE_FAIL_THRESHOLD = 2
/** 在线时的心跳间隔(ms):既是保活,也是「静坐不动也能发现掉线」的采样 */
export const HEARTBEAT_MS = 15000
/** 离线时的重连间隔(ms):退避到固定 3s,既快又不打爆服务端 */
export const RECONNECT_MS = 3000

export const netPhase = ref<NetPhase>('idle')
/** 最近一次成功通信的时刻(0 = 本次会话还没成功过) */
export const netLastOkAt = ref(0)
/** 连续失败次数 */
export const netFailCount = ref(0)
/** 最后一次失败的原因(给遮罩层展示) */
export const netLastReason = ref('')
/** 判定离线的那一刻(0 = 未离线);遮罩层用它算「已断开多久」 */
export const netLostAt = ref(0)

export function isOnline(): boolean {
  return netPhase.value !== 'offline'
}

export function isOffline(): boolean {
  return netPhase.value === 'offline'
}

/** 任何一次「确实到达了服务端」的通信都调它(含 4xx/5xx —— 服务端活着即在线) */
export function reportNetOk(now = Date.now()): void {
  netPhase.value = 'online'
  netLastOkAt.value = now
  netFailCount.value = 0
  netLastReason.value = ''
  netLostAt.value = 0
}

/** fetch 本身抛错时调它。到阈值才翻成 offline,翻之前只是记一笔 */
export function reportNetFail(reason: string, now = Date.now()): void {
  netFailCount.value += 1
  netLastReason.value = reason
  if (netFailCount.value >= OFFLINE_FAIL_THRESHOLD) {
    // 只在自己那次「由在线翻离线」的瞬间打时间戳:持续失败不刷新它,
    // 否则遮罩上的「已断开 X 秒」会一直回到 0,看不出真的断了多久。
    if (netPhase.value !== 'offline') netLostAt.value = now
    netPhase.value = 'offline'
  }
}

/** 测试钩子:清回 idle,让每个用例从白纸开始 */
export function resetNet(): void {
  netPhase.value = 'idle'
  netLastOkAt.value = 0
  netFailCount.value = 0
  netLastReason.value = ''
  netLostAt.value = 0
}
