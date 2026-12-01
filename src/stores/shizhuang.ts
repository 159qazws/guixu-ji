import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { persistConfig } from '@/utils/storage'
import { usePlayer } from './player'
import { useResources } from './resources'
import { shizhuangDef } from '@/data/shizhuang'
import {
  ALL_SHIZHUANG_IDS, shizhuangCost, shizhuangModsOf, shizhuangRows, wornOf,
  type ShizhuangInputs
} from '@/core/shizhuang'

// 时装外观分片:外观的添置账与穿戴账。
//
// 落盘只有两样(全走 sanitize 自愈,旧档零迁移):
//   · owned 已添置的外观 id;
//   · worn  各槽在穿的外观 id(**唯一计入面板的口径** —— 添置了不穿不计数)。
//
// 加成一律经 core/shizhuang 的 shizhuangModsOf 唯一出口算出,再由 player 注入位进面板;
// 本分片不自行往 finalStats 塞任何东西。添置花灵石,是灵石的一条真出口。

export const useShizhuang = defineStore('shizhuang', () => {
  const owned = ref<string[]>([])
  const worn = ref<string[]>([])

  const inputs = computed<ShizhuangInputs>(() => ({
    owned: owned.value,
    worn: worn.value
  }))

  const slotRows = computed(() => shizhuangRows(inputs.value))
  /** 在穿件数(已归一:同槽只算一件) */
  const wornCount = computed(() => wornOf(inputs.value).length)

  /** 添置一件外观:花灵石。无此物 / 已添置 / 境界不足 / 灵石不足均拒 */
  function buyOutfit(id: string): { ok: boolean; reason: string } {
    const def = shizhuangDef(id)
    if (!def) return { ok: false, reason: '无此外观' }
    if (owned.value.includes(id)) return { ok: false, reason: '已添置' }
    if (usePlayer().major < def.reqMajor) return { ok: false, reason: '境界不足' }
    if (!useResources().spendStone(shizhuangCost(def))) return { ok: false, reason: '灵石不足' }
    owned.value = [...owned.value, id]
    return { ok: true, reason: '' }
  }

  /** 穿上:须已添置;同槽自动替下旧件 */
  function wearOutfit(id: string): { ok: boolean; reason: string } {
    const def = shizhuangDef(id)
    if (!def) return { ok: false, reason: '无此外观' }
    if (!owned.value.includes(id)) return { ok: false, reason: '尚未添置' }
    if (worn.value.includes(id)) return { ok: false, reason: '已在身上' }
    // 先摘同槽,再穿上
    const next = worn.value.filter((x) => shizhuangDef(x)?.slot !== def.slot)
    worn.value = [...next, id]
    return { ok: true, reason: '' }
  }

  /** 脱下 */
  function unwearOutfit(id: string): { ok: boolean; reason: string } {
    if (!worn.value.includes(id)) return { ok: false, reason: '未穿此件' }
    worn.value = worn.value.filter((x) => x !== id)
    return { ok: true, reason: '' }
  }

  /** 某槽当前在穿的外观 id(未着为空串) */
  function wornInSlot(slotId: string): string {
    const row = slotRows.value.find((r) => r.slot.id === slotId)
    return row?.wornId ?? ''
  }

  /** 坏档自愈:只留真实 id、去重;worn ⊆ owned 且同槽只留一件 */
  function sanitize() {
    const known = new Set(ALL_SHIZHUANG_IDS)
    const cleanIds = (v: unknown): string[] =>
      Array.isArray(v) ? [...new Set(v.filter((id) => typeof id === 'string' && known.has(id)))] : []
    owned.value = cleanIds(owned.value)
    worn.value = wornOf({ owned: owned.value, worn: cleanIds(worn.value) })
      .filter((id) => owned.value.includes(id))
  }

  // 把时装的词条注入 player:与器魂/法宝/古宝/神台同一手法(单向,player 不反向依赖)
  usePlayer().registerShizhuangModsProvider(() => shizhuangModsOf(inputs.value))

  return {
    owned, worn, inputs, slotRows, wornCount,
    buyOutfit, wearOutfit, unwearOutfit, wornInSlot,
    sanitize
  }
}, {
  persist: {
    ...persistConfig('shizhuang'),
    afterHydrate: () => useShizhuang().sanitize()
  }
})
