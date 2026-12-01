import { MANSIONS, MANSION_EVENT_LUCK, imageDef, type MansionDef } from '@/data/xiangxiu'
import { regionDef } from '@/data/regions'
import { worldOf } from '@/data/realms'
import { useGame } from '@/stores/game'

// 星象:以**游戏内时间**定值日宿(不是墙上时钟)——同一游戏日必得同一宿,刷新不换。
// 它只改一件事:值日宿所配界域之地,际遇概率 +10%。不加全局数值(否则就成了第二个天时)。

/** 二十八日一轮;负日数与非整数都安全 */
export function mansionOfDay(day: number): MansionDef {
  const idx = ((Math.floor(day) % 28) + 28) % 28
  return MANSIONS[idx]
}

export function todayMansion(): MansionDef {
  const day = Math.floor(useGame().totalPlaySec / 86400)
  return mansionOfDay(day)
}

/** 此宿所主之界 */
export function favoredWorld(m: MansionDef) {
  return imageDef(m.image)?.world ?? 'mortal'
}

/** 该区域今日是否得星象之利 */
export function isFavoredRegion(regionId: string): boolean {
  const region = regionDef(regionId)
  if (!region) return false
  return favoredWorld(todayMansion()) === worldOf(region.minMajor)
}

/** 际遇概率的星象加成(得利 0.1,否则 0) */
export function mansionEventLuck(regionId: string): number {
  return isFavoredRegion(regionId) ? MANSION_EVENT_LUCK : 0
}

/** 一行文案:值日宿 · 四象方位 · 分野 —— 宜…… */
export function todayMansionLine(): string {
  const m = todayMansion()
  const img = imageDef(m.image)!
  return `${m.fullName}直日 · ${img.name}${img.direction}方 · 分野${m.domain} —— 宜${m.good}`
}
