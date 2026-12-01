import { describe, expect, it, beforeEach } from 'vitest'
import {
  MAJOR_CAP, TIER_CAP, SOURCE_TABLES, auditReachability, produceProof,
  exclusiveMaterialIds, pillRecipeAudit, eventGrantAudit, sectRewardAudit,
  type SourceTable
} from './reachability'
import { freshStores } from '@/utils/test-setup'
import { useDongfu } from '@/stores/dongfu'
import { useInventory } from '@/stores/inventory'
import { useResources } from '@/stores/resources'
import { HERBS, SEEDS, PLOT_MAX, SOIL_ID, SOIL_PER_PLOT, herbDef, seedDef } from '@/data/herbs'
import { gn, gnValue } from '@/utils/gnum'
import { MAX_MAJOR } from '@/data/realms'
import { REGIONS } from '@/data/regions'
import { ARTIFACT_SKILLS } from '@/data/artifactSkills'
import { GONGFA } from '@/data/gongfa'
import { PETS } from '@/data/pets'
import { MATERIALS } from '@/data/materials'
import { pathsOf } from '@/data/gongfaSource'
import { petPathsOf } from '@/data/petSource'

// 可达性守卫的红灯用例。
//
// 上一轮的真实教训:法宝/ 同游者两套东西全是纯数据,`addArtifact` / `companions.meet`
// 全项目无人调用 —— 界面做出来永远是空列表。这组用例把那条纪律钉死:
//
//   ① 数据表登记了新 id → 必须有来源(不能悬空)
//   ② 门槛 ≤满进度上限(否则永远够不着)
//   ③ 每条来源都要有代码真会发(掷点/ 掉落 / 兑换跑一遍真能命中)
//   ④ 能拿到的,界面上看得见、点得到(UI 源码里能找到锚点)
//
// 任何一条不满足 → 红灯 → 构建失败。以后新增来源表,登记进 SOURCE_TABLES 即自动纳入。

describe('可达性:守卫本身是有效的(变异测试)', () => {
  it('故意插一条永不可达的条目,审计必须抓出来', () => {
    // 反向对照:如果这条断言能通过,说明审计函数根本没在干活
    const fake: SourceTable = {
      key: '__fake__',
      label: '假表',
      gateKind: 'major',
      entries: [{ id: 'nope_1', name: '够不着的法宝', gate: MAJOR_CAP + 5 }],
      produce: () => new Set<string>(),
      uiAnchors: ['__no_such_anchor__']
    }
    SOURCE_TABLES.push(fake)
    try {
      const problems = auditReachability()
      const mine = problems.filter((p) => p.table === '假表')
      expect(mine.some((p) => p.rule === 'gate-over-cap')).toBe(true)
      expect(mine.some((p) => p.rule === 'not-produced')).toBe(true)
      expect(mine.some((p) => p.rule === 'no-ui-entry')).toBe(true)
    } finally {
      SOURCE_TABLES.pop()
    }
  })

  it('把门槛压回上限内、产出补上、锚点去掉后,假表就不再报这两条', () => {
    const fake: SourceTable = {
      key: '__fake2__',
      label: '假表二',
      gateKind: 'major',
      entries: [{ id: 'ok_1', name: '刚好够得着', gate: MAJOR_CAP }],
      produce: () => new Set(['ok_1']),
      uiAnchors: ['auditReachability']   // 这个符号确实在 src/core 里,不在 views → 仍应报 UI 缺失
    }
    SOURCE_TABLES.push(fake)
    try {
      const mine = auditReachability().filter((p) => p.table === '假表二')
      expect(mine.some((p) => p.rule === 'gate-over-cap')).toBe(false)
      expect(mine.some((p) => p.rule === 'not-produced')).toBe(false)
      expect(mine.some((p) => p.rule === 'no-ui-entry')).toBe(true)
    } finally {
      SOURCE_TABLES.pop()
    }
  })

  it('审计入口非空:确实有表被登记了', () => {
    expect(SOURCE_TABLES.length).toBeGreaterThanOrEqual(5)
    for (const t of SOURCE_TABLES) expect(t.entries.length).toBeGreaterThan(0)
  })
})

