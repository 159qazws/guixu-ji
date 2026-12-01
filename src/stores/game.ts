import { defineStore } from 'pinia'
import { ref } from 'vue'
import { persistConfig } from '@/utils/storage'
import { SAVE_VERSION } from '@/data/constants'
import { ACHIEVEMENTS, achievementDef, achievementMods, type AchievementDef } from '@/data/achievements'
import { questDef } from '@/data/quests'
import { chainDef } from '@/data/chains'
import type { LifeSummary } from '@/data/endings'
import { MAX_LIFE_SUMMARIES, endingDef, sanitizeLifeSummaries } from '@/data/endings'
import { sanitizeTribDecision, tribDecisionDef, type TribDecisionId } from '@/data/tribulationDecisions'
import { BT_PATH_FALLBACK, sanitizeBtPath, type BtPathId } from '@/data/breakthroughPaths'
import {
  GATE_MARK_MAX, gateFor, gateMarkDef, sanitizeGateCleared, sanitizeGateMarks
} from '@/data/realmGates'

// 全局计数与成就(原作 62 成就/32 任务的内容规模不搬,
// 但「track → 达成 → 一次性发奖」的闭环保留,后续加成就只是添表 —— 表在 data/achievements.ts)。
//
// 本世账本:计数器跨世累计(称号「凭资历重算」认的就是累计数),而一世总结
// 要的是「本世干了什么」—— 因此落盘一份「本世起点」基线,本世值 = 累计 − 基线。
// 转世时先把总结算完,再把基线拨到当下(见 core/reincarnation.confirmReincarnation)。

export type { AchievementDef }

