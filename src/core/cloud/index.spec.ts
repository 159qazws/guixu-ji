import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { freshStores } from '@/utils/test-setup'
import { getCloudProvider, setCloudBaseUrl, setCloudProvider } from './index'
import { createHttpProvider } from './httpProvider'
import { createMockProvider } from './mockProvider'
import { AUTO_PUSH_MS, useCloud } from '@/stores/cloud'
import { usePlayer } from '@/stores/player'

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body
  } as unknown as Response
}

afterEach(() => {
  setCloudProvider(null)
  setCloudBaseUrl(null)
})

describe('provider 选择', () => {
  beforeEach(() => { freshStores() })

  it('未配 baseUrl → mock(完全离线)', async () => {
    const p = getCloudProvider()
    const h = await p.health()
    expect(h.mode).toBe('mock')
  })

  it('配了 baseUrl → http(走注入的 fetch)', async () => {
    const calls: string[] = []
    const fakeFetch = (url: string) => {
      calls.push(url)
      return Promise.resolve(jsonResponse({ ok: true, mode: 'server', time: 1 }))
    }
    setCloudProvider(createHttpProvider('https://example.test', fakeFetch))
    const h = await getCloudProvider().health()
    expect(h.mode).toBe('server')
    expect(calls[0]).toBe('https://example.test/api/health')
  })
})

describe('云功能关闭时零网络请求', () => {
  beforeEach(() => { freshStores() })

  it('disabled:所有动作早退,fetch 一次未被调用', async () => {
    const calls: string[] = []
    const fakeFetch = (url: string) => {
      calls.push(url)
      return Promise.resolve(jsonResponse({}))
    }
    setCloudProvider(createHttpProvider('https://example.test', fakeFetch))
    const cloud = useCloud()
    expect(cloud.enabled).toBe(false)

    await cloud.loginGuest()
    await cloud.uploadNow()
    await cloud.downloadNow()
    await cloud.syncNow()
    await cloud.loadLeaderboard('tower')
    await cloud.submitScore()
    await cloud.startTapLogin()
    await cloud.autoTapMiniLogin()

    expect(calls).toEqual([])
  })

  it('enabled 后才真正发起请求', async () => {
    const calls: string[] = []
    const fakeFetch = (url: string) => {
      calls.push(url)
      if (url.includes('/auth/guest')) {
        return Promise.resolve(jsonResponse({
          sessionToken: 't1', userId: 'u1', kind: 'guest',
          profile: { nickname: '云友', avatar: '', createdAt: 1 }
        }))
      }
      return Promise.resolve(jsonResponse({}))
    }
    setCloudProvider(createHttpProvider('https://example.test', fakeFetch))
    const cloud = useCloud()
    cloud.setEnabled(true)

    const r = await cloud.loginGuest()
    expect(r.ok).toBe(true)
    expect(cloud.loggedIn).toBe(true)
    expect(calls.some((u) => u.includes('/auth/guest'))).toBe(true)
  })

  it('容器内一键登录:enabled + tap.login 取码 → 换回 tap 会话', async () => {
    const calls: string[] = []
    const fakeFetch = (url: string) => {
      calls.push(url)
      if (url.includes('/auth/tap/mini')) {
        return Promise.resolve(jsonResponse({
          sessionToken: 't2', userId: 'u2', kind: 'tap',
          profile: { nickname: '道友', avatar: '', createdAt: 1 }
        }))
      }
      return Promise.resolve(jsonResponse({}))
    }
    setCloudProvider(createHttpProvider('https://example.test', fakeFetch))
    const g = globalThis as unknown as { tap?: unknown }
    g.tap = { login: (o: { success: (r: { code: string }) => void }) => o.success({ code: 'mini-code' }) }
    try {
      const cloud = useCloud()
      cloud.setEnabled(true)
      const r = await cloud.autoTapMiniLogin()
      expect(r.ok).toBe(true)
      expect(cloud.session?.kind).toBe('tap')
      expect(calls.some((u) => u.includes('/auth/tap/mini'))).toBe(true)
    } finally {
      g.tap = undefined
    }
  })
})