describe('可达性:全表绿灯', () => {
  it('四条规则全过 —— 有问题就把 table/entry/rule/明细打出来', () => {
    const problems = auditReachability()
    const dump = problems.map((p) => `[${p.rule}] ${p.table} · ${p.entry}: ${p.detail}`).join('\n')
    expect(problems, `\n可达性红灯:\n${dump}`).toEqual([])
  })
})

describe('可达性:上限口径', () => {
  it('满进度上限取自真实进度表,不是拍脑袋的数', () => {
    expect(MAJOR_CAP).toBe(MAX_MAJOR)
    expect(TIER_CAP).toBe(REGIONS.reduce((m, r) => Math.max(m, r.tier), 0))
    expect(MAJOR_CAP).toBe(11)   // 两界十二境
    expect(TIER_CAP).toBe(12)    // 含归墟余域
  })
})

describe('可达性:逐表证据', () => {
  it('法宝主技能:9 件在满区域阶下全部真的掷得出来', () => {
    for (const a of ARTIFACT_SKILLS) {
      expect(produceProof('artifactSkills', a.skillId), `${a.skillId} 掷不出来`).toBe(true)
    }
  })

  it('法宝主技能门槛不超区域阶上限(这一条之前人工核过,现在常态化)', () => {
    const maxFrom = Math.max(...ARTIFACT_SKILLS.map((a) => a.fromTier))
    expect(maxFrom).toBeLessThanOrEqual(TIER_CAP)
  })

  it('功法:每一部都至少有一条真能走通的来路', () => {
    for (const g of GONGFA) {
      expect(produceProof('gongfa', g.id), `${g.name} 一条路都走不通`).toBe(true)
    }
  })

  it('功法来路的 reqMajor 不超境界上限', () => {
    for (const g of GONGFA) {
      for (const p of pathsOf(g.id)) {
        if (p.reqMajor !== undefined) {
          expect(p.reqMajor, `${g.name} 的${p.source}途径门槛 ${p.reqMajor} 超过上限 ${MAJOR_CAP}`).toBeLessThanOrEqual(MAJOR_CAP)
        }
      }
    }
  })

  it('灵兽:每一只都至少有一条真能走通的来路', () => {
    for (const p of PETS) {
      expect(produceProof('pets', p.id), `${p.name} 一条路都走不通`).toBe(true)
    }
  })

  it('灵兽来路的 reqMajor 不超境界上限', () => {
    for (const p of PETS) {
      for (const x of petPathsOf(p.id)) {
        if (x.reqMajor !== undefined) {
          expect(x.reqMajor, `${p.name} 的${x.source}途径门槛 ${x.reqMajor} 超过上限 ${MAJOR_CAP}`).toBeLessThanOrEqual(MAJOR_CAP)
        }
      }
    }
  })

  it('灵材:42 件全部有产出(通用池或专供通道)', () => {
    for (const m of MATERIALS) {
      expect(produceProof('materials', m.id), `${m.name}(${m.id}) 没有任何通道发得出来`).toBe(true)
    }
  })

  it('专供材料不混进通用掉落池 —— 否则限量设计作废', () => {
    const ids = exclusiveMaterialIds()
    expect(ids.length).toBeGreaterThan(0)
    // 审计里已经断言过一次;这里再钉一条显式的:专供名单不含普通丹方材料
    expect(ids).toContain('m_beast_egg')
    expect(ids).toContain('m_xisui_dan')
  })
})

describe('可达性:引用完整性(白送的东西不许指向假 id)', () => {
  it('丹方引用的材料 id 都存在', () => {
    expect(pillRecipeAudit()).toEqual([])
  })

  it('奇遇白送的功法/灵兽 id 都存在', () => {
    expect(eventGrantAudit()).toEqual([])
  })

  it('宗门贡献表引用的功法/材料 id 都存在', () => {
    expect(sectRewardAudit()).toEqual([])
  })
})

// 灵圃(§9.2,借鉴参考游戏 LingPuPanel 的地块网格 + LingYeJiaSuPanel 的加速 + KuaiJieZhongZhiPanel 的一键种植):
// 上面几组按「声明式来源表」审计。种植是**行为式**的,故这里改走真链路:
// 遍历整张种子表,逐枚跑「买 → 种 → 熟 → 收」,断言每一味都到得了行囊 —— 链条有一环断,这条就红。

