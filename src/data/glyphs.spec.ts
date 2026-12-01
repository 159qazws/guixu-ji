import { describe, expect, it } from 'vitest'
import { GLYPHS, glyphDef, type GlyphName } from '@/data/glyphs'
import { SLOTS } from '@/data/slots'

// 图标集的回归锁。
//
// 这套矢量图标是全站唯一的「图形语言」,一旦某个图标漏了路径、或两个图标共用同一段路径
// (复制粘贴忘改),在界面上就是「有一格是空的」或「两处一模一样」—— 肉眼要翻很久才发现。
// 这里用机器守住四条底线:有形状、形状互不相同、坐标落在 24×24 视框内、无障碍名齐备。
//
// 造型好不好看不在测试里判 —— 那是设计的事,这里只保证它「画得出来、认得出、念得出」。

const NAMES = Object.keys(GLYPHS) as GlyphName[]

describe('图标集:完整性', () => {
  it('每个图标都有路径、有名字', () => {
    expect(NAMES.length).toBeGreaterThan(0)
    for (const name of NAMES) {
      const def = GLYPHS[name]
      expect(def.paths.length, `${name} 一条路径都没有`).toBeGreaterThan(0)
      for (const d of def.paths) expect(d.trim().length, `${name} 有空路径`).toBeGreaterThan(0)
      expect(def.label.trim().length, `${name} 缺无障碍名`).toBeGreaterThan(0)
    }
  })

  it('路径互不重复 —— 防止「换个名字沿用旧形状」', () => {
    const seen = new Map<string, string>()
    for (const name of NAMES) {
      for (const d of GLYPHS[name].paths) {
        const prev = seen.get(d)
        expect(prev, `${name} 与 ${prev} 共用同一段路径`).toBeUndefined()
        seen.set(d, name)
      }
    }
  })

  it('filled 只指向存在的路径下标', () => {
    for (const name of NAMES) {
      const def = GLYPHS[name]
      for (const i of def.filled ?? []) {
        expect(Number.isInteger(i) && i >= 0 && i < def.paths.length, `${name} 的 filled 下标越界`).toBe(true)
      }
    }
  })

  it('圆点落在 24×24 视框内且半径为正', () => {
    for (const name of NAMES) {
      for (const c of GLYPHS[name].dots ?? []) {
        expect(c.r, `${name} 的圆点半径非正`).toBeGreaterThan(0)
        expect(c.cx - c.r >= -0.5 && c.cx + c.r <= 24.5, `${name} 的圆点横向出框`).toBe(true)
        expect(c.cy - c.r >= -0.5 && c.cy + c.r <= 24.5, `${name} 的圆点纵向出框`).toBe(true)
      }
    }
  })

  it('给定了线宽就是正数(缺省由组件接管)', () => {
    for (const name of NAMES) {
      const w = GLYPHS[name].width
      if (w !== undefined) expect(w, `${name} 的线宽非正`).toBeGreaterThan(0)
    }
  })
})

describe('图标集:与装备槽咬合', () => {
  it('八个槽位 id 都能直接当图标名用(视图层 :name="s.id")', () => {
    for (const s of SLOTS) {
      expect(Object.prototype.hasOwnProperty.call(GLYPHS, s.id), `槽位 ${s.id} 没有对应图标`).toBe(true)
      // 类型层面也要站得住:EquipSlot 必须落在 GlyphName 的联合里
      const asGlyph: GlyphName = s.id
      expect(GLYPHS[asGlyph]).toBeDefined()
    }
  })
})

describe('图标集:取用', () => {
  it('glyphDef 与取用表同源,不另造一份', () => {
    for (const name of NAMES) expect(glyphDef(name)).toBe(GLYPHS[name])
  })
})
