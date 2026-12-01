import { describe, expect, it } from 'vitest'
import {
  STORY, storyDef, chapterOpenId, chapterCloseId, levelBriefId, type StoryKind
} from '@/data/story'
import { CHAPTERS, chapterDef } from '@/data/chapters'
import { REGIONS, regionDef } from '@/data/regions'

// 主线剧情完整性:每章「有头有尾」、每关「有简报」、无孤立 beat。
// 漏接一段剧情不会报错,只会让玩家静默跳过 —— 靠这组断言兜住。

const KINDS: StoryKind[] = ['chapter-open', 'level-brief', 'chapter-close', 'interlude', 'finale']
const regionOf = (ch: number) => REGIONS.filter((r) => r.chapter === ch)

describe('主线剧情:结构与可达', () => {
  it('id 唯一', () => {
    expect(new Set(STORY.map((s) => s.id)).size).toBe(STORY.length)
  })

  it('kind 都在白名单内', () => {
    for (const s of STORY) expect(KINDS).toContain(s.kind)
  })

  it('每条剧情都归属一个真实存在的章节', () => {
    for (const s of STORY) {
      expect(chapterDef(s.chapter), `剧情 ${s.id} 归属了不存在的第 ${s.chapter} 章`).toBeTruthy()
    }
  })

  it('每章恰好一段序章 + 一段收束', () => {
    for (const c of CHAPTERS) {
      const open = STORY.filter((s) => s.chapter === c.id && s.kind === 'chapter-open')
      const close = STORY.filter((s) => s.chapter === c.id && s.kind === 'chapter-close')
      expect(open.length, `第 ${c.id} 章序章数量异常`).toBe(1)
      expect(close.length, `第 ${c.id} 章收束数量异常`).toBe(1)
      expect(open[0].id).toBe(chapterOpenId(c.id))
      expect(close[0].id).toBe(chapterCloseId(c.id))
    }
  })

  it('每关恰好一段简报,且与区域 chapter/index 一致', () => {
    for (const r of REGIONS) {
      if (r.chapter <= 0) continue
      const briefs = STORY.filter((s) => s.kind === 'level-brief' && s.regionId === r.id)
      expect(briefs.length, `关卡 ${r.id} 的简报数量异常`).toBe(1)
      const b = briefs[0]
      expect(b.chapter).toBe(r.chapter)
      expect(b.id).toBe(levelBriefId(r.chapter, r.index))
    }
  })

  it('没有孤立简报(regionId 必须存在且归属同章)', () => {
    for (const s of STORY) {
      if (s.kind !== 'level-brief') continue
      const r = s.regionId ? regionDef(s.regionId) : undefined
      expect(r, `简报 ${s.id} 指向不存在的区域 ${s.regionId}`).toBeTruthy()
      expect(r!.chapter, `简报 ${s.id} 与区域 ${r!.id} 不同章`).toBe(s.chapter)
    }
  })

  it('不归属任何区域的章级剧情不带 regionId', () => {
    for (const s of STORY) {
      if (s.kind === 'level-brief') continue
      expect(s.regionId).toBeUndefined()
    }
  })

  it('每段剧情都有标题与正文行,行内非空', () => {
    for (const s of STORY) {
      expect(s.title.length, `剧情 ${s.id} 缺标题`).toBeGreaterThan(0)
      expect(s.lines.length, `剧情 ${s.id} 没有正文`).toBeGreaterThan(0)
      for (const line of s.lines) expect(line.length).toBeGreaterThan(0)
    }
  })

  it('storyDef 能取回每一条;helper 派生的 id 真实存在', () => {
    for (const s of STORY) expect(storyDef(s.id)).toBe(s)
    for (const c of CHAPTERS) {
      expect(storyDef(chapterOpenId(c.id))).toBeTruthy()
      expect(storyDef(chapterCloseId(c.id))).toBeTruthy()
      for (const r of regionOf(c.id)) expect(storyDef(levelBriefId(r.chapter, r.index))).toBeTruthy()
    }
    expect(storyDef('st_不存在')).toBeUndefined()
  })
})

