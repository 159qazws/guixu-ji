// 抄经:把残页转成参悟助力。
//
// 残页原先是一整套死数据 —— resources 里没有 page 字段、materials 里的
// m_page_* 无人引用、worldMemory/endgame 给出的 'page' 产出被 offline 悄悄折成道韵。
// 这里给它一个真用途:抄经缩短当前参悟的剩余时间。
//
// 与参悟(gongfaStudy)的分工:
//   · gongfaStudy 决定「这一层要多少时间/道韵」—— 报价的唯一出口;
//   · 本模块只做一件事:**把已有的残页换成已经坐过的时间**,不改报价。

import { useResources } from '@/stores/resources'
import { useCultivation } from '@/stores/cultivation'
import { useUi } from '@/stores/ui'
import { useGame } from '@/stores/game'
import { consumeTributePaper } from '@/core/tributePaper'
import type { TributeScribePageRank } from '@/data/regionTributes'

/** 一阶残页抵多少秒参悟 */
export const PAGE_SECONDS: Record<number, number> = { 1: 30, 2: 120, 3: 480 }

/** 每种残页每次抄几张 */
export const PAGE_BATCH = 1

export interface PageKind {
  rank: number
  name: string
  desc: string
  /** 抵多少秒 */
  secs: number
  have: number
}

const PAGE_META: { rank: number; name: string; desc: string }[] = [
  { rank: 1, name: '残页', desc: '字迹已被虫蛀去大半,聊胜于无。' },
  { rank: 2, name: '真解残章', desc: '读之如有人在你耳边说话。' },
  { rank: 3, name: '仙篆残页', desc: '字是仙文,识得一半已属不易。' }
]

/** 当前持有的三种残页(供 UI 列表) */
export function pageInventory(): PageKind[] {
  const res = useResources()
  return PAGE_META.map((m) => ({
    ...m,
    secs: PAGE_SECONDS[m.rank],
    have: res.pageOf(m.rank)
  }))
}

export interface TranscribeResult {
  ok: boolean
  reason: string
  /** 抵掉的秒数 */
  gainedSec?: number
  /** 本次是否用土贡代纸 */
  viaTribute?: boolean
}

/**
 * 抄经一张:消耗一张指定阶的残页(或一张对应阶的抄经土贡),把当前参悟的起始时刻往前推。
 *
 * 推进 startedAt(而不是改 needSec)是关键:参悟的「已坐时辰」是单一真相,
 * needSec 一旦被改,进度条与报价就对不上了。往前推起点,进度自然变快。
 */
export function transcribe(rank: number, tributeId?: string): TranscribeResult {
  const res = useResources()
  const cult = useCultivation()
  const ui = useUi()

  const st = cult.studying
  if (!st) return { ok: false, reason: '并未在参悟功法' }
  const pageRank = Math.max(1, Math.min(3, Math.round(rank))) as TributeScribePageRank
  let viaTribute = false
  if (tributeId) {
    const r = consumeTributePaper(tributeId, pageRank)
    if (!r.ok) return { ok: false, reason: r.reason }
    viaTribute = true
  } else if (!res.spendPage(pageRank, PAGE_BATCH)) {
    return { ok: false, reason: '此类残页不足' }
  }

  const secs = PAGE_SECONDS[pageRank] ?? 0
  // 往前推起点 = 相当于已经多坐了一会儿;但不能推过头(推过头会让进度 >100% 提前完成,
  // 那会让「参悟要时间」变得形同虚设 —— 想提前完成请自己等或加更多页)
  const elapsed = (Date.now() - st.startedAt) / 1000
  const maxPush = Math.max(0, st.needSec - elapsed - 1)
  const push = Math.min(secs, maxPush)
  cult.studying = { ...st, startedAt: st.startedAt - push * 1000 }

  useGame().track('pagesCopied')
  ui.toast(viaTribute ? `以土贡代纸抄经,参悟快了 ${Math.round(push)} 息` : `抄经一张,参悟快了 ${Math.round(push)} 息`, 'good')
  return { ok: true, reason: '', gainedSec: push, viaTribute }
}

/** 残页阶数 → 可读名(供别处引用,避免各处手抄字符串) */
export function pageName(rank: number): string {
  return PAGE_META.find((m) => m.rank === Math.round(rank))?.name ?? `残页(${rank}阶)`
}
