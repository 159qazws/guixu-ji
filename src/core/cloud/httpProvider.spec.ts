import { beforeEach, describe, expect, it } from 'vitest'
import { createHttpProvider } from './httpProvider'
import { isOffline, resetNet } from '@/core/net'

// httpProvider 是「断网判定」的唯一哨点:拿到 Response 即在线,只有 fetch 本身抛错才记断网。
// 判错方向很要命 —— 把业务错误(4xx/5xx)当成断网,会让服务端好好活着的玩家被遮罩当场锁死。
describe('httpProvider 存活态上报', () => {
  beforeEach(() => resetNet())

  it('fetch 抛错(真断网)才上报失败,且要到阈值才判离线', async () => {
    const p = createHttpProvider('https://x.example', () => Promise.reject(new TypeError('Failed to fetch')))
    await expect(p.health()).rejects.toThrow()
    expect(isOffline()).toBe(false)
    await expect(p.health()).rejects.toThrow()
    expect(isOffline()).toBe(true)
  })

  it('5xx 说明服务端活着:不算断网,业务错误照常抛出', async () => {
    const p = createHttpProvider('https://x.example',
      () => Promise.resolve(new Response('{"error":"boom"}', { status: 500 })))
    await expect(p.health()).rejects.toThrow('boom')
    await expect(p.health()).rejects.toThrow('boom')
    expect(isOffline()).toBe(false)
  })

  it('会话失效(401)同样不是断网', async () => {
    const p = createHttpProvider('https://x.example',
      () => Promise.resolve(new Response('{"error":"unauthorized"}', { status: 401 })))
    await expect(p.me('t')).rejects.toThrow('unauthorized')
    await expect(p.me('t')).rejects.toThrow('unauthorized')
    expect(isOffline()).toBe(false)
  })

  it('断网后任意一次成功即恢复在线', async () => {
    let down = true
    const p = createHttpProvider('https://x.example', () => (down
      ? Promise.reject(new TypeError('Failed to fetch'))
      : Promise.resolve(new Response('{"ok":true,"mode":"tap","time":1}', { status: 200 }))))
    await p.health().catch(() => { /* 断网是预期路径 */ })
    await p.health().catch(() => { /* 断网是预期路径 */ })
    expect(isOffline()).toBe(true)
    down = false
    const r = await p.health()
    expect(r.ok).toBe(true)
    expect(isOffline()).toBe(false)
  })
})
