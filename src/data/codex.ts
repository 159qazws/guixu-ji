import { ENEMIES, enemyDef, encounterPoolFor } from '@/data/enemies'
import { REGIONS } from '@/data/regions'
import { MAP_ENCOUNTERS } from '@/data/tables/mapEncounters'
import { mapById } from '@/data/tables/maps'
import { ARTIFACTS } from '@/data/artifacts'
import { CHAINS, chainDef } from '@/data/chains'
import { EVENTS } from '@/data/events'
import { ENDINGS } from '@/data/endings'
import { TRIBULATIONS } from '@/data/tribulations'
import { TRIB_AUGMENTS } from '@/data/tribulationAugments'
import { enemyLoreStage } from '@/data/materials'
import { PETS } from '@/data/pets'

// 图鉴:一份「见过什么」的总账。派生自各 store 已有的照面记录 ——
//   敌人认 lore.enemies(每次交手都记,认知跨世不灭)、
//   法宝认 endgame.artifacts(夺得即入册)、
//   奇缘认 adventure.eventChains(走到第几程就是见过几程)、
//   回响认 adventure.seenEchoEvents(照面一次即收录,离线代拍板同源)。
// 数据层只出「行」,未解锁显示剪影是 UI 的事。

// ---------- 敌人 ----------

/**
 * 「何处遇」:敌人的来路。
 *
 * 原先敌人册只有「图 / 名 / 守关或认知层」—— 一个还没照面的敌人,玩家知道册子里有它,
 * 却不知道该往哪走。灵材谱早已有反向的「产于」(见 mapsDroppingItem),敌人这边是空的。
 *
 * 来路分三处,全部**派生**自运行时的真实遭遇解析,不另抄一份对照表:
 *   ① 区域历练点名(r.enemies / r.boss);
 *   ② 同阶游荡:encounterPoolFor(r.enemies, r.tier) 把自己没点名的 ±1 阶野怪
 *      也塞进了池子(这正是那三块「写了没人遇」的敌人得以可达的原因);
 *   ③ 挂机地图点名(MAP_ENCOUNTERS 的 enemies / boss)。地图侧**不走**
 *      encounterPoolFor(见 core/settle/offline.ts 的注释),所以这里也不会
 *      把同阶野怪算进挂机来路 —— 写「在哪能遇见」必须比「谁住在哪」更准。
 */
export interface CodexHabitat {
  /** 历练点名:小怪见「小怪位」,首领见「守关」 */
  regions: string[]
  /** 挂机点名:MAP_ENCOUNTERS 里这张图的小怪 / 首领 */
  maps: string[]
  /** 非首领的同阶游荡:任何 tier±1 的区域历练都可能把它抽出来 */
  wanderTier: number | null
}

/** 静态派生一次:区域表与地图表都是常量,不必每次渲染重算 71×81 次 */
const HABITATS: Record<string, CodexHabitat> = (() => {
  const out: Record<string, CodexHabitat> = {}
  for (const e of ENEMIES) out[e.id] = { regions: [], maps: [], wanderTier: null }
  const push = (arr: string[], name: string) => { if (!arr.includes(name)) arr.push(name) }

  for (const r of REGIONS) {
    for (const id of encounterPoolFor(r.enemies, r.tier)) {
      const h = out[id]
      if (!h) continue
      // 点名的进「区域来路」;只在同阶补池里出现的,记成游荡
      if (r.enemies.includes(id)) push(h.regions, r.name)
      else h.wanderTier = enemyDef(id).tier
    }
    // 首领不进遭遇池,单独记守关之地
    const boss = out[r.boss]
    if (boss) push(boss.regions, r.name)
  }

  for (const [mapId, conf] of Object.entries(MAP_ENCOUNTERS)) {
    const name = mapById(mapId)?.name
    if (!name) continue
    for (const id of conf.enemies) {
      const h = out[id]
      if (h) push(h.maps, name)
    }
    const boss = out[conf.boss]
    if (boss) push(boss.maps, name)
  }
  return out
})()

export function habitatOf(enemyId: string): CodexHabitat {
  return HABITATS[enemyId] ?? { regions: [], maps: [], wanderTier: null }
}

/** 「何处遇」的一行短文案:最多列 maxPlaces 处,余下折成「+N」;游荡单列 */
export function habitatText(h: CodexHabitat, maxPlaces = 2): string {
  const places = [...h.regions, ...h.maps]
  const head = places.slice(0, maxPlaces).join(' / ')
  const more = places.length > maxPlaces ? ` +${places.length - maxPlaces}` : ''
  const wander = h.wanderTier != null ? `阶 ${h.wanderTier} 野外游荡` : ''
  return [head + more, wander].filter(Boolean).join(' · ') || '来路未记'
}

export interface CodexEnemyRow {
  id: string
  name: string
  icon: string
  tier: number
  isBoss: boolean
  /** 见过(交手过一次就算):未见过只给剪影 */
  seen: boolean
  /** 认知层数(0~3,复用 lore 的阈值) */
  stage: 0 | 1 | 2 | 3
  /** 何处遇:区域点名 / 地图点名 / 同阶游荡 */
  habitats: CodexHabitat
}

