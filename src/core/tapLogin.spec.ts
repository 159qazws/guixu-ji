import { afterEach, describe, expect, it, vi } from 'vitest'
import { requestTapLoginCode, tapMiniLoginEnvironment, tapMiniLoginSupported } from './tapLogin'

// tap 适配层的降级纪律:非容器 / 内核没给 tap.login / 玩家取消 / 内核抛错 / 内核不回调,
// 全部要走「静默不可用」而不是抛错。这里的假 tap 只按官方回调形态注进去。

interface LoginOpts {
  timeout?: number
  success: (res: { code?: string }) => void
  fail: (err: { errMsg?: string; errno?: number }) => void
  complete?: () => void
}

function setTap(v: unknown): void {
  ;(globalThis as unknown as { tap?: unknown }).tap = v
}

afterEach(() => {
  setTap(undefined)
  vi.useRealTimers()
})

describe('tap 探测', () => {
  it('无 tap → 不在容器,且不支持登录', () => {
    setTap(undefined)
    expect(tapMiniLoginSupported()).toBe(false)
    expect(tapMiniLoginEnvironment()).toEqual({ inTapTap: false, hasLogin: false })
  })

  it('有 tap 但没给 login → 在容器但不支持', () => {
    setTap({})
    expect(tapMiniLoginSupported()).toBe(false)
    expect(tapMiniLoginEnvironment()).toEqual({ inTapTap: true, hasLogin: false })
  })

  it('tap 挂成函数形态也能识别出 login', () => {
    const host = Object.assign(() => undefined, { login: (_o: LoginOpts) => undefined })
    setTap(host)
    expect(tapMiniLoginEnvironment()).toEqual({ inTapTap: true, hasLogin: true })
  })
})

describe('requestTapLoginCode', () => {
  it('无 tap.login → 直接 null(零请求)', async () => {
    setTap(undefined)
    await expect(requestTapLoginCode()).resolves.toBeNull()
  })

  it('success 带 code → 原样取回', async () => {
    setTap({ login: (o: LoginOpts) => o.success({ code: 'code-1' }) })
    await expect(requestTapLoginCode()).resolves.toBe('code-1')
  })

  it('success 里没有 code → null', async () => {
    setTap({ login: (o: LoginOpts) => o.success({}) })
    await expect(requestTapLoginCode()).resolves.toBeNull()
  })

  it('fail(用户取消) → null,不抛错', async () => {
    setTap({ login: (o: LoginOpts) => o.fail({ errMsg: 'user cancel', errno: 1 }) })
    await expect(requestTapLoginCode()).resolves.toBeNull()
  })

  it('内核同步抛错 → null', async () => {
    setTap({
      login: () => {
        throw new Error('kernel boom')
      }
    })
    await expect(requestTapLoginCode()).resolves.toBeNull()
  })

  it('内核既不 success 也不 fail → 超时兜底 null', async () => {
    vi.useFakeTimers()
    setTap({ login: () => undefined })
    const p = requestTapLoginCode(1000)
    await vi.advanceTimersByTimeAsync(1200)
    await expect(p).resolves.toBeNull()
  })
})
