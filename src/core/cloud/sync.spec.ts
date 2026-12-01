import { beforeEach, describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import type { SaveBundle } from '@/utils/save'
import { planAuthority, planSync, pullSave, pushSave } from './sync'
import { createMockProvider } from './mockProvider'
import type { CloudProvider, Session } from './types'

function sessionOf(token: string, userId = 'u_test'): Session {
  return { token, userId, kind: 'guest', profile: { nickname: '测试', avatar: '', createdAt: 0 } }
}

describe('冲突判定(按 savedAt 取新)', () => {
  it('云端更新 → pull', () => {
    expect(planSync(1000, 2000).action).toBe('pull')
  })
  it('本地更新 → push', () => {
    expect(planSync(2000, 1000).action).toBe('push')
  })
  it('相等 → in-sync', () => {
    expect(planSync(1500, 1500).action).toBe('in-sync')
  })
  it('云端无档 → first-push', () => {
    expect(planSync(1000, null).action).toBe('first-push')
  })
})

// 权威判定(P2):基准是「本机记下的服务端版本号」,不是本地 savedAt。
// 服务端比「我上次见到的」更新 ⇒ 期间有人动过云档 ⇒ **服务端胜**(adopt),玩家没有否决权。
describe('权威判定(服务端胜,按服务端版本号)', () => {
  it('服务端无档 → first-push', () => {
    expect(planAuthority(null, 0)).toBe('first-push')
    expect(planAuthority(Number.NaN, 123)).toBe('first-push')
  })
  it('本机还没记过服务端版本 → 以本地为准上推(migration 期不夺玩家进度)', () => {
    expect(planAuthority(5000, 0)).toBe('push')
    expect(planAuthority(5000, Number.NaN)).toBe('push')
  })
  it('服务端比我上次见到的更新 → adopt(服务端胜)', () => {
    expect(planAuthority(2000, 1000)).toBe('adopt')
  })
  it('服务端没动过(相等)→ push', () => {
    expect(planAuthority(1000, 1000)).toBe('push')
  })
  it('服务端比我上次见到的更旧 → push', () => {
    expect(planAuthority(800, 1000)).toBe('push')
  })
})

describe('云存档 push / pull', () => {
  beforeEach(() => { freshStores() })

  it('push → pull 往返一致', async () => {
    const p = createMockProvider()
    const auth = await p.guestLogin('dev-roundtrip')
    const s = sessionOf(auth.sessionToken, auth.userId)
    const bundle: SaveBundle = { magic: 'guixu-save', version: '1.0.0', savedAt: 42, shards: { game: '{"started":true}' } }
    const pushed = await pushSave(p, s, bundle)
    expect(pushed.status).toBe('ok')
    const pulled = await pullSave(p, s)
    expect(pulled.status).toBe('ok')
    if (pulled.status === 'ok') {
      expect(pulled.bundle.magic).toBe('guixu-save')
      expect(pulled.bundle.shards.game).toBe('{"started":true}')
    }
  })

  it('基准版本落后于云端 → conflict;基准对齐则放行', async () => {
    const p = createMockProvider()
    const auth = await p.guestLogin('dev-conflict')
    const s = sessionOf(auth.sessionToken, auth.userId)
    const bundle: SaveBundle = { magic: 'guixu-save', version: '1.0.0', savedAt: 100, shards: {} }
    // 首次上传:拿回服务端版本号(服务端时钟,不再是客户端 savedAt)
    const first = await pushSave(p, s, bundle)
    expect(first.status).toBe('ok')
    const stamp = first.status === 'ok' ? first.savedAt : 0
    expect(stamp).toBeGreaterThan(100)
    // 拿一个过期的基准再推 → 判冲突,交回服务端版本号
    const r = await pushSave(p, s, bundle, stamp - 1)
    expect(r.status).toBe('conflict')
    if (r.status === 'conflict') expect(r.serverSavedAt).toBe(stamp)
    // 拿正确的基准推 → 放行
    const ok = await pushSave(p, s, bundle, stamp)
    expect(ok.status).toBe('ok')
  })

  it('坏档:validateImportPayload 失败 → invalid,且不写入任何分片', async () => {
    const p = createMockProvider()
    const auth = await p.guestLogin('dev-bad')
    const s = sessionOf(auth.sessionToken, auth.userId)
    // 绕过构造直接塞一个 magic 不对的「档」,模拟服务端返回坏档
    await p.putSave(s.token, { bundle: { magic: 'not-guixu' } as unknown as SaveBundle, savedAt: 1 })
    const before = localStorage.length
    const r = await pullSave(p, s)
    expect(r.status).toBe('invalid')
    if (r.status === 'invalid') expect(r.reason.length).toBeGreaterThan(0)
    // pullSave 本身不落盘:localStorage 无新增键
    expect(localStorage.length).toBe(before)
  })

  it('云端无档 → empty', async () => {
    const p = createMockProvider()
    const auth = await p.guestLogin('dev-empty')
    const r = await pullSave(p, sessionOf(auth.sessionToken, auth.userId))
    expect(r.status).toBe('empty')
  })
})

/** 一个只会抛错的 provider:用来证明「拿不到 provider 也不会误写」 */
const unreachable: CloudProvider = {
  health: () => Promise.reject(new Error('no')),
  guestLogin: () => Promise.reject(new Error('no')),
  tapDeviceStart: () => Promise.reject(new Error('no')),
  tapDevicePoll: () => Promise.reject(new Error('no')),
  tapMiniLogin: () => Promise.reject(new Error('no')),
  me: () => Promise.reject(new Error('no')),
  putSave: () => Promise.reject(new Error('no')),
  getSave: () => Promise.reject(new Error('no')),
  postLeaderboard: () => Promise.reject(new Error('no')),
  getLeaderboard: () => Promise.reject(new Error('no')),
  settleOffline: () => Promise.reject(new Error('no')),
  getConfig: () => Promise.reject(new Error('no')),
  getVersion: () => Promise.reject(new Error('no')),
  getMailbox: () => Promise.reject(new Error('no')),
  claimMail: () => Promise.reject(new Error('no')),
  act: () => Promise.reject(new Error('no')),
  getFriends: () => Promise.reject(new Error('no')),
  searchPlayers: () => Promise.reject(new Error('no')),
  requestFriend: () => Promise.reject(new Error('no')),
  acceptFriend: () => Promise.reject(new Error('no')),
  rejectFriend: () => Promise.reject(new Error('no')),
  removeFriend: () => Promise.reject(new Error('no')),
  getChat: () => Promise.reject(new Error('no')),
  sendChat: () => Promise.reject(new Error('no')),
  gift: () => Promise.reject(new Error('no')),
  getWorldBoss: () => Promise.reject(new Error('no')),
  getSeason: () => Promise.reject(new Error('no')),
  getCalendar: () => Promise.reject(new Error('no'))
}

describe('拉取坏档不碰本地(provider 抛错)', () => {
  it('pullSave 抛错时不写入', async () => {
    freshStores()
    await expect(pullSave(unreachable, sessionOf('t'))).rejects.toThrow()
    expect(localStorage.length).toBe(0)
  })
})