describe('服务端胜覆盖前加确认(防「莫名其妙回档」)', () => {
  beforeEach(() => { freshStores() })

  const SERVER_TS = 9_999_999_999_999

  /** 云端档:player 分片里是大境界(5 层),用来跟本机对比 */
  function serverSave() {
    return {
      savedAt: SERVER_TS,
      bundle: {
        magic: 'guixu-save',
        version: '1.0.0',
        savedAt: SERVER_TS,
        shards: {
          player: JSON.stringify({
            major: 5,
            sub: 1,
            reincarnation: { count: 0, daoFruit: 0, talentIds: [], insight: 0, lives: [] }
          })
        }
      }
    }
  }

  function mountProvider(opts: { conflictPut?: boolean } = {}) {
    const calls: string[] = []
    const fakeFetch = (url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET'
      calls.push(`${method} ${url}`)
      if (url.includes('/save')) {
        if (method === 'PUT') {
          return Promise.resolve(jsonResponse(
            opts.conflictPut ? { conflict: true, serverSavedAt: SERVER_TS } : { ok: true, savedAt: SERVER_TS, size: 1 }
          ))
        }
        return Promise.resolve(jsonResponse(serverSave()))
      }
      return Promise.resolve(jsonResponse({}))
    }
    setCloudProvider(createHttpProvider('https://example.test', fakeFetch))
    return calls
  }

  function login(cloud: ReturnType<typeof useCloud>) {
    cloud.setEnabled(true)
    cloud.session = { token: 't', userId: 'u', kind: 'guest', profile: { nickname: '', avatar: '', createdAt: 0 } }
  }

  it('本机有进度 + 服务端更新 => 落 pendingAdopt,本机不被覆盖、也不上推', async () => {
    const calls = mountProvider()
    const cloud = useCloud()
    login(cloud)
    cloud.serverStamp = SERVER_TS - 1 // 本机见过的服务端版本落后 => 判定服务端胜(adopt)

    const player = usePlayer()
    player.major = 3
    player.sub = 4
    await nextTick() // 让持久化订阅把 player 分片推进待写队列

    const r = await cloud.adoptAuthority()
    expect(r.deferred).toBe(true)
    expect(cloud.pendingAdopt?.local.major).toBe(3)
    expect(cloud.pendingAdopt?.remote.major).toBe(5)
    expect(player.major).toBe(3) // 本机进度纹丝不动
    expect(calls.some((c) => c.startsWith('PUT'))).toBe(false)
  })

  it('本机空档(换设备首登)=> 直接采纳,不弹确认', async () => {
    mountProvider({ conflictPut: true }) // serverStamp 默认 0 => 先 push,撞冲突 => 拉最新 => 采纳
    const cloud = useCloud()
    login(cloud)
    const player = usePlayer()
    player.major = 0
    player.sub = 0
    await nextTick()

    const r = await cloud.adoptAuthority()
    expect(r.deferred).toBeFalsy()
    expect(cloud.pendingAdopt).toBeNull()
    expect(player.major).toBe(5)
  })

  it('玩家确认 => 采纳云端覆盖本机并清待确认', async () => {
    mountProvider()
    const cloud = useCloud()
    login(cloud)
    cloud.serverStamp = SERVER_TS - 1
    const player = usePlayer()
    player.major = 3
    await nextTick()

    await cloud.adoptAuthority()
    expect(cloud.pendingAdopt).toBeTruthy()

    const r = cloud.confirmAdopt()
    expect(r.ok).toBe(true)
    expect(cloud.pendingAdopt).toBeNull()
    expect(player.major).toBe(5)
  })

  it('玩家保留本机 => 清待确认并上推本机档', async () => {
    const calls = mountProvider()
    const cloud = useCloud()
    login(cloud)
    cloud.serverStamp = SERVER_TS - 1
    const player = usePlayer()
    player.major = 3
    await nextTick()

    await cloud.adoptAuthority()
    const r = await cloud.discardAdopt()
    expect(r.ok).toBe(true)
    expect(cloud.pendingAdopt).toBeNull()
    expect(player.major).toBe(3)
    expect(calls.some((c) => c.startsWith('PUT'))).toBe(true)
  })
})

describe('版本号基准跟随账号(登出不丢)', () => {
  beforeEach(() => { freshStores() })

  it('登出保留 serverStamp;同账号重登沿用基准,不再退化成无条件上推', async () => {
    setCloudProvider(createMockProvider())
    const cloud = useCloud()
    cloud.setEnabled(true)

    await cloud.loginGuest()
    const uid = cloud.session!.userId
    cloud.serverStamp = 777

    cloud.logout()
    expect(cloud.serverStamp).toBe(777) // 登出不再清零

    // 同一台设备 => 同一游客账号:基准沿用,不丢
    await cloud.loginGuest()
    expect(cloud.session!.userId).toBe(uid)
    expect(cloud.serverStamp).toBe(777)
  })
})

