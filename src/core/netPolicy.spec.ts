import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { setCloudProvider } from './cloud'
import { createHttpProvider } from './cloud/httpProvider'
import { gameMode, isSinglePlayer, netChannelAllowed, setGameMode, SINGLE_PLAYER_CHANNELS } from './netPolicy'
import { useCloud } from '@/stores/cloud'
import { useMail } from '@/stores/mail'
import { useSocial } from '@/stores/social'

// 单机模式的**出网门禁**:
//   · 白名单为 save-upload(手动上传云存档)、chat(仙友)、leaderboard-read(榜单只读);
//   · 其余通道(心跳 / 自动上云 / 服务端裁定 / 远程配置 / 版本闸 / 榜单上报 /
//     赛季 / 世界 BOSS / 云端邮件)一律不出网,且不能拿云端档覆盖本机;
//   · 在线模式(VITE_GAME_MODE=online)仍全放行 —— 旧链路原样保留。

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

function jsonResponse(body: unknown, status = 200): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as unknown as Response
}

function fakeFetch(handler: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  const calls: { url: string; method: string; body: unknown }[] = []
  const impl: FetchLike = (url: string, init?: RequestInit) => {
    calls.push({ url, method: init?.method ?? 'GET', body: init?.body ? JSON.parse(String(init.body)) : undefined })
    return Promise.resolve(handler(url, init))
  }
  return { calls, impl }
}

function loggedIn(cloud: ReturnType<typeof useCloud>) {
  cloud.setEnabled(true)
  cloud.session = { token: 't', userId: 'u', kind: 'guest', profile: { nickname: '', avatar: '', createdAt: 0 } }
}

beforeEach(() => {
  freshStores()
  setGameMode('single')
})

afterEach(() => {
  setCloudProvider(null)
  setGameMode('online') // 交还给 test-setup 的默认(旧在线用例)
})

describe('联网通道白名单', () => {
  it('单机模式放行「上传云存档」「仙友聊天」「榜单只读」', () => {
    expect(gameMode()).toBe('single')
    expect(isSinglePlayer()).toBe(true)
    expect(netChannelAllowed('save-upload')).toBe(true)
    expect(netChannelAllowed('chat')).toBe(true)
    expect(netChannelAllowed('leaderboard-read')).toBe(true)
    for (const ch of ['authority', 'leaderboard', 'mail', 'config', 'version', 'season', 'worldboss', 'presence'] as const) {
      expect(netChannelAllowed(ch)).toBe(false)
    }
    expect(SINGLE_PLAYER_CHANNELS).toEqual(['save-upload', 'chat', 'leaderboard-read'])
  })

  it('在线模式全放行(旧链路不回退)', () => {
    setGameMode('online')
    expect(isSinglePlayer()).toBe(false)
    for (const ch of ['authority', 'leaderboard-read', 'leaderboard', 'mail', 'config', 'version', 'season', 'worldboss', 'presence'] as const) {
      expect(netChannelAllowed(ch)).toBe(true)
    }
  })

  it('单机模式:即便开着云 + 已登录,也不要求在线', () => {
    const cloud = useCloud()
    loggedIn(cloud)
    expect(cloud.requireOnline).toBe(false)
    expect(cloud.singlePlayer).toBe(true)
  })
})

