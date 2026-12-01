import { describe, expect, it, vi } from 'vitest'
import { persistConfig, flushSaveWrites, saveStatus, discardPendingWrites, SHARD_BACKUP_SUFFIX } from './storage'

// 存档底座行为锁:节流队列 + 立即落盘 + 状态可见,都是"能不能存住"的根。
// 这些用例直接驱动 persistConfig 的 storage,等价于 pinia 插件真实写入路径。

describe('storage 落盘', () => {
  it('flushSaveWrites 把队列写进 localStorage 并更新上次保存时间', () => {
    const st = persistConfig('s1').storage!
    vi.useRealTimers()
    st.setItem('guixu.s1', JSON.stringify({ a: 1 }))
    expect(saveStatus.value.pending).toBeGreaterThanOrEqual(1)
    // 未 flush 前 localStorage 还没有(节流)
    expect(localStorage.getItem('guixu.s1')).toBe(null)
    expect(flushSaveWrites()).toBe(true)
    expect(localStorage.getItem('guixu.s1')).toBe(JSON.stringify({ a: 1 }))
    expect(saveStatus.value.lastSavedAt).toBeGreaterThan(0)
    expect(saveStatus.value.pending).toBe(0)
  })

  it('discardPendingWrites 丢弃未落盘的写,不会污染 localStorage', () => {
    const st = persistConfig('s2').storage!
    st.setItem('guixu.s2', 'new')
    discardPendingWrites()
    expect(saveStatus.value.pending).toBe(0)
    // 队列已丢,后续 flush 不应再写这个 key
    flushSaveWrites()
    expect(localStorage.getItem('guixu.s2')).toBe(null)
  })

  it('写入抛错(配额/隐私)时 flush 返回 false 且标记 failed', () => {
    const st = persistConfig('s3').storage!
    const ls = globalThis.localStorage as unknown as { setItem: (k: string, v: string) => void }
    const orig = ls.setItem
    st.setItem('guixu.s3', 'boom')
    // 模拟隐私模式:localStorage.setItem 抛错
    ls.setItem = () => { throw new Error('QuotaExceeded') }
    try {
      expect(flushSaveWrites()).toBe(false)
      expect(saveStatus.value.failed).toBe(true)
    } finally {
      ls.setItem = orig
    }
  })

  it('落盘前把上一份有效主档轮换进 .bak,且 60s 内不重复轮换', () => {
    vi.useFakeTimers()
    try {
      vi.setSystemTime(new Date('2026-01-01T00:00:00Z'))
      const st = persistConfig('s4').storage!
      const bakKey = `guixu.s4${SHARD_BACKUP_SUFFIX}`
      localStorage.setItem('guixu.s4', JSON.stringify({ v: 1 }))

      st.setItem('guixu.s4', JSON.stringify({ v: 2 }))
      expect(flushSaveWrites()).toBe(true)
      expect(localStorage.getItem(bakKey)).toBe(JSON.stringify({ v: 1 }))

      // 节流窗口内再写:备份仍是上一版可退档,不跟着每秒抖动
      st.setItem('guixu.s4', JSON.stringify({ v: 3 }))
      expect(flushSaveWrites()).toBe(true)
      expect(localStorage.getItem(bakKey)).toBe(JSON.stringify({ v: 1 }))

      vi.setSystemTime(new Date('2026-01-01T00:01:01Z'))
      st.setItem('guixu.s4', JSON.stringify({ v: 4 }))
      expect(flushSaveWrites()).toBe(true)
      expect(localStorage.getItem(bakKey)).toBe(JSON.stringify({ v: 3 }))
    } finally {
      vi.useRealTimers()
    }
  })

  it('主档本身是坏 JSON / 空占位时,不拿它覆盖已有备份', () => {
    const st = persistConfig('s5').storage!
    const bakKey = `guixu.s5${SHARD_BACKUP_SUFFIX}`
    localStorage.setItem(bakKey, JSON.stringify({ safe: true }))
    localStorage.setItem('guixu.s5', '{"半截"')
    st.setItem('guixu.s5', JSON.stringify({ v: 9 }))
    flushSaveWrites()
    expect(localStorage.getItem(bakKey)).toBe(JSON.stringify({ safe: true }))
    expect(JSON.parse(localStorage.getItem('guixu.s5')!)).toEqual({ v: 9 })
  })
})
