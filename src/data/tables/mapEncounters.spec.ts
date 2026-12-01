import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { MAPS, mapById } from './maps'
import { MAP_ENCOUNTERS, EVENT_TAG_LABELS, mapEncounterOf } from './mapEncounters'
import { mapToRegion } from '@/core/settle/mapField'
import { ENEMIES, enemyDef, encounterPoolFor } from '@/data/enemies'
import { REGIONS } from '@/data/regions'
import { EVENTS } from '@/data/events'

// 地图差异化守卫(§10.2 深化)。
//
// 这组用例守的是一个实测出来的换皮问题:
//   `mapToRegion` 原先硬编 `enemies: []` ⇒ **同一阶的四张图敌人池 100% 相同**
//   (实测 12 个 tier 各只有 1 种池)⇒ 玩家换图只看到「每场经验/灵石」两个数字变,
//   战斗体验零变化。48 张地图 800 行数据只贡献 12 种实际战斗体验。
//
// 修法是给每张图配自己的遭遇(见 data/tables/mapEncounters.ts)。
// 下面这组用例就是防止它退化回去的。

describe('地图遭遇配置:数据自洽', () => {
  it('48 张图全部登记了遭遇配置(漏一张 = 那张退回换皮)', () => {
    for (const m of MAPS) {
      expect(mapEncounterOf(m.id), `${m.name}(${m.id}) 没有登记遭遇配置`).toBeTruthy()
    }
    // 反向:配置里不得有表里没有的地图(否则是死配置)
    const ids = new Set(MAPS.map((m) => m.id))
    for (const id of Object.keys(MAP_ENCOUNTERS)) {
      expect(ids.has(id), `mapEncounters 配置了不存在的地图 ${id}`).toBe(true)
    }
  })

  it('敌人 id 真实存在,首领确实是首领,小怪确实不是首领', () => {
    for (const [id, conf] of Object.entries(MAP_ENCOUNTERS)) {
      for (const eid of conf.enemies) {
        const def = enemyDef(eid)
        expect(ENEMIES.some((e) => e.id === eid), `${id} 引用了不存在的敌人 ${eid}`).toBe(true)
        expect(def.isBoss, `${id} 的小怪位放了首领 ${eid}`).toBeFalsy()
      }
      expect(enemyDef(conf.boss).isBoss, `${id} 的首领位放了非首领 ${conf.boss}`).toBe(true)
    }
  })

  it('小怪不重复;该阶小怪够 4 种时每图至少 2 种', () => {
    // 低阶(如阶1只有 3 种小怪)数学上配不出「每图 2 种且四图各异」,
    // 所以门槛是「不重复 + 该阶够 4 种时才要求 ≥2」。
    const poolByTier = new Map<number, Set<string>>()
    for (const m of MAPS) {
      const set = poolByTier.get(m.tier) ?? new Set<string>()
      for (const eid of mapEncounterOf(m.id)!.enemies) set.add(eid)
      poolByTier.set(m.tier, set)
    }
    for (const [id, conf] of Object.entries(MAP_ENCOUNTERS)) {
      const map = mapById(id)!
      expect(new Set(conf.enemies).size, `${id} 的小怪表里有重复项`).toBe(conf.enemies.length)
      const available = poolByTier.get(map.tier)!
      if (available.size >= 4) {
        expect(conf.enemies.length, `${id} 所在阶有 ${available.size} 种小怪可用,只配了 ${conf.enemies.length} 种`)
          .toBeGreaterThanOrEqual(2)
      }
    }
  })

  it('事件标签取自际遇库真实使用的标签词表', () => {
    const used = new Set<string>()
    for (const ev of EVENTS) for (const t of ev.tags) used.add(t)
    for (const [id, conf] of Object.entries(MAP_ENCOUNTERS)) {
      expect(conf.tags.length, `${id} 没有事件标签`).toBeGreaterThan(0)
      for (const t of conf.tags) {
        expect(used.has(t), `${id} 的标签 ${t} 不在际遇库的任何事件上`).toBe(true)
      }
    }
  })
})

