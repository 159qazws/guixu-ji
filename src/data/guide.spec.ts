import { describe, expect, it } from 'vitest'
import { GUIDE_ITEMS, GUIDE_LEGENDS, GUIDE_SECTIONS, GUIDE_TIPS } from './guide'

// 指引是玩家「想找某样东西怎么来」时的准处 —— 内容质量与覆盖面必须钉死:
// 每条都要给出可照着做的动作(在哪 / 怎么开 / 能得到什么),不能有等于没说的空条。

const ALL_TABS = ['主页', '伙伴', '战斗', '门派', '坊市', '洞府', '行囊']

// 各一级路由真实存在的二级页签 key(与各 view 的 TABS 一致)。
// 物品「前往」的 tab 只能落在这里 —— 拼错一个字母就会跳到默认页,玩家察觉不到。
const TABS_BY_ROUTE: Record<string, string[]> = {
  home: ['cultivate', 'character', 'daily', 'codex', 'rank'],
  companion: ['companion', 'mentor', 'pet', 'souls', 'astro'],
  adventure: ['region', 'secret', 'idle', 'memory', 'tower', 'boss', 'theme', 'trial', 'celestial'],
  sect: ['sect', 'gate', 'duty'],
  market: ['divine', 'treasure', 'inn', 'appraise', 'pawn', 'tianji', 'mystery', 'piggy'],
  dongfu: ['building', 'field', 'furnace', 'vein', 'disciple', 'alchemy'],
  // 行囊不做 ?tab= 同步(TabHub 未开 sync),故不应带 tab
  inventory: []
}

describe('指引:获取教程', () => {
  it('分区 id 唯一,且每区都有系统', () => {
    const ids = GUIDE_SECTIONS.map((s) => s.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const s of GUIDE_SECTIONS) {
      expect(s.title.length, `${s.id} 缺标题`).toBeGreaterThan(0)
      expect(s.systems.length, `${s.id} 是空区`).toBeGreaterThan(0)
    }
  })

  it('每条系统都写全「在哪 / 怎么开 / 能得到什么」', () => {
    for (const s of GUIDE_SECTIONS) {
      for (const sys of s.systems) {
        expect(sys.name.length, '系统缺名').toBeGreaterThan(0)
        expect(sys.where.length, `${sys.name} 缺位置`).toBeGreaterThan(0)
        expect(sys.unlock.length, `${sys.name} 缺解锁条件`).toBeGreaterThan(0)
        expect(sys.gain.length, `${sys.name} 缺产出说明`).toBeGreaterThan(0)
      }
    }
  })

  it('七个一级页签都被覆盖到(不落下任何一处入口)', () => {
    const where = GUIDE_SECTIONS.flatMap((s) => s.systems.map((x) => x.where)).join(' ')
    for (const tab of ALL_TABS) expect(where, `指引未覆盖「${tab}」`).toContain(tab)
  })

  it('七处二级页名与当前 IA 对齐:不把玩家指去已拆分的旧页「地图历练」', () => {
    // 「地图历练」长页已按 IA 拆成 诸域 / 秘境 / 挂机地 / 世界记忆 四页(BattleView 顶部页签),
    // 指引若仍写旧名,玩家照着找会落到默认页。挂机地又是离线收益的唯一选择入口,更不能缺。
    const where = GUIDE_SECTIONS.flatMap((s) => s.systems.map((x) => x.where)).join(' ')
    const pages = GUIDE_LEGENDS.map((l) => l.page).join(' ')
    expect(`${where} ${pages}`).not.toContain('地图历练')
    for (const page of ['战斗 · 诸域', '战斗 · 挂机地', '战斗 · 秘境', '战斗 · 世界记忆']) {
      expect(where, `指引缺「${page}」这条入口`).toContain(page)
    }
  })

  it('关键门槛与真实常量一致(坊市/藏经阁/器魂/终局/转世)', () => {
    const text = GUIDE_SECTIONS.flatMap((s) => s.systems.map((x) => x.unlock)).join(' ')
    expect(text).toContain('筑基') // 坊市 MARKET_UNLOCK_MAJOR=1
    expect(text).toContain('金丹') // 藏经阁 unlockMajor=2 / 天机榜
    expect(text).toContain('真仙') // 器魂与终局 CELESTIAL_UNLOCK_MAJOR=9(真仙)
    const gain = GUIDE_SECTIONS.flatMap((s) => s.systems.map((x) => x.gain)).join(' ')
    expect(gain).toContain('转世') // 兵解转世入口
  })
})

