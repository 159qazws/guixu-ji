import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type { StatKey } from '@/types'
import { persistConfig } from '@/utils/storage'
import type { RandomService } from '@/utils/random'
import {
  MARROW_SLOT_COUNT, MARROW_MIN, MARROW_MAX,
  clampMarrowValue, marrowAffixDef, rollMarrowEntry,
  type MarrowEntry
} from '@/data/marrow'
import { XISUI_DAN_ID } from '@/core/loot'
import { useInventory } from './inventory'

// ============================================================
// 道体分片:三槽洗髓。独立于 player store —— 灵根不可动,道体是
// 「凡身」:转世清空。
//
// 洗髓语义(对标竞品「替换」):
//   washSlot 消耗 1 颗洗髓丹 → 只生成候选,**不立即覆盖**槽内旧值;
//   accept 才用候选替换;reject 保留旧值 —— 丹照耗,拒绝不吐丹。
// ============================================================

export interface MarrowPending {
  index: number
  candidate: MarrowEntry
}

export const useMarrow = defineStore('marrow', () => {
  const slots = ref<(MarrowEntry | null)[]>(
    Array.from({ length: MARROW_SLOT_COUNT }, () => null)
  )
  /** 当前待决候选(一次只许悬一个;洗新槽会顶掉旧候选) */
  const pending = ref<MarrowPending | null>(null)

  /** 三槽 mods 汇总:战斗侧(经 playerSnap)只消费这个 computed */
  const marrowMods = computed<Record<string, number>>(() => {
    const out: Record<string, number> = {}
    for (const e of slots.value) {
      if (!e) continue
      out[e.key] = (out[e.key] ?? 0) + e.value
    }
    return out
  })

  function validEntry(x: unknown): x is MarrowEntry {
    if (typeof x !== 'object' || x === null) return false
    const e = x as Partial<MarrowEntry>
    return typeof e.key === 'string' && !!marrowAffixDef(e.key) &&
      typeof e.value === 'number' && Number.isFinite(e.value)
  }

  /**
   * 洗髓:耗 1 颗洗髓丹生成候选,不覆盖槽内现值。
   * 丹在**此刻**扣掉 —— 之后 accept/reject 都不再动材料(对标替换机制)。
   */
  function washSlot(index: number, rng: RandomService): { ok: boolean; reason: string } {
    if (!Number.isInteger(index) || index < 0 || index >= MARROW_SLOT_COUNT) {
      return { ok: false, reason: '无此道体槽' }
    }
    const inv = useInventory()
    if (inv.materialCount(XISUI_DAN_ID) < 1) return { ok: false, reason: '没有洗髓丹' }
    if (!inv.spendMaterial(XISUI_DAN_ID, 1)) return { ok: false, reason: '没有洗髓丹' }
    pending.value = { index, candidate: rollMarrowEntry(rng) }
    return { ok: true, reason: '' }
  }

  /** 替换:候选落槽,清空待决 */
  function accept(): boolean {
    const p = pending.value
    if (!p) return false
    if (p.index < 0 || p.index >= MARROW_SLOT_COUNT) {
      pending.value = null
      return false
    }
    slots.value = slots.value.map((e, i) => (i === p.index ? { ...p.candidate } : e))
    pending.value = null
    return true
  }

  /** 保留:放弃候选,槽内旧值不动(丹已耗,不返还) */
  function reject(): boolean {
    if (!pending.value) return false
    pending.value = null
    return true
  }

  /** 转世清场:道体是凡身,三槽与待决候选随皮囊散去 */
  function resetForRebirth() {
    slots.value = Array.from({ length: MARROW_SLOT_COUNT }, () => null)
    pending.value = null
  }

  /**
   * 坏档自愈:
   *   · slots 必须是长度恰为 3 的数组,缺位补 null;
   *   · 键必须在道体白名单内(战斗向 8 键),坏键整槽弃空;
   *   · 数值夹回本味 [min,max] 区间。
   * pending 结构/槽位/键任一不合法即丢弃(顶多损失一次待决显示,不动已落槽值)。
   */
  function sanitize() {
    const raw = slots.value
    const next: (MarrowEntry | null)[] = Array.from({ length: MARROW_SLOT_COUNT }, (_, i) => {
      const e = Array.isArray(raw) ? raw[i] : null
      if (!validEntry(e)) return null
      return { key: e.key as StatKey, value: Number(clampMarrowValue(e.key, e.value).toFixed(3)) }
    })
    slots.value = next

    const p = pending.value
    if (!p || typeof p !== 'object' ||
      !Number.isInteger(p.index) || p.index < 0 || p.index >= MARROW_SLOT_COUNT ||
      !validEntry(p.candidate)) {
      pending.value = null
    } else {
      pending.value = {
        index: p.index,
        candidate: { key: p.candidate.key, value: Number(clampMarrowValue(p.candidate.key, p.candidate.value).toFixed(3)) }
      }
    }
  }

  return {
    slots, pending, marrowMods,
    washSlot, accept, reject, resetForRebirth, sanitize,
    MARROW_SLOT_COUNT, MARROW_MIN, MARROW_MAX
  }
}, {
  persist: {
    ...persistConfig('marrow'),
    pick: ['slots', 'pending'],
    afterHydrate: () => { useMarrow().sanitize() }
  }
})
