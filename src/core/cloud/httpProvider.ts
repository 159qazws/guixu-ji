import type {
  ActPayload, ActResponse, CalendarResult, ChatResult, ChatSendResult, CloudProvider, FriendBookResult, GuestAuthResult,
  HealthResult, LeaderboardMetric, LeaderboardResult, LeaderboardSubmit, MailboxResult, MailClaimResult,
  MeResult, PutSaveResult, SeasonResult, ServerSave, SettleOfflinePayload, SettleOfflineResponse, SocialPlayer,
  TapDeviceStart, TapPollResult, WorldBossResult
} from './types'
import type { SaveBundle } from '@/utils/save'
import type { ReleaseInfo } from '@/data/release'
import { reportNetFail, reportNetOk } from '@/core/net'

// 真实服务端 provider:严格按固定 API 契约走 fetch,baseUrl 可配。
// 只在「云功能开启且配了 baseUrl」时才会被构造,故单机玩家永远不会触发网络。

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

interface CallOpts {
  token?: string
  body?: unknown
  /** 超时上限：到点就让 fetch 抛 AbortError，调用方据此判网络不可达（避免加载动画无限转） */
  timeoutMs?: number
}

/**
 * @param baseUrl 形如 https://api.example.com,内部拼 /api 前缀
 * @param fetchImpl 注入的 fetch(测试用);不传则用运行时 globalThis.fetch
 */
