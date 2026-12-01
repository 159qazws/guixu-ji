import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { createBridge, BRIDGE_VERSION, type BridgeSnapshot } from './coreBridge'
import { useResources } from '@/stores/resources'
import { discardPendingWrites } from '@/utils/storage'
import { gn, gnValue } from '@/utils/gnum'

/**
 * 桥的契约测试。
 *
 * 这里守的不是「Godot 画得对不对」(那要在编辑器里看),而是**跨语言边界的稳定性**:
 *  · 字段名与类型一旦改,Godot 侧会静默读空值 —— 必须由断言钉住;
 *  · 桥不许绕开既有出口自行结算,故只通过 store 的公开方法改变状态;
 *  · 存档分片与 H5 版同源,旧档喂进来必须照常读出来(零迁移)。
 */

const SHARD_RESOURCES = 'guixu.resources'

function snap(bridge: ReturnType<typeof createBridge>): BridgeSnapshot {
  return JSON.parse(bridge.snapshotJson()) as BridgeSnapshot
}

beforeEach(() => {
  discardPendingWrites()
  localStorage.clear()
})

describe('Godot 核心桥', () => {
  it('boot 回执带版本号,快照字段齐全且类型正确', () => {
    const bridge = createBridge()
    expect(JSON.parse(bridge.bootJson())).toEqual({ ok: true, v: BRIDGE_VERSION })

    const s = snap(bridge)
    expect(s.v).toBe(BRIDGE_VERSION)
    expect(s.started).toBe(false)
    expect(typeof s.name).toBe('string')
    expect(typeof s.realm).toBe('string')
    expect(typeof s.exp).toBe('number')
    expect(typeof s.ageYears).toBe('number')
    expect(typeof s.lifespan).toBe('number')
    // GNum 必须拆成 m/e 两个数字给出去,不能压成一个 double
    expect(s.stone).toEqual({ m: 20, e: 0 })
    expect(s.fame).toEqual({ m: 0, e: 0 })
    expect(Array.isArray(s.toasts)).toBe(true)
    // 未开局时引擎不该自己跑起来
    expect(s.started).toBe(false)
  })

  it('未开局时 tick 一分不动(引擎的 started 闸先拦)', () => {
    const bridge = createBridge()
    const before = snap(bridge)
    bridge.tick(Date.now() + 60_000)
    expect(snap(bridge).stone).toEqual(before.stone)
  })

  it('toast / dismiss 经桥中转仍是同一份会话态', () => {
    vi.useFakeTimers()
    try {
      const bridge = createBridge()
      bridge.toast('灵石不足', 'bad')
      bridge.toast('寻常', '不认识的语气')
      const list = snap(bridge).toasts
      expect(list.map((t) => t.text)).toEqual(['灵石不足', '寻常'])
      // 未知语气必须落到 info,不能让 Godot 的枚举错位
      expect(list.map((t) => t.tone)).toEqual(['bad', 'info'])

      bridge.dismiss(list[0].id)
      expect(snap(bridge).toasts.map((t) => t.text)).toEqual(['寻常'])
    } finally {
      vi.useRealTimers()
    }
  })

  it('flush 把改动落到既有分片,存档格式与 H5 版一致', async () => {
    const bridge = createBridge()
    // 只走 store 的公开出口,桥自己不参与结算
    useResources().addStone(gn(5))
    // $subscribe 默认 flush:'pre',写档回调落在微任务;等一拍再 flush 才是真实时序
    await nextTick()
    expect(JSON.parse(bridge.flushJson())).toEqual({ ok: true })

    const raw = localStorage.getItem(SHARD_RESOURCES)
    expect(raw).toBeTruthy()
    const saved = JSON.parse(raw!) as { spiritStone: { m: number; e: number } }
    // GNum 会规整成 m×10^e(25 → 2.5e1),所以按数值比,不钉字面量
    expect(gnValue(saved.spiritStone)).toBe(25)
  })

  it('旧档喂进来照常读回(旧档零迁移)', () => {
    localStorage.setItem(SHARD_RESOURCES, JSON.stringify({
      spiritStone: { m: 4321, e: 0 },
      fame: { m: 12, e: 0 },
      qi: 34,
      qiRatio: 0.5,
      herb: 7,
      ore: 8,
      wudao: 9,
      dust: 10,
      pages: { 1: 0, 2: 0, 3: 0 },
      wallet: {}
    }))
    const s = snap(createBridge())
    expect(s.stone).toEqual({ m: 4321, e: 0 })
    expect(s.fame).toEqual({ m: 12, e: 0 })
    expect(s.qi).toBe(34)
    expect(s.herb).toBe(7)
  })

  it('坏档不炸桥:退回建店默认值,只记一条错误', () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    localStorage.setItem(SHARD_RESOURCES, '{ 这不是 JSON')
    const s = snap(createBridge())
    expect(s.stone).toEqual({ m: 20, e: 0 })
    expect(err).toHaveBeenCalled()
    err.mockRestore()
  })

  it('stop 幂等:未启动时调 stop 不抛错', () => {
    const bridge = createBridge()
    expect(() => bridge.stop()).not.toThrow()
  })
})
