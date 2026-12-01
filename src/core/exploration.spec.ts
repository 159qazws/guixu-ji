import { profileFromLegacy } from './linggenGen'
import { describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { useCultivation } from '@/stores/cultivation'
import { useGame } from '@/stores/game'
import { useAdventure } from '@/stores/adventure'
import { clearRegionAndUnlockNext, runBattle } from './exploration'
import { createRandom } from '@/utils/random'
import { useWorld, START_MAP_ID } from '@/stores/world'
import { REGIONS, regionDef } from '@/data/regions'
import { MAPS } from '@/data/tables/maps'
import { enemyDef } from '@/data/enemies'
import { readFileSync } from 'node:fs'

function char() {
  freshStores()
  usePlayer().initCharacter('猎者', profileFromLegacy('fire'))
  useCultivation().learn('gf_duanchao'); useCultivation().setMain('gf_duanchao')
  useGame().startNow(Date.now())
}

describe('地图推进:首破首领按阶开放挂机图(§10.3)', () => {
  it('首通第 1 阶首领开放整阶四图;重复通关不再推', () => {
    char()
    const world = useWorld()
    expect(world.unlockedMaps).toEqual([START_MAP_ID])
    const region = regionDef('r_qingyun')!
    clearRegionAndUnlockNext(region)
    expect(world.unlockedMaps).toEqual(MAPS.filter((m) => m.tier === 1).map((m) => m.id))
    // 反复刷已通关首领:地图不再一路解锁
    clearRegionAndUnlockNext(region)
    clearRegionAndUnlockNext(region)
    expect(world.unlockedMaps.length).toBe(4)
  })

  it('主线走到底,48 张挂机图全部可达(不留永不开放的死图)', () => {
    // 解锁的唯一出口就是「首破区域首领」(unlockMapsUpToTier),而区域只有 33 个:
    // 逐张解锁时最多只走得到第 34 张,仙界后段 14 张图永久锁死。这条守卫真跑主线链,
    // 确认解锁口径能把整张地图表开放完 —— 加图/加区之后若再断,这里立刻红灯。
    char()
    const world = useWorld()
    const mains = REGIONS.filter((r) => !r.side).sort((a, b) => a.chapter - b.chapter || a.index - b.index)
    for (const r of mains) clearRegionAndUnlockNext(r)
    expect(world.unlockedMaps.length).toBe(MAPS.length)
    expect(MAPS.every((m) => world.unlockedMaps.includes(m.id))).toBe(true)
  })
})

describe('群战:群居妖按 pack 成群出现', () => {
  it('群居妖会成群,群战时名册多格、标题标 ×N 且同种', () => {
    char()
    const adv = useAdventure()
    const region = regionDef('r_qingyun')!
    const rng = createRandom(7)
    let sawGroup = false
    for (let i = 0; i < 80; i++) {
      // 战斗为唯一出口,不依赖任何在途历练会话(session 可选)
      runBattle(region, rng, false)
      const lb = adv.lastBattle
      if (!lb) continue
      const foes = lb.result.foes
      if (foes && foes.length > 1) {
        sawGroup = true
        // 成群时:标题带个数、名册格数与个数一致,且群是同一种妖
        expect(lb.enemyName).toBe(`${foes[0].name} ×${foes.length}`)
        expect(foes.every((f) => f.name === foes[0].name)).toBe(true)
        // 这一档群里最凶的赤纹蝮 pack 上限为 3
        expect(foes.length).toBeLessThanOrEqual(3)
      } else {
        // 未成群:名册恒为一格,标题不带 ×
        expect(foes?.length ?? 1).toBe(1)
        expect(lb.enemyName).not.toContain('×')
      }
    }
    expect(sawGroup, '80 次遭遇一次都没撞上兽群,pack 接线断了').toBe(true)
  })
})

describe('宿敌残魂再现:再遇已雪耻宿敌时换残魂入场白', () => {
  it('已雪耻的宿敌再遇 → 入场白是残魂文案,敌方称谓带「残魂·」前缀', () => {
    char()
    const adv = useAdventure()
    const region = regionDef('r_qingyun')!
    const boss = enemyDef(region.boss)!
    adv.setNemeses([
      {
        enemyId: boss.id, enemyName: boss.name, regionId: region.id,
        lossCount: 3, lastLossAt: 1_000, avengedAt: 2_000
      }
    ])
    runBattle(region, createRandom(1), true)
    const lb = adv.lastBattle!
    expect(lb.leadIn, '已雪耻宿敌再遇,必须给残魂入场白').toContain('残魂再度拦路')
    expect(lb.leadIn).toContain('3 败')
    expect(lb.enemyName).toBe(`残魂·${boss.name}`)
  })

  it('未雪耻(败满未复仇)或无宿敌记录 → 不给残魂白,称谓照旧', () => {
    char()
    const adv = useAdventure()
    const region = regionDef('r_qingyun')!
    const boss = enemyDef(region.boss)!
    // ① 败满三阵但尚未雪耻:那不是残魂,是活仇
    adv.setNemeses([
      {
        enemyId: boss.id, enemyName: boss.name, regionId: region.id,
        lossCount: 3, lastLossAt: 1_000
      }
    ])
    runBattle(region, createRandom(2), true)
    const lb = adv.lastBattle!
    expect(lb.leadIn).toBeUndefined()
    expect(lb.enemyName).toBe(boss.name)

    // ② 完全没有宿敌记录
    adv.setNemeses([])
    runBattle(region, createRandom(3), true)
    const fresh = adv.lastBattle!
    expect(fresh.leadIn).toBeUndefined()
    expect(fresh.enemyName).toBe(boss.name)
  })
})

describe('源码守卫:残魂叙事不得再变死代码', () => {
  it('生产出口 core/exploration.ts 实际调用 ghostOf / ghostLeadIn / ghostTitle', () => {
    // 这三个函数曾「只被 spec 引用」——数据绿、界面死。守卫直接读生产源码,
    // 接线被删或改走别处时立刻红灯(不是靠再写一份对照表)。
    const src = readFileSync(`${process.cwd()}/src/core/exploration.ts`, 'utf8')
    expect(src).toMatch(/ghostOf\(adv\.nemeses/)
    expect(src).toMatch(/ghostLeadIn\(ghost\)/)
    expect(src).toMatch(/ghostTitle\(ghost\)/)
  })
})
