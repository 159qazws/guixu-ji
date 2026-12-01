import { defineStore } from 'pinia'
import { ref } from 'vue'
import { persistConfig } from '@/utils/storage'
import {
  CRAFTS, EMPTY_LORE, MATERIALS,
  discernChance, enemyLoreStage, natureChance, noteMaterialUsed, noteEnemy, craftDef, type LoreEntry
} from '@/data/materials'
import { NEW_RECIPE_COST, studyTickPure } from '@/core/settle/subsystems'

// 认知分片:见过 / 认得 / 通途 三层,以及技艺成长。
// 这一层**不给任何属性** —— 只给你「知道它会怎么打」「知道这草怎么用」。
// 认知跨世不灭(这是这一层最耐玩的地方)。

export { NEW_RECIPE_COST }

export const useLore = defineStore('lore', () => {
  const materials = ref<Record<string, LoreEntry>>({})
  const crafts = ref<Record<string, number>>({})
  const enemies = ref<Record<string, number>>({})
  const studiedThisLife = ref(0)

  function entryOf(id: string): LoreEntry {
    return materials.value[id] ?? { ...EMPTY_LORE }
  }

  function setEntry(id: string, e: LoreEntry) {
    materials.value = { ...materials.value, [id]: e }
  }

  /** 一次照面:可能「见过」,照面够多则可能「认得」;顺带长「识材/辨药」两门技艺 */
  function encounter(materialId: string, rng: () => number) {
    const def = MATERIALS.find((m) => m.id === materialId)
    if (!def) return
    const cur = entryOf(materialId)
    const discern = crafts.value.c_shicai ?? 0
    let stage = cur.stage
    if (stage < 1 && rng() < discernChance(def.rank, discern, cur.seen)) stage = 1
    if (stage >= 1 && stage < 2) {
      const craft = crafts.value.c_bianyao ?? 0
      if (rng() < natureChance(def.rank, discern, craft, cur.seen)) stage = 2
    }
    setEntry(materialId, { seen: cur.seen + 1, stage: stage as LoreEntry['stage'] })
    // 百工技艺的产出点(与 core/craft 同源):照面即长「识材」;
    // 「见过」之后的灵材再照面才长「辨药」。用字面量而非 core/craft.CRAFT_ID,
    // 是为避开 lore ← craft 的循环依赖 —— 两个 id 是同一份口径。
    addCraftExp('c_shicai', 1)
    if (cur.stage >= 1) addCraftExp('c_bianyao', 1)
  }

  /** 用过:推进第 3 层「通途」(唯一途径;失败反而记更牢) */
  function noteUsed(materialId: string, succeeded: boolean) {
    const cur = entryOf(materialId)
    if (cur.stage < 2) return
    const gain = noteMaterialUsed(succeeded)
    if (cur.stage === 2 && gain >= 0.3) setEntry(materialId, { seen: cur.seen, stage: 3 })
  }

  function craftLevel(id: string): number {
    return crafts.value[id] ?? 0
  }

  function addCraftExp(id: string, amount: number) {
    const def = craftDef(id)
    if (!def) return
    crafts.value = { ...crafts.value, [id]: Math.min(def.maxLevel, craftLevel(id) + amount) }
  }

  /** 记一次敌人交手 */
  function noteEnemyEncounter(enemyId: string, win: boolean) {
    enemies.value = { ...enemies.value, [enemyId]: noteEnemy(enemies.value[enemyId] ?? 0, win) }
  }

  /**
   * 批量记同一敌人的胜/负场次(离线期望结算用)。
   * 复用单场口径 noteEnemy(胜 +1 / 败 +3),不另立一套计分 —— 与在线逐场调用等价。
   */
  function noteEnemyEncounters(enemyId: string, wins: number, losses: number) {
    let cur = enemies.value[enemyId] ?? 0
    for (let i = 0; i < wins; i++) cur = noteEnemy(cur, true)
    for (let i = 0; i < losses; i++) cur = noteEnemy(cur, false)
    enemies.value = { ...enemies.value, [enemyId]: cur }
  }

  function enemyStage(enemyId: string, isBoss = false) {
    return enemyLoreStage(enemies.value[enemyId] ?? 0, isBoss)
  }

  /**
   * 藏经阁被动钻研:先补最生的已知方子,都读通了才向外求索新方。
   * **溢出吞噬的修法**:用 room 夹住增量,剩余留在进度里 ——
   * 不是「clamp 到 1 后把整段钻研连同溢出一起归零」(那是进度蒸发)。
   */
  function studyTick(fracRef: { value: number }, dtSec: number, libraryLevel: number): { completed: number; overflowKept: number } {
    // 抄经公式收敛到 core/settle/subsystems.studyTickPure —— 在线 tick 与离线同一实现。
    const r = studyTickPure(materials.value, fracRef.value, dtSec, libraryLevel)
    materials.value = r.materials
    fracRef.value = r.frac
    return { completed: r.completed, overflowKept: r.overflowKept }
  }

  function resetForRebirth() {
    // 认知跨世不灭:只清「本世已钻研」计数
    studiedThisLife.value = 0
  }

  function sanitize() {
    if (!materials.value || typeof materials.value !== 'object') materials.value = {}
    if (!crafts.value || typeof crafts.value !== 'object') crafts.value = {}
    if (!enemies.value || typeof enemies.value !== 'object') enemies.value = {}
    if (!Number.isFinite(studiedThisLife.value) || studiedThisLife.value < 0) studiedThisLife.value = 0
  }

  return {
    materials, crafts, enemies, studiedThisLife,
    entryOf, encounter, noteUsed, craftLevel, addCraftExp,
    noteEnemyEncounter, noteEnemyEncounters, enemyStage, studyTick, resetForRebirth, sanitize,
    CRAFTS
  }
}, { persist: persistConfig('lore') })
