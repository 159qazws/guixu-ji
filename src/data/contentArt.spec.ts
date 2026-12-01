import { describe, expect, it } from 'vitest'
import {
  ARTIFACT_MOTIF, CONTENT_MOTIFS, GEM_MOTIF, GONGFA_MOTIF, MATERIAL_MOTIF, PILL_MOTIF,
  SECRET_MOTIF, SOUL_MOTIF, contentMotif, motifDef, type ContentDomain, type MotifName,
} from '@/data/contentArt'
import { PILLS } from '@/data/pills'
import { MATERIALS } from '@/data/materials'
import { GONGFA } from '@/data/gongfa'
import { SECRET_REALMS } from '@/data/secretRealms'
import { ARTIFACTS } from '@/data/artifacts'
import { GEM_DEFS } from '@/data/gems'
import { SOUL_TYPES } from '@/data/souls'

// 内容纹样守卫。
//
// 这套徽记是「图文并茂」里**零成本**的那一层(矢量、currentColor、整集 <3KB),
// 一旦某条目漏登记或映射到一个不存在的纹样,界面上就是「这一格本该有图却是空的」。
// 用机器守住三条底线:有形状、坐标在框内、每张数据表的条目都被覆盖且无悬空 id。

const NAMES = Object.keys(CONTENT_MOTIFS) as MotifName[]

describe('内容纹样:完整性', () => {
  it('每个纹样都有形状(路径或圆点至少其一)与无障碍名', () => {
    expect(NAMES.length).toBeGreaterThan(0)
    for (const name of NAMES) {
      const def = CONTENT_MOTIFS[name]
      const hasShape = def.paths.length > 0 || (def.dots?.length ?? 0) > 0
      expect(hasShape, `${name} 一条路径、一个圆点都没有`).toBe(true)
      for (const d of def.paths) expect(d.trim().length, `${name} 有空路径`).toBeGreaterThan(0)
      expect(def.label.trim().length, `${name} 缺无障碍名`).toBeGreaterThan(0)
    }
  })

  it('圆点落在 24×24 视框内且半径为正', () => {
    for (const name of NAMES) {
      for (const c of CONTENT_MOTIFS[name].dots ?? []) {
        expect(c.r, `${name} 圆点半径非正`).toBeGreaterThan(0)
        expect(c.cx - c.r >= -0.5 && c.cx + c.r <= 24.5, `${name} 圆点横向出框`).toBe(true)
        expect(c.cy - c.r >= -0.5 && c.cy + c.r <= 24.5, `${name} 圆点纵向出框`).toBe(true)
      }
    }
  })

  it('filled 只指向存在的路径下标', () => {
    for (const name of NAMES) {
      for (const i of CONTENT_MOTIFS[name].filled ?? []) {
        expect(Number.isInteger(i) && i >= 0 && i < CONTENT_MOTIFS[name].paths.length, `${name} filled 越界`).toBe(true)
      }
    }
  })

  it('motifDef 与取用表同源,不另造一份', () => {
    for (const name of NAMES) expect(motifDef(name)).toBe(CONTENT_MOTIFS[name])
  })
})

describe('内容纹样:每张数据表都被覆盖', () => {
  const cases: [string, { id: string; name: string }[], Record<string, MotifName>, ContentDomain][] = [
    ['丹药', PILLS, PILL_MOTIF, 'pill'],
    ['灵材', MATERIALS, MATERIAL_MOTIF, 'material'],
    ['功法', GONGFA, GONGFA_MOTIF, 'gongfa'],
    ['秘境', SECRET_REALMS, SECRET_MOTIF, 'secret'],
    ['法宝', ARTIFACTS, ARTIFACT_MOTIF, 'artifact'],
    ['宝石', GEM_DEFS, GEM_MOTIF, 'gem'],
    ['器魂', SOUL_TYPES, SOUL_MOTIF, 'soul'],
  ]

  for (const [label, rows, table, domain] of cases) {
    it(`${label}:每一条都登记了纹样`, () => {
      const missing = rows.filter((r) => !table[r.id]).map((r) => `${r.name}(${r.id})`)
      expect(missing, `以下${label}没有纹样映射:${missing.join('、')}`).toEqual([])
    })

    it(`${label}:映射的 id 都真实存在(无悬空)`, () => {
      const realIds = new Set(rows.map((r) => r.id))
      const stale = Object.keys(table).filter((id) => !realIds.has(id))
      expect(stale, `以下${label}纹样映射指向了不存在的 id:${stale.join('、')}`).toEqual([])
    })

    it(`${label}:映射到的纹样名都在纹样库里`, () => {
      for (const id of Object.keys(table)) {
        expect(CONTENT_MOTIFS[table[id]], `${label} ${id} 指向了不存在的纹样 ${table[id]}`).toBeDefined()
      }
    })

    it(`${label}:contentMotif 取用与表同源`, () => {
      for (const r of rows) expect(contentMotif(domain, r.id)).toBe(table[r.id])
    })
  }

  it('未知 id 返回 null,由调用方回退到文字', () => {
    expect(contentMotif('pill', 'p_nobody')).toBeNull()
    expect(contentMotif('gongfa', 'gf_nobody')).toBeNull()
    expect(contentMotif('artifact', 'af_nobody')).toBeNull()
    expect(contentMotif('gem', 'gem_nobody')).toBeNull()
    expect(contentMotif('soul', 'weiming')).toBeNull()
  })
})
