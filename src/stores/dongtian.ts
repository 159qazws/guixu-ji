import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { persistConfig } from '@/utils/storage'
import { usePlayer } from './player'
import { useResources } from './resources'
import { dongtianDef } from '@/data/dongtian'
import {
  ALL_DONGTIAN_IDS, DONGTIAN_SLOT_MAX, dongtianCost, dongtianModsOf, dongtianRows, housedOf,
  type DongtianInputs
} from '@/core/dongtian'

// 洞天福地分片:洞天的开辟账与安府账。
//
// 落盘只有两样(全走 sanitize 自愈,旧档零迁移):
//   · owned  已开辟的洞天 id;
//   · housed 已安入府中的洞天 id(**唯一计入面板的口径** —— 开辟了不安不计数)。
//
// 加成一律经 core/dongtian 的 dongtianModsOf 唯一出口算出,再由 player 注入位进面板;
// 本分片不自行往 finalStats 塞任何东西。开辟花灵石,是灵石的一条中后期真出口。

export const useDongtian = defineStore('dongtian', () => {
  const owned = ref<string[]>([])
  const housed = ref<string[]>([])

  const inputs = computed<DongtianInputs>(() => ({
    owned: owned.value,
    housed: housed.value
  }))

  const rows = computed(() => dongtianRows(inputs.value))
  /** 安府数(已归一,不超府位上限) */
  const housedCount = computed(() => housedOf(inputs.value).length)

  /** 开辟一方洞天:花灵石。无此洞天 / 已开辟 / 境界不足 / 灵石不足均拒 */
  function openDongtian(id: string): { ok: boolean; reason: string } {
    const def = dongtianDef(id)
    if (!def) return { ok: false, reason: '无此洞天' }
    if (owned.value.includes(id)) return { ok: false, reason: '已开辟' }
    if (usePlayer().major < def.reqMajor) return { ok: false, reason: '境界不足' }
    if (!useResources().spendStone(dongtianCost(def))) return { ok: false, reason: '灵石不足' }
    owned.value = [...owned.value, id]
    return { ok: true, reason: '' }
  }

  /** 安入府中:须已开辟、不重复安、不超府位 */
  function house(id: string): { ok: boolean; reason: string } {
    if (!dongtianDef(id)) return { ok: false, reason: '无此洞天' }
    if (!owned.value.includes(id)) return { ok: false, reason: '尚未开辟' }
    if (housed.value.includes(id)) return { ok: false, reason: '已安入府中' }
    if (housedOf(inputs.value).length >= DONGTIAN_SLOT_MAX) return { ok: false, reason: `府位已满(${DONGTIAN_SLOT_MAX})` }
    housed.value = [...housed.value, id]
    return { ok: true, reason: '' }
  }

  /** 撤出府中 */
  function unhouse(id: string): { ok: boolean; reason: string } {
    if (!housed.value.includes(id)) return { ok: false, reason: '不在府中' }
    housed.value = housed.value.filter((x) => x !== id)
    return { ok: true, reason: '' }
  }

  /** 一键安府:按已开辟里「门槛高者先」尽量填满府位 */
  function houseBest(): number {
    const pool = owned.value
      .filter((id) => !housed.value.includes(id))
      .map((id) => dongtianDef(id)!)
      .filter(Boolean)
      .sort((a, b) => b.reqMajor - a.reqMajor)
    let n = 0
    for (const def of pool) {
      if (housedOf(inputs.value).length >= DONGTIAN_SLOT_MAX) break
      if (house(def.id).ok) n++
    }
    return n
  }

  /** 某洞天是否在府中 */
  function isHoused(id: string): boolean {
    return housedOf(inputs.value).includes(id)
  }

  /** 坏档自愈:只留真实 id、去重;housed ⊆ owned 且不超府位上限 */
  function sanitize() {
    const known = new Set(ALL_DONGTIAN_IDS)
    const cleanIds = (v: unknown): string[] =>
      Array.isArray(v) ? [...new Set(v.filter((id) => typeof id === 'string' && known.has(id)))] : []
    owned.value = cleanIds(owned.value)
    housed.value = housedOf({ owned: owned.value, housed: cleanIds(housed.value) })
      .filter((id) => owned.value.includes(id))
  }

  // 把洞天词条注入 player:与器魂/法宝/古宝/神台/时装/心愿同一手法(单向,player 不反向依赖)
  usePlayer().registerDongtianModsProvider(() => dongtianModsOf(inputs.value))

  return {
    owned, housed, inputs, rows, housedCount,
    openDongtian, house, unhouse, houseBest, isHoused,
    sanitize
  }
}, {
  persist: {
    ...persistConfig('dongtian'),
    afterHydrate: () => useDongtian().sanitize()
  }
})