export function codexEnemies(counts: Record<string, number>): CodexEnemyRow[] {
  const n = (id: string) => (Number.isFinite(counts[id]) ? Math.max(0, Math.floor(counts[id])) : 0)
  return ENEMIES.map((e) => ({
    id: e.id,
    name: e.name,
    icon: e.icon,
    tier: e.tier,
    isBoss: !!e.isBoss,
    seen: n(e.id) > 0,
    stage: enemyLoreStage(n(e.id), !!e.isBoss),
    habitats: habitatOf(e.id)
  }))
}

// ---------- 法宝 ----------

export interface CodexArtifactRow {
  id: string
  name: string
  desc: string
  quality: number
  owned: boolean
}

export function codexArtifacts(ownedIds: string[]): CodexArtifactRow[] {
  const owned = new Set(Array.isArray(ownedIds) ? ownedIds : [])
  return ARTIFACTS.map((a) => ({
    id: a.id, name: a.name, desc: a.desc, quality: a.quality, owned: owned.has(a.id)
  }))
}

// ---------- 灵兽 ----------
// 灵兽册(参照参考游戏 LingShouTuJianPanel):认 player.ownedPetIds —— 收得即入册。
// 与法宝册同一口径:未收只给剪影,不提前剧透名与释义。

export interface CodexPetRow {
  id: string
  name: string
  desc: string
  quality: number
  owned: boolean
}

export function codexPets(ownedIds: string[]): CodexPetRow[] {
  const owned = new Set(Array.isArray(ownedIds) ? ownedIds : [])
  return PETS.map((p) => ({
    id: p.id, name: p.name, desc: p.desc, quality: p.quality, owned: owned.has(p.id)
  }))
}

// ---------- 奇缘链 ----------

export interface CodexChainRow {
  id: string
  name: string
  hint: string
  /** 已走到第几程(0 = 未起头) */
  stage: number
  total: number
  /** 见过(至少走过一程) */
  seen: boolean
  /** 走完(含断缘推到链尾) */
  done: boolean
}

export function codexChains(stages: Record<string, number>): CodexChainRow[] {
  return CHAINS.map((c) => {
    const stage = Math.max(0, Math.min(c.stages.length, Math.floor(stages[c.id] ?? 0)))
    return { id: c.id, name: c.name, hint: c.hint, stage, total: c.stages.length, seen: stage > 0, done: stage >= c.stages.length }
  })
}

// ---------- 回响事件 ----------

export interface CodexEchoRow {
  id: string
  title: string
  text: string
  seen: boolean
  /** 所属链(回响只在链走完后入池) */
  chainName: string
  chainDone: boolean
}

export function codexEchoes(seenIds: string[], stages: Record<string, number>): CodexEchoRow[] {
  const seen = new Set(Array.isArray(seenIds) ? seenIds : [])
  return EVENTS
    .filter((ev) => !!ev.requireChainDone)
    .map((ev) => {
      const c = chainDef(ev.requireChainDone ?? '')
      const stage = Math.floor(stages[ev.requireChainDone ?? ''] ?? 0)
      return {
        id: ev.id,
        title: ev.title,
        text: ev.text,
        seen: seen.has(ev.id),
        chainName: c?.name ?? '',
        chainDone: !!c && stage >= c.stages.length
      }
    })
}

// ---------- 结局 ----------

export interface CodexEndingRow {
  id: string
  name: string
  seal: string
  seen: boolean
}

export function codexEndings(seenIds: string[]): CodexEndingRow[] {
  const seen = new Set(Array.isArray(seenIds) ? seenIds : [])
  return ENDINGS.map((e) => ({ id: e.id, name: e.name, seal: e.seal, seen: seen.has(e.id) }))
}

/** 首领名(奇缘/区域之外的图鉴角标用,兜底空串) */
export function enemyNameOf(id: string): string {
  return enemyDef(id)?.name ?? ''
}

// ---------- 渡劫(劫型 / 劫种) ----------
// 收录「这一世引过什么劫、撞见过什么劫种」。写入点在 core/breakthrough 开劫那一刻
// (见 player 的 seenTribKinds / seenTribAugments),本函数只做聚合,不新增照面写入。

export interface CodexTribRow {
  id: string
  name: string
  desc: string
  /** 'kind' = 劫型(雷鸣/逆流…);'aug' = 劫种附加层(心魔/幻境) */
  group: 'kind' | 'aug'
  seen: boolean
}

export function codexTribulations(seenKinds: string[], seenAugs: string[]): CodexTribRow[] {
  const k = new Set(Array.isArray(seenKinds) ? seenKinds : [])
  const a = new Set(Array.isArray(seenAugs) ? seenAugs : [])
  const kinds: CodexTribRow[] = TRIBULATIONS.map((t) => ({
    id: t.id, name: t.name, desc: t.desc, group: 'kind', seen: k.has(t.id)
  }))
  const augs: CodexTribRow[] = TRIB_AUGMENTS.map((t) => ({
    id: t.id, name: t.name, desc: t.desc, group: 'aug', seen: a.has(t.id)
  }))
  return [...kinds, ...augs]
}
