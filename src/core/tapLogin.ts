/*
 * TapTap 小游戏容器内一键登录(tap.login)适配层。
 *
 * ── 契约(官方 minigameapidoc:小游戏 API → tap.login)──
 *   tap.login({ timeout?, success, fail, complete })
 *   · **不支持 Promise 风格调用** —— 只能挂回调,所以这里把它包成 Promise 给上层;
 *   · success(res).code —— 一次性登录凭证,有效期 5 分钟;
 *   · fail(err).errMsg / err.errno。
 *   code 必须交服务端 auth.code2Session 换 openid/unionid/session_key;
 *   session_key 是加密签名密钥,官方要求**只留在服务端**,客户端不碰也拿不到。
 *
 * ── 降级纪律(与 ads.ts 同一套)──
 * 不在 TapTap 容器、或容器没提供 tap.login,一律按「不可用」处理:
 * 不弹窗、不抛错,由调用方静默跳过(退回游客登录 / 扫码)。
 * 因此本地跑起来看不出差别,要看效果必须真机进 TapTap 容器。
 */
import { tapGlobal } from './tapHost'

/** success 回调的 res —— 官方只承诺 code 有意义 */
interface TapLoginRes { code?: string }

/** fail 回调的 err */
interface TapLoginErr { errMsg?: string; errno?: number }

/** 容器是否提供 tap.login(设置页据此决定是否显示一键登录入口) */
export function tapMiniLoginSupported(): boolean {
  return typeof tapGlobal()?.login === 'function'
}

/**
 * 环境自检:给设置页显示事实用,便于真机上区分
 * 「没进容器」与「进了容器但内核没给登录能力」—— 两种情况要查的地方不同。
 */
export function tapMiniLoginEnvironment(): { inTapTap: boolean; hasLogin: boolean } {
  const host = tapGlobal()
  return { inTapTap: host !== null, hasLogin: typeof host?.login === 'function' }
}

/** 默认超时:自动静默登录不能挂死,给内核一个上限,自己也留一道保险 */
const DEFAULT_TIMEOUT_MS = 10_000

/**
 * 取一次性登录凭证 code。
 *
 * 成功 → code 字符串;失败(用户取消 / 容器不支持 / 超时 / 内核抛错) → null。
 * **永不 reject** —— 调用方只判真假,不必写 try/catch。
 */
export function requestTapLoginCode(timeoutMs = DEFAULT_TIMEOUT_MS): Promise<string | null> {
  const host = tapGlobal()
  const login = host?.login
  if (typeof login !== 'function') return Promise.resolve(null)
  const wait = Math.max(1000, timeoutMs)

  return new Promise<string | null>((resolve) => {
    let done = false
    const settle = (code: string | null) => {
      if (done) return
      done = true
      resolve(code)
    }
    // 自己再兜一道超时:官方 timeout 由内核实现,但内核某些版本在用户不操作时
    // 既不 success 也不 fail —— 不留保险就会一直挂着,静默登录尤其不能挂。
    const timer = setTimeout(() => settle(null), wait)

    try {
      login.call(host, {
        timeout: wait,
        success: (res: TapLoginRes) => {
          clearTimeout(timer)
          settle(typeof res?.code === 'string' && res.code ? res.code : null)
        },
        fail: (_err: TapLoginErr) => {
          clearTimeout(timer)
          settle(null)
        },
        complete: () => clearTimeout(timer)
      })
    } catch {
      clearTimeout(timer)
      settle(null)
    }
  })
}
