import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { setCloudProvider } from './index'
import { createHttpProvider } from './httpProvider'
import { createMockProvider } from './mockProvider'
import { useCloud } from '@/stores/cloud'
import { useGame } from '@/stores/game'

// 云离线结算编排的客户端纪律:
//   · 云功能关闭 / 未登录 => 走本地结算,**零网络请求**(假 fetch 断言 0 次);
//   · 服务端不可达 / 报错 => **降级本地结算**(取消强制在线:断线仍可本地游玩),
//     source='local'、summary 为本地结算结果;重连后由 adoptAuthority / pushQuiet 对账;
//   · 服务端成功 => 走云端权威,把 writes 回放落回 store。

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

function jsonResponse(body: unknown, status = 200): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as unknown as Response
}

/** 装一副假 fetch,记录所有请求 URL */
function fakeFetch(handler: (url: string) => Response | Promise<Response>) {
  const calls: string[] = []
  const impl: FetchLike = (url: string) => {
    calls.push(url)
    return Promise.resolve(handler(url))
  }
  return { calls, impl }
}

afterEach(() => { setCloudProvider(null) })

describe('云离线结算编排', () => {
  beforeEach(() => { freshStores() })

  it('云功能关闭 => 走本地结算,零网络请求', async () => {
    const { calls, impl } = fakeFetch(() => jsonResponse({}))
    setCloudProvider(createHttpProvider('https://example.test', impl))

    const cloud = useCloud()
    expect(cloud.enabled).toBe(false)

    const now = Date.now()
    useGame().startNow(now)
    useGame().lastActiveAt = now - 3600_000

    const r = await cloud.settleOffline(now)
    expect(r.source).toBe('local')
    expect(calls).toEqual([])
  })

  it('服务端不可达 => 降级本地结算(不再强制在线)', async () => {
    const impl = (() => { throw new Error('network down') }) as unknown as FetchLike
    setCloudProvider(createHttpProvider('https://example.test', impl))

    const cloud = useCloud()
    cloud.setEnabled(true)
    cloud.session = { token: 't', userId: 'u', kind: 'guest', profile: { nickname: '', avatar: '', createdAt: 0 } }

    const now = Date.now()
    useGame().startNow(now)
    useGame().lastActiveAt = now - 3600_000

    const r = await cloud.settleOffline(now)
    expect(r.source).toBe('local')
    expect(r.summary).toBeTruthy()
    expect(cloud.lastError).toBeTruthy()
  })

  it('服务端 5xx => 同样降级本地结算', async () => {
    const { impl } = fakeFetch(() => jsonResponse({ error: 'internal' }, 500))
    setCloudProvider(createHttpProvider('https://example.test', impl))

    const cloud = useCloud()
    cloud.setEnabled(true)
    cloud.session = { token: 't', userId: 'u', kind: 'guest', profile: { nickname: '', avatar: '', createdAt: 0 } }

    const now = Date.now()
    useGame().startNow(now)
    useGame().lastActiveAt = now - 3600_000

    const r = await cloud.settleOffline(now)
    expect(r.source).toBe('local')
    expect(r.summary).toBeTruthy()
  })

  it('云开关开着但未登录 => 仍走本地结算,零网络请求', async () => {
    const { calls, impl } = fakeFetch(() => jsonResponse({}))
    setCloudProvider(createHttpProvider('https://example.test', impl))

    const cloud = useCloud()
    cloud.setEnabled(true)
    expect(cloud.requireOnline).toBe(false)

    const now = Date.now()
    useGame().startNow(now)
    useGame().lastActiveAt = now - 3600_000

    const r = await cloud.settleOffline(now)
    expect(r.source).toBe('local')
    expect(calls).toEqual([])
  })

  it('服务端成功 => 走云端权威并回放 writes', async () => {
    const mock = createMockProvider()
    const auth = await mock.guestLogin('settle-dev')
    setCloudProvider(mock)

    const cloud = useCloud()
    cloud.setEnabled(true)
    cloud.session = { token: auth.sessionToken, userId: auth.userId, kind: 'guest', profile: auth.profile }

    const now = Date.now()
    useGame().startNow(now)
    useGame().lastActiveAt = now - 3600_000

    const r = await cloud.settleOffline(now)
    expect(r.source).toBe('cloud')
    expect(r.summary).toBeTruthy()
    expect(r.message).toBe('')
  })
})
