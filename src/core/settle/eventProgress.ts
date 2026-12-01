import type { EventDef } from '@/types'
import { chainOfEvent } from '@/data/chains'

// 际遇收尾的纯推进:once 记录、奇缘链推进、回响收录标记。
// 在线选择(exploration.settleEventProgress)与离线纯结算共用同一份推进逻辑 ——
// 只是前者落回 store,后者落回纯状态切片。

export interface EventProgressOutcome {
  /** 更新后的 once 记录 */
  seenOnceEvents: string[]
  /** 更新后的奇缘链进度 */
  eventChains: Record<string, number>
  /** 需要收录进图鉴的回响事件 id(无则 null) */
  echoId: string | null
  /** 链推进到的程(无链则 null);调用方据此触发 setChainStage 的完成计数 */
  chainStage: { id: string; stage: number } | null
}

export function applyEventProgress(
  ev: EventDef,
  choiceIndex: number,
  seenOnceEvents: string[],
  eventChains: Record<string, number>
): EventProgressOutcome {
  let seen = seenOnceEvents
  if (ev.once && !seen.includes(ev.id)) seen = [...seen, ev.id]

  let chains = eventChains
  let chainStage: { id: string; stage: number } | null = null
  const hit = chainOfEvent(ev.id)
  if (hit) {
    const chosen = ev.choices[choiceIndex]
    const stage = chosen?.endsChain ? hit.chain.stages.length : (eventChains[hit.chain.id] ?? 0) + 1
    chains = { ...eventChains, [hit.chain.id]: stage }
    chainStage = { id: hit.chain.id, stage }
  }

  return {
    seenOnceEvents: seen,
    eventChains: chains,
    echoId: ev.requireChainDone ? ev.id : null,
    chainStage
  }
}
