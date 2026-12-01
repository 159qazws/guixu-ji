import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { persistConfig } from '@/utils/storage'
import { usePlayer } from './player'
import { useResources } from './resources'
import { SHENTAI_SLOT_MAX, shentongDef } from '@/data/shentai'
import {
  ALL_SHENTONG_IDS, canUpgradeShentong, shentaiComboRows, shentaiModsOf, shentongUpgradeCost,
  type ShentaiInputs, type ShentongLevelMap
} from '@/core/shentai'

// 神台·神通分片:神通的收集、安台、升级账。
//
// 落盘只有三样(全走 sanitize 自愈,旧档零迁移):
//   · owned  已收集的神通 id;
//   · placed 台上安着的神通 id(**唯一计入面板的口径** —— 收在库里的不计数);
//   · levels 各神通的级数。
//
// 加成一律经 core/shentai 的 shentaiModsOf 唯一出口算出,再由 player 注入位进面板。

export const useShentai = defineStore('shentai', () => {
  const owned = ref<string[]>([])
  const placed = ref<string[]>([])
  const levels = ref<ShentongLevelMap>({})

  const inputs = computed<ShentaiInputs>(() => ({
    owned: owned.value,
    placed: placed.value,
    levels: levels.value
  }))

  const comboRows = computed(() => shentaiComboRows(placed.value))

  /** 收下一门神通(去重;未知 id 不收)。返回是否为新得 */
  function obtain(id: string): boolean {
    if (!shentongDef(id)) return false
    if (owned.value.includes(id)) return false
    owned.value = [...owned.value, id]
    return true
  }

  /** 安上台(须已收集、不超台位、不重复安) */
  function place(id: string): { ok: boolean; reason: string } {
    if (!shentongDef(id)) return { ok: false, reason: '无此神通' }
    if (!owned.value.includes(id)) return { ok: false, reason: '尚未收集' }
    if (placed.value.includes(id)) return { ok: false, reason: '已在台上' }
    if (placed.value.length >= SHENTAI_SLOT_MAX) return { ok: false, reason: `台位已满(${SHENTAI_SLOT_MAX})` }
    placed.value = [...placed.value, id]
    return { ok: true, reason: '' }
  }

  /** 撤下一门神通 */
  function unplace(id: string): { ok: boolean; reason: string } {
    if (!placed.value.includes(id)) return { ok: false, reason: '不在台上' }
    placed.value = placed.value.filter((x) => x !== id)
    return { ok: true, reason: '' }
  }

  /** 一键安台:按已收集里「级高者先」尽量填满台位 */
  function placeBest(): number {
    const pool = owned.value
      .filter((id) => !placed.value.includes(id))
      .sort((a, b) => (levels.value[b] ?? 0) - (levels.value[a] ?? 0))
    let n = 0
    for (const id of pool) {
      if (placed.value.length >= SHENTAI_SLOT_MAX) break
      if (place(id).ok) n++
    }
    return n
  }

  /** 升一级:花灵石。到顶/灵石不足/未收集均拒 */
  function upgrade(id: string): { ok: boolean; reason: string } {
    const def = shentongDef(id)
    if (!def) return { ok: false, reason: '无此神通' }
    if (!owned.value.includes(id)) return { ok: false, reason: '尚未收集' }
    if (!canUpgradeShentong(id, levels.value)) return { ok: false, reason: '已升至极' }
    const cur = Math.floor(levels.value[id] ?? 0) || 0
    if (!useResources().spendStone(shentongUpgradeCost(def, cur))) {
      return { ok: false, reason: '灵石不足' }
    }
    levels.value = { ...levels.value, [id]: cur + 1 }
    return { ok: true, reason: '' }
  }

  /** 某门当前级数 */
  function levelOf(id: string): number {
    return Math.floor(levels.value[id] ?? 0) || 0
  }

  /** 坏档自愈:只留真实 id、去重、级数夹到上限、台位 ⊆ 已收集且不超上限 */
  function sanitize() {
    const known = new Set(ALL_SHENTONG_IDS)
    const cleanIds = (v: unknown): string[] =>
      Array.isArray(v) ? [...new Set(v.filter((id) => typeof id === 'string' && known.has(id)))] : []
    owned.value = cleanIds(owned.value)
    placed.value = cleanIds(placed.value)
      .filter((id) => owned.value.includes(id))
      .slice(0, SHENTAI_SLOT_MAX)
    const next: ShentongLevelMap = {}
    for (const id of Object.keys(levels.value ?? {})) {
      if (!owned.value.includes(id)) continue
      const max = shentongDef(id)?.maxLevel ?? 0
      const raw = levels.value[id]
      next[id] = Number.isFinite(raw) ? Math.max(0, Math.min(max, Math.floor(raw))) : 0
    }
    levels.value = next
  }

  // 把神台词条注入 player:与器魂/法宝/古宝/同游同一手法(单向,player 不反向依赖)
  usePlayer().registerShentaiModsProvider(() => shentaiModsOf(inputs.value))

  return {
    owned, placed, levels, inputs, comboRows,
    obtain, place, unplace, placeBest, upgrade, levelOf,
    sanitize
  }
}, {
  persist: {
    ...persistConfig('shentai'),
    afterHydrate: () => useShentai().sanitize()
  }
})
