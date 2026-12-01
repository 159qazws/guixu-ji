import type { RealmDef, WorldId } from '@/types'
import {
  IMMORTAL_LIFESPAN_BASE, IMMORTAL_LIFESPAN_GROWTH,
  MORTAL_LIFESPAN_BASE, MORTAL_LIFESPAN_GROWTH
} from './constants'

// 两界十二境:人间界九境(炼气→渡劫),仙界三境(真仙→大罗)。
// 原作四界二十一境是内容规模;复刻取「界」的骨架——跨界即质变,
// 寿元、曲线段、渡劫强度都按 world 切换,后续加界只是往这张表里添行。

export const WORLDS: Record<WorldId, { name: string; startMajor: number }> = {
  mortal: { name: '人间界', startMajor: 0 },
  immortal: { name: '仙界', startMajor: 9 }
}

export const REALMS: RealmDef[] = [
  { id: 0, name: '炼气', world: 'mortal', lifespanYears: lifespanOf(0), desc: '引气入体,踏上仙途。' },
  { id: 1, name: '筑基', world: 'mortal', lifespanYears: lifespanOf(1), desc: '筑就道基,凡俗已不能伤。' },
  { id: 2, name: '金丹', world: 'mortal', lifespanYears: lifespanOf(2), desc: '结丹圆满,寿与天齐之始。' },
  { id: 3, name: '元婴', world: 'mortal', lifespanYears: lifespanOf(3), desc: '婴成出窍,可越千里杀敌。' },
  { id: 4, name: '化神', world: 'mortal', lifespanYears: lifespanOf(4), desc: '神识化域,一念观山河。' },
  { id: 5, name: '炼虚', world: 'mortal', lifespanYears: lifespanOf(5), desc: '触摸虚空法则。' },
  { id: 6, name: '合体', world: 'mortal', lifespanYears: lifespanOf(6), desc: '法体合一,人间绝巅。' },
  { id: 7, name: '大乘', world: 'mortal', lifespanYears: lifespanOf(7), desc: '大乘期圆满,只待叩仙门。' },
  { id: 8, name: '渡劫', world: 'mortal', lifespanYears: lifespanOf(8), desc: '历九重天劫,一步一生死。' },
  { id: 9, name: '真仙', world: 'immortal', lifespanYears: lifespanOf(9), desc: '仙体凝成,人间已是传说。' },
  { id: 10, name: '金仙', world: 'immortal', lifespanYears: lifespanOf(10), desc: '金性不朽,大道随身。' },
  { id: 11, name: '大罗', world: 'immortal', lifespanYears: lifespanOf(11), desc: '大罗境:一证永证,诸界不磨。' }
]

export const SUB_NAMES = ['一层', '二层', '三层', '四层', '五层', '六层', '七层', '八层', '九层', '圆满']

/** 寿元按世界分段指数:人间界 ×3/境,仙界 ×4.2/境 —— 与战斗曲线同段不同底,
 *  保证「寿元墙」总比「修为墙」先一步到,转世是被推着走而非闲死。 */
export function lifespanOf(major: number): number {
  if (major < WORLDS.immortal.startMajor) {
    return MORTAL_LIFESPAN_BASE * MORTAL_LIFESPAN_GROWTH ** major
  }
  const k = major - WORLDS.immortal.startMajor
  return IMMORTAL_LIFESPAN_BASE * IMMORTAL_LIFESPAN_GROWTH ** k
}

export function realmDef(major: number): RealmDef {
  return REALMS[Math.min(Math.max(0, major), REALMS.length - 1)]
}

export function worldOf(major: number): WorldId {
  return major >= WORLDS.immortal.startMajor ? 'immortal' : 'mortal'
}

export const MAX_MAJOR = REALMS.length - 1
