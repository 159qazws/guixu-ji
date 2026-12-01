import { beforeEach, describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import type { SaveBundle } from '@/utils/save'
import { createMockProvider } from './mockProvider'

describe('mock provider(完全离线)', () => {
  beforeEach(() => { freshStores() })

  it('同 deviceId 得到同一 userId / token', async () => {
    const p = createMockProvider()
    const a = await p.guestLogin('device-X')
    const b = await p.guestLogin('device-X')
    expect(a.userId).toBe(b.userId)
    expect(a.sessionToken).toBe(b.sessionToken)
    expect(a.kind).toBe('guest')
  })

  it('不同 deviceId 得到不同 userId', async () => {
    const p = createMockProvider()
    const a = await p.guestLogin('device-A')
    const b = await p.guestLogin('device-B')
    expect(a.userId).not.toBe(b.userId)
  })

  it('push → pull 往返一致', async () => {
    const p = createMockProvider()
    const auth = await p.guestLogin('device-rt')
    const bundle: SaveBundle = {
      magic: 'guixu-save', version: '1.0.0', savedAt: 7,
      shards: { player: '{"name":"青云"}', tower: '{"topFloor":9}' }
    }
    const put = await p.putSave(auth.sessionToken, { bundle, savedAt: bundle.savedAt })
    expect(put.conflict).not.toBe(true)
    // 版本号写服务端时钟,不再回放客户端传的 savedAt(7)
    expect(put.savedAt).toBeGreaterThan(7)
    const got = await p.getSave(auth.sessionToken)
    expect(got?.savedAt).toBe(put.savedAt)
    expect(got?.bundle.shards.player).toBe('{"name":"青云"}')
  })

  it('getSave 未上传时返回 null(404 语义)', async () => {
    const p = createMockProvider()
    const auth = await p.guestLogin('device-none')
    expect(await p.getSave(auth.sessionToken)).toBeNull()
  })

  it('设备码流程:start → poll ok', async () => {
    const p = createMockProvider()
    const start = await p.tapDeviceStart()
    expect(start.deviceCode).toBeTruthy()
    expect(start.qrcodeUrl).toContain(start.deviceCode)
    const poll = await p.tapDevicePoll(start.deviceCode)
    expect(poll.status).toBe('ok')
    expect(poll.sessionToken).toBeTruthy()
    expect(poll.userId).toBeTruthy()
  })

  it('未知设备码 → expired', async () => {
    const p = createMockProvider()
    expect((await p.tapDevicePoll('nope')).status).toBe('expired')
  })

  it('榜单:客户端按 metric 降序并赋 rank', async () => {
    const p = createMockProvider()
    const a = await p.guestLogin('lba')
    const b = await p.guestLogin('lbb')
    await p.postLeaderboard(a.sessionToken, { towerFloor: 12, power: 100, realmIdx: 3, name: '甲' })
    await p.postLeaderboard(b.sessionToken, { towerFloor: 30, power: 50, realmIdx: 8, name: '乙' })
    const tower = await p.getLeaderboard('tower', 50)
    expect(tower.entries[0].name).toBe('乙')
    expect(tower.entries[0].rank).toBe(1)
    expect(tower.entries[0].value).toBe(30)
    // 每条另带战力与境界实值（与 http 服务端同形）：塔榜首的那位，附注也一并给出
    expect([tower.entries[0].power, tower.entries[0].realmIdx]).toEqual([50, 8])
    const power = await p.getLeaderboard('power', 50)
    expect(power.entries[0].name).toBe('甲')
    expect(power.entries[0].value).toBe(100)
  })
})
