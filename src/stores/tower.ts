import { defineStore } from 'pinia'
import { ref } from 'vue'
import { persistConfig } from '@/utils/storage'
import { TOWER_RECENT_CAP, towerDayKey } from '@/data/tower'

// 镇虚塔分片:塔是「镇虚」永恒之塔 —— 战绩跨转世保留。
// 因此本店**刻意没有 resetForRebirth**:reincarnation.ts 的清世名单不挂本店,
// 转世后 topFloor 依旧是这个世界记下来的高度。
//
// 首通真值只有一个:topFloor(层首通天然是前缀闭合的,到过 n 层必到过 n-1 层)。
// clearedRecent 只留最近若干层供界面展示,裁剪它**不会**让旧层重新变成首通
// (判定只看 floor > topFloor,见 core/tower.ts)。

export interface TowerFeedback {
  at: number
  win: boolean
  /** 所战层 */
  floor: number
  guardian: boolean
  /** 是否首通(败战为 false) */
  firstClear: boolean
  rounds: number
  hpLeftPct: number
  /** 本战实得灵石(已折成数值,供界面飘字) */
  stone: number
  equipGained: boolean
  foeName: string
  /** 败退后回到的起爬层(仅败战有) */
  retreatedTo?: number
}

export const useTower = defineStore('tower', () => {
  /** 历史最高首通层(世界战绩,跨转世) */
  const topFloor = ref(0)
  /** 最近首通的层(裁剪上限 TOWER_RECENT_CAP;仅展示/诊断用) */
  const clearedRecent = ref<number[]>([])
  /** 重复计数所属自然日 */
  const repeatDay = ref(0)
  /** 今日已打的重复层场数(0 起) */
  const repeatCount = ref(0)

  // —— 以下为登塔会话态,不落盘(pick 不含):关页面即收塔,重开从 checkpoint 起 ——
  /** 当前所在层;0 = 未在塔中 */
  const currentFloor = ref(0)
  /** 最近一战反馈(界面结算行) */
  const lastFeedback = ref<TowerFeedback | null>(null)

  /** 记一层首通。幂等且单调:已到过的层不重复记,低层不倒灌。返回是否新记。 */
  function markFirstClear(floor: number): boolean {
    const f = Math.floor(floor)
    if (!Number.isFinite(f) || f <= topFloor.value) return false
    topFloor.value = f
    clearedRecent.value = [f, ...clearedRecent.value.filter((x) => x !== f)].slice(0, TOWER_RECENT_CAP)
    return true
  }

  /** 记一场重复层(跨日自动清零计数) */
  function noteRepeat(now: number = Date.now()): number {
    const day = towerDayKey(now)
    if (repeatDay.value !== day) {
      repeatDay.value = day
      repeatCount.value = 0
    }
    repeatCount.value += 1
    return repeatCount.value - 1
  }

  function setFloor(f: number) {
    currentFloor.value = Number.isFinite(f) && f >= 1 ? Math.floor(f) : 0
  }
  function setFeedback(fb: TowerFeedback | null) {
    lastFeedback.value = fb
  }

  /** 严格类型 sanitize + 裁剪 + 坏档自愈:任何一字段坏掉都回落默认值,不许白屏 */
  function sanitize() {
    if (typeof topFloor.value !== 'number' || !Number.isFinite(topFloor.value) || topFloor.value < 0) {
      topFloor.value = 0
    } else {
      topFloor.value = Math.floor(topFloor.value)
    }
    if (!Array.isArray(clearedRecent.value)) {
      clearedRecent.value = []
    } else {
      const valid = [
        ...new Set(
          clearedRecent.value
            .filter((x): x is number => typeof x === 'number' && Number.isFinite(x) && x >= 1 && Math.floor(x) === x)
            .map((x) => Math.floor(x))
        )
      ].sort((a, b) => b - a).slice(0, TOWER_RECENT_CAP)
      // 真值兜底:recent 不许声称到过 topFloor 之上的层(坏档里塞大数不算数)
      clearedRecent.value = valid.filter((x) => x <= topFloor.value)
    }
    if (typeof repeatDay.value !== 'number' || !Number.isFinite(repeatDay.value) || repeatDay.value < 0) {
      repeatDay.value = 0
    } else {
      repeatDay.value = Math.floor(repeatDay.value)
    }
    if (typeof repeatCount.value !== 'number' || !Number.isFinite(repeatCount.value) || repeatCount.value < 0) {
      repeatCount.value = 0
    } else {
      repeatCount.value = Math.floor(repeatCount.value)
    }
    if (typeof currentFloor.value !== 'number' || !Number.isFinite(currentFloor.value) || currentFloor.value < 0) {
      currentFloor.value = 0
    }
    if (lastFeedback.value && (typeof lastFeedback.value !== 'object' || !Number.isFinite(lastFeedback.value.floor))) {
      lastFeedback.value = null
    }
  }

  return {
    topFloor, clearedRecent, repeatDay, repeatCount, currentFloor, lastFeedback,
    markFirstClear, noteRepeat, setFloor, setFeedback, sanitize
  }
}, {
  persist: {
    ...persistConfig('tower'),
    // 会话态(currentFloor/lastFeedback)不跨会话:塔随时可重进,从 checkpoint 起爬
    pick: ['topFloor', 'clearedRecent', 'repeatDay', 'repeatCount'],
    afterHydrate: () => { useTower().sanitize() }
  }
})
