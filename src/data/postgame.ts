import { postgameBeatId } from './story'

// 余波章(终章之后的内容延伸)—— **唯一一份**钩子表。
//
// 设计原则(见方案文档 §5):
//   · 既有终章一字不改:finale('end') 仍是这一局的收束;
//   · 延伸内容以「余波章 / 番外章」形式挂在其后,由 core/postfinale.ts 唯一出口调度;
//   · 钩子承接终章末尾那些**未点明**的伏笔(帖背墨迹 / 不明说的姓 / 不摇的灯),
//     不回溯改动 1~5 章,为后续新剧情与新世界观扩展预留承接入口。
//
// postgame 章槽从 100 起编号(本批统一 API:100 槽 = 「余波」线);后续新章槽往后排,
// 与主线章节(1~7)天然隔离,既有的「按章过滤」逻辑不会误收。

/** 余波章槽编号起点(与主线章节 1~7 隔离) */
export const POSTGAME_SLOT_BASE = 100

export interface PostFinaleHook {
  /** 钩子 id(postgame 内容域唯一标识) */
  id: string
  /** 展示标题 */
  title: string
  /** postgame 章槽编号(如 100) */
  slot: number
  /** 额外门槛(终章已破是硬前置,不在此列) */
  unlock?: { minRebirths?: number; minDaoSource?: number }
  /** 承接的剧情 beat id(走既有 STORY / StoryModal) */
  beats: string[]
}

export const POSTGAME_HOOKS: PostFinaleHook[] = [
  {
    id: 'pf_ink',
    title: '余波 · 帖背的字',
    slot: POSTGAME_SLOT_BASE,
    beats: [postgameBeatId('ink')]
  },
  {
    id: 'pf_name',
    title: '余波 · 一个姓',
    slot: POSTGAME_SLOT_BASE,
    beats: [postgameBeatId('name')]
  },
  {
    id: 'pf_lamp',
    title: '余波 · 东边的灯',
    slot: POSTGAME_SLOT_BASE,
    beats: [postgameBeatId('lamp')]
  }
]

export function hookDef(id: string): PostFinaleHook | undefined {
  return POSTGAME_HOOKS.find((h) => h.id === id)
}
