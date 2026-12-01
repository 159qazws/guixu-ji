import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { GLYPHS } from '@/data/glyphs'
/**
 * 图形化界面守卫(2026-10-26)。
 *
 * 「加了图形化 UI」最容易悄悄坏掉的三个地方:
 *   1. 图集素材画好了却没人调用(品质印章 ui_seal_1..5 就这样闲置了很久);
 *   2. 页签图标写了个 glyphs 里不存在的名字 —— 类型能挡住新增,但数据表里
 *      `t.icon` 是运行期拼的字符串时挡不住,界面上会留一片空白;
 *   3. 带图标的页签忘了挂 `.hub-tab--icon` 类,就退回一行文字的横排,
 *      看起来「好像没加图」。
 *
 * 三条都对着源码断言,不依赖渲染环境(项目里没有整站渲染的 spec)。
 */

const read = (rel: string) => readFileSync(resolve(process.cwd(), rel), 'utf8')

/** 递归找出所有声明了 HubTab 清单的源文件 */
function sourceFiles(dir: string, acc: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) sourceFiles(p, acc)
    else if (/\.(vue|ts)$/.test(name) && !name.endsWith('.spec.ts')) acc.push(p)
  }
  return acc
}

const FILES = sourceFiles(resolve(process.cwd(), 'src'))
const GLYPH_NAMES = new Set(Object.keys(GLYPHS))

