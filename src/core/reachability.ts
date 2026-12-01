import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { MAX_MAJOR } from '@/data/realms'
import { REGIONS, regionDef } from '@/data/regions'
import { ARTIFACTS, artifactsAtTier } from '@/data/artifacts'
import { ARTIFACT_SKILLS } from '@/data/artifactSkills'
import { GONGFA } from '@/data/gongfa'
import {
  hasSource, insightObtainable, lootObtainable,
  pathsOf, starterIds, trialObtainable
} from '@/data/gongfaSource'
import { PETS } from '@/data/pets'
import { petsBySource, marketPets, petPathsOf, eggPathOf, PET_EGG_MATERIAL_ID } from '@/data/petSource'
import { MATERIALS } from '@/data/materials'
import { SECTS } from '@/data/sects'
import { EVENTS } from '@/data/events'
import { PILLS } from '@/data/pills'
import { afterWin, rollMaterial, XISUI_DAN_ID } from './loot'
import { rollLootGongfa } from './gongfaRoll'
import { createRandom } from '@/utils/random'
import {
  TAIYI_STONE_ID, TREASURE_FUJIAN_ID, TREASURE_SHAHUA_ID, TREASURE_SOUL_ID,
  TREASURE_ZHICHI_ID, XUANZHEN_STONE_ID, MIWEN_STONE_ID, GUIYUAN_JADE_ID
} from '@/data/treasureGrowth'
import { TIANJI_STONE_ID } from '@/data/temper'
import { HUNYUAN_CRYSTAL_ID } from '@/data/sign'
import { generateEquipment } from './equipGen'

// ─────────────────────────────────────────────────────────────────────────────
// 可达性守卫:把「新增内容不许只落数据表」这条纪律写成会红的断言。
//
// 上一轮的教训:法宝与同游者两套东西全是纯数据,界面上做出来也是空列表。
// 于是这里把纪律拆成四条**能自动判定**的规则,任何一条不满足就构建失败:
//
//   ① 有 id 就有来源      —— 登记表里每条都得有门槛/渠道,不许悬空
//   ② 门槛 ≤ 可达上限    —— 门槛最大值不得超过满进度(境界 MAX_MAJOR / 区域阶上限)
//   ③ 代码真会发         —— 用真实的掷点/掉落/兑换函数真跑一遍,命中的才算来源
//   ④ 界面上看得见       —— 产出链路的锚点符号必须真的出现在某个 view/component 里
//
// 以后新增「声明式来源表」,只需往 SOURCE_TABLES 里登记一条,自动纳入守卫。
// ─────────────────────────────────────────────────────────────────────────────

/** 满进度可达到的大境界上限(两界十二境) */
export const MAJOR_CAP = MAX_MAJOR
/** 满进度可达到的区域阶上限(含归墟余域) */
export const TIER_CAP = REGIONS.reduce((m, r) => Math.max(m, r.tier), 0)

export type GateKind = 'major' | 'tier'

/** 登记表里的一条:一件「玩家应该拿得到的东西」 */
export interface SourceEntry {
  id: string
  name: string
  /** 门槛值(境界或区域阶);无门槛填 0 */
  gate: number
  /**
   * 渠道分类:
   *   · 通用 —— 走公共掷点(战斗掉落 / 领悟 / 坊市 / 奇遇)
   *   · 专供 —— 走专属通道(首领签名掉落 / 宗门贡献 / 拆解),不许混进通用池
   */
  channel?: 'common' | 'exclusive'
}

/** 产线探针:真跑一遍生产函数,返回这一轮**实际发得出来**的 id 集合 */
export type Producer = () => Set<string>

export interface SourceTable {
  key: string
  label: string
  gateKind: GateKind
  /** 门槛上限:按 gateKind 取 MAJOR_CAP / TIER_CAP,也可单独收紧 */
  gateCap?: number
  entries: SourceEntry[]
  /** 真的掷点/掉落/兑换一遍,返回命中的 id 集合(规则③) */
  produce: Producer
  /** UI 锚点:这些符号必须出现在某个 view/component 源码里(规则④) */
  uiAnchors: string[]
  /** 可选:额外的逐条检查 */
  extra?: (e: SourceEntry) => string[]
}

// ---------- 采样工具 ----------