describe('存档自动上云(退出推一次 + 定时推)', () => {
  beforeEach(() => { freshStores() })

  /** 假 provider:记录调用,PUT /save 回执可定制 */
  function mountPut(res: Record<string, unknown> = { ok: true, savedAt: 111, size: 1 }) {
    const calls: string[] = []
    const fakeFetch = (url: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? 'GET'} ${url}`)
      return Promise.resolve(jsonResponse(res))
    }
    setCloudProvider(createHttpProvider('https://example.test', fakeFetch))
    return calls
  }

  function login(cloud: ReturnType<typeof useCloud>) {
    cloud.setEnabled(true)
    cloud.session = { token: 't', userId: 'u', kind: 'guest', profile: { nickname: '', avatar: '', createdAt: 0 } }
  }

  it('关云(单机)时 pushQuiet 一次请求都不发', async () => {
    const calls = mountPut()
    expect(await useCloud().pushQuiet()).toBe(false)
    expect(calls).toEqual([])
  })

  it('开云 + 已登录:pushQuiet 推送一次存档并记下同步时刻与版本号', async () => {
    const calls = mountPut()
    const cloud = useCloud()
    login(cloud)
    expect(await cloud.pushQuiet()).toBe(true)
    expect(calls.some((c) => c.startsWith('PUT') && c.includes('/save'))).toBe(true)
    expect(cloud.lastSyncAt).toBeGreaterThan(0)
    expect(cloud.serverStamp).toBe(111)
  })

  it('云端被人动过 => 静默跳过,不写 conflict、不抛错', async () => {
    mountPut({ conflict: true, serverSavedAt: 999 })
    const cloud = useCloud()
    login(cloud)
    expect(await cloud.pushQuiet()).toBe(false)
    expect(cloud.conflict).toBeNull()
  })

  it('定时上传:startAutoPush 后按间隔自动推,stopAutoPush 之后不再推', async () => {
    vi.useFakeTimers()
    try {
      const calls = mountPut()
      const cloud = useCloud()
      login(cloud)
      cloud.startAutoPush()
      await vi.advanceTimersByTimeAsync(AUTO_PUSH_MS + 10)
      expect(calls.some((c) => c.startsWith('PUT'))).toBe(true)
      cloud.stopAutoPush()
      const n = calls.length
      await vi.advanceTimersByTimeAsync(AUTO_PUSH_MS * 2)
      expect(calls.length).toBe(n)
    } finally {
      vi.useRealTimers()
    }
  })

  it('关云即停表:回单机后定时上传不再发请求', async () => {
    vi.useFakeTimers()
    try {
      const calls = mountPut()
      const cloud = useCloud()
      login(cloud)
      cloud.startAutoPush()
      cloud.setEnabled(false)
      await vi.advanceTimersByTimeAsync(AUTO_PUSH_MS * 2)
      expect(calls).toEqual([])
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('战令任务领取(先对齐本机日/周账,再走权威链)', () => {
  beforeEach(() => { freshStores() })

  /** 假 provider:按 URL 分派回执,记录调用与请求体 */
  function mountAct() {
    const calls: string[] = []
    const bodies: string[] = []
    const fakeFetch = (url: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? 'GET'} ${url}`)
      bodies.push(String(init?.body ?? ''))
      if (url.includes('/save')) {
        return Promise.resolve(jsonResponse({ ok: true, savedAt: 111, size: 1 }))
      }
      return Promise.resolve(jsonResponse({
        ok: true, action: 'season.taskClaim', result: { ok: true, reason: '', gain: 25 },
        shards: {}, feedback: null, savedAt: 222, serverNow: 222, advanced: false,
      }))
    }
    setCloudProvider(createHttpProvider('https://example.test', fakeFetch))
    const cloud = useCloud()
    cloud.setEnabled(true)
    cloud.session = { token: 't', userId: 'u', kind: 'guest', profile: { nickname: '', avatar: '', createdAt: 0 } }
    return { cloud, calls, bodies }
  }

  it('在线:先 PUT /save 把本机日/周账推上权威侧,再 POST /act 发领取意图', async () => {
    const { cloud, calls, bodies } = mountAct()
    const r = await cloud.claimSeasonTask('st_d_boss')
    expect(r).toEqual({ ok: true, reason: '', gain: 25 })
    expect(calls.some((c) => c.startsWith('PUT') && c.includes('/save'))).toBe(true)
    const actAt = calls.findIndex((c) => c.includes('/act'))
    expect(actAt).toBeGreaterThan(-1)
    expect(bodies[actAt]).toContain('season.taskClaim')
    // 权威链在后:先对齐再裁定
    expect(calls.findIndex((c) => c.includes('/save'))).toBeLessThan(actAt)
  })

  it('离线(单机):零网络请求,直接走本地 claimTask', async () => {
    const calls: string[] = []
    setCloudProvider(createHttpProvider('https://example.test', (url, init) => {
      calls.push(`${init?.method ?? 'GET'} ${url}`)
      return Promise.resolve(jsonResponse({ ok: true }))
    }))
    const cloud = useCloud()
    cloud.setEnabled(false)
    const r = await cloud.claimSeasonTask('st_d_boss')
    expect(r.ok).toBe(false)
    expect(calls).toEqual([])
  })
})
