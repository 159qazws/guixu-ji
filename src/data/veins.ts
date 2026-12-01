import type { StatMods } from '@/types'

// 灵脉投资:洞府之下有四条地脉,总容量 100 点。
// 核心张力(承原作):主脉独占 70、副脉各只 30 —— 谁也不能全点满,方向即取舍。
// 首投自动定主脉;换向要付 20 倍单点价的「转脉费」,且已投点数不回收(有代价但不锁死)。
//
// 2026-10 强度复审(叠顶账,逐点+脉纹+共振全算):
//   · 主聚灵70 + 副明心30(1 对共振):修速 +0.42 + 脉纹0.02 + 共振0.02 = +46%(极限偏科)
//   · 四脉均衡 40/20/20/20(6 对共振全亮):修速 +0.24+0.02+0.045 = +30.5%,
//     另掉率/福缘各 +0.145、突破率 +0.0555 —— 比偏科少 34% 修速,换来三条副轴。
// 结论:跨轴取舍成立,共振/脉纹不是「白送的底子」(均衡方案的共振加成抵不回分流的逐点),
// 突破率叠顶 ≈+0.126 也只把小关失败税从 41% 压到 ≈20%,数值维持,veins.spec 锁精确值。

export type VeinId = 'gather' | 'craft' | 'alchemy' | 'insight'

export interface VeinDef {
  id: VeinId
  name: string
  seal: string
  desc: string
  /** 每点给什么 */
  perPoint: StatMods
}

export const VEINS: VeinDef[] = [
  { id: 'gather', name: '聚灵脉', seal: '聚', desc: '地气汇聚,静坐更快。', perPoint: { cultivationSpeed: 0.006 } },
  { id: 'craft', name: '百炼脉', seal: '炼', desc: '炉火精纯,掉落与炼器更顺。', perPoint: { dropRate: 0.004 } },
  { id: 'alchemy', name: '药王脉', seal: '药', desc: '草木通灵,丹成更易。', perPoint: { luck: 0.004 } },
  { id: 'insight', name: '明心脉', seal: '明', desc: '心窍开明,叩关更稳。', perPoint: { breakthroughRate: 0.0015 } }
]

export function veinDef(id: VeinId): VeinDef {
  return VEINS.find((v) => v.id === id) ?? VEINS[0]
}

export const VEIN_TOTAL_CAPACITY = 100
export const VEIN_MAIN_CAPACITY = 70
export const VEIN_SIDE_CAP = 30
/** 转脉费 = 单点价 × 该倍数 */
export const VEIN_SWITCH_MULT = 20

export function veinCap(id: VeinId, main: VeinId | null): number {
  return id === main ? VEIN_MAIN_CAPACITY : VEIN_SIDE_CAP
}

/** 该脉还能投多少点(受自身容量与全局总容量双重限制) */
export function veinRoom(id: VeinId, points: Record<string, number>, main: VeinId | null): number {
  const cap = veinCap(id, main)
  const used = Object.values(points).reduce((s, n) => s + n, 0)
  const self = points[id] ?? 0
  return Math.max(0, Math.min(cap - self, VEIN_TOTAL_CAPACITY - used))
}

/** 全部已投点数折算成 mods(逐点线性相加) */
export function veinMods(points: Record<string, number>): StatMods {
  const out: Record<string, number> = {}
  for (const v of VEINS) {
    const n = points[v.id] ?? 0
    if (!n) continue
    for (const [k, val] of Object.entries(v.perPoint)) out[k] = (out[k] ?? 0) + (val as number) * n
  }
  return out as StatMods
}

// 脉纹:总点数爬到 30/60/90,地脉里天生的纹路被点亮一档。
// 奖励走全域底子(与方向无关),但想全点亮仍得把 100 点容量用满 ——
// 主 70 / 副 30 的取舍原样保留:脉纹是中长线的「路标」,不是新的分配解。
export interface VeinPatternDef {
  /** 解锁所需的总投点数 */
  at: number
  name: string
  desc: string
  /** 点亮后的全局加成(键必须出自 StatKey,dataIntegrity 双向审计会盯) */
  mods: StatMods
}