describe('指引:攻略要点', () => {
  it('id 唯一,数量不寒酸', () => {
    const ids = GUIDE_TIPS.map((t) => t.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(GUIDE_TIPS.length).toBeGreaterThanOrEqual(6)
  })

  it('每条都有标题与可操作的正文', () => {
    for (const t of GUIDE_TIPS) {
      expect(t.title.length, `${t.id} 缺标题`).toBeGreaterThan(0)
      expect(t.text.length, `${t.id} 正文太短`).toBeGreaterThan(8)
    }
  })
})

describe('指引:图例与说明', () => {
  it('id 唯一,每条都写全「归属页 / 标题 / 正文」', () => {
    const ids = GUIDE_LEGENDS.map((l) => l.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(GUIDE_LEGENDS.length).toBeGreaterThanOrEqual(10)
    for (const l of GUIDE_LEGENDS) {
      expect(l.page.length, `${l.id} 缺归属页`).toBeGreaterThan(0)
      expect(l.title.length, `${l.id} 缺标题`).toBeGreaterThan(0)
      expect(l.text.length, `${l.id} 正文太短`).toBeGreaterThan(8)
    }
  })
})

describe('指引:物品获取', () => {
  it('id 唯一,分类 / 名称 / 来路齐全', () => {
    const ids = GUIDE_ITEMS.map((x) => x.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(GUIDE_ITEMS.length).toBeGreaterThanOrEqual(20)
    for (const it of GUIDE_ITEMS) {
      expect(it.group.length, `${it.id} 缺分类`).toBeGreaterThan(0)
      expect(it.name.length, `${it.id} 缺名称`).toBeGreaterThan(0)
      expect(it.from.length, `${it.id} 来路太短`).toBeGreaterThan(6)
    }
  })

  it('「前往」落点必须是真实路由与真实二级页签(拼错即跳到默认页)', () => {
    const routes = Object.keys(TABS_BY_ROUTE)
    for (const it of GUIDE_ITEMS) {
      if (!it.to) continue
      expect(routes, `${it.id} 跳了不存在的路由 ${it.to.name}`).toContain(it.to.name)
      if (it.to.tab) {
        expect(TABS_BY_ROUTE[it.to.name], `${it.id} 的 ${it.to.name} 没有页签 ${it.to.tab}`)
          .toContain(it.to.tab)
      }
    }
  })

  it('六大类都立住了(货币/丹药/灵材/器物/功法/凭证)', () => {
    const groups = new Set(GUIDE_ITEMS.map((x) => x.group))
    for (const g of ['货币', '丹药', '灵材 · 材料', '器物', '功法', '凭证 · 稀缺']) {
      expect(groups, `缺少分类「${g}」`).toContain(g)
    }
  })

  it('断链货币补录:钻石 / 文采值 / 熔炼值 / 道侣灵魂都有准处', () => {
    // 这四样此前「有名称无发放者」,玩家按攻略也找不到来路 —— 现全部接上真实产出,
    // 得有可照着做的动作,并给出落脚页(否则等于没写)。
    const wanted = ['i_zuanshi', 'i_wencai', 'i_ronglian', 'i_daoist_soul']
    for (const id of wanted) {
      const it = GUIDE_ITEMS.find((x) => x.id === id)
      expect(it, `指引缺 ${id}`).toBeTruthy()
      expect(it!.from.length, `${id} 来路太短`).toBeGreaterThan(6)
      expect(it!.to, `${id} 没有可前往的落点`).toBeTruthy()
    }
  })
})
