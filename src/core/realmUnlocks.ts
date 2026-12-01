// 境界解锁 · 纯函数层(唯一出口)。
//
// 由来:REALMS_SPEC 每境都写了 unlocks,12 个 id 却几乎无人读取 ——
// 玩家破了一境,界面说不清「这一境开了什么」,这张表就只是纸上的承诺。
// 这一层把它接到人眼前:读哪一境解了什么、一路累积到了哪、每一条叫什么。
//
// 纪律(与 core/realmChapter 同一路数):
//   · 不 import 任何 store —— 状态由调用方以 major 的快照递进来;
//   · 判定口径只在 data/realmUnlocks(文案)与 data/tables/realmsSpec(声明)两处,
//     本文件只做「取、累积、去重」,不另写一份 id 列表;
//   · **不做闸门**:本层不改任何功能的开放与否(那会伤现有存档的体验),
//     只回答「按境界表,你走到这里该见过什么」;
//   · 不新增数值、不参与结算、不落任何持久化字段。

import { MAX_MAJOR } from '@/data/realms'
import { REALMS_SPEC } from '@/data/tables/realmsSpec'
import { realmUnlockDef, type RealmUnlockDef } from '@/data/realmUnlocks'

export type { RealmUnlockDef }

/** 一条解锁(文案取自 data/realmUnlocks;id 是它在境界表里的名字) */
export interface RealmUnlock {
  id: string
  name: string
  where: string
  desc: string
}

/** 大境界钳到合法区间 —— 与 realmDef / chapterOf 同一口径,越界不抛 */
function clampMajor(major: number): number {
  return Math.min(Math.max(0, Math.floor(major || 0)), MAX_MAJOR)
}

/** 取某大境界的解锁 id 列表(顺序照境界表;文案缺失时**跳过**,不编造) */
export function unlockIdsOf(major: number): string[] {
  const row = REALMS_SPEC[clampMajor(major)]
  return row ? [...row.unlocks] : []
}

/**
 * 累积到该境界的全部解锁:0 境一路加到这一境,按出现先后排、同一 id 只留第一次。
 * 去重是必要的 —— 境界表日后若把同一条解锁写进两个境界,玩家不该看见两行同名。
 */
export function unlocksUpTo(major: number): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  const last = clampMajor(major)
  for (let m = 0; m <= last; m++) {
    for (const id of unlockIdsOf(m)) {
      if (seen.has(id)) continue
      seen.add(id)
      out.push(id)
    }
  }
  return out
}

/** 解锁文案:id → {name, where, desc};未登记的 id 归 null(不给静默默认值) */
export function unlockLabel(id: string): RealmUnlockDef | null {
  return realmUnlockDef(id)
}

/** id 成行:把 id 串成带名字的一条;文案缺失就退回 id 自身,不吞掉这一条 */
function toRow(id: string): RealmUnlock {
  const def = unlockLabel(id)
  if (!def) return { id, name: id, where: '', desc: '' }
  return { id, name: def.name, where: def.where, desc: def.desc }
}

/** 本境新解锁(已是成行文案) —— 破境报喜时念的就是这一份 */
export function realmUnlocksOf(major: number): RealmUnlock[] {
  return unlockIdsOf(major).map(toRow)
}

/** 一路累积的解锁(成行文案,已去重保序) —— 「你如今手上有哪些」 */
export function realmUnlocksUpTo(major: number): RealmUnlock[] {
  return unlocksUpTo(major).map(toRow)
}

export interface NextRealmUnlocks {
  /** 下一境名(如「筑基」) */
  realmName: string
  /** 那一境新开的门 */
  unlocks: RealmUnlock[]
}

/**
 * 下一境将开什么 —— 渡劫面板里「破这一境,能得什么」的那一问。
 * 已至界尽头(大罗)返回 null:没有下一境,不硬凑预告。
 */
export function nextRealmUnlocks(major: number): NextRealmUnlocks | null {
  const m = clampMajor(major)
  if (m >= MAX_MAJOR) return null
  return {
    realmName: REALMS_SPEC[m + 1]?.name ?? '',
    unlocks: realmUnlocksOf(m + 1)
  }
}

/** 全表登记条数(审计用:须与境界表去重后的 id 数一致) */
export const REALM_UNLOCK_COUNT: number = new Set(
  REALMS_SPEC.flatMap((r) => r.unlocks)
).size
