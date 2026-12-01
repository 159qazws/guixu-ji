import { describe, expect, it } from 'vitest'
import { readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { artOf, PLAYER_ART } from './art'
import { ENEMIES } from './enemies'
import { BOSS_FOES } from './bossFoes'
import { PEAK_BEASTS } from './peakBeasts'
import { PETS } from './pets'
import { COMPANIONS, DAOISTS } from './companions'
import { MENTORS } from './mentors'
import { REGIONS } from './regions'

// 全站配图守卫:任何「有内容」的条目都必须取得到图 ——
// 否则界面退化成文字/emoji,玩家看到的就是「这里本该有素材却没有」。

describe('全站配图接线', () => {
  it('敌人(含首位)都有立绘', () => {
    for (const e of ENEMIES) expect(artOf('enemy', e.id), `${e.name}(${e.id})缺图`).toBeTruthy()
  })
  it('六类 BOSS 的战斗身段都有立绘', () => {
    for (const b of BOSS_FOES) expect(artOf('bossfoe', b.id), `${b.name}(${b.id})缺图`).toBeTruthy()
  })
  it('破境兽都有立绘', () => {
    for (const b of PEAK_BEASTS) expect(artOf('peakbeast', b.id), `${b.name}(${b.id})缺图`).toBeTruthy()
  })
  it('灵兽都有立绘', () => {
    for (const p of PETS) expect(artOf('pet', p.id), `${p.name}(${p.id})缺图`).toBeTruthy()
  })
  it('同游者都有立绘', () => {
    for (const c of COMPANIONS) expect(artOf('companion', c.id), `${c.name}(${c.id})缺图`).toBeTruthy()
  })
  it('师承都有立绘', () => {
    for (const m of MENTORS) expect(artOf('mentor', m.id), `${m.name}(${m.id})缺图`).toBeTruthy()
  })
  it('道侣都有立绘', () => {
    for (const d of DAOISTS) expect(artOf('daoist', d.id), `${d.name}(${d.id})缺图`).toBeTruthy()
  })
  it('每个区域都有战斗背景', () => {
    for (const r of REGIONS) expect(artOf('region', r.id), `${r.name}(${r.id})缺背景`).toBeTruthy()
  })
  it('主角有立绘', () => {
    expect(PLAYER_ART, '主角缺立绘').toBeTruthy()
  })
  it('未知 id 返回 null,由调用方回退到文字', () => {
    expect(artOf('enemy', 'e_nobody')).toBeNull()
  })
})

// 素材体积守卫:图片是首屏最大的下载项,一张没压的重图能把整包拖慢几秒。
// 不测实现,只测「别再有人把 1280 宽的原图直接丢进来」——
//   · 单张一律 ≤ 160KB(当前最大 134KB,留一档余量);
//   · 区域背景(战场竖切后只见中段)一律 ≤ 120KB;
//   · 全库合计 ≤ 6.0MB(当前 5.17MB)。
describe('配图体积预算', () => {
  const root = fileURLToPath(new URL('../assets/ai', import.meta.url))
  function walk(dir: string): string[] {
    const out: string[] = []
    for (const name of readdirSync(dir)) {
      const p = join(dir, name)
      if (statSync(p).isDirectory()) out.push(...walk(p))
      else if (/\.webp$/i.test(name)) out.push(p)
    }
    return out
  }
  const files = walk(root)

  it('单张 ≤ 160KB', () => {
    for (const p of files) {
      const kb = statSync(p).size / 1024
      expect(kb, `${p} 体积 ${kb.toFixed(0)}KB`).toBeLessThanOrEqual(160)
    }
  })

  it('区域背景 ≤ 120KB', () => {
    for (const p of files.filter((f) => /[\\/]region[\\/]/.test(f))) {
      const kb = statSync(p).size / 1024
      expect(kb, `${p} 体积 ${kb.toFixed(0)}KB`).toBeLessThanOrEqual(120)
    }
  })

  it('全库合计 ≤ 6.0MB', () => {
    const mb = files.reduce((n, p) => n + statSync(p).size, 0) / (1024 * 1024)
    expect(mb, `合计 ${mb.toFixed(2)}MB`).toBeLessThanOrEqual(6)
  })
})