describe('图形化界面:图标与素材不许「画了不用」', () => {
  it('每个页签的 icon 都必须是 data/glyphs 里真实存在的图标', () => {
    // 只认「页签对象」里的 icon:必须与 key/label 同处一个 { … } 字面量。
    // 第一版只匹配 `icon: 'x'` 就误伤了 data/finale.ts 的剧情图标(那里也有 icon 字段,
    // 但走的是 emoji 而非水墨集)—— 守卫宁可窄一点,也不要报假警把后来的人逼去改数据。
    const bad: string[] = []
    for (const f of FILES) {
      const src = read(f.slice(f.lastIndexOf('src')))
      for (const obj of src.matchAll(/\{[^{}]*key:\s*'[^']+'[^{}]*\}/g)) {
        const m = /icon:\s*'([a-zA-Z]+)'/.exec(obj[0])
        if (m && !GLYPH_NAMES.has(m[1])) {
          bad.push(`${f.slice(f.lastIndexOf('src'))} → ${m[1]}`)
        }
      }
    }
    expect(bad, `这些页签图标名不存在:\n${bad.join('\n')}`).toEqual([])
  })

  it('图标靠 GlyphIcon 渲染,不在页签里手写 SVG', () => {
    const hub = read('src/components/TabHub.vue')
    expect(hub).toContain("import GlyphIcon from './GlyphIcon.vue'")
    expect(hub).toContain('<GlyphIcon v-if="t.icon"')
    expect(hub).toContain('hub-tab--icon')
    // 带图标时才加竖排类,否则无图标的页签会被拉成一格空框
    expect(hub).toMatch(/:class="\{\s*'hub-tab--icon': !!t\.icon\s*\}"/)
  })

  it('图标是装饰:页签文字已经念了同一个意思,图标不进无障碍树', () => {
    const hub = read('src/components/TabHub.vue')
    // 不传 label → GlyphIcon 自动挂 aria-hidden(见其组件头注释的口径)
    expect(hub).not.toContain('<GlyphIcon v-if="t.icon" :name="t.icon" :size="13" class="hub-tab-glyph" label=')
  })

  it('品质印章真的接进了品质标记(素材不许再闲置)', () => {
    const tag = read('src/components/QualityTag.vue')
    expect(tag).toContain('class="seal"')
    expect(tag).toContain(':data-rank="rank"')
    // 印章档位只有 1..5 五张,越界时不画,免得挂一枚空框
    expect(tag).toMatch(/v-if="rank >= 1 && rank <= 5"/)
  })

  it('.seal 的五个档位都有素材,且没有多余档位', () => {
    const css = read('src/style.css')
    const ranks = [...css.matchAll(/\.seal\[data-rank='(\d)'\]/g)].map((m) => Number(m[1]))
    expect(ranks.sort()).toEqual([1, 2, 3, 4, 5])
  })

  it('二级页签栏确实带了图标版式(竖排 + 激活点亮)', () => {
    const css = read('src/style.css')
    expect(css).toContain('.hub-tab--icon')
    expect(css).toContain('.hub-tab-glyph')
    expect(css).toContain(".hub-tab[aria-current='true'] .hub-tab-glyph")
  })
})

/**
 * 进度条纪律(2026-10-26,x.ai 重设计后改为纯 CSS)。
 *
 * 旧版把 ≥8px 的条接九宫格图集、<8px 的条走纯 CSS;x.ai 要求零纹理、零投影,
 * 两者统一成「发丝轨道 + 语义色填充」,图集(ui_gauge_track / ui_bar_*)随之退场。
 * 守的两条没变:
 *   ① 轨道高度不许被改到看不清;
 *   ② 填充色只走 --bar-fill —— 语义条(血/灵气/修为)各自染色,不各写一份死色。
 */
describe('进度条:纯 CSS 轨道,填充只走令牌', () => {
  const css = () => read('src/style.css')

  it('.bar-gauge 有显式高度,且不再引用九宫格图集', () => {
    const block = css().slice(css().indexOf('.bar-gauge {'))
    const h = /height:\s*(\d+)px/.exec(block)
    expect(h, '.bar-gauge 必须显式给高度').not.toBeNull()
    expect(Number(h![1]), '条太细会看不清进账').toBeGreaterThanOrEqual(6)
    expect(css()).not.toContain('ui_gauge_track.webp')
    expect(css()).not.toContain('ui_bar_track.webp')
  })

  it('填充色跟随 --bar-fill,不写死一种颜色', () => {
    const fillBlock = css().slice(css().indexOf('.bar-gauge .bar-fill {'))
    expect(fillBlock.slice(0, 400)).toContain('--bar-fill')
  })

  it('位图 UI 只剩品质印章,其余一律纯 CSS', () => {
    const files = readdirSync(resolve(process.cwd(), 'src/assets/ui'))
      .filter((n) => n.endsWith('.webp'))
      .sort()
    expect(files).toEqual([
      'ui_seal_1.webp', 'ui_seal_2.webp', 'ui_seal_3.webp',
      'ui_seal_4.webp', 'ui_seal_5.webp'
    ])
    // 留着的必须真的有人引用
    for (const f of files) expect(css(), `${f} 没有任何样式引用`).toContain(f)
  })

  it('修为与灵气这两条主进度走 .bar-gauge', () => {
    const v = read('src/views/cultivation/CultivationProgressCard.vue')
    const hits = v.match(/class="bar-gauge"/g) ?? []
    expect(hits.length, '修为 + 灵气两条都要用同一条轨道').toBeGreaterThanOrEqual(2)
    expect(v).toContain('--bar-fill')
  })

  it('6px 及以下的细条没有接 bar-gauge', () => {
    // 血条与缘契条各有一套更细的填充,不共用 8px 主轨道
    for (const f of [
      'src/components/CombatPanel.vue',
      'src/views/path/DaoistPanel.vue',
      'src/views/path/FriendPanel.vue',
      'src/views/path/MentorPanel.vue'
    ]) {
      const src = read(f)
      expect(src, `${f} 出现 bar-gauge:细条不该用主轨道`).not.toContain('bar-gauge')
    }
  })
})

/**
 * 器物槽位(2026-10-26)。
 *
 * 装备八槽的线描图标本来就在 data/glyphs(键名与 EquipSlot 对齐),
 * 缺的只是「给它一个位置」。这条守卫防的是:
 * 有人把 ItemIconSlot 从列表里拿掉,退回纯文字行 —— 那时看起来一切正常,
 * 只是「图形化」悄悄没了。
 */
describe('物品行:每个器物都有图形槽位', () => {
  it('ItemIconSlot 的图标名必须真实存在', () => {
    expect(GLYPH_NAMES.has('weapon')).toBe(true)
    expect(GLYPH_NAMES.has('robe')).toBe(true)
    expect(GLYPH_NAMES.has('leaf')).toBe(true)
    expect(GLYPH_NAMES.has('talisman')).toBe(true)
  })

  it('装备行(行囊 + 装备栏)都挂了槽位,图标取自带槽位', () => {
    const inv = read('src/views/InventoryView.vue')
    expect(inv).toContain("import ItemIconSlot from '@/components/ItemIconSlot.vue'")
    // 装备栏:直接 :icon="s.id",八槽键名即 EquipSlot
    expect(inv).toContain(':icon="s.id"')
    // 行囊列表:取模板的 slot,不另造映射表
    expect(inv).toContain(':icon="templateDef(it.templateId).slot"')
    // 品质色由 rank 传入,槽位自己不去查表
    expect(inv).toMatch(/:rank="(it|worn\[s\.id\]!)\.qualityRank"/)
  })

  it('槽位配色跟品质色走,且图形走 currentColor(不另出五套图)', () => {
    const slot = read('src/components/ItemIconSlot.vue')
    expect(slot).toContain('qualityByRank')
    expect(slot).toContain("'--slot-color'")
    // 图形由 GlyphIcon 渲染 → 自动吃 currentColor
    expect(slot).toContain('<GlyphIcon')
  })

  it('材料与丹药行本来就有纹样槽(ContentMotif),不许退化成纯文字', () => {
    const inv = read('src/views/InventoryView.vue')
    expect(inv).toContain("contentMotif('material'")
    expect(inv).toContain("contentMotif('pill'")
  })
})

/**
 * 新增图形(2026-11-05)。
 *
 * 星宿环、十二宫盘、塔层阶都是「画好了没人挂」就会悄悄消失的那类东西 ——
 * 组件单测只能证明它能画,这里再钉一遍它确实长在页面上。
 */
describe('图形化组件:新图也要真的落在页面上', () => {
  it('星象页挂上二十八宿环与十二宫盘', () => {
    const src = read('src/views/AstrologyView.vue')
    expect(src).toContain("import GxWheel from '@/components/GxWheel.vue'")
    expect((src.match(/<GxWheel/g) ?? []).length).toBeGreaterThanOrEqual(2)
    expect(src).toContain('mansionSegments')
    expect(src).toContain('palaceSegments')
  })

  it('镇虚塔挂上层阶图', () => {
    const src = read('src/components/TowerPanel.vue')
    expect(src).toContain("import GxLadder from '@/components/GxLadder.vue'")
    expect(src).toContain('<GxLadder')
    // 守将层要在图上有落点,而不是只在文案里提一句
    expect(src).toContain('TOWER_GUARDIAN_EVERY')
  })

  it('洞府建筑页挂上六建等级条', () => {
    const src = read('src/views/DongfuView.vue')
    expect(src).toContain("import GxBars from '@/components/GxBars.vue'")
    expect(src).toContain('<GxBars')
    expect(src).toContain('buildingBars')
  })
})