describe('地图差异化:同阶四图不再换皮(本组用例的全部意义)', () => {
  it('同一 tier 的四张图,遭遇池两两不同 —— 否则这层深化等于没做', () => {
    for (let tier = 1; tier <= 12; tier++) {
      const maps = MAPS.filter((m) => m.tier === tier)
      expect(maps.length, `tier ${tier} 不是 4 张图`).toBe(4)
      // 池签名 = 点名小怪 + 首领(排序后拼接)
      const sigs = maps.map((m) => {
        const c = mapEncounterOf(m.id)!
        return [...c.enemies].sort().join(',') + '|' + c.boss
      })
      expect(new Set(sigs).size, `tier ${tier} 的四张图遭遇配置相同: ${sigs.join(' / ')}`).toBe(4)
    }
  })

  it('mapToRegion 真把配置带出去了(不是只写在表里没人读)', () => {
    for (const m of MAPS) {
      const c = mapEncounterOf(m.id)!
      const r = mapToRegion(m)
      expect(r.enemies, `${m.name} 的 region.enemies 为空`).toEqual(c.enemies)
      expect(r.boss, `${m.name} 的 region.boss 不对`).toBe(c.boss)
      expect(r.eventTags).toEqual(c.tags)
      expect(r.tier).toBe(m.tier)
      expect(r.dropPool, `${m.name} 的 region.dropPool 没带出去`).toEqual(m.dropPool)
    }
  })

  it('掉落池接线不退化:mapToRegion 带池、afterWin 读池(源码级)', () => {
    // dropPool 曾是「写了却没人读」的死字段(48 张图的特产一件掉不出来)。
    // 数据断言看不见接线 —— 这里钉住两处源码:桥(mapField)与出口(loot)。
    const bridge = readFileSync(join(process.cwd(), 'src', 'core', 'settle', 'mapField.ts'), 'utf8')
    expect(bridge, 'mapToRegion 不再带 dropPool,地图特产又成死字段了').toContain('dropPool: map.dropPool')
    const outlet = readFileSync(join(process.cwd(), 'src', 'core', 'loot.ts'), 'utf8')
    expect(outlet, 'afterWin 不再读 region.dropPool,池又没人消费了').toContain('region.dropPool')
  })

  it('地图侧不走 encounterPoolFor 派生(派生按 tier,会把差异重新抹平)', () => {
    // encounterPoolFor 的语义是「区域点名的 ∪ 同阶野怪」,按 tier 派生 ⇒ 同阶结果必然相同。
    // 区域表只有 2 只点名小怪、需要它补池;地图已有专属配置,再用它就等于把刚做的差异化抹掉。
    // 这条把「离线抽代表敌不许走 encounterPoolFor」钉住。
    for (let tier = 1; tier <= 12; tier++) {
      const derived = MAPS.filter((m) => m.tier === tier).map((m) =>
        encounterPoolFor(mapToRegion(m).enemies, tier).slice().sort().join(',')
      )
      const direct = MAPS.filter((m) => m.tier === tier).map((m) =>
        mapToRegion(m).enemies.slice().sort().join(',')
      )
      expect(new Set(direct).size, `tier ${tier} 四图直接池相同`).toBe(4)
      // 若某阶恰好「派生结果 == 直接结果」,说明该阶同阶野怪已覆盖全部点名怪(阶1/2可能如此)
      if (new Set(derived).size !== 4) {
        expect(new Set(direct).size, `tier ${tier} 派生会抹平差异,却仍被离线拿去抽怪`).toBe(4)
      }
    }
  })

  it('每一阶都至少 3 种可遭遇小怪(没有哪一阶是空池)', () => {
    for (let tier = 1; tier <= 12; tier++) {
      const m = MAPS.find((x) => x.tier === tier)!
      const pool = encounterPoolFor(mapToRegion(m).enemies, tier)
      expect(pool.length, `tier ${tier}(${m.name}) 可遭遇小怪不足 3 种`).toBeGreaterThanOrEqual(3)
      for (const eid of pool) expect(enemyDef(eid).isBoss, '首领混进了小怪池').toBeFalsy()
    }
  })

  it('每张图点名的首领属于本图之阶(阶 12 绝巅按设计沿用 11 阶档)', () => {
    // 实测出来的两件事:
    //   ① 阶 1~11 是**一阶一主** —— 同阶四图共用一位(阶 1 都是断角荒狼、阶 2 都是蟒山君);
    //      阶 12 绝巅则是四张图各一位(未名者 ×2 / 潮生侯 / 劫波渡主)。
    //   ② 绝巅四位有名有姓的首领,在 ENEMIES 里都登记为第 11 阶档 ——
    //      这是 regions.ts「tier12 沿用 tier11 档、区阶 12 只管掉落与事件池」的同一条配方,
    //      不是漏配。挂机页因此不写「守图 / 本阶」这类定语,只写「首领」。
    // 这条守住「点名的首领与所在之阶对得上」,防止高阶图被贴上低阶首领还不报错。
    for (const m of MAPS) {
      const boss = enemyDef(mapEncounterOf(m.id)!.boss)
      const want = m.tier === 12 ? 11 : m.tier
      expect(boss.tier, `「${m.name}」点名的首领「${boss.name}」是第 ${boss.tier} 阶档,本图属第 ${m.tier} 阶`)
        .toBe(want)
    }
  })

  it('挂机页只写「首领」,不写与数据不符的定语(源码级)', () => {
    const src = readFileSync(join(process.cwd(), 'src', 'views', 'IdleMapView.vue'), 'utf8')
    expect(src, '「守图首领」会让玩家以为四图各养一头(阶 1~11 其实共用一位)').not.toContain('守图首领')
    expect(src, '「本阶首领」与绝巅阶沿用 11 阶档的事实不符').not.toContain('本阶首领')
    expect(src, '挂机页没写「首领 ·」').toContain('首领 · ')
  })
})

