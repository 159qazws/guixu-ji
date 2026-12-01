import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { persistConfig } from '@/utils/storage'
import { usePlayer } from './player'
import { useGame } from './game'
import { useCultivation } from './cultivation'
import {
  AFFINITY_STEPS, COMPANIONS, COMPANION_DEPLOY_MAX, DAOIST_BOND_MAX, DAOIST_QUALITIES, DUAL_BOND_GAIN,
  DUAL_COST_BY_QUALITY, DUAL_EXP_SECS, FORMATION_PRESET_MAX, GIFT_BOND_GAIN,
  GOD_SKILL_MAX_LEVEL, affinityLabel, bondTierOf,
  canAscendToImmortal, canBondLover, cardNameOf, daoistDuoOf, formationAutoName,
  companionDef, daoistDef, followBonus, goddessMods, levelUpCostOf, loverPactMods, marrowFromPills, mayMeetAt,
  LOVER_PACT_COST, LOVER_PACT_EXP_SECS, bondLabelOf,
  refineRoll, talkCooldownLeft, talkReaction, warriorPower,
  CARD_TO_STAR_RATIO, DAOIST_STAR_MAX, SOUL_TO_STAR, daoistStarCostOf,
  type CompanionState, type DaoistQuality, type DaoistState, type RefineResult
} from '@/data/companions'
import { loreAt, loreOfDaoist, pactLoreAt, pactLoreOf } from '@/data/daoistLore'
import { herbDef } from '@/data/herbs'
import { dayNumberOf } from '@/core/daily'
import { gn, gnValue } from '@/utils/gnum'
import { useResources } from './resources'
import { useInventory } from './inventory'
import { isArtifactSkill } from '@/data/artifactSkills'
import { petDef } from '@/data/pets'
import { settleUpkeepPure } from '@/core/settle/subsystems'

import type { CombatSkill, DaoistType, FormationPreset } from '@/types'

// 同游者分片:遇过谁、情谊几何、还在不在身边。
//
// 纪律:情谊**不转成任何属性**。它的用处只有两处 ——
//   ① 解锁特殊对话与际遇选项;
//   ② 在终局/秘境里给你一个「有人在」的说法(纯叙事)。
// 一旦让它产属性,就变成「刷好感度换战力」,那这套东西就废了。
//
// 「随行」不违反这条:加成来自「我选择带谁上路」这个显式决定,
// 且非道侣要持续耗灵石维持 —— 见 data/companions.ts 的 followBonus 注释。