describe('单机模式:非白名单通道零请求', () => {
  it('配置 / 版本 / 榜单上报 / 赛季 / 世界 BOSS / 邮件 / 下载同步 / 权威裁定全部早退', async () => {
    const { calls, impl } = fakeFetch(() => jsonResponse({ ok: true, entries: [], config: {}, flags: {} }))
    setCloudProvider(createHttpProvider('https://example.test', impl))

    const cloud = useCloud()
    loggedIn(cloud)
    const mail = useMail()

    expect(await cloud.loadRemoteConfig()).toEqual([])
    await cloud.checkVersion()
    expect((await cloud.submitScore()).ok).toBe(false)
    expect(await cloud.getWorldBoss()).toBeNull()
    expect(await cloud.getSeason()).toBeNull()
    expect((await cloud.downloadNow()).reason).toBe('单机模式仅支持上传云存档')
    expect((await cloud.syncNow()).reason).toBe('单机模式仅支持上传云存档')
    expect((await cloud.adoptAuthority()).action).toBe('skip')
    expect((await mail.refresh()).reason).toBe('单机模式不收取云端邮件')

    // 动作裁定与离线结算:走本地实现,不发意图 / 不改云端
    const local = await cloud.act('market.buy', { key: 'x' }, () => 'local')
    expect(local).toBe('local')
    const settle = await cloud.settleOffline(Date.now())
    expect(settle.source).toBe('local')

    // 后台自动上云 / 心跳:静默,不出发
    expect(await cloud.pushQuiet()).toBe(false)

    expect(calls).toEqual([])
    expect(cloud.leaderboard).toBeNull()
    expect(cloud.leaderboardState).toBe('idle')
  })

  it('单机模式榜单只读:有网就真实请求并展示', async () => {
    const { calls, impl } = fakeFetch(() => jsonResponse({
      entries: [{ rank: 1, userId: 'u1', name: '云上客', value: 12, power: 345, realmIdx: 7 }]
    }))
    setCloudProvider(createHttpProvider('https://example.test', impl))

    const cloud = useCloud() // 不开云、不登录:公开榜只读不应被这两道闸拦
    await cloud.loadLeaderboard('tower')

    expect(calls).toHaveLength(1)
    expect(calls[0]).toMatchObject({ url: 'https://example.test/api/leaderboard?metric=tower&limit=50', method: 'GET' })
    expect(cloud.leaderboardState).toBe('idle')
    expect(cloud.leaderboard?.entries).toHaveLength(1)
  })

  it('断网时不发请求、清空旧榜并标 offline', async () => {
    const { calls, impl } = fakeFetch(() => jsonResponse({ entries: [] }))
    setCloudProvider(createHttpProvider('https://example.test', impl))
    const cloud = useCloud()
    await cloud.loadLeaderboard('tower')
    expect(cloud.leaderboard).not.toBeNull()

    // Node 20 没有全局 navigator（Node 21+ 才有）；CI 跑在 Node 20，测试自己补一个最小替身。
    // 这里刻意不依赖 happy-dom 是否注入了 navigator：只钉住 store 会读的 onLine 一个字段。
    const hadNavigator = 'navigator' in globalThis
    if (!hadNavigator) {
      Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { onLine: true } })
    }
    const nav = globalThis.navigator as unknown as { onLine?: boolean }
    const desc = Object.getOwnPropertyDescriptor(nav, 'onLine')
    Object.defineProperty(nav, 'onLine', { configurable: true, value: false })
    try {
      await cloud.loadLeaderboard('tower')
      expect(calls).toHaveLength(1) // 只有前一次成功请求
      expect(cloud.leaderboard).toBeNull()
      expect(cloud.leaderboardState).toBe('offline')
    } finally {
      if (desc) Object.defineProperty(nav, 'onLine', desc)
      else delete nav.onLine
      if (!hadNavigator) delete (globalThis as unknown as { navigator?: unknown }).navigator
    }
  })

  it('请求失败时清空旧榜,不把旧数据留在页面上', async () => {
    let fail = false
    const { impl } = fakeFetch(() => {
      if (fail) throw new TypeError('Failed to fetch')
      return jsonResponse({ entries: [{ rank: 1, userId: 'u1', name: '云上客', value: 12, power: 345, realmIdx: 7 }] })
    })
    setCloudProvider(createHttpProvider('https://example.test', impl))
    const cloud = useCloud()
    await cloud.loadLeaderboard('tower')
    expect(cloud.leaderboard).not.toBeNull()

    fail = true
    await cloud.loadLeaderboard('power')
    expect(cloud.leaderboard).toBeNull()
    expect(cloud.leaderboardState).toBe('error')
    // 浏览器 CORS/断网时只抛 TypeError: Failed to fetch，别把英文技术串甩给玩家。
    expect(cloud.lastError).toBe('网络或榜单服务暂不可用')
  })

  it('上传云存档仍联网:强制覆盖(不带 baseStamp),且按下即开启联网', async () => {
    const { calls, impl } = fakeFetch((url) => {
      if (url.endsWith('/api/save')) return jsonResponse({ savedAt: 1234, size: 10 })
      return jsonResponse({}, 404)
    })
    setCloudProvider(createHttpProvider('https://example.test', impl))

    const cloud = useCloud()
    cloud.setEnabled(false) // 从未拨过云开关
    cloud.session = { token: 't', userId: 'u', kind: 'guest', profile: { nickname: '', avatar: '', createdAt: 0 } }

    const r = await cloud.uploadNow()
    expect(r.ok).toBe(true)
    expect(cloud.enabled).toBe(true) // ensureNetwork:白名单动作按需联网
    expect(calls).toHaveLength(1)
    expect(calls[0]).toMatchObject({ url: 'https://example.test/api/save', method: 'PUT' })
    expect((calls[0].body as { baseStamp?: number }).baseStamp).toBeUndefined()
  })
})

describe('单机模式:仙友聊天仍可用', () => {
  it('有会话即可聊天(不要求先开云开关)', () => {
    const cloud = useCloud()
    cloud.session = { token: 't', userId: 'u', kind: 'guest', profile: { nickname: '', avatar: '', createdAt: 0 } }
    expect(useSocial().usable).toBe(true)
    expect(useSocial().reasonIfBlocked).toBe('')
  })

  it('未登录时给登录引导,不发请求', () => {
    const social = useSocial()
    expect(social.usable).toBe(false)
    expect(social.reasonIfBlocked).toContain('登录')
  })
})
