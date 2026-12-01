import { defineStore } from 'pinia'
import { ref } from 'vue'
import { persistConfig } from '@/utils/storage'
import { MAPS, mapById, mapsUpToTier } from '@/data/tables/maps'
import { DAILY_BATTLE_CAP } from '@/data/tables/battleConst'
import { dayNumberOf } from '@/core/daily'

// 世界分片(规格书 §20 world/daily):地图推进 + 每日打怪次数账。
// 与既有 adventure(区域历练)分片解耦 —— 区域是「一条链的关卡」,
// 地图是「离线按层结算的挂机位」(§10.3);两者并存,各记各的进度。
//
// 存档纪律:沿用项目唯一的持久化体系(utils/storage + persistPlugin),
// 不另造第二套。旧档缺本分片 → 建店默认值兜底(见 utils/saveMigration.ts)。

/** 起始地图:MAPS 首张(大道宗,offlineSettle = true) */
export const START_MAP_ID = MAPS[0].id

export const useWorld = defineStore('world', () => {
  /** 当前离线挂机地图 */
  const currentMapId = ref(START_MAP_ID)
  /** 已解锁地图 id(挑战首领成功逐张解锁,§10.3) */
  const unlockedMaps = ref<string[]>([START_MAP_ID])
  /** 每张地图已推到的层数(离线按此层数结算,§10.3) */
  const maxFloorPerMap = ref<Record<string, number>>({})
  /** 打怪次数账所属 UTC 日号(0 = 未初始化;与 core/daily 同一日界) */
  const battleDay = ref(0)
  /** 今日已计入上限的打怪场数(§10.4) */
  const battleCount = ref(0)

  function mapDef() {
    return mapById(currentMapId.value) ?? MAPS[0]
  }

  function unlockedMapList() {
    return unlockedMaps.value.map((id) => mapById(id)).filter((m): m is NonNullable<typeof m> => !!m)
  }

  /** 跨日推进:UTC 日界一到,打怪次数归零(§20.1 每日重置点) */
  function ensureDaily(now: number = Date.now()) {
    const day = dayNumberOf(now)
    if (battleDay.value !== day) {
      battleDay.value = day
      battleCount.value = 0
    }
    return day
  }

  /** 进入已解锁地图 */
  function enterMap(id: string): boolean {
    if (!mapById(id) || !unlockedMaps.value.includes(id)) return false
    currentMapId.value = id
    return true
  }

  /**
   * 挑战首领成功 → 按阶开放离线挂机图(§10.3)。
   *
   * 一次首领通关开放「该阶及以下」的全部地图,返回本次新解锁的 id(已全开返回空数组)。
   * 按阶而非逐张,是因为区域(33)少于地图(48):逐张推进只走得到第 34 张,
   * 仙界后段 14 张图会被永久锁死。解锁顺序仍与 tables/maps.ts 的阶升序一致。
   */
  function unlockMapsUpToTier(tier: number): string[] {
    const want = mapsUpToTier(tier)
    const fresh = want.filter((m) => !unlockedMaps.value.includes(m.id))
    if (fresh.length) unlockedMaps.value = [...unlockedMaps.value, ...fresh.map((m) => m.id)]
    return fresh.map((m) => m.id)
  }

  /** 该地图当前层数(缺省从第 1 层起) */
  function floorOf(mapId: string = currentMapId.value): number {
    const map = mapById(mapId)
    const max = map?.floors ?? 1
    const raw = maxFloorPerMap.value[mapId] ?? 1
    return Math.min(max, Math.max(1, Math.floor(raw)))
  }

  /** 记录推到某一层(只增不减) */
  function setMaxFloor(mapId: string, floor: number) {
    const map = mapById(mapId)
    if (!map) return
    const n = Math.min(map.floors, Math.max(1, Math.floor(floor)))
    const cur = maxFloorPerMap.value[mapId] ?? 0
    if (n > cur) maxFloorPerMap.value = { ...maxFloorPerMap.value, [mapId]: n }
  }

  /** 今日剩余可计入上限的打怪场数 */
  function remainingCap(): number {
    return Math.max(0, DAILY_BATTLE_CAP - battleCount.value)
  }

  /**
   * 记一次打怪场数。返回「计入上限的场数」与「超限无收益的场数」。
   * 天机/禁地等豁免入口**不应调用本函数**(不计入日上限,§10.4)。
   */
  function recordBattles(count: number): { counted: number; overflow: number } {
    const want = Math.max(0, Math.floor(count))
    const allowed = remainingCap()
    const counted = Math.min(want, allowed)
    const overflow = want - counted
    if (counted > 0) battleCount.value += counted
    return { counted, overflow }
  }

  /** 坏档自愈:逐字段夹回合法域 */
  function sanitize() {
    const int0 = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0)
    if (!mapById(currentMapId.value)) currentMapId.value = START_MAP_ID
    if (!Array.isArray(unlockedMaps.value)) unlockedMaps.value = []
    unlockedMaps.value = [...new Set(unlockedMaps.value.filter((id) => typeof id === 'string' && !!mapById(id)))]
    if (!unlockedMaps.value.includes(currentMapId.value)) unlockedMaps.value = [...unlockedMaps.value, currentMapId.value]
    if (!maxFloorPerMap.value || typeof maxFloorPerMap.value !== 'object') maxFloorPerMap.value = {}
    const floors: Record<string, number> = {}
    for (const [id, v] of Object.entries(maxFloorPerMap.value)) {
      const map = mapById(id)
      if (map && Number.isFinite(v)) floors[id] = Math.min(map.floors, Math.max(1, Math.floor(v)))
    }
    maxFloorPerMap.value = floors
    battleDay.value = int0(battleDay.value)
    battleCount.value = Math.min(int0(battleCount.value), DAILY_BATTLE_CAP)
  }

  return {
    currentMapId, unlockedMaps, maxFloorPerMap, battleDay, battleCount,
    mapDef, unlockedMapList, ensureDaily, enterMap, unlockMapsUpToTier,
    floorOf, setMaxFloor, remainingCap, recordBattles, sanitize
  }
}, {
  persist: {
    ...persistConfig('world'),
    // 读档即洗:地图/层数/次数坏值不炸面板(零迁移,旧档缺字段保留默认)
    afterHydrate: () => { useWorld().sanitize() }
  }
})
