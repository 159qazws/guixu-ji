import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { CombatResult } from '@/types'
import { persistConfig } from '@/utils/storage'
import { dayNumberOf } from '@/core/daily'
import {
  BOSS_TYPES, TIANJI_DAILY_EXCHANGE_LIMIT, TIANJI_EXCHANGE_FAME_COST, TIANJI_EXCHANGE_STONE_N,
  TIANJI_FAME, TIANJI_MIN_MAJOR, WILD_BOSS_DAILY_LIMIT, WILD_BOSS_XIAYI, bossTypeById
} from '@/data/bossTypes'
import {
  forbiddenBossPower, sectForbiddenLocked, tianjiRules, wildBossRefreshesOn
} from '@/core/bossTypes'
import { stoneByTier } from '@/core/formulas'
import { skillBookById } from '@/data/skillBooks'
import {
  ARENA_DAILY_CHALLENGES, ARENA_MAX_RANK, ARENA_MIN_MAJOR, ARENA_STARS_PER_RANK,
  arenaRankByIndex
} from '@/data/tianjiArena'
import {
  arenaFameOf, arenaPromoteReward, arenaStoneOf, runArenaMatch
} from '@/core/tianjiArena'
import { createRandom, type RandomService } from '@/utils/random'
import { usePlayer } from './player'
import { useResources } from './resources'
import { useInventory } from './inventory'
import { useCultivation } from './cultivation'
import { useGame } from './game'
import { useSect } from './sect'

// BOSS 分片(§12):只记「时间/次数账」,具体战斗复用 core/battle/fourFormula 与 gauntlet,
// 本店不另造战斗。时间口径一律走 core/bossTypes 纯函数(世界 BOSS 12:00/21:00 双时段、
// 野外周一/周五、天机每关不回血蓝、禁法随击杀递增、门派禁地叛门 3 天锁)。
//
// 坏档自愈:读档即洗(sanitize),与 towers/market 分片同一挂钩点。

/** 天机之争一场的结果(界面播战报用) */
export interface ArenaFightResult {
  ok: boolean
  reason: string
  win?: boolean
  foeName?: string
  result?: CombatResult
  rankIndex?: number
  stars?: number
  promoted?: boolean
  atCeiling?: boolean
  fame?: number
  stoneText?: string
}

