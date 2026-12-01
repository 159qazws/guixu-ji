import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { persistConfig } from '@/utils/storage'
import { usePlayer } from './player'
import { useResources } from './resources'
import { GUBAO_REFINE_MAX, GUBAO_SLOT_MAX, gubaoDef } from '@/data/gubao'
import {
  ALL_GUBAO_IDS, canRefineGubao, gubaoModsOf, gubaoRefineCost, gubaoSetRows,
  type GubaoInputs, type GubaoRefineMap
} from '@/core/gubao'

// 古宝分片:上古遗物的收藏与养炼账。
//
// 落盘只有三样(全走 sanitize 自愈,旧档零迁移):
//   · owned    已收集的宝 id;
//   · equipped 供奉位上的宝 id(**唯一计入面板的口径** —— 收在库里的不计数);
//   · refine   各宝的养炼层数。
//
// 加成一律经 core/gubao 的 gubaoModsOf 唯一出口算出,再由 player 注入位进面板;
// 本分片不自行往 finalStats 塞任何东西。

export const useGubao = defineStore('gubao', () => {
  const owned = ref<string[]>([])
  const equipped = ref<string[]>([])
  const refine = ref<GubaoRefineMap>({})

  // 面板输入(唯一组装点):core 只消费,不自取 store
  const inputs = computed<GubaoInputs>(() => ({
    owned: owned.value,
    equipped: equipped.value,
    refine: refine.value
  }))

  const setRows = computed(() => gubaoSetRows(inputs.value))

  /** 收下一件古宝(去重;未知 id 不收)。返回是否为新得 */
  function obtain(id: string): boolean {
    if (!gubaoDef(id)) return false
    if (owned.value.includes(id)) return false
    owned.value = [...owned.value, id]
    return true
  }

  /** 供奉一件古宝(须已收集、且不超宝位上限、不重复供奉) */
  function activate(id: string): { ok: boolean; reason: string } {
    if (!gubaoDef(id)) return { ok: false, reason: '无此古宝' }
    if (!owned.value.includes(id)) return { ok: false, reason: '尚未收集' }
    if (equipped.value.includes(id)) return { ok: false, reason: '已在宝位' }
    if (equipped.value.length >= GUBAO_SLOT_MAX) return { ok: false, reason: `宝位已满(${GUBAO_SLOT_MAX})` }
    equipped.value = [...equipped.value, id]
    return { ok: true, reason: '' }
  }

  /** 撤下一件古宝 */
  function deactivate(id: string): { ok: boolean; reason: string } {
    if (!equipped.value.includes(id)) return { ok: false, reason: '不在宝位' }
    equipped.value = equipped.value.filter((x) => x !== id)
    return { ok: true, reason: '' }
  }

  /** 一键供奉:按已收集里「阶高者先」尽量填满宝位(省得逐件点) */
  function activateBest(): number {
    const pool = owned.value
      .filter((id) => !equipped.value.includes(id))
      .map((id) => gubaoDef(id)!)
      .filter(Boolean)
      .sort((a, b) => b.fromTier - a.fromTier)
    let n = 0
    for (const def of pool) {
      if (equipped.value.length >= GUBAO_SLOT_MAX) break
      if (activate(def.id).ok) n++
    }
    return n
  }

  /** 养炼一层:花灵石,升 refine。到顶/灵石不足/未收集均拒 */
  function refineGubao(id: string): { ok: boolean; reason: string } {
    const def = gubaoDef(id)
    if (!def) return { ok: false, reason: '无此古宝' }
    if (!owned.value.includes(id)) return { ok: false, reason: '尚未收集' }
    if (!canRefineGubao(id, refine.value)) return { ok: false, reason: '已养至顶' }
    const cur = Math.floor(refine.value[id] ?? 0) || 0
    if (!useResources().spendStone(gubaoRefineCost(def, cur))) {
      return { ok: false, reason: '灵石不足' }
    }
    refine.value = { ...refine.value, [id]: cur + 1 }
    return { ok: true, reason: '' }
  }

  /** 某件当前养炼层数 */
  function refineOf(id: string): number {
    return Math.floor(refine.value[id] ?? 0) || 0
  }

  /** 坏档自愈:只留真实 id、去重、养炼夹到上限、宝位 ⊆ 已收集且不超上限 */
  function sanitize() {
    const known = new Set(ALL_GUBAO_IDS)
    const cleanIds = (v: unknown): string[] =>
      Array.isArray(v) ? [...new Set(v.filter((id) => typeof id === 'string' && known.has(id)))] : []
    owned.value = cleanIds(owned.value)
    equipped.value = cleanIds(equipped.value)
      .filter((id) => owned.value.includes(id))
      .slice(0, GUBAO_SLOT_MAX)
    const nextRefine: GubaoRefineMap = {}
    for (const id of Object.keys(refine.value ?? {})) {
      if (!owned.value.includes(id)) continue
      const raw = refine.value[id]
      const lv = Number.isFinite(raw) ? Math.max(0, Math.min(GUBAO_REFINE_MAX, Math.floor(raw))) : 0
      nextRefine[id] = lv
    }
    refine.value = nextRefine
  }

  // 把古宝词条注入 player:与器魂/法宝/同游同一手法(单向,player 不反向依赖)
  usePlayer().registerGubaoModsProvider(() => gubaoModsOf(inputs.value))

  return {
    owned, equipped, refine, inputs, setRows,
    obtain, activate, deactivate, activateBest, refineGubao, refineOf,
    sanitize
  }
}, {
  persist: {
    ...persistConfig('gubao'),
    afterHydrate: () => useGubao().sanitize()
  }
})