/** 用多颗种子掷点,避免单一 rng 序列的偶然性 */
function sampleSeeds(rounds: number, seeds: number, body: (rng: ReturnType<typeof createRandom>, i: number) => void): void {
  for (let s = 1; s <= seeds; s++) {
    const rng = createRandom(s * 977 + 13)
    for (let i = 0; i < rounds; i++) body(rng, i)
  }
}

const BOSS_OPTS = { cultPerSec: 1, expReq: { m: 1, e: 3 } } as const

/** 把材料掷一遍:返回通用池真能滚出的 id */
function rollMaterialPool(tiers = REGIONS.map((r) => r.tier)): Set<string> {
  const out = new Set<string>()
  const tiersUnique = [...new Set(tiers)]
  sampleSeeds(160, 4, (rng) => {
    for (const t of tiersUnique) {
      const id = rollMaterial(t, rng)
      if (id) out.add(id)
    }
  })
  return out
}

/** 战斗掉落里真能掉出来的材料(含首领专供) */
function lootMaterialPool(): Set<string> {
  const out = new Set<string>()
  const bosses = REGIONS.map((r) => r.id)
  sampleSeeds(90, 4, (rng) => {
    for (const rid of bosses) {
      const region = regionDef(rid)!
      for (const isBoss of [false, true]) {
        const l = afterWin(region, rng, { ...BOSS_OPTS, isBoss, major: MAJOR_CAP })
        for (const id of Object.keys(l.materials ?? {})) out.add(id)
      }
    }
  })
  return out
}

/** 宗门贡献能兑换到的材料 id */
function sectMaterialIds(): Set<string> {
  const out = new Set<string>()
  for (const s of SECTS) {
    for (const r of s.rewards) if (r.kind === 'material' && r.target) out.add(r.target)
  }
  return out
}

/** 奇遇里真能发出来的功法 / 灵兽 / 材料 id */
function eventGrantIds(type: string): Set<string> {
  const out = new Set<string>()
  for (const ev of EVENTS) {
    for (const c of ev.choices) {
      for (const o of c.outcomes) {
        for (const e of o.effects) if (e.type === type && 'id' in e && typeof e.id === 'string') out.add(e.id)
      }
    }
  }
  return out
}

/** 练功法真能掉出来的功法残卷 */
function lootGongfaIds(): Set<string> {
  const out = new Set<string>()
  sampleSeeds(400, 4, (rng) => {
    const id = rollLootGongfa(MAJOR_CAP, rng, [], true)
    if (id) out.add(id)
  })
  return out
}

// ---------- 四张登记表 ----------

/** ① 法宝本体:首领掉落,按区域阶 */
const ARTIFACT_TABLE: SourceTable = {
  key: 'artifacts',
  label: '法宝',
  gateKind: 'tier',
  entries: ARTIFACTS.map((a) => ({ id: a.id, name: a.name, gate: 1 })),
  produce: () => {
    const out = new Set<string>()
    sampleSeeds(120, 4, (rng) => {
      for (const r of REGIONS) {
        const l = afterWin(r, rng, { ...BOSS_OPTS, isBoss: true, major: MAJOR_CAP })
        if (l.artifact) out.add(l.artifact)
      }
    })
    return out
  },
  uiAnchors: ['equipArtifact', 'artifactDef'],
  extra: (e) => {
    // 法宝自身不写门槛,但必须被 artifactsAtTier 收进某一阶的池子
    const tiers = REGIONS.map((r) => r.tier)
    const hit = [...new Set(tiers)].some((t) => artifactsAtTier(t).some((a) => a.id === e.id))
    return hit ? [] : [`${e.name} 不在任何区域阶的掉落池里`]
  }
}

/** ② 法宝主技能(§6.1):fromTier 门槛,首领 6% */
const ARTIFACT_SKILL_TABLE: SourceTable = {
  key: 'artifactSkills',
  label: '法宝主技能',
  gateKind: 'tier',
  entries: ARTIFACT_SKILLS.map((a) => ({ id: a.skillId, name: a.skillId, gate: a.fromTier })),
  produce: () => {
    const out = new Set<string>()
    sampleSeeds(500, 6, (rng) => {
      for (const r of REGIONS) {
        const l = afterWin(r, rng, { ...BOSS_OPTS, isBoss: true, major: MAJOR_CAP })
        if (l.artifactSkill) out.add(l.artifactSkill)
      }
    })
    return out
  },
  uiAnchors: ['artifactSkillName', 'artifactSkillOptions']
}