describe('可达性:灵圃全表(买种 → 种下 → 成熟 → 收获 链条闭合)', () => {
  beforeEach(() => freshStores())

  it('每一味药草都有对应种子(种子表覆盖药草表)', () => {
    expect(HERBS.length).toBeGreaterThan(0)
    for (const h of HERBS) {
      const seed = SEEDS.find((s) => s.herbId === h.id)
      expect(seed, `${h.name} 没有对应种子`).toBeTruthy()
      expect(seed!.cost, `${h.name} 的种子没有价`).toBeGreaterThan(0)
    }
  })

  it('遍历 25 味种子:逐枚买得到、种得下,逐味药草收得到', () => {
    const dong = useDongfu()
    const inv = useInventory()
    const res = useResources()
    // 灵石管够(种子按品阶计价)、灵土管够(地块开拓成本),门槛交给「钱货两讫」本身去证
    res.addStone(gn(1e9))
    inv.addMaterial(SOIL_ID, PLOT_MAX * SOIL_PER_PLOT)
    for (let i = 0; i < PLOT_MAX; i++) expect(dong.openPlot().ok, `第 ${i + 1} 块地开拓不成`).toBe(true)
    expect(dong.plots.length).toBe(PLOT_MAX)

    for (let i = 0; i < SEEDS.length; i++) {
      const seed = SEEDS[i]
      expect(seedDef(seed.id), `${seed.name} 不在种子表`).toBeTruthy()
      expect(herbDef(seed.herbId), `${seed.name} 指向不存在的药草`).toBeTruthy()

      // 买种:扣灵石、种子入行囊
      const stoneBefore = gnValue(res.spiritStone)
      expect(dong.buySeed(seed.id).ok, `${seed.name} 买不到`).toBe(true)
      expect(gnValue(res.spiritStone), `${seed.name} 未扣灵石`).toBeLessThan(stoneBefore)
      const slot = i % PLOT_MAX

      // 种下:扣种子、记成熟时刻
      expect(dong.plantSeed(slot, seed.id, 0).ok, `${seed.name} 种不下`).toBe(true)
      const readyAt = dong.plots[slot].readyAt
      expect(readyAt, `${seed.name} 没记成熟时刻`).toBeGreaterThan(0)

      // 成熟后收:药草入行囊,地块复空
      expect(dong.harvestPlot(slot, readyAt).ok, `${seed.name} 的收成失败`).toBe(true)
      expect(inv.materialCount(seed.herbId), `${seed.name} 收不到${herbDef(seed.herbId)!.name}`).toBeGreaterThan(0)
    }

    // 收满一轮:每一味药草的份数都真的涨了
    for (const h of HERBS) expect(inv.materialCount(h.id), `${h.name} 全链路走完仍为零`).toBeGreaterThan(0)
  })

  it('一键收种与加速都由既有内核兑现(不是只加按钮)', () => {
    const dong = useDongfu()
    const inv = useInventory()
    const res = useResources()
    res.addStone(gn(1e9))
    inv.addMaterial(SOIL_ID, SOIL_PER_PLOT)
    expect(dong.openPlot().ok).toBe(true)
    dong.buySeed(SEEDS[0].id)

    // 一键补种:补满空地
    const planted = dong.plantAll(SEEDS[0].id, 0)
    expect(planted.ok).toBe(true)
    expect(planted.count).toBeGreaterThan(0)
    expect(inv.materialCount(SEEDS[0].id)).toBe(0)

    // 加速:扣灵石、成熟时刻前移、记账 +1
    const before = dong.plots[0].readyAt
    const stoneBefore = gnValue(res.spiritStone)
    const boosted = dong.boostPlot(0, 0)
    expect(boosted.ok).toBe(true)
    expect(gnValue(res.spiritStone)).toBeLessThan(stoneBefore)
    expect(dong.plots[0].readyAt).toBeLessThan(before)
    expect(dong.boostCount).toBe(1)

    // 一键收获:把已加速到成熟的地全收
    const all = dong.harvestAll(dong.plots[0].readyAt)
    expect(all.ok).toBe(true)
    expect(all.count).toBeGreaterThan(0)
    expect(inv.materialCount(SEEDS[0].herbId)).toBeGreaterThan(0)
  })
})