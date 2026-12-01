// 境界章 · 纯函数层。
//
// 纪律与 core/hints、core/breakthroughStages 一致:**不 import 任何 store**,
// 状态由调用方以 (major, sub) 的快照形式递进来。这样 spec 才能把边界逐条钉死,
// 界面也不会自己造第二套「当前在哪一章」的读数。
//
// 只做三件事:定位(第几章第几段)、读内容(章题/小记/该做什么)、预告下一境主课。
// 不参与任何结算 —— 破境成败仍由 core/breakthrough 独自判定。

import { SUB_PER_MAJOR } from '@/data/constants'
import { MAX_MAJOR, realmDef } from '@/data/realms'
import {
  BAND_SPANS, REALM_CHAPTERS, realmChapterOf,
  type ChapterBand, type ChapterLesson, type RealmChapter
} from '@/data/realmChapters'

export interface ChapterProgress {
  /** 第几章(0 基)与总章数 */
  chapterIndex: number
  chapterTotal: number
  /** 第几章(1 基,给人看) */
  chapterNo: number
  /** 本境第几层(1 基) */
  layerNo: number
  layersPerRealm: number
  /** 第几段(0 入境 / 1 精进 / 2 圆满)与总段数 */
  bandIndex: number
  bandTotal: number
  /** 本段内容(已取当前境的那一份,不是第 0 章的) */
  band: ChapterBand
  /** 距本段结束还差几层(0 = 本段最后一层) */
  toBandEnd: number
  /** 本境是否已走到最后一层(圆满) */
  atRealmEnd: boolean
}

/** 大境界钳到合法区间 —— 与 realmChapterOf 同一口径,避免两处各钳一次 */
function clampMajor(major: number): number {
  return Math.min(Math.max(0, Math.floor(major || 0)), MAX_MAJOR)
}

/** 小层钳到 [0, SUB_PER_MAJOR-1] */
function clampSub(sub: number): number {
  return Math.min(Math.max(0, Math.floor(sub || 0)), SUB_PER_MAJOR - 1)
}

/** 取某大境界的章 */
export function chapterOf(major: number): RealmChapter {
  return realmChapterOf(clampMajor(major))
}

/** 某小层属于第几段(0/1/2)。边界只在数据里写一次(BAND_SPANS),这里不重写阈值 */
export function bandIndexOf(sub: number): number {
  const s = clampSub(sub)
  const i = BAND_SPANS.findIndex((b) => s >= b.from && s <= b.to)
  return i < 0 ? BAND_SPANS.length - 1 : i
}

/** 取当前境、当前层所属的段(带本境自己的小记与去处) */
export function bandOf(major: number, sub: number): ChapterBand {
  const ch = realmChapterOf(clampMajor(major))
  return ch.bands[bandIndexOf(sub)]
}

/** 当前进度(第几章第几段、还剩几层到下一段) */
export function chapterProgress(major: number, sub: number): ChapterProgress {
  const m = clampMajor(major)
  const s = clampSub(sub)
  const ch = realmChapterOf(m)
  const bandIndex = bandIndexOf(s)
  const band = ch.bands[bandIndex]
  return {
    chapterIndex: m,
    chapterTotal: REALM_CHAPTERS.length,
    chapterNo: m + 1,
    layerNo: s + 1,
    layersPerRealm: SUB_PER_MAJOR,
    bandIndex,
    bandTotal: ch.bands.length,
    band,
    toBandEnd: Math.max(0, band.to - s),
    atRealmEnd: s >= SUB_PER_MAJOR - 1
  }
}

export interface NextLesson {
  /** 下一境名(如「筑基」) */
  realmName: string
  /** 下一境主课名(如「聚灵阵 · 炼丹炉」) */
  lessonName: string
  /** 主课说明 */
  detail: string
  /** 那一境的章名 */
  title: string
}

/**
 * 下一境将开的主课 —— 给「破境之后能得到什么」一个具体答案。
 * 界尽头(大罗)返回 null:没有下一境,不该硬凑。
 */
export function nextLessonOf(major: number): NextLesson | null {
  const m = clampMajor(major)
  if (m >= MAX_MAJOR) return null
  const next = realmChapterOf(m + 1)
  return {
    realmName: realmDef(m + 1).name,
    lessonName: next.lesson.name,
    detail: next.lesson.detail,
    title: next.title
  }
}

/** 本境主课(当前这一境该摸熟的东西) */
export function currentLessonOf(major: number): ChapterLesson {
  return chapterOf(major).lesson
}
