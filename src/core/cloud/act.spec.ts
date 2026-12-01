import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { setCloudProvider } from './index'
import { createHttpProvider } from './httpProvider'
import { useCloud } from '@/stores/cloud'
import { useUi } from '@/stores/ui'

// 动作裁定编排(P3)的客户端纪律:
//   · 未开云 / 未登录 => 直接跑本地实现,**零网络请求**;
//   · 在线且服务端认识该动作 => 只发意图,拿回分片落盘 + 呈现反馈,返回服务端结果,
//     **本地实现不得执行**(否则本地那份档会与服务端分家);
//   · 服务端不认识该动作(unsupported)=> 退回本地实现(过渡期安全阀);
//   · 服务端业务失败 / 不可达 => **不跑本地实现**,返回 undefined。

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

function jsonResponse(body: unknown, status = 200): Response {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as unknown as Response
}

function fakeFetch(handler: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  const calls: string[] = []
  const impl: FetchLike = (url: string, init?: RequestInit) => {
    calls.push(url)
    return Promise.resolve(handler(url, init))
  }
  return { calls, impl }
}

function online(cloud: ReturnType<typeof useCloud>) {
  cloud.setEnabled(true)
  cloud.session = { token: 't', userId: 'u', kind: 'guest', profile: { nickname: '', avatar: '', createdAt: 0 } }
}

afterEach(() => { setCloudProvider(null) })

describe('动作裁定编排(P3)', () => {
  beforeEach(() => { freshStores() })

  it('未开云 => 跑本地实现,零网络请求', async () => {
    const { calls, impl } = fakeFetch(() => jsonResponse({}))
    setCloudProvider(createHttpProvider('https://example.test', impl))

    const cloud = useCloud()
    expect(cloud.requireOnline).toBe(false)

    const r = await cloud.act('market.buy', { key: 'x' }, () => 'local')
    expect(r).toBe('local')
    expect(calls).toEqual([])
  })

  it('在线 => 只发意图,分片落盘 + 反馈呈现 + 返回服务端结果', async () => {
    const shard = JSON.stringify({ spiritStone: '999' })
    const { calls, impl } = fakeFetch((url) => {
      if (url.endsWith('/api/act')) {
        return jsonResponse({
          ok: true,
          action: 'market.buy',
          result: { ok: true },
          shards: { resources: shard },
          feedback: {
            toasts: [{ text: '购下「灵石」', tone: 'good' }],
            breakthrough: null, battleReplay: null, reincarnation: null,
            deathDialog: false, settlement: null
          },
          savedAt: 1234, serverNow: 1234
        })
      }
      return jsonResponse({}, 404)
    })
    setCloudProvider(createHttpProvider('https://example.test', impl))

    const cloud = useCloud()
    online(cloud)

    let localRan = false
    const r = await cloud.act('market.buy', { key: 'x' }, () => { localRan = true; return 'local' })

    expect(localRan).toBe(false) // 权威模式:本地不得自行裁定
    expect(r).toEqual({ ok: true })
    expect(localStorage.getItem('guixu.resources')).toBe(shard) // 服务端分片已落盘
    expect(useUi().toasts.map((t) => t.text)).toContain('购下「灵石」')
    expect(cloud.serverStamp).toBe(1234)
    expect(calls.some((u) => u.endsWith('/api/act'))).toBe(true)
  })

  it('服务端不认识该动作 => 退回本地实现', async () => {
    const { impl } = fakeFetch(() => jsonResponse({ error: 'unknown_action' }, 400))
    setCloudProvider(createHttpProvider('https://example.test', impl))

    const cloud = useCloud()
    online(cloud)

    const r = await cloud.act('future.action', undefined, () => 'local')
    expect(r).toBe('local')
  })

  it('服务端业务失败 => 不跑本地实现,返回 undefined', async () => {
    const { impl } = fakeFetch(() => jsonResponse({ ok: false, action: 'market.buy', reason: 'stone_not_enough' }))
    setCloudProvider(createHttpProvider('https://example.test', impl))

    const cloud = useCloud()
    online(cloud)

    let localRan = false
    const r = await cloud.act('market.buy', undefined, () => { localRan = true; return 'local' })
    expect(localRan).toBe(false)
    expect(r).toBeUndefined()
    expect(cloud.lastError).toBe('stone_not_enough')
  })

  it('服务端不可达 => 不跑本地实现', async () => {
    const impl = (() => { throw new Error('network down') }) as unknown as FetchLike
    setCloudProvider(createHttpProvider('https://example.test', impl))

    const cloud = useCloud()
    online(cloud)

    let localRan = false
    const r = await cloud.act('market.buy', undefined, () => { localRan = true; return 'local' })
    expect(localRan).toBe(false)
    expect(r).toBeUndefined()
    expect(cloud.lastError).toBeTruthy()
  })
})