export const useCompanions = defineStore('companions', () => {
  const seen = ref<CompanionState[]>([])
  /** 随行之人:同时只带一个(空串 = 独行) */
  const followingId = ref('')
  /** 已结为道侣的人(身份,一世一变即定) */
  const loverId = ref('')
  /** 合籍同修:上次同修的北京日号(0 = 本世没同修过) */
  const pactDay = ref(0)
  /** 本世合籍同修的累计次数 */
  const pactDays = ref(0)
  /** 已读合籍剧情数 0~3(本世) */
  const pactLoreSeen = ref(0)
  /** 随行维持的小数累加器:不满 1 灵石不扣,免得每 tick 都算零头 */
  const upkeepFrac = ref(0)

  // ---------- §7 道侣:激活 / 女神战神 / 神通 / 洗练洗髓 / 接引 ----------
  /** 道侣养成名册(仅存已激活者) */
  const daoists = ref<DaoistState[]>([])
  /**
   * 人物卡账本(原「好人卡」):按人物品级分四档 ——
   * 下品/中品/上品/极品各记各的,激活谁就吃谁那一档。
   */
  const cards = ref<Record<DaoistQuality, number>>({ 下品: 0, 中品: 0, 上品: 0, 极品: 0 })
  /** 各道侣灵魂存量(id → 数量) */
  const souls = ref<Record<string, number>>({})
  /**
   * 星魂:富余人物卡与多余灵魂的转化去处,只用于点亮道侣星阶。
   * 星阶加成仍走 daoistTotalPct 这唯一出口(见 data/companions)。
   */
  const starSouls = ref(0)

  // ---------- §3.6 道侣出战与佩戴法宝 ----------
  /** 上阵道侣(道侣 id 列表,最多 COMPANION_DEPLOY_MAX 位;空 = 都不出战) */
  const deployed = ref<string[]>([])
  /** 各道侣佩戴的法宝技能:daoistId → 法宝技能 skillId(§6.1 道侣佩戴) */
  const companionSkills = ref<Record<string, string>>({})

  // ---------- §秘境阵容编排:出战名单的多套预设 ----------
  //
  // 纪律:预设只是**选择**的存档(上阵谁 + 带哪只兽),它本身不产出任何属性 ——
  // 切预设就是把 deployed / petId 恢复成存档时的样子,加成仍走既有面板出口现算。
  // 由此「不得新增注入路径」这条线不破:这里没有第二个队伍系统,只有同一份名单的几套存档。
  const formationPresets = ref<FormationPreset[]>([])

  /** 下一份预设的 id:按已在册的编号顺延,删了再加不会撞号 */
  function nextPresetId(): string {
    let n = 1
    for (const p of formationPresets.value) {
      const m = /^fp_(\d+)$/.exec(p.id)
      if (m) n = Math.max(n, Number(m[1]) + 1)
    }
    return `fp_${n}`
  }

  /**
   * 当前出战名单与哪一份预设完全一致(不一致为空串)。
   * 不做「手动改动即清空」的记账 —— 直接比对,玩家改回去就又能对上。
   */
  const currentFormationId = computed(() => {
    const pet = usePlayer().petId
    const hit = formationPresets.value.find((p) =>
      p.petId === pet &&
      p.daoistIds.length === deployed.value.length &&
      p.daoistIds.every((id) => deployed.value.includes(id)))
    return hit?.id ?? ''
  })

  /** 把当前出战名单存成一份预设(道侣 + 随行灵兽);名额满则拒绝 */
  function saveFormationPreset(name = ''): { ok: boolean; reason: string; id: string } {
    if (formationPresets.value.length >= FORMATION_PRESET_MAX) {
      return { ok: false, reason: `最多保存 ${FORMATION_PRESET_MAX} 套阵容`, id: '' }
    }
    const trimmed = name.trim().slice(0, 8)
    const label = trimmed || formationAutoName(formationPresets.value.length)
    const preset: FormationPreset = {
      id: nextPresetId(),
      name: label,
      daoistIds: [...deployed.value],
      petId: usePlayer().petId
    }
    formationPresets.value = [...formationPresets.value, preset]
    return { ok: true, reason: '', id: preset.id }
  }

  /**
   * 切换预设:把出战名单恢复成存档时的样子。
   * 道侣须仍激活(未激活者自动略去),灵兽须仍收服 —— 名单可以回退,但回不到「拿不到的东西」。
   */
  function applyFormationPreset(id: string): { ok: boolean; reason: string } {
    const preset = formationPresets.value.find((p) => p.id === id)
    if (!preset) return { ok: false, reason: '无此阵容' }
    deployed.value = preset.daoistIds
      .filter((d) => !!daoistStateOf(d)?.active)
      .slice(0, COMPANION_DEPLOY_MAX)
    const player = usePlayer()
    // 空串 = 遣返;非空但未收服则不动旧兽(返回 false 时保留现状,不静默丢兽)
    if (!preset.petId) player.setPet('')
    else player.setPet(preset.petId)
    return { ok: true, reason: '' }
  }

  /** 给一份预设改名(名字去空、截到 8 字;空名一律拒,不静默留旧名) */
  function renameFormationPreset(id: string, name: string): { ok: boolean; reason: string } {
    const trimmed = name.trim().slice(0, 8)
    if (!trimmed) return { ok: false, reason: '名字不能为空' }
    if (!formationPresets.value.some((p) => p.id === id)) return { ok: false, reason: '无此阵容' }
    formationPresets.value = formationPresets.value.map((p) => (p.id === id ? { ...p, name: trimmed } : p))
    return { ok: true, reason: '' }
  }

  function removeFormationPreset(id: string): boolean {
    const before = formationPresets.value.length
    formationPresets.value = formationPresets.value.filter((p) => p.id !== id)
    return formationPresets.value.length !== before
  }

  const active = computed(() => seen.value.filter((s) => s.active))
  const met = computed(() => seen.value.length)

  function stateOf(id: string): CompanionState | undefined {
    return seen.value.find((s) => s.id === id)
  }

  /** 遇到一个人:首次记入,此后只更新情谊 */
  function meet(id: string, now = Date.now()): boolean {
    if (!companionDef(id)) return false
    if (stateOf(id)) return false
    seen.value = [...seen.value, { id, metAt: now, affinity: 0, active: true, sharedOutings: 0, lastTalkAt: 0 }]
    return true
  }

  /**
   * 距下次可谈还剩多少毫秒(0 = 现在就能谈)。
   * 界面靠它把按钮按下去并显示「静候 N 刻」。
   */
  function talkReadyIn(id: string, now = Date.now()): number {
    const st = stateOf(id)
    return st ? talkCooldownLeft(st.lastTalkAt, now) : 0
  }

  /** 谈了一次:反应由脾气决定,不是固定答案。冷却中再按也不作数 */
  function talk(id: string, topic: string, now = Date.now()): { delta: number; line: string } | null {
    const def = companionDef(id)
    const st = stateOf(id)
    if (!def || !st) return null
    if (talkCooldownLeft(st.lastTalkAt, now) > 0) return null
    const r = talkReaction(def, topic)
    const next = Math.max(0, Math.min(100, st.affinity + r.delta))
    seen.value = seen.value.map((s) => (s.id === id ? { ...s, affinity: next, lastTalkAt: now } : s))
    return r
  }

  /** 同行一次(历练归来):情谊缓涨,场次累加 */
  function shareOuting(id: string) {
    const st = stateOf(id)
    if (!st || !st.active) return
    seen.value = seen.value.map((s) => (s.id === id
      ? { ...s, affinity: Math.min(100, s.affinity + 2), sharedOutings: s.sharedOutings + 1 }
      : s))
    // 同游计数:成就「同游之谊」与结局「同行者」认这笔真实计数
    useGame().track('outings')
  }

  /** 缘尽:有人会走 —— 这是这套东西最要紧的一笔 */
  function depart(id: string): string | null {
    const def = companionDef(id)
    const st = stateOf(id)
    if (!def || !st || !st.active) return null
    seen.value = seen.value.map((s) => (s.id === id ? { ...s, active: false } : s))
    return `${def.name}走了。他没有说去哪里 —— 你们本来就只是同路。`
  }

  const labelOf = (id: string) => affinityLabel(stateOf(id)?.affinity ?? 0)
  const canReach = (id: string, step: keyof typeof AFFINITY_STEPS) =>
    (stateOf(id)?.affinity ?? 0) >= AFFINITY_STEPS[step]

  // ---------- 随行 ----------

  /** 当前随行者的定义(无人随行则为 undefined) */
  const following = computed(() => (followingId.value ? companionDef(followingId.value) : undefined))

  /**
   * 随行贡献的面板词条 = 随行加成 + (若此人是道侣)身份词条。
   * 供 player.finalStats 归集(经 provider 注入,避免循环依赖)。
   */
  function panelMods(): Record<string, number> {
    const out: Record<string, number> = {}
    const def = following.value
    if (!def) return out
    for (const [k, v] of Object.entries(followBonus(def).mods)) out[k] = (out[k] ?? 0) + (v as number)
    if (loverId.value === def.id) {
      for (const [k, v] of Object.entries(loverPactMods())) out[k] = (out[k] ?? 0) + (v as number)
    }
    return out
  }

  /** 每时维持消耗(道侣为 0) */
  const upkeepPerHour = computed(() => {
    const def = following.value
    return def ? followBonus(def).upkeepPerHour.stone : 0
  })

  /** 请谁随行:必须在同行中、且只容一人(再请即换人) */
  function follow(id: string): { ok: boolean; reason: string } {
    const def = companionDef(id)
    const st = stateOf(id)
    if (!def || !st) return { ok: false, reason: '未遇此人' }
    if (!st.active) return { ok: false, reason: `${def.name}已经走了` }
    followingId.value = id
    return { ok: true, reason: '' }
  }

  function unfollow() { followingId.value = '' }

  /**
   * 结算一次随行的维持消耗。
   * 由引擎按小时调用;灵石不足则自动散伙(而不是默默欠账)。
   */
  function settleUpkeep(dtSec: number, spendStone: (n: number) => boolean): { parted: boolean; name?: string } {
    const def = following.value
    if (!def) return { parted: false }
    // 与离线同一纯函数(settleUpkeepPure):口径只有一处,离线不会漏扣
    const r = settleUpkeepPure(upkeepPerHour.value, upkeepFrac.value, dtSec, 1e15)
    upkeepFrac.value = r.frac
    if (r.cost <= 0) return { parted: false }
    if (!spendStone(r.cost)) {
      upkeepFrac.value = 0
      followingId.value = ''
      return { parted: true, name: def.name }
    }
    return { parted: false }
  }

  /** 结为道侣:情谊到位 + 人还在。加成来自身份,与情谊数值本身无关 */
  function bondLover(id: string): { ok: boolean; reason: string } {
    const def = companionDef(id)
    const st = stateOf(id)
    if (!def || !st) return { ok: false, reason: '未遇此人' }
    // 若已是原配,不重复缔结
    if (loverId.value === id) return { ok: false, reason: '你与他已是道侣' }
    const gate = canBondLover(def, st)
    if (!gate.ok) return { ok: false, reason: gate.reason }
    loverId.value = id
    return { ok: true, reason: '' }
  }

  const lover = computed(() => (loverId.value ? companionDef(loverId.value) : undefined))

  // ---------- 合籍:结契之后的同修与三段专属剧情 ----------
  //
  // 同修只给修为与故事,一分属性都不加 —— 结契的词条仍由 loverPactMods 那一处管,
  // 「情谊不转属性」这条红线不动。

  /** 今日是否已同修 */
  function pactUsedToday(now = Date.now()): boolean {
    return pactDay.value === dayNumberOf(now)
  }

  /** 某段合籍剧情是否已到日子 */
  function pactLoreUnlocked(index: number): boolean {
    const l = pactLoreAt(loverId.value, index)
    return !!l && pactDays.value >= l.needPactDays
  }

  /** 同修一次:耗灵石、给修为、把合籍的日子往前推一格 */
  function sameCultivateWithLover(now = Date.now()): {
    ok: boolean; reason: string; expGain: number; unlockedStage: number
  } {
    const def = lover.value
    if (!def) return { ok: false, reason: '尚未结为道侣', expGain: 0, unlockedStage: -1 }
    const day = dayNumberOf(now)
    if (pactDay.value === day) return { ok: false, reason: '今日已同修', expGain: 0, unlockedStage: -1 }
    const res = useResources()
    if (!res.spendStone(gn(LOVER_PACT_COST))) {
      return { ok: false, reason: `灵石不足(需 ${LOVER_PACT_COST})`, expGain: 0, unlockedStage: -1 }
    }
    const player = usePlayer()
    const gain = gn(player.cultPerSec * LOVER_PACT_EXP_SECS)
    player.gainExp(gain)
    pactDay.value = day
    pactDays.value += 1
    const opened = pactLoreOf(def.id).findIndex((l) => pactDays.value >= l.needPactDays && l.index >= pactLoreSeen.value)
    return { ok: true, reason: '', expGain: gnValue(gain), unlockedStage: opened }
  }

  /** 读一段合籍剧情(须按顺序、须到了日子;首读给修为) */
  function markPactLoreSeen(index: number): { ok: boolean; reason: string; expGain: number } {
    const l = pactLoreAt(loverId.value, index)
    if (!l) return { ok: false, reason: '无此剧情', expGain: 0 }
    if (index !== pactLoreSeen.value) {
      return { ok: false, reason: index < pactLoreSeen.value ? '此节已读' : '需先读前一节', expGain: 0 }
    }
    if (pactDays.value < l.needPactDays) {
      return { ok: false, reason: `同修未至(需 ${l.needPactDays} 次)`, expGain: 0 }
    }
    pactLoreSeen.value = index + 1
    const player = usePlayer()
    const gain = gn(player.cultPerSec * l.expSecs)
    player.gainExp(gain)
    return { ok: true, reason: '', expGain: gnValue(gain) }
  }

  // ---------- §7 道侣:激活 / 女神战神 / 神通 / 洗练洗髓 / 接引 ----------

  /** 某一档人物卡的存量 */
  function cardCountOf(q: DaoistQuality): number {
    return cards.value[q] ?? 0
  }
  const activeDaoists = computed(() => daoists.value.filter((d) => d.active))

  /** 入账若干张某档人物卡(档位非法或数量非正一律不动) */
  function addCards(quality: DaoistQuality, n: number) {
    if (!DAOIST_QUALITIES.includes(quality)) return
    if (Number.isFinite(n) && n > 0) cards.value[quality] = cardCountOf(quality) + Math.floor(n)
  }

  function soulCountOf(id: string): number { return souls.value[id] ?? 0 }

  function addSoul(id: string, n = 1) {
    if (!daoistDef(id) || !Number.isFinite(n) || n <= 0) return
    souls.value = { ...souls.value, [id]: soulCountOf(id) + Math.floor(n) }
  }

  /**
   * 化卡为星魂:按档位比值吃卡(先验后扣,不足一分不动)。
   * 这是「重复卡」的显式去处 —— 玩家自己决定是留着激活下一位,还是换星魂。
   */
  function convertCards(quality: DaoistQuality, times = 1): {
    ok: boolean; reason: string; converted: number; gained: number
  } {
    if (!DAOIST_QUALITIES.includes(quality)) {
      return { ok: false, reason: '未知卡档', converted: 0, gained: 0 }
    }
    const want = Math.max(1, Math.floor(Number(times) || 1))
    const per = CARD_TO_STAR_RATIO[quality]
    const need = want * per
    const have = cardCountOf(quality)
    if (have < need) {
      return { ok: false, reason: `${cardNameOf(quality)}不足(需 ${need},现有 ${have})`, converted: 0, gained: 0 }
    }
    cards.value[quality] = have - need
    starSouls.value += want
    return { ok: true, reason: '', converted: need, gained: want }
  }

  /** 化多余灵魂为星魂:只对已激活道侣开放,以免动到尚未激活者的激活材料 */
  function convertSoul(id: string, times = 1): { ok: boolean; reason: string; converted: number; gained: number } {
    const st = daoistStateOf(id)
    if (!st || !st.active) return { ok: false, reason: '尚未激活此道侣', converted: 0, gained: 0 }
    const want = Math.max(1, Math.floor(Number(times) || 1))
    const have = soulCountOf(id)
    if (have < want) {
      return { ok: false, reason: `灵魂不足(需 ${want},现有 ${have})`, converted: 0, gained: 0 }
    }
    souls.value = { ...souls.value, [id]: have - want }
    const gained = want * SOUL_TO_STAR
    starSouls.value += gained
    return { ok: true, reason: '', converted: want, gained }
  }

  /** 已点亮的星阶(坏档夹回 0~3) */
  function daoistStarOf(id: string): number {
    const st = daoistStateOf(id)
    const raw = st?.stars
    return Number.isFinite(raw) ? Math.max(0, Math.min(DAOIST_STAR_MAX, Math.floor(raw as number))) : 0
  }

  /** 升星:星魂 + 灵石,先验后扣;加成由 daoistTotalPct 唯一出口给出 */
  function starUpDaoist(id: string): { ok: boolean; reason: string; stars: number; starSouls: number } {
    const def = daoistDef(id)
    const st = daoistStateOf(id)
    if (!def || !st || !st.active) {
      return { ok: false, reason: '尚未激活此道侣', stars: 0, starSouls: starSouls.value }
    }
    const star = daoistStarOf(id)
    const cost = daoistStarCostOf(def, star)
    if (!cost) return { ok: false, reason: '已至满星', stars: star, starSouls: starSouls.value }
    if (starSouls.value < cost.starSouls) {
      return {
        ok: false,
        reason: `星魂不足(需 ${cost.starSouls},现有 ${starSouls.value})`,
        stars: star,
        starSouls: starSouls.value
      }
    }
    const res = useResources()
    if (!res.spendStone(gn(cost.stones))) {
      return { ok: false, reason: `灵石不足(需 ${cost.stones})`, stars: star, starSouls: starSouls.value }
    }
    starSouls.value -= cost.starSouls
    daoists.value = daoists.value.map((d) => (d.id === id ? { ...d, stars: star + 1 } : d))
    return { ok: true, reason: '', stars: star + 1, starSouls: starSouls.value }
  }

  function daoistStateOf(id: string): DaoistState | undefined {
    return daoists.value.find((d) => d.id === id)
  }

  /**
   * 激活道侣(§7.1):该道侣**本档**人物卡 ×card + 该道侣灵魂 ×1。
   * 「先验后扣」—— 素材不足则一分不动(与 spendStone 同一条纪律)。
   */
  function activateDaoist(id: string): { ok: boolean; reason: string } {
    const def = daoistDef(id)
    if (!def) return { ok: false, reason: '无此道侣' }
    if (daoistStateOf(id)?.active) return { ok: false, reason: `${def.name}已激活` }
    const have = cardCountOf(def.quality)
    if (have < def.activate.card) {
      return { ok: false, reason: `${cardNameOf(def.quality)}不足(需 ${def.activate.card},现有 ${have})` }
    }
    if (soulCountOf(id) < def.activate.soul) {
      return { ok: false, reason: `${def.name}的灵魂不足(需 ${def.activate.soul})` }
    }
    cards.value[def.quality] = have - def.activate.card
    souls.value = { ...souls.value, [id]: soulCountOf(id) - def.activate.soul }
    const st: DaoistState = {
      id, active: true, mode: 'goddess', level: 1, refine: 0, marrow: 0, stars: 0, rebornCount: 0, ascended: false,
      bond: 0, loreSeen: 0, dualDay: 0, giftDay: 0
    }
    daoists.value = [...daoists.value.filter((d) => d.id !== id), st]
    useGame().track('daoistsActivated')
    return { ok: true, reason: '' }
  }

  /** 女神 / 战神 二选一(§7.3):这是道侣系统的策略核心决策,随时可改 */
  function setDaoistMode(id: string, mode: DaoistType): { ok: boolean; reason: string } {
    const def = daoistDef(id)
    if (!def) return { ok: false, reason: '无此道侣' }
    if (mode !== 'goddess' && mode !== 'warrior') return { ok: false, reason: '未知形态' }
    const st = daoistStateOf(id)
    if (!st || !st.active) return { ok: false, reason: '尚未激活' }
    daoists.value = daoists.value.map((d) => (d.id === id ? { ...d, mode } : d))
    return { ok: true, reason: '' }
  }

  /**
   * 神通升阶:一阶一阶地买,不再免费连点。
   * 灵石不够就停在付得起的阶,已扣的部分不退 —— 与「先验后扣」同一条纪律。
   */
  function levelUpDaoist(id: string, times = 1): {
    ok: boolean; reason: string; level: number; spent: number
  } {
    const def = daoistDef(id)
    const st = daoistStateOf(id)
    if (!def || !st || !st.active) return { ok: false, reason: '未激活此道侣', level: st?.level ?? 0, spent: 0 }
    if (st.level >= GOD_SKILL_MAX_LEVEL) {
      return { ok: false, reason: '已至顶阶', level: st.level, spent: 0 }
    }
    const res = useResources()
    const want = Math.max(0, Math.floor(Number.isFinite(times) ? times : 1))
    let level = st.level
    let spent = 0
    for (let i = 0; i < want && level < GOD_SKILL_MAX_LEVEL; i++) {
      const cost = levelUpCostOf(def, level)
      if (!res.spendStone(gn(cost))) break
      level += 1
      spent += cost
    }
    if (level === st.level) {
      return { ok: false, reason: `灵石不足(需 ${levelUpCostOf(def, st.level)})`, level, spent: 0 }
    }
    daoists.value = daoists.value.map((d) => (d.id === id ? { ...d, level } : d))
    return { ok: true, reason: '', level, spent }
  }

  /** 缘契:某位道侣今日是否已双修 / 已赠礼 */
  function dualUsedToday(id: string, now = Date.now()): boolean {
    const st = daoistStateOf(id)
    return !!st && st.dualDay === dayNumberOf(now)
  }
  function giftUsedToday(id: string, now = Date.now()): boolean {
    const st = daoistStateOf(id)
    return !!st && st.giftDay === dayNumberOf(now)
  }

  /**
   * 双修:每日一次,耗灵石,给修为与缘契。
   * 修为按**当前打坐效率**折 30 分钟 —— 玩家打得快,双修也跟着快。
   */
  function dualCultivate(id: string, now = Date.now()): {
    ok: boolean; reason: string; bondGain: number; tierUp: boolean; expGain: number
  } {
    const def = daoistDef(id)
    const st = daoistStateOf(id)
    if (!def || !st || !st.active) {
      return { ok: false, reason: '未激活此道侣', bondGain: 0, tierUp: false, expGain: 0 }
    }
    const day = dayNumberOf(now)
    if (st.dualDay === day) {
      return { ok: false, reason: '今日已双修', bondGain: 0, tierUp: false, expGain: 0 }
    }
    const cost = DUAL_COST_BY_QUALITY[def.quality]
    if (!useResources().spendStone(gn(cost))) {
      return { ok: false, reason: `灵石不足(需 ${cost})`, bondGain: 0, tierUp: false, expGain: 0 }
    }
    const player = usePlayer()
    const gain = gn(player.cultPerSec * DUAL_EXP_SECS)
    player.gainExp(gain)
    const before = bondTierOf(st.bond)
    const bond = Math.min(DAOIST_BOND_MAX, st.bond + DUAL_BOND_GAIN)
    daoists.value = daoists.value.map((d) => (d.id === id ? { ...d, bond, dualDay: day } : d))
    return { ok: true, reason: '', bondGain: bond - st.bond, tierUp: bondTierOf(bond) > before, expGain: gnValue(gain) }
  }

  /** 赠礼:每日一次,耗对方偏好的材料,给缘契 */
  function giftDaoist(id: string, now = Date.now()): {
    ok: boolean; reason: string; bondGain: number; tierUp: boolean
  } {
    const def = daoistDef(id)
    const st = daoistStateOf(id)
    if (!def || !st || !st.active) {
      return { ok: false, reason: '未激活此道侣', bondGain: 0, tierUp: false }
    }
    const day = dayNumberOf(now)
    if (st.giftDay === day) {
      return { ok: false, reason: '今日已赠礼', bondGain: 0, tierUp: false }
    }
    const inv = useInventory()
    const have = inv.materialCount(def.gift.material)
    const name = herbDef(def.gift.material)?.name ?? def.gift.material
    if (have < def.gift.amount) {
      return { ok: false, reason: `${name}不足(需 ${def.gift.amount},现有 ${have})`, bondGain: 0, tierUp: false }
    }
    inv.spendMaterial(def.gift.material, def.gift.amount)
    const before = bondTierOf(st.bond)
    const bond = Math.min(DAOIST_BOND_MAX, st.bond + GIFT_BOND_GAIN)
    daoists.value = daoists.value.map((d) => (d.id === id ? { ...d, bond, giftDay: day } : d))
    return { ok: true, reason: '', bondGain: bond - st.bond, tierUp: bondTierOf(bond) > before }
  }

  /** 读一段道侣专属剧情:须按顺序、缘契须到门槛;首读给修为 */
  function markDaoistLoreSeen(id: string, index: number): { ok: boolean; reason: string; expGain: number } {
    const st = daoistStateOf(id)
    if (!st || !st.active) return { ok: false, reason: '未激活此道侣', expGain: 0 }
    const l = loreAt(id, index)
    if (!l) return { ok: false, reason: '无此剧情', expGain: 0 }
    if (index !== st.loreSeen) {
      return { ok: false, reason: index < st.loreSeen ? '此节已读' : '需先读前一节', expGain: 0 }
    }
    if (st.bond < l.needBond) {
      return { ok: false, reason: `缘契未至「${bondLabelOf(l.needBond)}」`, expGain: 0 }
    }
    daoists.value = daoists.value.map((d) => (d.id === id ? { ...d, loreSeen: index + 1 } : d))
    const player = usePlayer()
    const gain = gn(player.cultPerSec * l.expSecs)
    player.gainExp(gain)
    return { ok: true, reason: '', expGain: gnValue(gain) }
  }

  /** 某位道侣可读的下一段剧情(未到门槛或已读完返回 null) */
  function nextDaoistLore(id: string) {
    const st = daoistStateOf(id)
    if (!st) return null
    return loreOfDaoist(id).find((l) => l.index === st.loreSeen && st.bond >= l.needBond) ?? null
  }

  /** 洗练:概率提升/降低,**概率明示**(rng 可注入以便测试确定化) */
  function refineDaoist(id: string, rng?: () => number): RefineResult | null {
    const def = daoistDef(id)
    const st = daoistStateOf(id)
    if (!def || !st || !st.active) return null
    const r = refineRoll(st.refine, rng)
    daoists.value = daoists.value.map((d) => (d.id === id ? { ...d, refine: r.next } : d))
    return r
  }

  /** 洗髓:投入洗髓丹累积「洗髓值」 */
  function marrowDaoist(id: string, pills: number): number {
    const def = daoistDef(id)
    const st = daoistStateOf(id)
    if (!def || !st) return 0
    const gain = marrowFromPills(pills)
    if (gain <= 0) return st.marrow
    const next = st.marrow + gain
    daoists.value = daoists.value.map((d) => (d.id === id ? { ...d, marrow: next } : d))
    return next
  }

  /** 归劫(§7.6):全额返还该道侣的洗髓值,并清零 */
  function returnMarrow(id: string): number {
    const st = daoistStateOf(id)
    if (!st) return 0
    const back = st.marrow
    daoists.value = daoists.value.map((d) => (d.id === id ? { ...d, marrow: 0 } : d))
    return back
  }

  /** 道侣转生:+1 转生数,且洗髓值全额返还(§7.6) */
  function rebornDaoist(id: string): { ok: boolean; reason: string; marrowReturned: number } {
    const def = daoistDef(id)
    const st = daoistStateOf(id)
    if (!def || !st) return { ok: false, reason: '未激活此道侣', marrowReturned: 0 }
    const marrowReturned = returnMarrow(id)
    daoists.value = daoists.value.map((d) => (d.id === id ? { ...d, rebornCount: d.rebornCount + 1 } : d))
    return { ok: true, reason: '', marrowReturned }
  }

  /** 接引仙界(§7.9):须一转(转生过)+ 神通 16 阶,是二转前置 */
  function ascendDaoist(id: string): { ok: boolean; reason: string } {
    const def = daoistDef(id)
    const st = daoistStateOf(id)
    if (!def || !st) return { ok: false, reason: '未激活此道侣' }
    const gate = canAscendToImmortal(st)
    if (!gate.ok) return gate
    daoists.value = daoists.value.map((d) => (d.id === id ? { ...d, ascended: true } : d))
    useGame().track('daoistsAscended')
    return { ok: true, reason: '' }
  }

  /** 女神给主角的全基础属性(注入 player,单向) */
  function daoistMods(): Record<string, number> {
    const out: Record<string, number> = {}
    for (const st of activeDaoists.value) {
      if (st.mode !== 'goddess') continue
      const def = daoistDef(st.id)
      if (!def) continue
      for (const [k, v] of Object.entries(goddessMods(def, st))) out[k] = (out[k] ?? 0) + (v as number)
    }
    return out
  }

  // ---------- §3.6 道侣出战与佩戴法宝 ----------

  /** 是否在阵中 */
  function isDeployed(id: string): boolean {
    return deployed.value.includes(id)
  }

  /** 上阵/下阵一位道侣(§7.1「上阵」)。未激活者不上阵;满员不再纳。 */
  function deployCompanion(id: string, on: boolean): { ok: boolean; reason: string } {
    const st = daoistStateOf(id)
    if (!st || !st.active) return { ok: false, reason: '此道侣尚未激活' }
    const has = isDeployed(id)
    if (on) {
      if (has) return { ok: false, reason: '已在阵中' }
      if (deployed.value.length >= COMPANION_DEPLOY_MAX) return { ok: false, reason: `最多上阵 ${COMPANION_DEPLOY_MAX} 位` }
      deployed.value = [...deployed.value, id]
    } else {
      if (!has) return { ok: false, reason: '本不在阵中' }
      deployed.value = deployed.value.filter((x) => x !== id)
    }
    return { ok: true, reason: '' }
  }

  /**
   * 给道侣佩戴一件法宝(其主技能随道侣出战)。skillId 传空串即卸下。
   * 先判可行再改账:未解锁此道侣、或这件法宝尚未寻获,一律原样留着。
   */
  function setCompanionSkill(id: string, skillId: string): { ok: boolean; reason: string } {
    const st = daoistStateOf(id)
    if (!st || !st.active) return { ok: false, reason: '此道侣尚未激活' }
    if (!skillId) {
      const next = { ...companionSkills.value }
      delete next[id]
      companionSkills.value = next
      return { ok: true, reason: '' }
    }
    if (!isArtifactSkill(skillId)) return { ok: false, reason: '此非可佩戴的法宝' }
    if (!useCultivation().ownedArtifactSkills.includes(skillId)) return { ok: false, reason: '尚未寻获这件法宝' }
    companionSkills.value = { ...companionSkills.value, [id]: skillId }
    return { ok: true, reason: '' }
  }

  /**
   * 出战中道侣佩戴法宝的主技能(进战斗技能池,§3.6)。未出战者不计。
   * 走 cultivation.artifactSkillCombat —— 与主角技能位**同一出口**:按该法宝的成长账
   * (灌魔主技能等级 / 法宝等级)缩放控制与伤害;无成长账时回退基准换算(逐字等价旧行为)。
   */
  const deployedSkills = computed<CombatSkill[]>(() => {
    const cult = useCultivation()
    const skills = deployed.value
      .filter((id) => !!daoistStateOf(id)?.active)
      .map((id) => companionSkills.value[id])
      .filter((sid): sid is string => !!sid)
      .map((sid) => cult.artifactSkillCombat(sid))
      .filter((s): s is CombatSkill => !!s)
    // 同心合击:两位出战神态道侣缘契都过「同心」,多一记双人合招
    const duo = daoistDuoOf(
      deployed.value
        .map((id) => daoistStateOf(id))
        .filter((s): s is DaoistState => !!s && s.active)
    )
    return duo ? [...skills, duo] : skills
  })

  /** 战神出战时自身战力合计(注入 player.power,单向) */
  function warriorPowerOf(): number {
    let sum = 0
    for (const st of activeDaoists.value) {
      if (st.mode !== 'warrior') continue
      const def = daoistDef(st.id)
      if (def) sum += warriorPower(def, st)
    }
    return sum
  }

  // 把「随行者的面板词条」注入 player —— 方向是 companions → player(单向)。
  // 反过来(player 读 companions)会形成运行时环,取到未初始化的模块
  // (与 endgame 注入器魂/法宝同一手法)。
  usePlayer().registerCompanionModsProvider(() => panelMods())
  // §7 道侣:女神加主角全属性、战神战力计入主体,同样单向注入
  usePlayer().registerDaoistModsProvider(() => daoistMods())
  usePlayer().registerWarriorPowerProvider(() => warriorPowerOf())

  /** 该地域今日可能遇到的人(未遇过的) */
  function candidatesAt(tags: string[], major: number): string[] {
    return COMPANIONS
      .filter((c) => !stateOf(c.id) && c.minMajor <= major && mayMeetAt(c, tags))
      .map((c) => c.id)
  }

  function resetForRebirth() {
    // 人还在(缘不随转世断),但「同行中」的状态随这一世结束。
    // 道侣身份**随一世结束而解**(下一世是另一个人生),但人还在名册里。
    seen.value = seen.value.map((s) => ({ ...s, active: false }))
    followingId.value = ''
    loverId.value = ''
    upkeepFrac.value = 0
    // 道侣身份随这一世结束而解 → 出战与佩戴一并作罢(下一世重新上阵)
    deployed.value = []
    companionSkills.value = {}
    // 合籍同修随这一世结束清零(道侣身份本就随转世解);名册的缘契与剧情跨世保留
    pactDay.value = 0
    pactDays.value = 0
    pactLoreSeen.value = 0
    // 每日名额跟着这一世重置
    daoists.value = daoists.value.map((d) => ({ ...d, dualDay: 0, giftDay: 0 }))
  }

  function sanitize() {
    if (!Array.isArray(seen.value)) seen.value = []
    seen.value = seen.value
      .filter((s) => s && typeof s.id === 'string' && !!companionDef(s.id))
      .map((s) => ({
        id: s.id,
        metAt: Number.isFinite(s.metAt) ? s.metAt : Date.now(),
        affinity: Number.isFinite(s.affinity) ? Math.max(0, Math.min(100, s.affinity)) : 0,
        active: !!s.active,
        sharedOutings: Number.isFinite(s.sharedOutings) ? Math.max(0, s.sharedOutings) : 0,
        // 交谈冷却:旧档没有这个字段 → 归 0(即「现在就能谈」),零迁移
        lastTalkAt: Number.isFinite(s.lastTalkAt) ? Math.max(0, s.lastTalkAt) : 0
      }))
    // 随行/道侣:指向的人必须真在名册里且仍在同行,否则清空(坏档不该卡住)
    const valid = (id: string) => !!id && seen.value.some((s) => s.id === id && s.active)
    if (typeof followingId.value !== 'string' || !valid(followingId.value)) followingId.value = ''
    if (typeof loverId.value !== 'string' || !valid(loverId.value)) loverId.value = ''
    if (!Number.isFinite(upkeepFrac.value) || upkeepFrac.value < 0) upkeepFrac.value = 0
    // 合籍同修:旧档没有这三个字段 → 0;非法值回落
    if (!Number.isFinite(pactDay.value) || pactDay.value < 0) pactDay.value = 0
    else pactDay.value = Math.floor(pactDay.value)
    if (!Number.isFinite(pactDays.value) || pactDays.value < 0) pactDays.value = 0
    else pactDays.value = Math.floor(pactDays.value)
    if (!Number.isFinite(pactLoreSeen.value)) pactLoreSeen.value = 0
    else pactLoreSeen.value = Math.max(0, Math.min(3, Math.floor(pactLoreSeen.value)))
    // §7 道侣:名册自愈 —— 未激活/非法 id 清掉,数值夹取,重复去重
    if (!Array.isArray(daoists.value)) daoists.value = []
    daoists.value = daoists.value
      .filter((d) => d && typeof d.id === 'string' && !!daoistDef(d.id) && !!d.active)
      .map((d) => ({
        id: d.id,
        active: true as const,
        mode: d.mode === 'warrior' ? ('warrior' as const) : ('goddess' as const),
        level: Number.isFinite(d.level) ? Math.max(0, Math.min(GOD_SKILL_MAX_LEVEL, Math.floor(d.level))) : 0,
        refine: Number.isFinite(d.refine) ? Math.max(0, d.refine) : 0,
        marrow: Number.isFinite(d.marrow) ? Math.max(0, Math.floor(d.marrow)) : 0,
        stars: Number.isFinite(d.stars) ? Math.max(0, Math.min(DAOIST_STAR_MAX, Math.floor(d.stars))) : 0,
        rebornCount: Number.isFinite(d.rebornCount) ? Math.max(0, Math.floor(d.rebornCount)) : 0,
        ascended: !!d.ascended,
        // 缘契与剧情:旧档没有 → 0,零迁移;越界与 NaN 一律夹回
        bond: Number.isFinite(d.bond) ? Math.max(0, Math.min(DAOIST_BOND_MAX, Math.floor(d.bond))) : 0,
        loreSeen: Number.isFinite(d.loreSeen) ? Math.max(0, Math.min(3, Math.floor(d.loreSeen))) : 0,
        dualDay: Number.isFinite(d.dualDay) ? Math.max(0, Math.floor(d.dualDay)) : 0,
        giftDay: Number.isFinite(d.giftDay) ? Math.max(0, Math.floor(d.giftDay)) : 0
      }))
    {
      const seenIds = new Set<string>()
      daoists.value = daoists.value.filter((d) => !seenIds.has(d.id) && (seenIds.add(d.id), true))
    }
    // 人物卡:旧档是一个数字(单一「中品好人卡」)—— 等值转入「中品」档,零损耗迁移;
    // 新档是四档账本,逐档夹取为非负整数。
    const rawCards: unknown = cards.value
    if (typeof rawCards === 'number') {
      const legacy = Number.isFinite(rawCards) ? Math.max(0, Math.floor(rawCards)) : 0
      cards.value = { 下品: 0, 中品: legacy, 上品: 0, 极品: 0 }
    } else if (!rawCards || typeof rawCards !== 'object') {
      cards.value = { 下品: 0, 中品: 0, 上品: 0, 极品: 0 }
    } else {
      const src = rawCards as Record<string, unknown>
      const clean: Record<DaoistQuality, number> = { 下品: 0, 中品: 0, 上品: 0, 极品: 0 }
      for (const q of DAOIST_QUALITIES) {
        const v = src[q]
        clean[q] = typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0
      }
      cards.value = clean
    }
    if (!souls.value || typeof souls.value !== 'object') souls.value = {}
    else {
      const clean: Record<string, number> = {}
      for (const [k, v] of Object.entries(souls.value)) {
        if (daoistDef(k) && typeof v === 'number' && Number.isFinite(v) && v > 0) clean[k] = Math.floor(v)
      }
      souls.value = clean
    }
    // 星魂:旧档没有 → 0,零迁移;非法/负数回落
    starSouls.value = Number.isFinite(starSouls.value) && starSouls.value > 0
      ? Math.floor(starSouls.value)
      : 0
    // §3.6 出战道侣:未知 id / 未激活者清掉,去重后截到上限
    if (!Array.isArray(deployed.value)) deployed.value = []
    {
      const ok = new Set<string>()
      deployed.value = deployed.value
        .filter((id) => typeof id === 'string' && !!daoistStateOf(id)?.active && !ok.has(id) && (ok.add(id), true))
        .slice(0, COMPANION_DEPLOY_MAX)
    }
    // §3.6 佩戴法宝:只留「激活中 + 真法宝技能 + 已寻获」的键值对
    if (!companionSkills.value || typeof companionSkills.value !== 'object') companionSkills.value = {}
    else {
      const owned = useCultivation().ownedArtifactSkills
      const clean: Record<string, string> = {}
      for (const [k, v] of Object.entries(companionSkills.value)) {
        if (!daoistStateOf(k)?.active) continue
        if (typeof v !== 'string' || !isArtifactSkill(v) || !owned.includes(v)) continue
        clean[k] = v
      }
      companionSkills.value = clean
    }
    // §秘境阵容编排:预设自愈 —— 非法 / 未激活道侣剔除,灵兽名须真在表里,
    // 名字去空、条数截到上限,id 重复去重。旧档没有这个字段 → 归空数组,零迁移。
    if (!Array.isArray(formationPresets.value)) formationPresets.value = []
    {
      const seenIds = new Set<string>()
      formationPresets.value = formationPresets.value
        .filter((p) => !!p && typeof p.id === 'string' && !seenIds.has(p.id) && (seenIds.add(p.id), true))
        .map((p) => {
          const ok = new Set<string>()
          return {
            id: p.id,
            name: typeof p.name === 'string' && p.name.trim() ? p.name.trim().slice(0, 8) : '阵容',
            daoistIds: (Array.isArray(p.daoistIds) ? p.daoistIds : [])
              .filter((d) => typeof d === 'string' && !!daoistStateOf(d)?.active && !ok.has(d) && (ok.add(d), true))
              .slice(0, COMPANION_DEPLOY_MAX),
            petId: typeof p.petId === 'string' && !!petDef(p.petId) ? p.petId : ''
          }
        })
        .slice(0, FORMATION_PRESET_MAX)
    }
  }

  return {
    seen, active, met, stateOf, meet, talk, talkReadyIn, shareOuting, depart,
    labelOf, canReach, candidatesAt, resetForRebirth, sanitize,
    followingId, loverId, following, lover, panelMods, upkeepPerHour, upkeepFrac, follow, unfollow,
    settleUpkeep, bondLover,
    // 合籍:结契之后的同修与三段剧情
    pactDay, pactDays, pactLoreSeen, pactUsedToday, pactLoreUnlocked,
    sameCultivateWithLover, markPactLoreSeen,
    // §7 道侣
    daoists, cards, souls, starSouls, cardCountOf, activeDaoists, addCards, soulCountOf, addSoul,
    convertCards, convertSoul, daoistStarOf, starUpDaoist,
    daoistStateOf, activateDaoist, setDaoistMode, levelUpDaoist, refineDaoist,
    marrowDaoist, returnMarrow, rebornDaoist, ascendDaoist, daoistMods, warriorPowerOf,
    // 缘契:双修 / 赠礼 / 专属剧情
    dualUsedToday, giftUsedToday, dualCultivate, giftDaoist, markDaoistLoreSeen, nextDaoistLore,
    // §3.6 道侣出战与佩戴法宝
    deployed, companionSkills, isDeployed, deployCompanion, setCompanionSkill, deployedSkills,
    // §秘境阵容编排:出战名单的多套预设
    formationPresets, currentFormationId, saveFormationPreset, applyFormationPreset,
    renameFormationPreset, removeFormationPreset
  }
}, { persist: persistConfig('companions') })
