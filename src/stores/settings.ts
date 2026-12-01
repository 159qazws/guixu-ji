import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { CombatPolicy } from '@/types'
import { persistConfig } from '@/utils/storage'

// 全局偏好:不持久化到玩法分片,单独一格,坏档不连坐。
export const useSettings = defineStore('settings', () => {
  const battleSpeed = ref(1) // 回放倍速
  const autoRecycleRank = ref(0) // 自动回收 ≤N 品装备(0=关)
  const reduceFx = ref(false)
  const sfxOn = ref(false) // 合成音效:默认关(H5 平台尊重用户/省电);只在手势路径出声
  const sfxVol = ref(1) // 音量档 0/1/2 = 低/中/高(档位表在 core/sfx 的 SFX_VOLS)
  /** 合成 BGM:与音效分开开关 —— 有人要音效但不要长音底噪,这是两种偏好 */
  const bgmOn = ref(false)
  const bgmVol = ref(1) // 0/1/2 = 低/中/高(档位表在 core/bgm 的 BGM_VOLS)
  const autoSave = ref(true) // 自动存档开关
  const autoSaveSec = ref(15) // 自动存档心跳间隔(秒)
  const autoConfirmEvent = ref(false) // 际遇自动确认:按默认选项处置,不再弹窗打断
  const pixelQuestOn = ref(true) // 荒驿灯火:荒驿问土后的像素小样入口(纯表现层,默认开)
  /** 灯录:已梦到过的灯盏 id(纯记录,不发奖励、不写玩法分片;读取一律过 normalizeLampSeen) */
  const lampSeen = ref<string[]>([])
  const fogOn = ref(true) // 诸域走格子:战争迷雾开关(仅表现层)
  const fogOpacity = ref(1) // 迷雾透明度档下标(见 data/fog 的 FOG_OPACITY_TIERS)
  const fogRefreshMs = ref(160) // 迷雾视觉刷新间隔(ms,见 data/fog 的 FOG_REFRESH_OPTIONS)
  /**
   * 条件式战斗策略(F-11):null = 不启用,战斗逐字走旧的加权随机。
   * 存的是纯数据,读取时由 core/combatPolicy.normalize 收口 —— 旧档/坏档不会把引擎带崩。
   */
  const combatPolicy = ref<CombatPolicy | null>(null)
  return { battleSpeed, autoRecycleRank, reduceFx, sfxOn, sfxVol, bgmOn, bgmVol, autoSave, autoSaveSec, autoConfirmEvent, pixelQuestOn, lampSeen, fogOn, fogOpacity, fogRefreshMs, combatPolicy }
}, { persist: persistConfig('settings') })