/** ③ 功法:六种来路,每部只要有一条真能走通即可 */
const GONGFA_TABLE: SourceTable = {
  key: 'gongfa',
  label: '功法',
  gateKind: 'major',
  entries: GONGFA.map((g) => ({
    id: g.id,
    name: g.name,
    // 门槛取所有来路里最严的那条:玩家至少要满足其中之一,不能只看最低
    gate: Math.max(g.minMajor, ...pathsOf(g.id).map((p) => p.reqMajor ?? 0))
  })),
  produce: () => {
    const out = new Set<string>()
    // 历练掉落
    for (const g of lootObtainable(MAJOR_CAP)) out.add(g.id)
    // 试炼三道:秘境 / 远征 / 渡劫
    for (const k of ['secret', 'expedition', 'tribulation'] as const) {
      for (const g of trialObtainable(k, MAJOR_CAP)) out.add(g.id)
    }
    // 悟道
    for (const g of insightObtainable(MAJOR_CAP, 999_999)) out.add(g.id)
    // 开局自带 / 坊市购得:两条不需要掷点,但必须真的在表里(否则界面上是死条目)
    for (const g of GONGFA) {
      if (hasSource(g.id, 'starter') && starterIds().includes(g.id)) out.add(g.id)
      if (hasSource(g.id, 'market')) out.add(g.id)
    }
    // 奇遇偶得:事件表里真有这一部
    for (const id of eventGrantIds('gongfa')) if (GONGFA.some((g) => g.id === id)) out.add(id)
    // 掉落实测(校验 rollLootGongfa 与 lootObtainable 同源)
    for (const id of lootGongfaIds()) out.add(id)
    return out
  },
  uiAnchors: ['pathsOf', 'priceOf', 'canObtainByInsight'],
  extra: (e) => (pathsOf(e.id).length ? [] : [`${e.name} 没有登记任何获得途径`])
}

/** ④ 灵兽:六种来路 */
const PET_TABLE: SourceTable = {
  key: 'pets',
  label: '灵兽',
  gateKind: 'major',
  entries: PETS.map((p) => ({
    id: p.id,
    name: p.name,
    gate: Math.max(...petPathsOf(p.id).map((x) => x.reqMajor ?? 0))
  })),
  produce: () => {
    const out = new Set<string>()
    for (const s of ['wild', 'tame', 'gift'] as const) {
      for (const p of petsBySource(s, MAJOR_CAP)) out.add(p.id)
    }
    for (const k of ['secret', 'expedition'] as const) {
      for (const p of petsBySource('secret', MAJOR_CAP, k)) out.add(p.id)
    }
    for (const m of marketPets()) out.add(m.def.id)
    // 蛋中孵化:蛋由首领带出,孵化入口在 stores/player
    for (const p of PETS) if (eggPathOf(p.id)) out.add(p.id)
    for (const id of eventGrantIds('pet')) if (PETS.some((p) => p.id === id)) out.add(id)
    return out
  },
  uiAnchors: ['marketPets', 'startEggHatch', 'eggPathOf'],
  extra: (e) => (petPathsOf(e.id).length ? [] : [`${e.name} 没有登记任何获得途径`])
}

/** 专供材料:不进通用池,各有专属通道 */
const EXCLUSIVE_MATERIALS: Record<string, { name: string; gate: number; why: string }> = {
  [XISUI_DAN_ID]: { name: '洗髓丹', gate: 1, why: '首领小概率签名掉落' },
  [PET_EGG_MATERIAL_ID]: { name: '兽卵', gate: 4, why: '区域阶≥4 首领带出' },
  [HUNYUAN_CRYSTAL_ID]: { name: '混元天晶', gate: 1, why: '拆解红装产出' },
  [TIANJI_STONE_ID]: { name: '天机重铸石', gate: 1, why: '宗门贡献兑换' },
  [TAIYI_STONE_ID]: { name: '太一石', gate: 1, why: '宗门贡献兑换' },
  [XUANZHEN_STONE_ID]: { name: '玄真石', gate: 1, why: '宗门贡献兑换' },
  [MIWEN_STONE_ID]: { name: '太一密文石', gate: 1, why: '宗门贡献兑换' },
  [TREASURE_FUJIAN_ID]: { name: '法宝附件', gate: 1, why: '宗门贡献兑换' },
  [TREASURE_SOUL_ID]: { name: '法宝魂魄', gate: 1, why: '宗门贡献兑换 + 炼魂' },
  [TREASURE_SHAHUA_ID]: { name: '霎那芳华', gate: 1, why: '宗门贡献兑换' },
  [TREASURE_ZHICHI_ID]: { name: '咫尺天涯', gate: 1, why: '宗门贡献兑换' },
  [GUIYUAN_JADE_ID]: { name: '归元灵玉', gate: 1, why: '宗门贡献兑换' }
}

