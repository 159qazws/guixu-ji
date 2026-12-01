// 地图掉落池(§19.1 dropPool)的**唯一解析器**。
//
// 48 张地图各自声明了 dropPool,但此前全仓库只有 data/tables/maps.ts 写它、
// maps.spec.ts 校验它 —— 没有任何代码消费,于是「本图特产」一件都掉不出来。
// 本模块把 token 翻译成游戏里真实存在的物件,供 core/loot.afterWin 按图掷点。
//
// token 五类(词表收口在这里,别处不再解析):
//   · m_*                → 灵材(MATERIALS 内的真实 id)
//   · seed_*             → 灵田种子(SEEDS 内的真实 id)
//   · equipment_<色阶>   → 装备(按色阶映射到品质档 rank)
//   · herb_<五行>_<品阶> → 药草(按五行+品阶取一味真实药草)
//   · sect_trigger_<门>  → 门派机缘(映射到 GATE_SECTS 的 id)
//
// 解析不出即 undefined —— maps.spec 断言全表无 undefined(无悬空 token)。

import { MATERIALS } from '@/data/materials'
import { HERBS, SEEDS } from '@/data/herbs'
import { gateSectDef } from '@/data/sects'
import { MAPS, type MapDef } from '@/data/tables/maps'

/** 一次「归位」的去向:装备 / 药草 / 灵材 / 门派机缘各成一类 */
export type DropPoolEntry =
  | { kind: 'material'; id: string }
  | { kind: 'herb'; id: string }
  | { kind: 'equipment'; rank: number }
  | { kind: 'sect'; id: string }

/**
 * 装备色阶词 → 品质档 rank。
 *
 * 谱系见 data/qualities.HUE_WORDS(灰蓝→蓝→绿→青→紫→金→橙→红→真红),
 * 下标 +1 即 rank:蓝=2、绿=3、橙=7、红=8、真红=9。
 * `lianqi` 是「炼器」式命名(地图侧旧写法),归到灵器档(q6)。
 */
const EQUIP_HUE_RANK: Record<string, number> = {
  blue: 2,
  green: 3,
  lianqi: 6,
  orange: 7,
  red: 8,
  true_red: 9
}

/** 药草 token 里的五行词 → data/herbs 的五行(stone/dark 是旧写法的近义归并) */
const HERB_WUXING_WORD: Record<string, string> = {
  metal: '金',
  wood: '木',
  water: '水',
  fire: '火',
  earth: '土',
  stone: '土',
  dark: '水'
}

/** 门派触发物 short name → GATE_SECTS 的 id(见 data/sects 的 trigger 文案) */
const SECT_TRIGGER_ID: Record<string, string> = {
  daodaozong: 'dadao',
  liudaozong: 'liudao',
  gumo: 'gumo',
  jiukumen: 'jiuku',
  shushan: 'shushan',
  longgong: 'longgong'
}

const MATERIAL_IDS = new Set(MATERIALS.map((m) => m.id))
const SEED_IDS = new Set(SEEDS.map((s) => s.id))

/** 按五行+品阶取一味真药草;该五行/品阶无对应时退到同品阶任一味,再退到最接近的品阶 */
function resolveHerb(word: string, tier: number): string | undefined {
  if (!HERBS.length) return undefined
  const wx = HERB_WUXING_WORD[word]
  const exact = wx ? HERBS.find((h) => h.wuxing === wx && h.tier === tier) : undefined
  if (exact) return exact.id
  const byTier = HERBS.filter((h) => h.tier === tier)
  if (byTier.length) return byTier[0].id
  const near = HERBS.reduce((best, h) => (Math.abs(h.tier - tier) < Math.abs(best.tier - tier) ? h : best), HERBS[0])
  return near?.id
}

/** 掉落池 token → 归位去向;无法解析回 undefined(悬空) */
export function resolveDropToken(token: string): DropPoolEntry | undefined {
  if (token.startsWith('equipment_')) {
    const rank = EQUIP_HUE_RANK[token.slice('equipment_'.length)]
    return rank ? { kind: 'equipment', rank } : undefined
  }
  if (token.startsWith('sect_trigger_')) {
    const id = SECT_TRIGGER_ID[token.slice('sect_trigger_'.length)]
    return id && gateSectDef(id) ? { kind: 'sect', id } : undefined
  }
  if (token.startsWith('herb_')) {
    const m = /^herb_([a-z]+)_(\d+)$/.exec(token)
    const id = m ? resolveHerb(m[1], Number(m[2])) : undefined
    return id ? { kind: 'herb', id } : undefined
  }
  if (MATERIAL_IDS.has(token)) return { kind: 'material', id: token }
  if (SEED_IDS.has(token)) return { kind: 'herb', id: token }
  return undefined
}

/** 掉落池里可参与随机掉落的**实物** token(装备/药草/灵材/种子)。
 *  门派触发物是地图元数据(见 sectTriggersOf),不占一注掉落 —— 免得掷到它等于空掷。 */
export type DropPoolItemEntry = Exclude<DropPoolEntry, { kind: 'sect' }>

export function resolveDropPoolItems(pool: readonly string[]): DropPoolItemEntry[] {
  const out: DropPoolItemEntry[] = []
  for (const t of pool) {
    const e = resolveDropToken(t)
    if (e && e.kind !== 'sect') out.push(e)
  }
  return out
}

/** 掉落池声明的**门派机缘** id(§19.1 门派触发物)。挂机地列表据此显示「此地机缘:某门」 */
export function sectTriggersOf(pool: readonly string[]): string[] {
  const out: string[] = []
  for (const t of pool) {
    const e = resolveDropToken(t)
    if (e?.kind === 'sect' && !out.includes(e.id)) out.push(e.id)
  }
  return out
}

/**
 * **反向索引**:某味灵材 / 药草 / 种子由哪些地图掉出(图鉴·灵材谱的「产于」一行用)。
 *
 * 正向(挂机页列「本图特产」)已在 IdleMapView 露出;反向一直缺 —— 玩家在图鉴里
 * 看见一味尚未认得的材料,全游戏没有一处在回答「去哪找」。这里直接从 MAPS 的
 * dropPool 现算,不另立一张手工对照表,免得地图一改就悄悄对不上。
 * 装备没有 id、门派机缘不是实物,均不在反查范围(与 resolveDropPoolItems 同一口径)。
 */
export function mapsDroppingItem(id: string): MapDef[] {
  return MAPS.filter((m) => resolveDropPoolItems(m.dropPool).some((e) => e.kind !== 'equipment' && e.id === id))
}