export function createHttpProvider(baseUrl: string, fetchImpl?: FetchLike): CloudProvider {
  const base = baseUrl.replace(/\/+$/, '')
  const doFetch = (): FetchLike => fetchImpl ?? (globalThis.fetch as unknown as FetchLike)

  async function call(method: string, path: string, opts: CallOpts = {}): Promise<Response> {
    const headers: Record<string, string> = { Accept: 'application/json' }
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json'
    if (opts.token) headers['Authorization'] = `Bearer ${opts.token}`
    const f = doFetch()
    if (typeof f !== 'function') throw new Error('当前环境不支持网络请求')
    try {
      // 老内核可能没有 AbortSignal.timeout：没有就不带 signal，仍由调用方的 catch 兜底。
      const timeout = opts.timeoutMs && typeof AbortSignal.timeout === 'function'
        ? AbortSignal.timeout(opts.timeoutMs)
        : undefined
      const res = await f(`${base}/api${path}`, {
        method,
        headers,
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
        signal: timeout
      })
      // 拿到 Response 就算「到达了服务端」—— 4xx/5xx 说明服务端活着,仍然是「在线」;
      // 存活态在这里翻正,任何一次用户动作都能顺带把断线状态救回来。
      reportNetOk()
      return res
    } catch (e) {
      // 只有 fetch 本身抛错(DNS/断网/被拦截)才算断网。
      // 业务错误是 payload() 里按状态码抛的,走不到这里,不会被误记成断网。
      reportNetFail(e instanceof Error && e.message ? e.message : '网络不可达')
      throw e
    }
  }

  async function payload<T>(res: Response): Promise<T> {
    if (!res.ok) {
      let reason = res.status === 402 ? '服务暂不可用' : `请求失败(${res.status})`
      try {
        const body = (await res.json()) as { error?: string }
        if (body && typeof body.error === 'string') reason = body.error
      } catch {
        // 回执不是 JSON:沿用状态码文案
      }
      throw new Error(reason)
    }
    return (await res.json()) as T
  }

  return {
    async health(): Promise<HealthResult> {
      return payload<HealthResult>(await call('GET', '/health'))
    },
    async guestLogin(deviceId: string): Promise<GuestAuthResult> {
      return payload<GuestAuthResult>(await call('POST', '/auth/guest', { body: { deviceId } }))
    },
    async tapDeviceStart(): Promise<TapDeviceStart> {
      return payload<TapDeviceStart>(await call('POST', '/auth/tap/device'))
    },
    async tapDevicePoll(deviceCode: string): Promise<TapPollResult> {
      return payload<TapPollResult>(await call('GET', `/auth/tap/poll?deviceCode=${encodeURIComponent(deviceCode)}`))
    },
    async tapMiniLogin(code: string): Promise<GuestAuthResult> {
      return payload<GuestAuthResult>(await call('POST', '/auth/tap/mini', { body: { code } }))
    },
    async me(token: string): Promise<MeResult> {
      return payload<MeResult>(await call('GET', '/me', { token }))
    },
    async putSave(token: string, body: { bundle: SaveBundle; savedAt: number; baseStamp?: number }): Promise<PutSaveResult> {
      return payload<PutSaveResult>(await call('PUT', '/save', { token, body }))
    },
    async getSave(token: string): Promise<ServerSave | null> {
      const res = await call('GET', '/save', { token })
      if (res.status === 404) return null
      return payload<ServerSave>(res)
    },
    async postLeaderboard(token: string, body: LeaderboardSubmit): Promise<{ ok: boolean; rank?: number }> {
      return payload<{ ok: boolean; rank?: number }>(await call('POST', '/leaderboard', { token, body }))
    },
    async getLeaderboard(metric: LeaderboardMetric, limit: number): Promise<LeaderboardResult> {
      const q = `?metric=${encodeURIComponent(metric)}&limit=${encodeURIComponent(String(limit))}`
      return payload<LeaderboardResult>(await call('GET', `/leaderboard${q}`, { timeoutMs: 8000 }))
    },
    async settleOffline(token: string, body: SettleOfflinePayload): Promise<SettleOfflineResponse> {
      return payload<SettleOfflineResponse>(await call('POST', '/settle/offline', { token, body }))
    },
    /**
     * 动作裁定(P3)。
     *
     * 200 直接是 ActResponse(含 ok:false 的「动作失败但服务端活着」);
     * 400 有两类语义,必须在抛错之前分开:
     *   · unknown_action —— 服务端不认识这个动作(客户端比服务端新)⇒ 标 unsupported,
     *     调用方据此退回本地实现(过渡期安全阀);
     *   · 其余(no_save / invalid_action)—— 是真正的业务失败,原样交回,不退回本地。
     * 401 等仍走上报「服务端活着但拒绝会话」的常规错误路径。
     */
    async act(token: string, body: ActPayload): Promise<ActResponse> {
      const res = await call('POST', '/act', { token, body })
      if (res.status === 200) return (await res.json()) as ActResponse
      if (res.status === 400) {
        let err = ''
        try {
          err = String(((await res.json()) as { error?: unknown }).error ?? '')
        } catch {
          // 回执不是 JSON:留给下面的兜底文案
        }
        return {
          ok: false,
          action: body.action,
          reason: err || '请求失败(400)',
          unsupported: err === 'unknown_action'
        }
      }
      return payload<ActResponse>(res)
    },
    async getConfig(): Promise<{ config: Record<string, number>; flags?: Record<string, boolean> }> {
      return payload<{ config: Record<string, number>; flags?: Record<string, boolean> }>(await call('GET', '/config'))
    },
    async getVersion(client: string): Promise<ReleaseInfo> {
      return payload<ReleaseInfo>(await call('GET', `/version?client=${encodeURIComponent(client)}`))
    },
    async getMailbox(token: string): Promise<MailboxResult> {
      return payload<MailboxResult>(await call('GET', '/mail', { token }))
    },
    async claimMail(token: string, id: string): Promise<MailClaimResult> {
      return payload<MailClaimResult>(await call('POST', '/mail/claim', { token, body: { id } }))
    },
    async getFriends(token: string): Promise<FriendBookResult> {
      return payload<FriendBookResult>(await call('GET', '/social/friends', { token }))
    },
    async searchPlayers(token: string, q: string): Promise<{ entries: SocialPlayer[] }> {
      return payload<{ entries: SocialPlayer[] }>(
        await call('GET', `/social/players?q=${encodeURIComponent(q)}`, { token })
      )
    },
    async requestFriend(token: string, userId: string): Promise<FriendBookResult> {
      return payload<FriendBookResult>(await call('POST', '/social/friend/request', { token, body: { userId } }))
    },
    async acceptFriend(token: string, userId: string): Promise<FriendBookResult> {
      return payload<FriendBookResult>(await call('POST', '/social/friend/accept', { token, body: { userId } }))
    },
    async rejectFriend(token: string, userId: string): Promise<FriendBookResult> {
      return payload<FriendBookResult>(await call('POST', '/social/friend/reject', { token, body: { userId } }))
    },
    async removeFriend(token: string, userId: string): Promise<FriendBookResult> {
      return payload<FriendBookResult>(await call('POST', '/social/friend/remove', { token, body: { userId } }))
    },
    async getChat(token: string, channel: string): Promise<ChatResult> {
      return payload<ChatResult>(await call('GET', `/social/chat?channel=${encodeURIComponent(channel)}`, { token }))
    },
    async sendChat(token: string, channel: string, text: string): Promise<ChatSendResult> {
      return payload<ChatSendResult>(await call('POST', '/social/chat', { token, body: { channel, text } }))
    },
    async gift(token: string, userId: string, amount: number): Promise<FriendBookResult> {
      return payload<FriendBookResult>(await call('POST', '/social/gift', { token, body: { userId, amount } }))
    },
    async getWorldBoss(token: string): Promise<WorldBossResult> {
      return payload<WorldBossResult>(await call('GET', '/worldboss', { token }))
    },
    async getSeason(token: string): Promise<SeasonResult> {
      return payload<SeasonResult>(await call('GET', '/season', { token }))
    },
    async getCalendar(): Promise<CalendarResult> {
      return payload<CalendarResult>(await call('GET', '/calendar'))
    }
  }
}