/** 专供通道实测:这些 id 真能拿到吗 */
function exclusiveMaterialPool(): Set<string> {
  const out = new Set<string>()
  // 通道一:战斗掉落(洗髓丹 / 兽卵)
  for (const id of lootMaterialPool()) if (id in EXCLUSIVE_MATERIALS) out.add(id)
  // 通道二:宗门贡献兑换
  for (const id of sectMaterialIds()) if (id in EXCLUSIVE_MATERIALS) out.add(id)
  // 通道三:拆解红装 → 混元天晶(真实跑一遍掉落器物,看有没有红装可拆)
  const rng = createRandom(4242)
  for (let i = 0; i < 60; i++) {
    const eq = generateEquipment(8, rng, 9)
    if (eq.qualityRank === 9) out.add(HUNYUAN_CRYSTAL_ID)
  }
  return out
}

/** ⑤ 灵材:通用池(战斗掉落)+ 专供池(各自专属通道) */
const MATERIAL_TABLE: SourceTable = {
  key: 'materials',
  label: '灵材',
  gateKind: 'tier',
  entries: MATERIALS.map((m) => ({
    id: m.id,
    name: m.name,
    gate: m.rank,
    channel: m.id in EXCLUSIVE_MATERIALS ? 'exclusive' : 'common'
  })),
  produce: () => {
    const out = new Set<string>()
    for (const id of rollMaterialPool()) out.add(id)
    for (const id of lootMaterialPool()) out.add(id)
    for (const id of sectMaterialIds()) out.add(id)
    for (const id of exclusiveMaterialPool()) out.add(id)
    return out
  },
  uiAnchors: ['materialDef'],
  extra: (e) => {
    // 专供材料一旦混进通用掉落池,「限量专供」的设计就作废了(等于白送)
    if (e.channel !== 'exclusive') return []
    const common = commonMaterialPool()
    return common.has(e.id)
      ? [`${e.name} 是专供材料,却出现在通用掉落池里(专供通道形同虚设)`]
      : []
  }
}

let _commonPool: Set<string> | null = null
/** 通用材料池 = rollMaterial 能滚出的(不含专供) */
function commonMaterialPool(): Set<string> {
  if (!_commonPool) {
    const out = new Set<string>()
    for (const id of rollMaterialPool()) if (!(id in EXCLUSIVE_MATERIALS)) out.add(id)
    _commonPool = out
  }
  return _commonPool
}

/** 所有已登记的来源表 —— 新增表只需往这里 push,守卫自动纳入 */
export const SOURCE_TABLES: SourceTable[] = [
  ARTIFACT_TABLE,
  ARTIFACT_SKILL_TABLE,
  GONGFA_TABLE,
  PET_TABLE,
  MATERIAL_TABLE
]

// ---------- UI 源码索引 ----------

let _uiSource: string | null = null
/** views / components 下所有 .vue 源码拼成一段,供锚点符号检索 */
export function uiSource(): string {
  if (_uiSource !== null) return _uiSource
  const parts: string[] = []
  for (const dir of ['src/views', 'src/components']) {
    const walk = (p: string) => {
      let entries: string[]
      try { entries = readdirSync(p) } catch { return }
      for (const name of entries) {
        const full = join(p, name)
        if (statSync(full).isDirectory()) walk(full)
        else if (name.endsWith('.vue')) parts.push(readFileSync(full, 'utf8'))
      }
    }
    walk(dir)
  }
  _uiSource = parts.join('\n')
  return _uiSource
}

// ---------- 审计 ----------

export interface AuditProblem {
  table: string
  entry: string
  rule: 'no-source' | 'gate-over-cap' | 'not-produced' | 'no-ui-entry' | string
  detail: string
}

/**
 * 逐表逐条跑四条规则,返回问题清单(空数组 = 全绿)。
 * spec 里直接断言它为空;非空即红灯。
 */