export const useBosses = defineStore('bosses', () => {
  /** 野外 BOSS:次数所属日界 */
  const wildBossDay = ref(0)
  /** 野外 BOSS:今日已挑战次数(周一/周五刷新日 40 次上限) */
  const wildBossToday = ref(0)

  /** 天机:次数所属日界 */
  const tianjiDay = ref(0)
  /** 天机:今日已过关数 */
  const tianjiToday = ref(0)
  /** 天机:今日已兑换次数 */
  const tianjiExchanges = ref(0)

  // ---------- 天机之争(擂台段位赛:参考 TianJiZhiZhengData / tianJiCombatInfo) ----------
  // 与「天机榜」那场不限次的关卡互不影响:这是**段位**,升/降只认净胜星。
  /** 当前段位下标(0 = 初照) */
  const arenaRank = ref(0)
  /** 本段净胜星(满 ARENA_STARS_PER_RANK 升段清零) */
  const arenaStars = ref(0)
  /** 历史最高段位(转世不折,作生涯纪念) */
  const arenaBest = ref(0)
  /** 当前连胜(负则清零) */
  const arenaStreak = ref(0)
  /** 挑战次数所属日界与今日已用 */
  const arenaDay = ref(0)
  const arenaToday = ref(0)
  /** 最近数场的镜影名(界面踱一圈用,cap 5) */
  const arenaLog = ref<string[]>([])

  /** 禁法 BOSS:累计击杀(难度随之递增) */
  const forbiddenKills = ref(0)

  /** 门派禁地:次数所属日界与今日已清次数 */
  const sectForbiddenDay = ref(0)
  const sectForbiddenToday = ref(0)

  // ---------- 跨日推进 ----------

  /** 对照 UTC 日界:野外/天机/禁地的日次数归零 */
  function ensure(now: number = Date.now()) {
    const day = dayNumberOf(now)
    if (wildBossDay.value !== day) {
      wildBossDay.value = day
      wildBossToday.value = 0
    }
    if (tianjiDay.value !== day) {
      tianjiDay.value = day
      tianjiToday.value = 0
      tianjiExchanges.value = 0
    }
    if (arenaDay.value !== day) {
      arenaDay.value = day
      arenaToday.value = 0
    }
    if (sectForbiddenDay.value !== day) {
      sectForbiddenDay.value = day
      sectForbiddenToday.value = 0
    }
  }

  // ---------- 野外 BOSS(周一/周五,40 次) ----------

  /** 今日是否刷新且未打满 */
  function wildBossReady(now: number = Date.now()): boolean {
    ensure(now)
    return wildBossRefreshesOn(now) && wildBossToday.value < WILD_BOSS_DAILY_LIMIT
  }

  /** 结算一场野外 BOSS:发侠义 + 混元天晶(§12 掉落),记一次 */
  function settleWildBoss(now: number = Date.now()): { ok: boolean; reason: string } {
    ensure(now)
    if (!wildBossRefreshesOn(now)) return { ok: false, reason: '野外首领仅在周一/周五刷新' }
    if (wildBossToday.value >= WILD_BOSS_DAILY_LIMIT) return { ok: false, reason: '今日 40 次已尽' }
    wildBossToday.value += 1
    useResources().addCurrency('xiayi', WILD_BOSS_XIAYI)
    useInventory().addMaterial('m_hunyuan_crystal', 1)
    useGame().track('wildBossKills')
    return { ok: true, reason: '' }
  }

  // ---------- 天机榜(金丹期起,每关不回血蓝) ----------

  /** 是否已解锁天机(金丹期) */
  function tianjiUnlocked(): boolean {
    return usePlayer().major >= TIANJI_MIN_MAJOR
  }

  /** 天机规则(每关不回血、不回蓝) */
  function rules() {
    return tianjiRules()
  }

  /** 结算一关天机:发名声,记一关 */
  function settleTianji(now: number = Date.now()): { ok: boolean; reason: string } {
    ensure(now)
    if (!tianjiUnlocked()) return { ok: false, reason: '金丹期方可问天机' }
    tianjiToday.value += 1
    useResources().addCurrency('mingsheng', TIANJI_FAME)
    useGame().track('tianjiClears')
    return { ok: true, reason: '' }
  }

  /**
   * 天机值兑换(§12「天机榜掉落:天机值 → 技能书」/ §12.2「天机值必须优先兑换技能书」)。
   *
   * 花名声换一本**指定**的技能书(每日 TIANJI_DAILY_EXCHANGE_LIMIT 次),书进书架,
   * 由玩家在人物页自行参悟 —— 「换」在 BOSS 店,「悟」与「上场」在 stores/cultivation,
   * 两边各管一手,不互相记账。
   *
   * 不传书名(书已换尽时的兜底)则退回 §12.2 的旧口径给一袋灵石 —— 每日名额不作废。
   */
  function exchangeTianji(
    now: number = Date.now(), bookId?: string
  ): { ok: boolean; reason: string; book?: string; stone?: number } {
    ensure(now)
    if (!tianjiUnlocked()) return { ok: false, reason: '金丹期方可问天机' }
    if (tianjiExchanges.value >= TIANJI_DAILY_EXCHANGE_LIMIT) return { ok: false, reason: '今日兑换已尽' }
    const cult = useCultivation()
    if (bookId) {
      const def = skillBookById(bookId)
      if (!def) return { ok: false, reason: '天机榜上没有这部书' }
      if (cult.learnedSkills.includes(def.skillId)) return { ok: false, reason: '这门已悟,不必再换' }
    }
    const res = useResources()
    if (!res.spendCurrency('mingsheng', TIANJI_EXCHANGE_FAME_COST)) return { ok: false, reason: '名声不足' }
    tianjiExchanges.value += 1
    if (bookId) {
      cult.grantSkillBook(bookId)
      return { ok: true, reason: '', book: bookId }
    }
    const tier = Math.min(12, usePlayer().major + 1)
    const s = stoneByTier(tier, TIANJI_EXCHANGE_STONE_N)
    res.addStone(s)
    return { ok: true, reason: '', stone: Math.round(s.m * 10 ** s.e) }
  }

  // ---------- 天机之争:擂台段位赛 ----------

  /** 是否已解锁擂台(与天机榜同门槛:金丹起) */
  function arenaUnlocked(): boolean {
    return usePlayer().major >= ARENA_MIN_MAJOR
  }

  /** 此刻能不能上台,以及为什么不能(界面按钮禁用态读它) */
  function arenaGate(now: number = Date.now()): { ok: boolean; reason: string } {
    ensure(now)
    if (!arenaUnlocked()) return { ok: false, reason: `需大境界 ${ARENA_MIN_MAJOR}+(金丹)方可上天机擂台` }
    if (arenaToday.value >= ARENA_DAILY_CHALLENGES) {
      return { ok: false, reason: `今日 ${ARENA_DAILY_CHALLENGES} 次已尽,待 0 点重置` }
    }
    return { ok: true, reason: '' }
  }

  /** 今日剩余次数 */
  function arenaLeft(now: number = Date.now()): number {
    ensure(now)
    return Math.max(0, ARENA_DAILY_CHALLENGES - arenaToday.value)
  }

  /** 当前段位定义(界面读它,不另存一份) */
  function arenaRankDef() {
    return arenaRankByIndex(arenaRank.value)
  }

  /**
   * 上台一战。造敌/解算走 core/tianjiArena(唯一造敌出口),奖赏只落既有两尺:
   * 名声(计入天机值)+ 灵石(stoneByTier)。胜负由引擎裁定,段位随净胜星走。
   */
  function fightArena(rng: RandomService = createRandom(), now: number = Date.now()): ArenaFightResult {
    const gate = arenaGate(now)
    if (!gate.ok) return { ok: false, reason: gate.reason }
    const player = usePlayer()
    const out = runArenaMatch(arenaRank.value, arenaStars.value, player.major, player.finalStats.mods, rng)
    arenaToday.value += 1
    arenaRank.value = out.rankIndex
    arenaStars.value = out.stars
    arenaBest.value = Math.max(arenaBest.value, out.rankIndex)
    arenaStreak.value = out.win ? arenaStreak.value + 1 : 0
    const tag = `${arenaRankByIndex(out.rankIndex).name}${out.promoted ? ' · 升段' : ''}`
    arenaLog.value = [`${out.win ? '胜' : '负'} ${out.foeName} → ${tag}`, ...arenaLog.value].slice(0, 5)

    let fame = 0
    let stoneText = ''
    if (out.win) {
      const res = useResources()
      fame = arenaFameOf(out.rankIndex, true)
      const st = arenaStoneOf(out.rankIndex, player.major, true)
      res.addStone(st)
      stoneText = `${Math.round(st.m * 10 ** st.e)}`
      if (out.promoted) {
        const bonus = arenaPromoteReward(player.major)
        fame += bonus.fame
        res.addStone(bonus.stone)
      }
      res.addCurrency('mingsheng', fame)
    }
    return {
      ok: true, reason: '', win: out.win, foeName: out.foeName, result: out.result,
      rankIndex: out.rankIndex, stars: out.stars, promoted: out.promoted, atCeiling: out.atCeiling,
      fame, stoneText
    }
  }

  // ---------- 禁法 BOSS(难度随击杀递增) ----------

  /** 当前禁法强度倍率 = 1 + kills × 0.1 */
  function forbiddenPower(): number {
    return forbiddenBossPower(forbiddenKills.value)
  }

  /** 记一次禁法击杀(强度随之抬升) */
  function defeatForbidden() {
    forbiddenKills.value += 1
    useGame().track('forbiddenBossKills')
  }

  // ---------- 门派禁地 BOSS(叛门 3 天不可打) ----------

  /**
   * 门派禁地是否可打:复用 sect 店的叛门冷却(leaveCooldownUntil)。
   * core/bossTypes.sectForbiddenLocked 以「日」为口径,这里以 sect 的真值优先。
   */
  function sectForbiddenReady(now: number = Date.now()): boolean {
    ensure(now)
    return !useSect().onDungeonCooldown(now)
  }

  /** 结算一次门派禁地(仅记录;掉落由 sect 层发) */
  function settleSectForbidden(now: number = Date.now()): { ok: boolean; reason: string } {
    ensure(now)
    if (!sectForbiddenReady(now)) return { ok: false, reason: '叛门未满 3 天,禁地闭门' }
    sectForbiddenToday.value += 1
    useGame().track('sectForbiddenClears')
    return { ok: true, reason: '' }
  }

  /** 纯函数旁路:按叛门日号判断是否封锁(供 spec/离线校对) */
  function lockedByDefectDay(defectedAtDay: number, now: number = Date.now()): boolean {
    return sectForbiddenLocked(defectedAtDay, now)
  }

  /** 坏档自愈:各字段夹回非负整数,日次不超上限 */
  function sanitize() {
    const int0 = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0)
    wildBossDay.value = int0(wildBossDay.value)
    wildBossToday.value = Math.min(WILD_BOSS_DAILY_LIMIT, int0(wildBossToday.value))
    tianjiDay.value = int0(tianjiDay.value)
    tianjiToday.value = int0(tianjiToday.value)
    tianjiExchanges.value = Math.min(TIANJI_DAILY_EXCHANGE_LIMIT, int0(tianjiExchanges.value))
    arenaRank.value = Math.min(ARENA_MAX_RANK, int0(arenaRank.value))
    arenaStars.value = Math.min(ARENA_STARS_PER_RANK, int0(arenaStars.value))
    arenaBest.value = Math.min(ARENA_MAX_RANK, Math.max(arenaRank.value, int0(arenaBest.value)))
    arenaStreak.value = int0(arenaStreak.value)
    arenaDay.value = int0(arenaDay.value)
    arenaToday.value = Math.min(ARENA_DAILY_CHALLENGES, int0(arenaToday.value))
    if (!Array.isArray(arenaLog.value)) arenaLog.value = []
    arenaLog.value = arenaLog.value.filter((s) => typeof s === 'string').slice(0, 5)
    forbiddenKills.value = int0(forbiddenKills.value)
    sectForbiddenDay.value = int0(sectForbiddenDay.value)
    sectForbiddenToday.value = int0(sectForbiddenToday.value)
  }

  /**
   * 转世清世:段位与连胜是本世修出来的成绩,随皮囊散去;
   * 「历史最高段位」是生涯纪录,照破境生涯纪录同一口径**跨世保留**。
   */
  function resetForRebirth() {
    arenaRank.value = 0
    arenaStars.value = 0
    arenaStreak.value = 0
    arenaToday.value = 0
    arenaLog.value = []
  }

  return {
    wildBossDay, wildBossToday,
    tianjiDay, tianjiToday, tianjiExchanges, forbiddenKills, sectForbiddenDay, sectForbiddenToday,
    arenaRank, arenaStars, arenaBest, arenaStreak, arenaDay, arenaToday, arenaLog,
    ensure,
    wildBossReady, settleWildBoss,
    tianjiUnlocked, rules, settleTianji, exchangeTianji,
    arenaUnlocked, arenaGate, arenaLeft, arenaRankDef, fightArena,
    forbiddenPower, defeatForbidden,
    sectForbiddenReady, settleSectForbidden, lockedByDefectDay,
    sanitize, resetForRebirth
  }
}, {
  persist: {
    ...persistConfig('bosses'),
    afterHydrate: () => { useBosses().sanitize() }
  }
})

// 数据表旁路导出:界面/攻略可直接读六类 BOSS 的入口与限次说明
export { BOSS_TYPES, bossTypeById }
