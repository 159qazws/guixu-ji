import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { codexEnemies, habitatOf, habitatText } from './codex'
import { ENEMIES, encounterPoolFor } from './enemies'
import { REGIONS } from './regions'
import { mapById } from './tables/maps'
import { MAP_ENCOUNTERS } from './tables/mapEncounters'

/**
 * 敌人图鉴「何处遇」的守卫。
 *
 * 这一项补的是「册子里有它,却不知道去哪找」:敌人册原先只有图、名、守关/认知层,
 * 而 71 种敌人里有很大一块(野物、遗迹禁地、化外仙界)是**靠同阶补池**才可达的,
 * 玩家根本无从得知。修法是从两处运行时解析器派生来路,而不是手抄一份「敌人在哪」的表:
 *   - 历练:data/regions 的 enemies/boss,加 encounterPoolFor 的 ±1 阶游荡;
 *   - 挂机:MAP_ENCOUNTERS 的点名(地图侧不走 encounterPoolFor,见 offline.ts)。
 *
 * 下面盯四件事:
 *   ① 每个敌人至少一处来路(不许「册子里有、天下无」);
 *   ② 区域遭遇池里的每个 id,图鉴都记了对应来路,且游荡阶差真在 ±1 内;
 *   ③ 首领只登记守关之地,绝不游荡;
 *   ④ 未照面的敌人也写来路(寻敌比认名更急),且文案不落「来路未记」。
 */

describe('敌人图鉴:何处遇', () => {
  it('每个敌人都至少有一处来路(没有「册子里有、天下无」的死内容)', () => {
    for (const e of ENEMIES) {
      const h = habitatOf(e.id)
      expect(
        h.regions.length > 0 || h.maps.length > 0 || h.wanderTier != null,
        `${e.name}(${e.id}) 没有任何来路`
      ).toBe(true)
    }
  })

  it('区域任一时遭遇与 encounterPoolFor 同源:池里有的,图鉴都写了', () => {
    for (const r of REGIONS) {
      for (const id of encounterPoolFor(r.enemies, r.tier)) {
        const h = habitatOf(id)
        if (r.enemies.includes(id)) {
          expect(h.regions, `${r.name} 点名 ${id},图鉴没记这块来路`).toContain(r.name)
        } else {
          // 只在同阶补池里出现 = 游荡;阶差必须真在 ±1 内
          expect(h.wanderTier, `${r.name} 会抽到同阶野怪 ${id},图鉴没记游荡`).not.toBeNull()
          expect(Math.abs((h.wanderTier as number) - r.tier)).toBeLessThanOrEqual(1)
        }
      }
    }
  })

  it('首领只登记守关之地,从不游荡', () => {
    for (const e of ENEMIES.filter((x) => x.isBoss)) {
      const h = habitatOf(e.id)
      expect(h.wanderTier, `首领 ${e.name} 不该被写成同阶游荡`).toBeNull()
      expect(h.regions.length + h.maps.length, `首领 ${e.name} 没有守关之地`).toBeGreaterThan(0)
    }
    for (const r of REGIONS) {
      expect(habitatOf(r.boss).regions, `${r.name} 的首领 ${r.boss} 没入册`).toContain(r.name)
    }
    for (const [mapId, conf] of Object.entries(MAP_ENCOUNTERS)) {
      const name = mapById(mapId)?.name
      expect(name, `地图 ${mapId} 不存在`).toBeTruthy()
      expect(habitatOf(conf.boss).maps, `${name} 的首领 ${conf.boss} 没入册`).toContain(name)
    }
  })

  it('挂机来路只认 MAP_ENCOUNTERS 点名(不把同阶野怪算进地图)', () => {
    for (const [mapId, conf] of Object.entries(MAP_ENCOUNTERS)) {
      const name = mapById(mapId)!.name
      for (const id of conf.enemies) {
        expect(habitatOf(id).maps, `${name} 点名 ${id},图鉴没记这块来路`).toContain(name)
      }
    }
  })

  it('未照面也写来路:文案不落「来路未记」,灰野狼指向苍梧林海', () => {
    const rows = codexEnemies({})
    for (const r of rows) {
      expect(r.seen).toBe(false)
      expect(habitatText(r.habitats), `${r.name} 无处可寻`).not.toBe('来路未记')
    }
    const wolf = rows.find((r) => r.id === 'e_wildwolf')!
    expect(habitatText(wolf.habitats)).toContain('苍梧林海')
    const king = rows.find((r) => r.id === 'e_wolfking')!
    expect(habitatText(king.habitats)).not.toContain('游荡')
  })

  it('源码守卫:来路派生自唯一解析器,不许手抄第二份对照表', () => {
    const src = readFileSync(join(process.cwd(), 'src/data/codex.ts'), 'utf8')
    expect(src).toContain("from '@/data/enemies'")
    expect(src).toContain('encounterPoolFor')
    expect(src).toContain("from '@/data/tables/mapEncounters'")
    expect(src).toContain('MAP_ENCOUNTERS')
    // 反例:把某个地名写死成来路 —— 手抄表迟早和区域/地图表长歪
    expect(src).not.toMatch(/regions:\s*\[\s*'苍梧林海'/)
  })
})