export const useGame = defineStore('game', () => {
  const started = ref(false)
  const saveVersion = ref(SAVE_VERSION)
  const createdAt = ref(0)
  const lastActiveAt = ref(0)
  const totalPlaySec = ref(0)
  const counters = ref<Record<string, number>>({})
  const achieved = ref<Record<string, boolean>>({})
  /**
   * 已发过奖的章节任务 id(P1-1)。
   *
   * 只存「发过奖」这一件事,不存进度 —— 任务条件本身就是存档里的事实
   * (通关名单 / 看过哪几段 / 计数器),再抄一份进度会打架。见 core/quest.ts。
   */
  const questsDone = ref<Record<string, true>>({})
  /** 本世起点:各累计计数器在开世那一刻的快照(本世值 = counters − lifeBaseline) */
  const lifeBaseline = ref<Record<string, number>>({})
  /** 本世开始时刻(算「本世历时几天」用) */
  const lifeStartedAt = ref(0)
  /** 本世达成的成就 id(转世即清;总结里要列这一世的收获) */
  const lifeAchievements = ref<string[]>([])
  /** 本世走完的最长奇缘链 id(名场面用;跨世清空) */
  const lifeBestChainId = ref('')
  /** 一世总结,至多留最近 MAX_LIFE_SUMMARIES 世(旧档没有此字段,sanitize 自愈补空) */
  const lifeSummaries = ref<LifeSummary[]>([])
  /** 最近一世的总结(转世确认后弹的总结页读它;持久化 —— 转世后关页再开仍可回看) */
  const lastSummary = ref<LifeSummary | null>(null)
  /** 图鉴:已见过的结局(在总结页出现过一次即收录) */
  const endingsSeen = ref<string[]>([])
  /**
   * 接劫姿态(劫中抉择):'' = 硬扛(旧档零迁移,行为与从前逐字相同)。
   * 跨世保留 —— 姿态是偏好,不是本世资产(resetForRebirth 不动它)。
   */
  const tribDecision = ref<TribDecisionId | ''>('')

  /** 设接劫姿态:只认注册表 id,其余归 ''(硬扛) */
  function setTribDecision(id: string) {
    tribDecision.value = tribDecisionDef(id) ? id as TribDecisionId : ''
  }

  /**
   * 破境三途(境中三途):玩家上次选的那条路。
   *
   * 存「上一次的选择」而不是「每次都要重选」—— 取舍该在**改主意时**发生,
   * 而不是每一层都逼人再点一遍(那就成了打卡)。
   * 跨世保留:它是习惯,不是本世资产(resetForRebirth 不动它)。
   */
  const btPath = ref<BtPathId>(BT_PATH_FALLBACK)

  /** 选路:只认注册表 id,其余归「稳进」 */
  function setBtPath(id: string) {
    btPath.value = sanitizeBtPath(id)
  }

  /**
   * 道基(F-02):已刻的规则型道基,最多 3 枚。
   *
   * 只存 id,效果由 data/realmGates 的 gateMods 汇总后进 player.finalStats。
   * 跨世保留 —— 道基是「道」不是本世资产;同名不叠加,满 3 枚时新枚替换最旧一枚。
   */
  const gateMarks = ref<string[]>([])
  /** 已了结的道关层(0-based 9/19/…/119);跳过也算了结,不反复弹 */
  const gateCleared = ref<number[]>([])

  /** 记一座道关已了结,并按需刻道基;层号不合法或道基 id 未知一律忽略 */
  function clearRealmGate(layer: number, markId?: string) {
    const gate = gateFor(layer)
    if (!gate) return
    if (!gateCleared.value.includes(gate.layer)) {
      gateCleared.value = [...gateCleared.value, gate.layer].sort((a, b) => a - b)
    }
    if (markId && gateMarkDef(markId)) {
      // 只认本关给出的道基,防止改档把别的关的规则塞进这一关
      if (gate.choices.some((c) => c.markId === markId)) {
        gateMarks.value = sanitizeGateMarks([...gateMarks.value, markId])
      }
    }
  }

  /** 直写道基集合(坏档自愈/调试/测试入口);始终裁到 GATE_MARK_MAX */
  function setGateMarks(raw: unknown) {
    gateMarks.value = sanitizeGateMarks(raw).slice(-GATE_MARK_MAX)
  }

  function track(name: string, n = 1) {
    counters.value[name] = (counters.value[name] ?? 0) + n
  }

  /** 派生计数回写:按「当前状态」绝对置值(共振/脉纹/纯根是状态不是动作) */
  function setCounter(name: string, n: number) {
    counters.value[name] = Math.max(0, Math.floor(n))
  }

  /** 本世值:某累计计数在这一世里走了多远(无基线的旧档按「全是本世的」算,不亏) */
  function perLife(name: string): number {
    const base = lifeBaseline.value[name]
    const cur = counters.value[name] ?? 0
    return Math.max(0, cur - (Number.isFinite(base) ? base : 0))
  }

  function startNow(now: number) {
    started.value = true
    createdAt.value = now
    lastActiveAt.value = now
    lifeStartedAt.value = now
    lifeBaseline.value = { ...counters.value }
  }

  function stampActive(now: number) { lastActiveAt.value = now }

  /** 本世走完一条链:记进名场面候选(只留最长的) */
  function noteLifeChain(chainId: string) {
    const c = chainDef(chainId)
    if (!c) return
    const cur = lifeBestChainId.value ? chainDef(lifeBestChainId.value) : undefined
    if (!cur || c.stages.length > cur.stages.length) lifeBestChainId.value = chainId
  }

  /** 记下「这条任务的奖发过了」—— 唯一写入口,只记 true,天然幂等 */
  function markQuestDone(id: string) {
    if (!questDef(id)) return
    questsDone.value[id] = true
  }

  /** 由 engine 周期性调用:检查未达成的成就,达成即发奖(发放出口唯一) */
  function collectAchievements(grant: (stoneN: number) => void): string[] {
    const newly: string[] = []
    for (const a of ACHIEVEMENTS) {
      if (achieved.value[a.id]) continue
      if ((counters.value[a.counter] ?? 0) >= a.target) {
        achieved.value[a.id] = true
        lifeAchievements.value = [...lifeAchievements.value, a.id]
        if (a.rewardStoneN) grant(a.rewardStoneN)
        newly.push(a.name)
      }
    }
    return newly
  }

  /** 已达成成就的常驻词条(供 player.finalStats 归集,派生值不落盘) */
  function achievementModsOf() { return achievementMods(achieved.value) }

  /** 结局收录:在总结页出现过的结局进图鉴(重复出现不重复记) */
  function noteEndingSeen(id: string) {
    if (!endingsSeen.value.includes(id)) endingsSeen.value = [...endingsSeen.value, id]
  }

  /** 转世收尾:先由 confirmReincarnation 出完总结,再拨基线、开新的一世 */
  function beginLifeAt(now: number) {
    lifeStartedAt.value = now
    lifeBaseline.value = { ...counters.value }
    lifeAchievements.value = []
    lifeBestChainId.value = ''
  }

  function pushSummary(s: LifeSummary) {
    lifeSummaries.value = [...lifeSummaries.value, s].slice(-MAX_LIFE_SUMMARIES)
    lastSummary.value = s
    noteEndingSeen(s.endingId)
  }

  function resetForRebirth() {
    counters.value = {}
    lifeBaseline.value = {}
    lifeAchievements.value = []
    lifeBestChainId.value = ''
  }

  /** 坏档自愈:本世账本与图鉴收录全是「再加的字段」,旧档没有、坏档要裁 */
  function sanitize() {
    const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0)
    if (!counters.value || typeof counters.value !== 'object') counters.value = {}
    counters.value = Object.fromEntries(Object.entries(counters.value).map(([k, v]) => [k, num(v)]))
    if (!achieved.value || typeof achieved.value !== 'object') achieved.value = {}
    // 成就只认注册表里的 id;没达成的一律清掉(坏档不该白拿「已达成」)
    achieved.value = Object.fromEntries(
      Object.entries(achieved.value).filter(([id, v]) => v === true && !!achievementDef(id))
    )
    // 任务只认注册表里的 id:改档塞进来的假 id 会让「已完成」条数虚高
    if (!questsDone.value || typeof questsDone.value !== 'object') questsDone.value = {}
    questsDone.value = Object.fromEntries(
      Object.entries(questsDone.value).filter(([id, v]) => v === true && !!questDef(id))
    ) as Record<string, true>
    if (!lifeBaseline.value || typeof lifeBaseline.value !== 'object') lifeBaseline.value = {}
    lifeBaseline.value = Object.fromEntries(Object.entries(lifeBaseline.value).map(([k, v]) => [k, num(v)]))
    if (!Number.isFinite(lifeStartedAt.value) || lifeStartedAt.value < 0) lifeStartedAt.value = 0
    if (!Array.isArray(lifeAchievements.value)) lifeAchievements.value = []
    lifeAchievements.value = lifeAchievements.value.filter((id) => !!achievementDef(id))
    if (typeof lifeBestChainId.value !== 'string' || (lifeBestChainId.value && !chainDef(lifeBestChainId.value))) {
      lifeBestChainId.value = ''
    }
    lifeSummaries.value = sanitizeLifeSummaries(lifeSummaries.value)
    if (lastSummary.value !== null) {
      const fixed = sanitizeLifeSummaries([lastSummary.value])
      lastSummary.value = fixed[0] ?? null
    }
    if (!Array.isArray(endingsSeen.value)) endingsSeen.value = []
    // 只认注册表里的结局 id:坏档里塞进来的假结局不配进图鉴
    endingsSeen.value = [...new Set(endingsSeen.value.filter((id) => typeof id === 'string' && !!endingDef(id)))]
    // 接劫姿态:旧档没有此字段、坏档塞了未知值,一律归 ''(硬扛)——自愈,零迁移
    tribDecision.value = sanitizeTribDecision(tribDecision.value)
    // 破境三途:同上,未知值归「稳进」(最保守的一条,不会把人送进赌局)
    btPath.value = sanitizeBtPath(btPath.value)
    // 道基/道关:旧档没有这两个字段 → 空;坏档塞的未知 id 一律丢,道基最多 3 枚
    gateMarks.value = sanitizeGateMarks(gateMarks.value)
    gateCleared.value = sanitizeGateCleared(gateCleared.value)
  }

  return {
    started, saveVersion, createdAt, lastActiveAt, totalPlaySec, counters, achieved, questsDone,
    lifeBaseline, lifeStartedAt, lifeAchievements, lifeBestChainId, lifeSummaries, lastSummary, endingsSeen,
    tribDecision, setTribDecision,
    btPath, setBtPath,
    gateMarks, gateCleared, clearRealmGate, setGateMarks,
    track, setCounter, perLife, startNow, stampActive, noteLifeChain, collectAchievements, achievementModsOf,
    markQuestDone,
    noteEndingSeen, pushSummary, beginLifeAt, resetForRebirth, sanitize, ACHIEVEMENTS
  }
}, { persist: persistConfig('game') })
