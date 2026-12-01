import { beforeEach, describe, expect, it } from 'vitest'
import {
  HEARTBEAT_MS, OFFLINE_FAIL_THRESHOLD, RECONNECT_MS,
  isOffline, isOnline, netFailCount, netLastOkAt, netLastReason, netLostAt,
  netPhase, reportNetFail, reportNetOk, resetNet
} from './net'

// 网络存活态：强制在线的地基。口径要钉死的只有两件事 ——
// 「什么才算断网」与「抖几下才判离线」，判错要么误锁玩家、要么形同虚设。
describe('net 网络存活态', () => {
  beforeEach(() => resetNet())

  it('初始 idle：既不宣称在线也不判离线（冷启动不误锁）', () => {
    expect(netPhase.value).toBe('idle')
    expect(isOffline()).toBe(false)
    expect(isOnline()).toBe(true)
  })

  it('单次失败不算断网，到阈值才翻离线', () => {
    reportNetFail('boom')
    expect(netFailCount.value).toBe(1)
    expect(isOffline()).toBe(false)
    reportNetFail('boom')
    expect(netFailCount.value).toBe(OFFLINE_FAIL_THRESHOLD)
    expect(isOffline()).toBe(true)
    expect(netLastReason.value).toBe('boom')
  })

  it('翻离线的那一刻打时间戳，持续失败不再刷新它', () => {
    reportNetFail('boom', 1000)
    reportNetFail('boom', 2000)
    expect(netLostAt.value).toBe(2000)
    reportNetFail('boom', 9000)
    reportNetFail('boom', 9500)
    expect(netLostAt.value).toBe(2000)
  })

  it('任意一次成功立即回在线，并清掉失败账与掉线时刻', () => {
    reportNetFail('boom', 1000)
    reportNetFail('boom', 2000)
    expect(isOffline()).toBe(true)
    reportNetOk(3000)
    expect(netPhase.value).toBe('online')
    expect(isOffline()).toBe(false)
    expect(netFailCount.value).toBe(0)
    expect(netLastOkAt.value).toBe(3000)
    expect(netLostAt.value).toBe(0)
  })

  it('成功后失败账归零：抖动不会攒成下一次的离线', () => {
    reportNetFail('a')
    reportNetOk()
    reportNetFail('b')
    reportNetFail('c')
    expect(isOffline()).toBe(true)
    reportNetOk()
    reportNetFail('d')
    expect(isOffline()).toBe(false)
  })

  it('重连间隔必须快于心跳间隔（断线时要尽快把人放回来）', () => {
    expect(RECONNECT_MS).toBeLessThan(HEARTBEAT_MS)
  })

  it('resetNet 清回白纸', () => {
    reportNetFail('boom', 1)
    reportNetFail('boom', 2)
    resetNet()
    expect(netPhase.value).toBe('idle')
    expect(netFailCount.value).toBe(0)
    expect(netLastOkAt.value).toBe(0)
    expect(netLastReason.value).toBe('')
    expect(netLostAt.value).toBe(0)
  })
})
