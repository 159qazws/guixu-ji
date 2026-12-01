import { beforeEach, describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { getDeviceId, loadSession, sanitizeSession, saveSession } from './session'

describe('会话持久化与坏值自愈', () => {
  beforeEach(() => { freshStores() })

  it('坏值一律作废为未登录', () => {
    expect(sanitizeSession(null)).toBeNull()
    expect(sanitizeSession('oops')).toBeNull()
    expect(sanitizeSession([])).toBeNull()
    expect(sanitizeSession({})).toBeNull()
    expect(sanitizeSession({ token: '', userId: 'u', kind: 'guest' })).toBeNull()
    expect(sanitizeSession({ token: 't', userId: '', kind: 'guest' })).toBeNull()
    expect(sanitizeSession({ token: 't', userId: 'u', kind: 'weird' })).toBeNull()
  })

  it('合法会话保留,profile 缺字段自愈', () => {
    const s = sanitizeSession({ token: 't', userId: 'u', kind: 'tap', profile: { nickname: '云' } })
    expect(s).not.toBeNull()
    expect(s!.kind).toBe('tap')
    expect(s!.profile.nickname).toBe('云')
    expect(s!.profile.createdAt).toBe(0)
  })

  it('读盘遇到坏 JSON → null,不抛错', () => {
    localStorage.setItem('guixu-cloud-session', '{bad json')
    expect(loadSession()).toBeNull()
  })

  it('存取往返一致,登出清空', () => {
    saveSession({ token: 't', userId: 'u', kind: 'guest', profile: { nickname: 'n', avatar: '', createdAt: 5 } })
    expect(loadSession()?.token).toBe('t')
    saveSession(null)
    expect(loadSession()).toBeNull()
  })

  it('设备号确定性:多次读取同值', () => {
    const a = getDeviceId()
    const b = getDeviceId()
    expect(a).toBe(b)
    expect(a.length).toBeGreaterThanOrEqual(8)
  })
})
