import { CHAPTERS } from '@/data/chapters'
import { REGIONS } from '@/data/regions'
import { STORY } from '@/data/story'
import { POSTGAME_HOOKS } from '@/data/postgame'
import { SEASONS } from '@/data/season'
import { ACTIVITY_SLOTS } from '@/data/activityPool'
import { CONTENT_VERSION, contentLoadable } from '@/data/version'

// 内容注册表(长线运营的「内容层」索引)。
//
// 定位:这是**登记册 + 版本门**,不是第二套玩法。真正的玩法仍由既有唯一出口消费
//   · 章节/关卡 → core/mainline.ts + 走格子探索
//   · 剧情       → core/mainline.ts(主线) / core/finale.ts(终章) / core/postfinale.ts(余波)
// 本表只做三件事:把已有内容索引进一个域化清单、给出依赖关系、按版本门过滤。
//
// 纪律:
//   · **不重复登记数据**:条目由既有表派生(contentById 只返回索引元信息,不复制正文);
//   · **不新造第二套**:新增内容仍写回各自的数据表,注册表随表自动增长;
//   · **依赖拓扑可校验**:悬空 / 成环 → registryIssues 报出 → spec 红灯。

export type ContentDomain = 'chapter' | 'region' | 'story' | 'postgame' | 'feature' | 'season' | 'activity'

export interface UnlockRule {
  /** 需要的最低大境界(可达到的上限见 data/realms 的 MAX_MAJOR) */
  minMajor?: number
  /** 需要的最低章节号 */
  minChapter?: number
  /** 需要先完成的其他内容 id */
  requires?: string[]
}

export interface ContentEntry {
  /** 全局唯一 id:`<domain>:<localId>` */
  id: string
  /** 内容域 */
  domain: ContentDomain
  /** 引入该条目的内容版本号 */
  version: string
  /** 何时可玩 */
  unlock?: UnlockRule
  /** 依赖的其他内容 id(拓扑校验用) */
  dependsOn?: string[]
  /** 内置(编译进包)还是远程(云侧内容包下发) */
  source: 'builtin' | 'remote'
  /** 该条目可被本客户端加载的最低客户端版本(缺省 = 不限) */
  minClientVersion?: string
}

const id = (domain: ContentDomain, local: string) => `${domain}:${local}`

/** 由既有数据表派生出注册表条目(不复制正文,只登记索引与关系) */
function buildRegistry(): ContentEntry[] {
  const out: ContentEntry[] = []

  for (const c of CHAPTERS) {
    out.push({
      id: id('chapter', String(c.id)),
      domain: 'chapter',
      version: CONTENT_VERSION,
      unlock: { minChapter: c.id },
      source: 'builtin'
    })
  }

  for (const r of REGIONS) {
    out.push({
      id: id('region', r.id),
      domain: 'region',
      version: CONTENT_VERSION,
      unlock: { minMajor: r.minMajor },
      dependsOn: r.requireCleared ? [id('region', r.requireCleared)] : [],
      source: 'builtin'
    })
  }

  for (const s of STORY) {
    // 终章与余波章是章级内容(不属任何区域):依赖终章前的上一段即可,不进章节依赖
    const deps: string[] = []
    if (s.kind === 'level-brief' && s.regionId) deps.push(id('region', s.regionId))
    else if (s.kind === 'chapter-open' || s.kind === 'chapter-close') deps.push(id('chapter', String(s.chapter)))
    out.push({
      id: id('story', s.id),
      domain: 'story',
      version: CONTENT_VERSION,
      dependsOn: deps,
      source: 'builtin'
    })
  }

  for (const h of POSTGAME_HOOKS) {
    out.push({
      id: id('postgame', h.id),
      domain: 'postgame',
      version: CONTENT_VERSION,
      // 余波章的硬前置:终章既平(终章结局卡正文对应的剧情 beat)
      dependsOn: [id('story', 'st_finale_end')],
      source: 'builtin'
    })
  }

  // 赛季:运营内容,按内容版本登记;赛季之间无强依赖(轮换独立性),不挂 dependsOn
  for (const s of SEASONS) {
    out.push({
      id: id('season', s.id),
      domain: 'season',
      version: CONTENT_VERSION,
      source: 'builtin'
    })
  }

  // 活动位:常驻 + 轮换共用一个登记域,id 唯一即够(不挂依赖避免悬空)
  for (const a of ACTIVITY_SLOTS) {
    out.push({
      id: id('activity', a.id),
      domain: 'activity',
      version: CONTENT_VERSION,
      source: 'builtin'
    })
  }

  return out
}

let cache: ContentEntry[] | null = null

/** 全部内容条目(惰性构建,只算一次) */
export function contentRegistry(): ContentEntry[] {
  if (!cache) cache = buildRegistry()
  return cache
}

export function contentById(entryId: string): ContentEntry | undefined {
  return contentRegistry().find((e) => e.id === entryId)
}

export function contentByDomain(domain: ContentDomain): ContentEntry[] {
  return contentRegistry().filter((e) => e.domain === domain)
}

/**
 * 注册表自检:重复 id / 悬空 dependsOn / 依赖成环。
 * 返回问题清单(空 = 健康)。供 spec 与启动期自查使用。
 */
export function registryIssues(): string[] {
  const all = contentRegistry()
  const issues: string[] = []

  const seen = new Set<string>()
  for (const e of all) {
    if (seen.has(e.id)) issues.push(`重复内容 id:${e.id}`)
    seen.add(e.id)
  }

  for (const e of all) {
    for (const dep of e.dependsOn ?? []) {
      if (!seen.has(dep)) issues.push(`${e.id} 依赖了不存在的内容:${dep}`)
    }
  }

  // 环检测:DFS 三色标记
  const byId = new Map(all.map((e) => [e.id, e]))
  const color = new Map<string, 0 | 1 | 2>()
  const visit = (cur: string): void => {
    color.set(cur, 1)
    for (const dep of byId.get(cur)?.dependsOn ?? []) {
      const c = color.get(dep) ?? 0
      if (c === 1) issues.push(`内容依赖成环:${cur} → ${dep}`)
      else if (c === 0 && byId.has(dep)) visit(dep)
    }
    color.set(cur, 2)
  }
  for (const e of all) if ((color.get(e.id) ?? 0) === 0) visit(e.id)

  return [...new Set(issues)]
}

/** 该条目在给定客户端版本下能否加载(缺省用当前 CLIENT_VERSION) */
export function entryLoadable(entry: { minClientVersion?: string }, clientVersion?: string): boolean {
  return contentLoadable(entry.minClientVersion, clientVersion)
}
