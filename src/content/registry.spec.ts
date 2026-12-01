import { describe, expect, it } from 'vitest'
import { contentRegistry, contentById, contentByDomain, registryIssues, entryLoadable } from '@/content/registry'
import { CHAPTERS } from '@/data/chapters'
import { REGIONS } from '@/data/regions'
import { STORY } from '@/data/story'
import { POSTGAME_HOOKS } from '@/data/postgame'

// 内容注册表是长线运营「内容层」的索引 + 版本门。
// 它不复制正文:条目由既有数据表派生,随表自动增长 —— 用它守「新内容不漏登记、依赖不成环」。

describe('内容注册表:完整性', () => {
  it('自检无问题(无重复 id / 无悬空依赖 / 无成环)', () => {
    expect(registryIssues()).toEqual([])
  })

  it('每一章 / 每区域 / 每条剧情 / 每个余波钩子都有登记', () => {
    for (const c of CHAPTERS) expect(contentById(`chapter:${c.id}`), `第 ${c.id} 章未登记`).toBeTruthy()
    for (const r of REGIONS) expect(contentById(`region:${r.id}`), `区域 ${r.id} 未登记`).toBeTruthy()
    for (const s of STORY) expect(contentById(`story:${s.id}`), `剧情 ${s.id} 未登记`).toBeTruthy()
    for (const h of POSTGAME_HOOKS) expect(contentById(`postgame:${h.id}`), `余波 ${h.id} 未登记`).toBeTruthy()
  })

  it('分域计数与数据表一致', () => {
    expect(contentByDomain('chapter').length).toBe(CHAPTERS.length)
    expect(contentByDomain('region').length).toBe(REGIONS.length)
    expect(contentByDomain('story').length).toBe(STORY.length)
    expect(contentByDomain('postgame').length).toBe(POSTGAME_HOOKS.length)
  })

  it('id 全局唯一', () => {
    const ids = contentRegistry().map((e) => e.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('未登记的 id 取回 undefined', () => {
    expect(contentById('story:st_不存在')).toBeUndefined()
    expect(contentById('nope')).toBeUndefined()
  })
})

describe('内容注册表:依赖关系', () => {
  it('区域依赖其 requireCleared 区域', () => {
    for (const r of REGIONS) {
      const e = contentById(`region:${r.id}`)!
      if (r.requireCleared) expect(e.dependsOn).toContain(`region:${r.requireCleared}`)
    }
  })

  it('关卡简报依赖其所在区域;章节首尾依赖其章节', () => {
    for (const s of STORY) {
      const e = contentById(`story:${s.id}`)!
      if (s.kind === 'level-brief' && s.regionId) expect(e.dependsOn).toContain(`region:${s.regionId}`)
      if (s.kind === 'chapter-open' || s.kind === 'chapter-close') expect(e.dependsOn).toContain(`chapter:${s.chapter}`)
    }
  })

  it('余波钩子依赖终章结局(终章既平的硬前置)', () => {
    for (const h of POSTGAME_HOOKS) {
      expect(contentById(`postgame:${h.id}`)!.dependsOn).toContain('story:st_finale_end')
    }
  })

  it('内置条目标 source=builtin 且带内容版本', () => {
    for (const e of contentRegistry()) {
      expect(e.source).toBe('builtin')
      expect(e.version.length).toBeGreaterThan(0)
    }
  })
})

describe('内容版本门', () => {
  it('未声明 minClientVersion 的条目任何客户端都可加载', () => {
    expect(entryLoadable({})).toBe(true)
  })

  it('声明了则客户端版本 ≥ 门槛才可加载', () => {
    expect(entryLoadable({ minClientVersion: '1.0.0' }, '1.0.0')).toBe(true)
    expect(entryLoadable({ minClientVersion: '1.5.0' }, '1.0.0')).toBe(false)
    expect(entryLoadable({ minClientVersion: '0.9.0' }, '1.0.0')).toBe(true)
  })

  it('内置条目均可加载(未声明门槛)', () => {
    for (const e of contentRegistry()) expect(entryLoadable(e)).toBe(true)
  })
})
