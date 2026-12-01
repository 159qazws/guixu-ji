import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { MAPS, mapById, mapYields, mapsUpToTier } from './maps'
import { REGIONS } from '@/data/regions'
import { MATERIALS, materialDef } from '@/data/materials'
import { herbDef, seedDef } from '@/data/herbs'
import { qualityByRank } from '@/data/qualities'
import { mapsDroppingItem, resolveDropPoolItems, resolveDropToken } from '@/core/dropPool'

/** 仓库根:下面那条源码级守卫要直接读 views 的实际渲染,不靠 self-report */
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')

// 地图扩表(12 → 48):按「境界段(阶 1~12)× 每阶 4 张」组织。
// 解锁按阶开放(useWorld.unlockMapsUpToTier 取 mapsUpToTier),故「可达」等价于
// 「每个阶都有区域首领能开放它、且从首阶到末阶不脱档」。这里守住四件事:
//   ① id 唯一、两界分层正确、每阶四张;
//   ② 阶随数组顺序单调不减(否则开放链会跳阶);
//   ③ mapsUpToTier 恰好按「阶升序、每阶四张」开放,不落图也不重复;
//   ④ 每一阶都至少有一个区域守着(否则该阶地图永远无人开放)。

describe('地图表:解锁链可达性', () => {
  it('id 唯一,且首图是起始图大道宗', () => {
    const ids = MAPS.map((m) => m.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(MAPS[0].id).toBe('daodaozong')
  })

  it('从首图沿 +1 能逐张走完整表(mapById 全命中,无断点)', () => {
    const walked: string[] = []
    for (let idx = 0; idx < MAPS.length; idx++) walked.push(MAPS[idx].id)
    expect(walked.length).toBe(MAPS.length)
    expect(new Set(walked).size).toBe(MAPS.length)
    for (const id of walked) expect(mapById(id), `${id} 在表里却查不到`).toBeTruthy()
  })

  it('阶随数组顺序单调不减:解锁链按阶平滑推进,不出现回退', () => {
    for (let i = 1; i < MAPS.length; i++) {
      expect(MAPS[i].tier, `${MAPS[i].name} 的阶低于前一张 ${MAPS[i - 1].name}`)
        .toBeGreaterThanOrEqual(MAPS[i - 1].tier)
    }
  })

  it('mapsUpToTier:破第 t 阶首领恰好开放 t×4 张,按阶升序、不重复不落图', () => {
    // 解锁口径的唯一实现(旧 unlockNextMap 逐张 +1 已被替换):区域 33 个、地图 48 张,
    // 逐张解锁只走得到第 34 张,仙界后段 14 张永久锁死。这里把「按阶、每阶四张」钉死。
    for (let t = 1; t <= 12; t++) {
      const list = mapsUpToTier(t)
      expect(list.length, `破第 ${t} 阶应开放 ${t * 4} 张`).toBe(t * 4)
      expect(list.every((m) => m.tier <= t)).toBe(true)
      // 必须恰是数组前 t×4 张(解锁顺序与阶升序一致,不跳格)
      expect(list.map((m) => m.id)).toEqual(MAPS.slice(0, t * 4).map((m) => m.id))
    }
    expect(mapsUpToTier(12).length).toBe(MAPS.length)
  })

  it('每一阶都有区域守关:没有任何一张图是「无人能开放」的死内容', () => {
    // 解锁的唯一出口是区域首领首通(clearRegionAndUnlockNext → unlockMapsUpToTier)。
    // 若某一阶只在地图表里存在、却没有对应阶的区域,这四张图就永远打不开。
    const regionTiers = new Set(REGIONS.map((r) => r.tier))
    const orphans = MAPS.filter((m) => !regionTiers.has(m.tier)).map((m) => `${m.name}(t${m.tier})`)
    expect(orphans, `这些阶没有任何区域首领,图永远解锁不了:${orphans.join(', ')}`).toEqual([])
  })

  it('凡界占 1~8 阶、仙界占 9~12 阶,每阶恰好 4 张', () => {
    for (const m of MAPS) {
      if (m.realm === '凡界') expect(m.tier).toBeLessThanOrEqual(8)
      else expect(m.tier).toBeGreaterThanOrEqual(9)
      expect(m.tier).toBeGreaterThanOrEqual(1)
      expect(m.tier).toBeLessThanOrEqual(12)
    }
    for (let t = 1; t <= 12; t++) {
      expect(MAPS.filter((m) => m.tier === t).length, `第 ${t} 阶地图数不是 4`).toBe(4)
    }
  })
})

describe('地图表:产出派生与掉落引用', () => {
  it('每场产出为正,等级区间有效', () => {
    for (const m of MAPS) {
      expect(m.expPerBattle, `${m.name} 每场经验非正`).toBeGreaterThan(0)
      expect(m.coinPerBattle, `${m.name} 每场金币非正`).toBeGreaterThan(0)
      expect(m.floors, `${m.name} 层数非正`).toBeGreaterThan(0)
      expect(m.levelRange[0]).toBeLessThanOrEqual(m.levelRange[1])
    }
  })

  it('mapYields 与灵石曲线同源:阶 1 回落到原图基准 120/800,且随阶单调增', () => {
    expect(mapYields(1)).toEqual({ expPerBattle: 120, coinPerBattle: 800 })
    expect(mapYields(2).expPerBattle).toBeGreaterThan(mapYields(1).expPerBattle)
    expect(mapYields(12).coinPerBattle).toBeGreaterThan(mapYields(11).coinPerBattle)
  })

  it('同阶四张图的等级区间不脱档(起点 / 终点极差 ≤20)', () => {
    // 等级区间只用于卡片展示,因此最容易攒下「没人数」的错误值:
    // 阶 8「药王谷」曾写着 [30, 155],与本段 138~155 的三张图差了 115 级,
    // 玩家会以为 30 级能进大乘段的图。这里把「同段」钉成硬约束。
    for (let t = 1; t <= 12; t++) {
      const group = MAPS.filter((m) => m.tier === t)
      const lo = group.map((m) => m.levelRange[0])
      const hi = group.map((m) => m.levelRange[1])
      expect(Math.max(...lo) - Math.min(...lo), `第 ${t} 阶图的等级起点脱档:${lo.join('/')}`)
        .toBeLessThanOrEqual(20)
      expect(Math.max(...hi) - Math.min(...hi), `第 ${t} 阶图的等级终点脱档:${hi.join('/')}`)
        .toBeLessThanOrEqual(20)
    }
  })

  it('阶首图不得全面压制同阶其余三张:越往里解不能越亏', () => {
    // 解除锁链的顺序就是数组顺序,阶首图是最先解锁的那张。它若在经验与金币两项
    // 同时高于后面三张,**后面三张就是永远不该选的死图** —— 玩家没有理由往里走。
    // 实测(修前)阶 9~12 各自都是这种形态:南天门 42000/18 万 vs 蟠桃园 17316/17 万,
    // 于是仙界段 12 张图等于只有 4 张。这里把「不得全面压制」钉成硬约束。
    for (let t = 1; t <= 12; t++) {
      const group = MAPS.filter((m) => m.tier === t)
      const anchor = group[0]
      const dominated = group.slice(1).every(
        (m) => m.expPerBattle <= anchor.expPerBattle && m.coinPerBattle <= anchor.coinPerBattle
      )
      expect(dominated, `第 ${t} 阶首图「${anchor.name}」在经验与灵石两项同时高于其余三张,后三张成了死图`)
        .toBe(false)
    }
  })

  it('解锁链上相邻两图不断崖:经验/灵石任一项跌幅不超过一半', () => {
    // 12 图时代的硬编数值被逐张扩成 48 图时,最容易留下的就是这种断崖 ——
    // 实测药王谷写过 500/2600,而它前一张无间道是 4705/37637:解到下一阶反而掉九成。
    // 只要「解到新图不亏」这条成立,链上的收益就是单调向前的。
    for (let i = 1; i < MAPS.length; i++) {
      const prev = MAPS[i - 1]
      const cur = MAPS[i]
      for (const key of ['expPerBattle', 'coinPerBattle'] as const) {
        expect(cur[key], `${prev.name} → ${cur.name} 的 ${key} 断崖:${prev[key]} → ${cur[key]}`)
          .toBeGreaterThanOrEqual(prev[key] * 0.5)
      }
    }
  })

  it('同阶的四张图取向不同(经验图 / 灵石图各有重心,不是复制改名)', () => {
    for (let t = 1; t <= 12; t++) {
      const group = MAPS.filter((m) => m.tier === t)
      // 组内经验/金币比的最大最小之比须拉开,否则「同阶四张」只是改名
      const ratios = group.map((m) => m.expPerBattle / m.coinPerBattle)
      expect(Math.max(...ratios) / Math.min(...ratios), `第 ${t} 阶四张图取向雷同`)
        .toBeGreaterThan(1.5)
    }
  })

  it('掉落池引用的灵材 id(m_ 前缀)全部存在,无悬空', () => {
    const matIds = new Set(MATERIALS.map((m) => m.id))
    const dangling: string[] = []
    for (const m of MAPS) {
      expect(m.dropPool.length, `${m.name} 掉落池为空`).toBeGreaterThan(0)
      for (const token of m.dropPool) {
        if (token.startsWith('m_') && !matIds.has(token)) dangling.push(`${m.id}→${token}`)
      }
    }
    expect(dangling, `掉落池引用了不存在的灵材:${dangling.join(', ')}`).toEqual([])
  })

  it('掉落池每个 token 都能被 dropPool 解析器归位(全表无悬空)', () => {
    // 这条是「可达性审计」的落点:token 若解析不出,afterWin 掷到它等于空掷 ——
    // 玩家看不见的产出点,等于没接。equipment_/herb_/sect_trigger_/seed_/m_ 五类
    // 一律要能翻成真实物件(装备档 / 真药草 / 门派机缘 / 真种子 / 真灵材)。
    const dangling: string[] = []
    for (const m of MAPS) {
      for (const token of m.dropPool) {
        if (!resolveDropToken(token)) dangling.push(`${m.id}→${token}`)
      }
    }
    expect(dangling, `掉落池存在解析不出的 token:${dangling.join(', ')}`).toEqual([])
  })

  it('每张图都有离线结算开关,且首图可离线结算', () => {
    for (const m of MAPS) expect(typeof m.offlineSettle).toBe('boolean')
    expect(MAPS[0].offlineSettle).toBe(true)
  })

  it('禁用图的特产必须在某张可结算图上另有出处(否则玩家永远拿不到)', () => {
    // offlineSettle:false 的图选了就是整趟零产出,它们的 dropPool 永远不会被 afterWin 掷到。
    // 实测修前:云纹钢 m_ore_cloud(忘川渡/沉船墓场)、朱雀羽种子 seed_zhuqueyu 与
    // 沉香 herb_wood_3(药王谷)只长在禁用图上 —— 三样东西全表无处可掉。
    // 这条把「禁用图的特产」钉成必须另有可结算来源,而不是随图一起沉掉。
    const idleTokens = new Set(MAPS.filter((m) => m.offlineSettle).flatMap((m) => m.dropPool))
    const orphan = MAPS.filter((m) => !m.offlineSettle)
      .flatMap((m) => m.dropPool)
      .filter((token) => !idleTokens.has(token))
    expect([...new Set(orphan)], `这些产物只长在不可挂机的图上:${[...new Set(orphan)].join(', ')}`).toEqual([])
  })
})

describe('地图表:不可挂机图说清自己的理由', () => {
  // 5 张灰图原先共用一句「此地动荡,不宜挂机」—— 忘川渡、沉船墓场、药王谷、北冥墟、
  // 诸天之眼各自有一整套地志,却写得像同一处。这里守住「一图一句、非套话、不重复」。

  it('每张不可挂机的图都有专属原因(非空、非通用套话)', () => {
    const off = MAPS.filter((m) => !m.offlineSettle)
    expect(off.length, '不可挂机图数量变了,请同步核对文案').toBe(5)
    for (const m of off) {
      const reason = (m.idleBlockReason ?? '').trim()
      expect(reason, `${m.name} 没有写不可挂机的原因`).not.toBe('')
      expect(reason, `${m.name} 仍在用通用套话「此地动荡」`).not.toContain('此地动荡')
      expect(reason.length, `${m.name} 的原因太长,卡片放不下`).toBeLessThanOrEqual(40)
    }
  })

  it('五条原因互不重复,且可挂机的图不写这条', () => {
    const reasons = MAPS.filter((m) => !m.offlineSettle).map((m) => (m.idleBlockReason ?? '').trim())
    expect(new Set(reasons).size).toBe(reasons.length)
    const wrong = MAPS.filter((m) => m.offlineSettle && m.idleBlockReason).map((m) => m.id)
    expect(wrong, `可挂机的图不该写不可挂机原因:${wrong.join(', ')}`).toEqual([])
  })
})

describe('地图表:地志(P0-5)', () => {
  // 48 张图原本只有「名字 + 经验 + 灵石」三个数字,选挂机地时没有任何叙事理由。
  // 这三条守住「写了、不重、不是敷衍」—— 内容层最容易退化的就是这三样。

  it('每张图的地志都非空', () => {
    const empty = MAPS.filter((m) => !m.lore || !m.lore.trim()).map((m) => m.id)
    expect(empty, `这些图没有地志:${empty.join(', ')}`).toEqual([])
  })

  it('地志全表不重复(不许 48 张图共用一句)', () => {
    const seen = new Map<string, string[]>()
    for (const m of MAPS) {
      const key = m.lore.trim()
      seen.set(key, [...(seen.get(key) ?? []), m.id])
    }
    const dup = [...seen.entries()].filter(([, ids]) => ids.length > 1)
    expect(dup.map(([text, ids]) => `${ids.join('/')}→${text}`)).toEqual([])
  })

  it('地志长度在 12~60 字之间,且不含换行(单行引文,放得进卡片)', () => {
    for (const m of MAPS) {
      const len = m.lore.trim().length
      expect(len, `${m.name} 的地志只有 ${len} 字,太短像占位`).toBeGreaterThanOrEqual(12)
      expect(len, `${m.name} 的地志 ${len} 字,卡片放不下`).toBeLessThanOrEqual(60)
      expect(m.lore.includes('\n'), `${m.name} 的地志含换行`).toBe(false)
    }
  })
})

describe('地图表:特产要在挂机页露出真名', () => {
  // 详情原先只写「掉落 N 类」—— 解析器(core/dropPool)早能把 token 翻成灵材 / 药草 /
  // 种子 / 装备品名,却一次也没上过屏:48 张图的 dropPool 对玩家仍只是一个数字。
  // 下面两条守住「翻得出名字」与「真的显示」—— 后者是源码级守卫,防的是
  // 「解析器绿、界面却仍在报类数」的假通过。

  it('每张图解析出的实物都能翻出名字(灵材/药草/种子有 name,装备有品名)', () => {
    const unnamed: string[] = []
    for (const m of MAPS) {
      const items = resolveDropPoolItems(m.dropPool)
      expect(items.length, `${m.name} 的 dropPool 只有门派触发物,没有可掉落实物`).toBeGreaterThan(0)
      for (const e of items) {
        const name = e.kind === 'equipment'
          ? qualityByRank(e.rank).name
          : e.kind === 'material'
            ? materialDef(e.id)?.name
            : (herbDef(e.id)?.name ?? seedDef(e.id)?.name)
        if (!name) unnamed.push(`${m.id}→${e.kind}:${'id' in e ? e.id : e.rank}`)
      }
    }
    expect(unnamed, `这些特产翻不出名字,挂机页会显示空白:${unnamed.join(', ')}`).toEqual([])
  })

  it('挂机页详情走唯一解析器并列出真名,而不是只报「掉落 N 类」', () => {
    const src = readFileSync(join(ROOT, 'src', 'views', 'IdleMapView.vue'), 'utf8')
    expect(src.includes('resolveDropPoolItems'), 'IdleMapView 没走 dropPool 的唯一解析器').toBe(true)
    expect(src.includes('dropPoolNames('), 'IdleMapView 未把解析结果渲染出来').toBe(true)
    expect(src.includes('m.dropPool.length'), 'IdleMapView 仍只显示掉落类数').toBe(false)
  })
})

describe('地图表:特产可反向溯源(灵材谱「产于」)', () => {
  // 正向已有人守:挂机页把「本图特产」翻成真名。反向一直缺 ——
  // 玩家在图鉴·灵材谱里看见「未识之材(3 阶)」,全游戏没有任何一处在回答「去哪找」,
  // 而答案本来就写在地图的 dropPool 里。
  //
  // 修法是在 dropPool 唯一解析器上开一个反向索引(不另立手工对照表),
  // 灵材谱逐行写「产于 某图」。下面守三件事:索引与正向一致、不是「全图都算」、
  // 以及界面真的接线(源码级,防「函数写了没人读」)。

  it('正向能解析出的每一味材料,反向都能查到它所在的那张图', () => {
    const missed: string[] = []
    for (const m of MAPS) {
      for (const e of resolveDropPoolItems(m.dropPool)) {
        if (e.kind === 'equipment') continue
        if (!mapsDroppingItem(e.id).some((x) => x.id === m.id)) missed.push(`${m.id}→${e.id}`)
      }
    }
    expect(missed, `这些特产反向查不回自己的地图:${missed.join(', ')}`).toEqual([])
  })

  it('反向索引精确到「真的含此物」,不是把整表都返回', () => {
    // 取样:凡铁只产自断桥驿;混沌苔产自万药圃 / 界膜裂隙 / 混沌之滨。
    expect(mapsDroppingItem('m_ore_iron').map((m) => m.id)).toEqual(['duanqiaoyi'])
    expect(mapsDroppingItem('m_herb_chaos').map((m) => m.id).sort()).toEqual(['hundunzhibin', 'jiemoliexi', 'wanyaopu'])
    // 完全不在任何地图池里的(混元天晶由分解所得)必须查空 ——
    // 灵材谱据此如实写「非地图所出」,而不是瞎指一处。
    expect(mapsDroppingItem('m_hunyuan_crystal')).toEqual([])
  })

  it('可挂机图的每一味灵材都能反查(索引不是空转)', () => {
    const idleMats = MAPS.filter((m) => m.offlineSettle)
      .flatMap((m) => resolveDropPoolItems(m.dropPool))
      .filter((e) => e.kind === 'material')
    expect(idleMats.length, '可挂机图没有任何灵材特产').toBeGreaterThan(0)
    for (const e of idleMats) {
      expect(mapsDroppingItem(e.id).length, `${e.id} 反查不到任何地图`).toBeGreaterThan(0)
    }
  })

  it('灵材谱走反向索引并渲染「产于」,不是只报认知层(源码级)', () => {
    const src = readFileSync(join(ROOT, 'src', 'views', 'character', 'CodexTab.vue'), 'utf8')
    expect(src.includes('mapsDroppingItem'), '灵材谱没走反向索引').toBe(true)
    expect(src.includes('产于'), '灵材谱没把来路写出来').toBe(true)
    expect(src.includes('非地图所出'), '灵材谱对无地图出处的材料没有任何交代').toBe(true)
  })
})
