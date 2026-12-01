import { ref } from 'vue'
import { defineStore } from 'pinia'
import type { CombatResult } from '@/types'

/**
 * 待播的战斗回放 —— 「战斗一律进独立页播」的搬运工。
 *
 * 谁写:BOSS 二级页(core/bossBattle.fightBoss)、门派禁地(page/path/SectTab.clearForbiddenFloor)
 *       在打完那一瞬间把成品挂进来,然后跳 pages/CombatView 播。
 * 谁读:views/CombatView(独立战斗页)。历练页自带独立页(AdventureBattleView),不走这里。
 *
 * 为什么不持久化:它只活在「刚打完 → 跳页」这一跳里。存下来只会让重开游戏凭空重放上一场;
 * 故本店刻意不给 persist 配置(见 utils/persistPlugin:不给 persist 即不落盘)。
 */
export interface PendingReplay {
  /** 换一场就换一个 key:CombatPanel 的 :key 用它重置回放游标 */
  at: number
  result: CombatResult
  title: string
  /** 有区域底图就铺到场景最底层;BOSS / 禁地战无区域,留空走纯 CSS 墨景 */
  regionId?: string
  /** 退出去哪儿(开战那一刻抓的 route.fullPath,回来时仍停在当时的二级页签) */
  returnPath: string
}

export const useCombat = defineStore('combat', () => {
  const replay = ref<PendingReplay | null>(null)
  function setReplay(r: PendingReplay) { replay.value = r }
  function clearReplay() { replay.value = null }
  return { replay, setReplay, clearReplay }
})