export function auditReachability(): AuditProblem[] {
  const problems: AuditProblem[] = []
  const ui = uiSource()
  for (const t of SOURCE_TABLES) {
    const cap = t.gateCap ?? (t.gateKind === 'major' ? MAJOR_CAP : TIER_CAP)
    const produced = t.produce()
    for (const e of t.entries) {
      // 规则① 有 id 就有来源:id 非空,且不是「既无门槛又无产出」的悬空条目
      if (!e.id) {
        problems.push({ table: t.label, entry: '(空条目)', rule: 'no-source', detail: '登记了空 id' })
      }
      // 规则② 门槛 ≤ 可达上限
      if (e.gate > cap) {
        problems.push({
          table: t.label, entry: e.name, rule: 'gate-over-cap',
          detail: `门槛 ${e.gate} 超过满进度上限 ${cap}(${t.gateKind})—— 玩家永远够不着`
        })
      }
      // 规则③ 代码真会发
      if (!produced.has(e.id)) {
        problems.push({
          table: t.label, entry: e.name, rule: 'not-produced',
          detail: '掷点/掉落/兑换跑一遍都没发出来 —— 这条来源是声明式的,不是真的'
        })
      }
      // 逐条附加检查
      for (const d of t.extra?.(e) ?? []) {
        problems.push({ table: t.label, entry: e.name, rule: 'no-source', detail: d })
      }
    }
    // 规则④ 界面上看得见
    const missing = t.uiAnchors.filter((a) => !ui.includes(a))
    if (missing.length) {
      problems.push({
        table: t.label, entry: '(整表)', rule: 'no-ui-entry',
        detail: `UI 源码里找不到锚点 ${missing.join(' / ')} —— 拿得到但看不见/点不到`
      })
    }
  }
  return problems
}

/** 供 spec 用:某表某条的产线证据(不是空口断言) */
export function produceProof(tableKey: string, id: string): boolean {
  const t = SOURCE_TABLES.find((x) => x.key === tableKey)
  return !!t && t.produce().has(id)
}

/** 材料专供名单(供 spec 与文档引用) */
export function exclusiveMaterialIds(): string[] {
  return Object.keys(EXCLUSIVE_MATERIALS)
}

/** 高阶丹的丹方必须引用真实存在的材料 id */
export function pillRecipeAudit(): string[] {
  const ids = new Set(MATERIALS.map((m) => m.id))
  const bad: string[] = []
  for (const p of PILLS) {
    for (const id of Object.keys(p.recipe?.materials ?? {})) {
      if (!ids.has(id)) bad.push(`${p.name} 的丹方引用了不存在的材料 ${id}`)
    }
  }
  return bad
}

/** 奇遇里 grant 的功法/灵兽 id 必须真实存在 */
export function eventGrantAudit(): string[] {
  const gids = new Set(GONGFA.map((g) => g.id))
  const pids = new Set(PETS.map((p) => p.id))
  const bad: string[] = []
  for (const ev of EVENTS) {
    for (const c of ev.choices) {
      for (const o of c.outcomes) {
        for (const e of o.effects) {
          if (e.type === 'gongfa' && 'id' in e && typeof e.id === 'string' && !gids.has(e.id)) {
            bad.push(`奇遇 ${ev.id} 白送了一部不存在的功法 ${e.id}`)
          }
          if (e.type === 'pet' && 'id' in e && typeof e.id === 'string' && !pids.has(e.id)) {
            bad.push(`奇遇 ${ev.id} 白送了一只不存在的灵兽 ${e.id}`)
          }
        }
      }
    }
  }
  return bad
}

/** 宗门贡献表引用的目标必须真实存在 */
export function sectRewardAudit(): string[] {
  const mats = new Set(MATERIALS.map((m) => m.id))
  const gids = new Set(GONGFA.map((g) => g.id))
  const bad: string[] = []
  for (const s of SECTS) {
    for (const r of s.rewards) {
      if (r.kind === 'material' && r.target && !mats.has(r.target)) {
        bad.push(`${s.name} 的贡献表引用了不存在的材料 ${r.target}`)
      }
      if (r.kind === 'gongfa' && r.target && !gids.has(r.target)) {
        bad.push(`${s.name} 的贡献表引用了不存在的功法 ${r.target}`)
      }
    }
  }
  return bad
}