describe('首领深化:不再是「一个技能打到死」', () => {
  const bosses = ENEMIES.filter((e) => e.isBoss)

  it('离线的照面池取自region.enemies,不经过 encounterPoolFor(否则差异化被抹平)', () => {
    // 变异测试实测过:把这一行改回 encounterPoolFor(region.enemies, ...),上面所有断言照样绿 ——
    // 因为它们只看 mapToRegion 的输出,看不到离线真的取了谁。
    // 所以这里必须做源码级断言,盯住那**一行**。
    const src = readFileSync(join(process.cwd(), 'src', 'core', 'settle', 'offline.ts'), 'utf8')
    const line = src.split('\n').find((l) => l.includes('const roster'))
    expect(line, 'offline.ts 里找不到照面池那一行').toBeTruthy()
    expect(line, '照面池改走 encounterPoolFor 了,同阶四图的差异会被重新抹平').not.toContain('encounterPoolFor(')
    expect(line).toContain('region.enemies')
  })

  it('没有孤儿首领:每个首领都被某个区域镇守', () => {
    const orphan = bosses.filter((b) => !REGIONS.some((r) => r.boss === b.id))
    expect(orphan.map((b) => `${b.name}(${b.id})`), '这些首领从未被任何区域引用,写了等于没写')
      .toEqual([])
  })

  it('没有区域共用同一个首领(终局与前一阶撞脸是最刺眼的那种换皮)', () => {
    const byBoss = new Map<string, string[]>()
    for (const r of REGIONS) {
      byBoss.set(r.boss, [...(byBoss.get(r.boss) ?? []), r.name])
    }
    const shared = [...byBoss.entries()].filter(([, rs]) => rs.length > 1)
    expect(shared.map(([b, rs]) => `${b} 被 ${rs.join('/')} 共用`), '同区链不该有两个区域撞同一个首领')
      .toEqual([])
  })

  it('每个首领至少 2 个技能(此前 15 个首领平均 1.00 个)', () => {
    for (const b of bosses) {
      expect(b.skills.length, `${b.name} 只有 ${b.skills.length} 个技能 —— 首领战打不出节奏变化`).toBeGreaterThanOrEqual(2)
    }
  })

  it('每个首领至少有 phase,且阈值严格递减(后触发的必须血更少)', () => {
    for (const b of bosses) {
      const ph = b.phases ?? []
      expect(ph.length, `${b.name} 没有任何 phase —— 血量掉下去也不会变招`).toBeGreaterThanOrEqual(2)
      for (let i = 1; i < ph.length; i++) {
        expect(ph[i].hpThreshold, `${b.name} 第 ${i + 1} 个 phase 阈值不小于前一个`).toBeLessThan(ph[i - 1].hpThreshold)
      }
    }
  })

  it('phase 不是单向变强:每个首领至少有一处「增伤伴随减防」', () => {
    // 只加不减的 phase 等于纯抬难度。纪律:变强的代价必须写出来。
    for (const b of bosses) {
      const ph = b.phases ?? []
      const tradeoff = ph.some((p) => {
        const m = p.modChanges ?? {}
        const buff = (m.attackPct ?? 0) + (m.damageBonus ?? 0) + (m.speed ?? 0)
        const debuff = Math.abs(m.defensePct ?? 0) + Math.abs(m.shieldPower ?? 0)
        return buff > 0 && debuff > 0
      })
      expect(tradeoff, `${b.name} 的 phase 全是单向变强,没有代价`).toBe(true)
    }
  })

  it('phase 只用合法StatKey(写了不生效的键等于没写)', () => {
    const LEGAL = new Set([
      'attackPct', 'defensePct', 'hpPct', 'speed', 'critRate', 'critDamage', 'dodgeRate', 'accuracy',
      'lifesteal', 'shieldPower', 'damageBonus', 'damageReduction', 'armorPen', 'counterRate',
      'counterDamage', 'comboRate', 'stunRate', 'stunResist', 'regenPerRound', 'executeThreshold',
      'critResist', 'woundBonus', 'weakenResist', 'charmResist', 'sleepResist', 'sealResist',
      'cultivationSpeed', 'qiRegenPct', 'breakthroughRate', 'tribulationResist', 'tribulationShield',
      'tribulationHeal', 'luck', 'dropRate', 'explorationSpeed', 'offlineEfficiency', 'fortune'
    ])
    for (const b of bosses) {
      for (const p of b.phases ?? []) {
        for (const k of Object.keys(p.modChanges ?? {})) {
          expect(LEGAL.has(k), `${b.name} 的 phase「${p.label}」用了非法属性键 ${k}`).toBe(true)
        }
      }
    }
  })

  it('技能字段只用 CombatSkill 真有的键(armorPen/lifesteal 是 StatMods 的,不是技能的)', () => {
    const LEGAL = new Set([
      'stun', 'shield', 'heal', 'hits', 'controlType', 'controlValue', 'controlRounds', 'sealHealChance'
    ])
    for (const e of ENEMIES) {
      for (const s of e.skills) {
        for (const k of Object.keys(s)) {
          if (k === 'name' || k === 'mult' || k === 'rate') continue
          expect(LEGAL.has(k), `${e.name} 的技能「${s.name}」含非法字段 ${k}`).toBe(true)
        }
      }
    }
  })
})
describe('地图专属际遇(P0-5):写了必须抽得到', () => {
  // 「内容写了没人看见」是本项目最容易复发的一类问题(地志、dropPool 都犯过)。
  // 这里两头钉:图上的标签必须真有 3 条际遇对应;每条专属际遇的标签必须真有图在用。

  const LORE_TAG = /^lore_/

  it('每张挂了 lore_ 标签的图,都有 ≥3 条专属际遇', () => {
    const bad: string[] = []
    for (const [mapId, conf] of Object.entries(MAP_ENCOUNTERS)) {
      const tags = conf.tags.filter((t) => LORE_TAG.test(t))
      if (tags.length === 0) continue
      const n = EVENTS.filter((e) => e.tags.some((t) => tags.includes(t))).length
      if (n < 3) bad.push(`${mapId} 只有 ${n} 条`)
    }
    expect(bad, `这些图的专属际遇不足 3 条:${bad.join(', ')}`).toEqual([])
  })

  it('每条专属际遇的标签,都有图真正在用(否则永远抽不到)', () => {
    const usedTags = new Set(Object.values(MAP_ENCOUNTERS).flatMap((c) => c.tags))
    const dead = EVENTS
      .filter((e) => e.tags.some((t) => LORE_TAG.test(t)))
      .filter((e) => !e.tags.some((t) => LORE_TAG.test(t) && usedTags.has(t)))
      .map((e) => e.id)
    expect(dead, `这些际遇的标签没有任何图在用:${dead.join(', ')}`).toEqual([])
  })

  it('每条专属际遇的标签,至少挂在一张可挂机的图上(否则运行时仍抽不到)', () => {
    // 上一条只管「配置写了」;运行时真正抽际遇的只有两处:
    //   ① 离线地图挂机 → mapToRegion(map).eventTags(即本表 tags)
    //   ② 在途历练 → data/regions 的 eventTags(永远不含 lore_ 标签)
    // 所以 lore 标签若只挂在不参与离线结算的图上,事件在游戏里一次也抽不到。
    const idleTags = new Set(
      MAPS.filter((m) => m.offlineSettle).flatMap((m) => MAP_ENCOUNTERS[m.id]?.tags ?? [])
    )
    const loreTags = new Set(
      EVENTS.filter((e) => e.tags.some((t) => LORE_TAG.test(t)))
        .flatMap((e) => e.tags.filter((t) => LORE_TAG.test(t)))
    )
    const dead = [...loreTags].filter((t) => !idleTags.has(t))
    expect(dead, `这些 lore 标签只在不可挂机的图上,运行时抽不到:${dead.join(', ')}`).toEqual([])
  })
})

