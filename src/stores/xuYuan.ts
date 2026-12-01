import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { persistConfig } from '@/utils/storage'
import { usePlayer } from './player'
import { useResources } from './resources'
import { useGame } from './game'
import { xuYuanDef } from '@/data/xuYuan'
import {
  ALL_XUYUAN_IDS, xuYuanCost, xuYuanDone, xuYuanModsOf, xuYuanRows
} from '@/core/xuYuan'

// 心愿分片:自许的愿与还愿账。
//
// 落盘只有两样(全走 sanitize 自愈,旧档零迁移):
//   · wished    已许(押下灵石)的愿 id;
//   · fulfilled 已还愿的愿 id(**唯一计入面板的口径** —— 许了未还愿不计数)。
//
// 达成判定读 game.counters(与成就同一处计数源,不另立计数);
// 还愿词条经 core/xuYuan 的 xuYuanModsOf 唯一出口算出,再由 player 注入位进面板。

export const useXuYuan = defineStore('xuyuan', () => {
  const wished = ref<string[]>([])
  const fulfilled = ref<string[]>([])

  const counters = computed(() => useGame().counters)

  const rows = computed(() => xuYuanRows(counters.value, wished.value, fulfilled.value))
  const fulfilledCount = computed(() => fulfilled.value.length)

  /** 许愿:花灵石押下一桩愿(去重;未知 id 不收;灵石不足拒) */
  function makeWish(id: string): { ok: boolean; reason: string } {
    const def = xuYuanDef(id)
    if (!def) return { ok: false, reason: '无此愿' }
    if (wished.value.includes(id)) return { ok: false, reason: '已许此愿' }
    if (!useResources().spendStone(xuYuanCost(def))) return { ok: false, reason: '灵石不足' }
    wished.value = [...wished.value, id]
    return { ok: true, reason: '' }
  }

  /** 还愿:须已许、条件达成、未还过 —— 得常驻词条(经唯一出口并入面板) */
  function claimWish(id: string): { ok: boolean; reason: string } {
    const def = xuYuanDef(id)
    if (!def) return { ok: false, reason: '无此愿' }
    if (!wished.value.includes(id)) return { ok: false, reason: '尚未许愿' }
    if (fulfilled.value.includes(id)) return { ok: false, reason: '已还此愿' }
    if (!xuYuanDone(def, counters.value)) return { ok: false, reason: '愿尚未成' }
    fulfilled.value = [...fulfilled.value, id]
    return { ok: true, reason: '' }
  }

  /** 某愿是否已许 */
  function isWished(id: string): boolean {
    return wished.value.includes(id)
  }

  /** 坏档自愈:只留真实 id、去重;fulfilled ⊆ wished(没许过的愿不配已还) */
  function sanitize() {
    const known = new Set(ALL_XUYUAN_IDS)
    const cleanIds = (v: unknown): string[] =>
      Array.isArray(v) ? [...new Set(v.filter((id) => typeof id === 'string' && known.has(id)))] : []
    wished.value = cleanIds(wished.value)
    fulfilled.value = cleanIds(fulfilled.value).filter((id) => wished.value.includes(id))
  }

  // 把还愿词条注入 player:与器魂/法宝/古宝/神台同一手法(单向,player 不反向依赖)
  usePlayer().registerXuYuanModsProvider(() => xuYuanModsOf(fulfilled.value))

  return {
    wished, fulfilled, counters, rows, fulfilledCount,
    makeWish, claimWish, isWished,
    sanitize
  }
}, {
  persist: {
    ...persistConfig('xuyuan'),
    afterHydrate: () => useXuYuan().sanitize()
  }
})