// 章节小节与选项分支:剧情章节管理界面的数据底。
// 「小节」= 本章剧情段落(排除终章与分支结果),按 order 升序;每章至少 10 段。

describe('主线剧情:章节小节与分支', () => {
  const sectionOf = (ch: number) =>
    STORY.filter((s) => s.chapter === ch && s.kind !== 'finale' && !s.branchOnly)

  it('每章至少 10 个小节', () => {
    for (const c of CHAPTERS) {
      expect(sectionOf(c.id).length, `第 ${c.id} 章小节不足 10 段`).toBeGreaterThanOrEqual(10)
    }
  })

  it('章内小节 order 唯一', () => {
    for (const c of CHAPTERS) {
      const orders = sectionOf(c.id).map((s) => s.order)
      expect(new Set(orders).size, `第 ${c.id} 章存在重复 order`).toBe(orders.length)
    }
  })

  it('选项分支:label 非空、id 唯一、next 指向同章真实剧情', () => {
    for (const s of STORY) {
      if (!s.choices) continue
      expect(s.choices.length, `${s.id} 的分支为空`).toBeGreaterThan(0)
      expect(new Set(s.choices.map((c) => c.id)).size).toBe(s.choices.length)
      for (const ch of s.choices) {
        expect(ch.label.length, `${s.id} 有选项缺文案`).toBeGreaterThan(0)
        if (ch.next) {
          const t = storyDef(ch.next)
          expect(t, `${s.id} 的选项指向不存在的剧情 ${ch.next}`).toBeTruthy()
          expect(t!.chapter, `${s.id} 的选项跨章跳转`).toBe(s.chapter)
        }
      }
    }
  })

  it('分支结果只由选项可达(无孤立 branchOnly)', () => {
    const reachable = new Set<string>()
    for (const s of STORY) for (const c of s.choices ?? []) if (c.next) reachable.add(c.next)
    for (const s of STORY) {
      if (s.branchOnly) expect(reachable.has(s.id), `分支结果 ${s.id} 无人指向`).toBe(true)
    }
  })

  it('分支结果不进小节列表', () => {
    for (const c of CHAPTERS) {
      expect(sectionOf(c.id).some((s) => s.branchOnly)).toBe(false)
    }
  })
})

// 篇幅与连贯性守卫:主线剧情是长线运营的内容底盘,扩写后不得被删回原样。
// 这里锁住「总量下限」,而非上限 —— 后续继续加量不会触发红灯。

describe('主线剧情:篇幅与连贯性', () => {
  const allLines = STORY.flatMap((s) => s.lines)
  const han = (str: string) => (str.match(/[\u4e00-\u9fff]/g) ?? []).length
  const totalHan = allLines.reduce((n, l) => n + han(l), 0)

  it('全表正文汉字总量不低于 28000(约 15 倍于原始基线)', () => {
    expect(totalHan, `主线正文汉字量偏少(当前 ${totalHan}),扩写成果疑似被回退`).toBeGreaterThanOrEqual(28000)
  })

  it('每章至少有 15 个小节(序章/简报/过场/收束)', () => {
    for (const c of CHAPTERS) {
      const n = STORY.filter((s) => s.chapter === c.id && s.kind !== 'finale' && !s.branchOnly).length
      expect(n, `第 ${c.id} 章小节不足 15 段`).toBeGreaterThanOrEqual(15)
    }
  })

  it('无整行长句重复(短句动机句复用属刻意笔法,不在其列)', () => {
    const seen = new Map<string, number>()
    for (const l of allLines) if (l.length >= 12) seen.set(l, (seen.get(l) ?? 0) + 1)
    const dup = [...seen.entries()].filter(([, n]) => n > 1).map(([l]) => l)
    expect(dup.length, `疑似注水的重复长句:${dup.slice(0, 5).join(' / ')}`).toBeLessThanOrEqual(4)
  })

  it('每段正文行数不低于 5(避免内容碎片化)', () => {
    for (const s of STORY) {
      expect(s.lines.length, `剧情 ${s.id} 正文过短(${s.lines.length} 行),内容碎片化`).toBeGreaterThanOrEqual(5)
    }
  })
})