describe('际遇标签:别把内部 id 甩给玩家', () => {
  // 挂机页「地图信息」曾直接把 tags 拼起来显示,玩家看到的是
  // `mountain · lore_daodaozong` —— 一半是英文 id,一半是代码前缀。
  // 这里守的是「界面上只出现人话」。
  const LORE_TAG = /^lore_/
  const usedRegular = new Set(
    Object.values(MAP_ENCOUNTERS).flatMap((c) => c.tags).filter((t) => !LORE_TAG.test(t))
  )

  it('地图用到的每个普通标签都有中文名', () => {
    const missing = [...usedRegular].filter((t) => !EVENT_TAG_LABELS[t])
    expect(missing, `这些标签没有中文名,界面会直接露出 id:${missing.join(', ')}`).toEqual([])
  })

  it('中文名表里没有用不上的条目(死翻译同样是死内容)', () => {
    const dead = Object.keys(EVENT_TAG_LABELS).filter((t) => !usedRegular.has(t))
    expect(dead, `这些中文名对应的标签已无地图使用:${dead.join(', ')}`).toEqual([])
  })

  it('中文名互不重复,且不含 lore 前缀', () => {
    const names = Object.values(EVENT_TAG_LABELS)
    expect(new Set(names).size, `有两个标签译成了同一个名字:${names.join(', ')}`).toBe(names.length)
    expect(Object.keys(EVENT_TAG_LABELS).some((t) => LORE_TAG.test(t)), 'lore_ 前缀不该出现在界面词表里').toBe(false)
  })
})