export const VEIN_PATTERNS: VeinPatternDef[] = [
  { at: 30, name: '脉纹初显', desc: '地气自通,静修渐深。', mods: { cultivationSpeed: 0.02 } },
  { at: 60, name: '脉纹成环', desc: '纹路相连,机缘顺着脉走。', mods: { dropRate: 0.03, luck: 0.03 } },
  { at: 90, name: '脉纹贯通', desc: '百脉归一,叩关如推门。', mods: { breakthroughRate: 0.02 } }
]

/** 总投点数已点亮的脉纹档位(恰好等于阈值即算点亮) */
export function veinPatternsUnlocked(points: Record<string, number>): VeinPatternDef[] {
  const total = Object.values(points).reduce((s, n) => s + n, 0)
  return VEIN_PATTERNS.filter((p) => total >= p.at)
}

/** 全部已点亮脉纹折算成 mods —— 只经 panelMods 并入,消费端无感脉纹的存在 */
export function veinPatternMods(points: Record<string, number>): StatMods {
  const out: Record<string, number> = {}
  for (const p of veinPatternsUnlocked(points)) {
    for (const [k, val] of Object.entries(p.mods)) out[k] = (out[k] ?? 0) + (val as number)
  }
  return out as StatMods
}

// 共振:两条脉**各自**点上 ≥20 点,脉与脉之间「通了气」,成对给奖。
// 阈值 20 刻意与脉纹档 30/60/90 错开:主 70 / 副 30 的格局下副脉不必点满,
// 双副脉 20+20 也够得着 —— 脉纹奖励「总量」,共振奖励「组合」,两层互不挤占。
export const VEIN_RESONANCE_AT = 20

export interface VeinResonanceDef {
  id: string
  /** 哪两条脉共振(顺序无关,结算时两头各自达标才算) */
  pair: [VeinId, VeinId]
  name: string
  desc: string
  /** 点亮后的全局加成(键与脉纹同源,只从逐点用过的键里挑,不开新口子) */
  mods: StatMods
}

/** 四脉两两组合全 6 对:共振是横向的「组合」维度,不设挑选门槛 */
export const VEIN_RESONANCES: VeinResonanceDef[] = [
  { id: 'vr_gather_insight', pair: ['gather', 'insight'], name: '灵明共振', desc: '灵气顺着心脉走,坐得深,关也叩得稳。', mods: { cultivationSpeed: 0.02, breakthroughRate: 0.002 } },
  { id: 'vr_craft_alchemy', pair: ['craft', 'alchemy'], name: '炉脉共振', desc: '炉火借药性烧得更旺,开炉就是成丹。', mods: { dropRate: 0.015, luck: 0.015 } },
  { id: 'vr_gather_craft', pair: ['gather', 'craft'], name: '淬灵共振', desc: '地气淬料,连捡漏的手都利索几分。', mods: { cultivationSpeed: 0.015, dropRate: 0.01 } },
  { id: 'vr_alchemy_insight', pair: ['alchemy', 'insight'], name: '药心共振', desc: '心头透亮,药性一嗅便知,不必试丹。', mods: { luck: 0.01, breakthroughRate: 0.002 } },
  { id: 'vr_gather_alchemy', pair: ['gather', 'alchemy'], name: '灵泽共振', desc: '灵气灌进草木,机缘顺着叶尖往外冒。', mods: { dropRate: 0.01, luck: 0.01 } },
  { id: 'vr_craft_insight', pair: ['craft', 'insight'], name: '匠心共振', desc: '手稳了心也静了,炼器抄经两不误。', mods: { cultivationSpeed: 0.01, breakthroughRate: 0.0015 } }
]

/** 已点亮的共振对:两脉**各自** ≥ 阈值才通气(短板那条不达标就不算) */
export function veinResonancesUnlocked(points: Record<string, number>): VeinResonanceDef[] {
  return VEIN_RESONANCES.filter((r) =>
    (points[r.pair[0]] ?? 0) >= VEIN_RESONANCE_AT && (points[r.pair[1]] ?? 0) >= VEIN_RESONANCE_AT
  )
}

/** 全部已点亮共振折算成 mods —— 与脉纹同规:只经 panelMods 并入,派生值不落盘 */
export function veinResonanceMods(points: Record<string, number>): StatMods {
  const out: Record<string, number> = {}
  for (const r of veinResonancesUnlocked(points)) {
    for (const [k, val] of Object.entries(r.mods)) out[k] = (out[k] ?? 0) + (val as number)
  }
  return out as StatMods
}
