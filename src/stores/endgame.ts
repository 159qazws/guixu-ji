import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type { DaoMark, DaoPathId, StatMods, WorldRunState } from '@/types'
import type { SoulInstance } from '@/data/souls'
import { SOUL_SLOTS } from '@/data/souls'
import { ARTIFACTS, artifactDef } from '@/data/artifacts'
import type { GateId } from '@/data/qimen'
import { persistConfig } from '@/utils/storage'
import { RULESET_VERSION } from '@/data/ruleset'
import { usePlayer } from './player'
import { soulsTotalMods } from '@/core/soulForge'
import { CELESTIAL_UNLOCK_MAJOR, DAO_SOURCE_PER_FRUIT } from '@/data/endgame'

// 终局分片:道途 / 道源 / 道痕 / 世界战绩 / 试炼记录 / 里程碑。
// 道源是跨世的货币(与道果同级),道痕是跨世的履历 —— 两者都不随转世清空。

export const MAX_MARKS = 60
export { ARTIFACTS }

export interface TrialRecord { clears: number; bestRounds: number }
export interface Milestone { id: string; life: number; at: number }

export const useEndgame = defineStore('endgame', () => {
  const daoPath = ref<DaoPathId | null>(null)
  const daoSource = ref(0)
  const worldClears = ref<Record<string, number>>({})
  const trialRecords = ref<Record<string, TrialRecord>>({})
  const marks = ref<DaoMark[]>([])
  const worldRun = ref<WorldRunState | null>(null)
  const milestones = ref<Milestone[]>([])
  const records = ref<Record<string, { value: number; life: number; note: string }>>({})
  /**
   * 奇门八门:远征启程前择一门而入,改这一趟的打法。
   *
   * 这套数据(qimen.ts)早就写全了 —— 八门各自是一组有取舍的 CombatRules,
   * 还立了「门改战术、契约改经济」的红线 —— 但**从未被任何引擎消费**:
   * 界面只是把八门列出来看,选不了、选了也不生效(比没有更伤信任)。
   * 这里补上真正的选择入口,null = 常道(不择门,规则与从前逐字相同)。
   */
  const gateId = ref<GateId | null>(null)
  /**
   * 终章·终局决战是否已破:跨世保留(终章是「这一局的收束」,不是一世的事)。
   * 破后终章页不再放行重打,改展示结局卡。
   */
  const finaleCleared = ref(false)
  /** 器魂:已凝形意的池 + 三个装备槽 */
  const souls = ref<SoulInstance[]>([])
  const equippedSouls = ref<string[]>([])
  /** 法宝:已得手的 id 池 + 装配槽(至多 3 件) */
  const artifacts = ref<string[]>([])
  const equippedArtifacts = ref<string[]>([])

  const endgameUnlocked = computed(() => usePlayer().major >= CELESTIAL_UNLOCK_MAJOR)

  // 把「已装配器魂的合计」注入 player 的面板 —— 方向是 endgame → player(单向)。
  // 反过来(player 读 endgame)会形成运行时环,取到未初始化的模块。
  usePlayer().registerSoulModsProvider(() => soulsTotalMods(activeSouls()) as Record<string, number>)
  // 法宝被动也并入面板(主动由 combat 侧消费)
  usePlayer().registerArtifactModsProvider(() => {
    const out: Record<string, number> = {}
    for (const id of activeArtifacts()) {
      const def = artifactDef(id)
      if (!def) continue
      for (const [k, v] of Object.entries(def.passive)) out[k] = (out[k] ?? 0) + (v as number)
    }
    return out
  })
  // 已凝器魂数:供 player.titleCtx 解锁「炼形者」称号(单向注入,同上)
  usePlayer().registerSoulCountProvider(() => souls.value.length)
  // 道源数:供 player.titleCtx 解锁「道源盈仓」
  usePlayer().registerDaoSourceProvider(() => daoSource.value)
  // 所择道途 id:供道号「呼应」判定(§4.3 第二维度)。同样单向注入。
  usePlayer().registerDaoPathIdProvider(() => daoPath.value)

  /** 择门:传 null 回常道。八门只改这一趟的打法,不加任何道源倍数 */
  function setGate(id: GateId | null): void {
    gateId.value = id
  }

  function chooseDao(id: DaoPathId) {
    if (daoPath.value) return false
    daoPath.value = id
    return true
  }

  function addDaoSource(n: number) {
    daoSource.value = Math.max(0, daoSource.value + Math.floor(n))
  }

  function spendDaoSource(n: number): boolean {
    if (daoSource.value < n) return false
    daoSource.value -= n
    return true
  }

  /** 道源凝道果:走既有软上限体系 */
  function condenseFruit(): number {
    const n = Math.floor(daoSource.value / DAO_SOURCE_PER_FRUIT)
    if (n <= 0) return 0
    daoSource.value -= n * DAO_SOURCE_PER_FRUIT
    usePlayer().reincarnation.daoFruit += n
    return n
  }

  function recordWorldClear(worldId: string) {
    worldClears.value = { ...worldClears.value, [worldId]: (worldClears.value[worldId] ?? 0) + 1 }
  }

  function recordTrial(id: string, totalRounds: number) {
    const cur = trialRecords.value[id] ?? { clears: 0, bestRounds: Number.POSITIVE_INFINITY }
    trialRecords.value = {
      ...trialRecords.value,
      [id]: { clears: cur.clears + 1, bestRounds: Math.min(cur.bestRounds, totalRounds) }
    }
  }

  function addMark(mark: DaoMark) {
    marks.value = [mark, ...marks.value].slice(0, MAX_MARKS)
  }

  /** 终章破关落档(幂等:已破则不动) */
  function markFinaleCleared() {
    finaleCleared.value = true
  }

  function addMilestone(id: string, life: number) {
    if (milestones.value.some((m) => m.id === id)) return false
    milestones.value = [...milestones.value, { id, life, at: Date.now() }]
    return true
  }

  function updateRecord(id: string, value: number, life: number, note: string, better: 'min' | 'max') {
    const cur = records.value[id]
    if (!cur || (better === 'max' ? value > cur.value : value < cur.value)) {
      records.value = { ...records.value, [id]: { value, life, note } }
      return true
    }
    return false
  }

  function currentMarkBase(): Omit<DaoMark, 'targetId' | 'targetName' | 'cleared' | 'rounds'> {
    const player = usePlayer()
    return {
      life: player.reincarnation.count + 1,
      daoPathId: daoPath.value,
      buildName: player.activeTitle?.name ?? '无名',
      powerText: String(Math.round(player.power)),
      at: Date.now(),
      ruleset: RULESET_VERSION
    }
  }

  function onRebirth() {
    // 道途是「一生一诺」:随世结束,下一世入真仙可重择(见 expedition.chooseDaoPath)。
    daoPath.value = null
    // 在途远征不跨世:死/转世时那趟没打完就作废。
    worldRun.value = null
    // 跨世之物不清:器魂/法宝/道源/道痕/世界战绩/试炼记录/里程碑。
  }

  /** 已装配的法宝 id(缺字段时安全返回空数组) */
  function activeArtifacts(): string[] {
    if (!Array.isArray(artifacts.value) || !Array.isArray(equippedArtifacts.value)) return []
    return equippedArtifacts.value.filter((id) => artifacts.value.includes(id) && !!artifactDef(id))
  }

  function addArtifact(id: string) {
    if (!artifactDef(id) || artifacts.value.includes(id)) return
    artifacts.value = [...artifacts.value, id]
  }

  function equipArtifact(id: string): { ok: boolean; reason: string } {
    if (!artifacts.value.includes(id)) return { ok: false, reason: '尚未获得此宝' }
    if (equippedArtifacts.value.includes(id)) return { ok: false, reason: '已在身上' }
    if (equippedArtifacts.value.length >= 3) return { ok: false, reason: '法宝位已满(至多 3 件)' }
    equippedArtifacts.value = [...equippedArtifacts.value, id]
    return { ok: true, reason: '' }
  }

  function unequipArtifact(id: string) {
    equippedArtifacts.value = equippedArtifacts.value.filter((x) => x !== id)
  }

  /** 已装配的器魂(字段被改坏时安全返回空,不让渲染炸) */
  function activeSouls(): SoulInstance[] {
    if (!Array.isArray(souls.value) || !Array.isArray(equippedSouls.value)) return []
    return equippedSouls.value
      .map((uid) => souls.value.find((s) => s.uid === uid))
      .filter((s): s is SoulInstance => !!s)
  }

  function addSoul(s: SoulInstance) {
    souls.value = [...souls.value, s]
  }

  function wearSoul(uid: string): { ok: boolean; reason: string } {
    if (equippedSouls.value.includes(uid)) return { ok: false, reason: '已在槽中' }
    if (equippedSouls.value.length >= SOUL_SLOTS) return { ok: false, reason: `形意槽已满(至多 ${SOUL_SLOTS} 道)` }
    if (!souls.value.some((s) => s.uid === uid)) return { ok: false, reason: '无此形意' }
    equippedSouls.value = [...equippedSouls.value, uid]
    return { ok: true, reason: '' }
  }

  function removeSoul(uid: string) {
    equippedSouls.value = equippedSouls.value.filter((u) => u !== uid)
  }

  /** 散去形意:不可逆 */
  function dissolveSoul(uid: string) {
    souls.value = souls.value.filter((s) => s.uid !== uid)
    removeSoul(uid)
  }

  function sanitize() {
    if (!Number.isFinite(daoSource.value) || daoSource.value < 0) daoSource.value = 0
    if (typeof finaleCleared.value !== 'boolean') finaleCleared.value = false
    if (worldRun.value) {
      const known = ['chiyan', 'wanren', 'wusheng', 'wuxiang']
      if (!known.includes(worldRun.value.worldId)) worldRun.value = null
      else {
        worldRun.value.layer = Math.max(0, Math.min(3, Math.floor(worldRun.value.layer)))
        worldRun.value.carriedHpPct = Math.max(0.05, Math.min(1, worldRun.value.carriedHpPct))
      }
    }
    marks.value = marks.value.filter((m) => m && typeof m.targetId === 'string').slice(0, MAX_MARKS)
    if (!Array.isArray(souls.value)) souls.value = []
    if (!Array.isArray(equippedSouls.value)) equippedSouls.value = []
    souls.value = souls.value.filter((x) => x && typeof x.uid === 'string')
    const uids = new Set(souls.value.map((x) => x.uid))
    equippedSouls.value = equippedSouls.value.filter((u) => uids.has(u))
    if (!Array.isArray(artifacts.value)) artifacts.value = []
    if (!Array.isArray(equippedArtifacts.value)) equippedArtifacts.value = []
    artifacts.value = artifacts.value.filter((id) => !!artifactDef(id))
    equippedArtifacts.value = equippedArtifacts.value.filter((id) => artifacts.value.includes(id)).slice(0, 3)
  }

  return {
    MAX_MARKS,
    daoPath, daoSource, worldClears, trialRecords, marks, worldRun, milestones, records, souls, equippedSouls, endgameUnlocked,
    chooseDao, addDaoSource, spendDaoSource, condenseFruit, recordWorldClear, recordTrial,
    addMark, addMilestone, updateRecord, currentMarkBase, onRebirth, sanitize,
    finaleCleared, markFinaleCleared,
    activeSouls, addSoul, wearSoul, removeSoul, dissolveSoul,
    artifacts, equippedArtifacts, activeArtifacts, addArtifact, equipArtifact, unequipArtifact,
    gateId, setGate,
  }
}, { persist: persistConfig('endgame') })

/** 供外部读:某项道源消费是否够(避免各处重复判断) */
export function canAffordDao(n: number): boolean {
  return useEndgame().daoSource >= n
}
export type { StatMods }
