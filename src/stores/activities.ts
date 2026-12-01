import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { persistConfig } from '@/utils/storage'
import { createRandom } from '@/utils/random'
import { gn, type GNum } from '@/utils/gnum'
import { dayNumberOf, weekdayOfDay } from '@/core/daily'
import { stoneByTier } from '@/core/formulas'
import { generateEquipment } from '@/core/equipGen'
import {
  PIG_DAILY_CAP_N, PIG_STAGES, pigAllowedN, pigOpenReward, pigStageOf
} from '@/core/piggy'
import {
  MYSTERY_REROLL_PER_DAY, mysteryOpenOn, mysteryShelf, type MysteryGood
} from '@/core/mystery'
import {
  activeFestival, activeFestivalByDay, festivalDaysLeftByDay,
  FESTIVAL_GIFT_N, FESTIVAL_GIFT_WUDAO
} from '@/core/festivals'
import { usePlayer } from './player'
import { useResources } from './resources'
import { useInventory } from './inventory'
import { useGame } from './game'
import { useTowers } from './towers'

// §17 活动系统分片(福猪储蓄 / 神秘商店 / 节日档期)。
//
// 日界纪律:唯一口径在 core/daily(UTC 日数,与 quiz/signin/坊市同式)。
// 离线正确性:
//   · 福猪存入按「累计灵石产出计数」的**增量**结算,离线归来的那笔产出也在增量里,
//     故跨离线一并结清;每日上限按 UTC 日归零,不可能靠反复进出刷量。
//   · 神秘商店货架按「日 + 刷新轮次 + 玩家阶」派生,不落盘;离线归来日号一跳即自动换货,
//     已售键按日落盘(旧日自动作废)。
//   · 节日赐福 / 兑换都以 UTC 日号记账,同一日重复调用一分不发;非档期一律拒绝。
// 存档零迁移:新增字段全部可选,afterHydrate 与启动总入口各洗一次。

export const useActivities = defineStore('activities', () => {
  // —— 福猪储蓄 ——
  /** 存入记账所属 UTC 日 */
  const pigDay = ref(0)
  /** 今日已存点数(n) */
  const pigDepositedTodayN = ref(0)
  /** 福猪累计已存点数(n) */
  const pigSavedN = ref(0)
  /** 上次结算时的「累计灵石产出」快照,存入只看它的增量 */
  const pigEarnBaseline = ref(0)
  /** 累计开启次数(计数) */
  const pigOpens = ref(0)

  // —— 神秘商店 ——
  /** 货架所属 UTC 日 */
  const mysteryDay = ref(0)
  /** 今日已手操刷新次数 */
  const mysteryReroll = ref(0)
  /** 今日已售格位键 */
  const mysterySold = ref<string[]>([])

  // —— 节日档期 ——
  /** 档期判定所属 UTC 日(时钟影子,供 computed 在跨日推进后重算) */
  const festDay = ref(0)
  /** 上次领每日赐福的 UTC 日 */
  const festivalGiftDay = ref(0)
  /** 上次档期兑换的 UTC 日 */
  const festivalExchangeDay = ref(0)

  /** 当前境界阶:与坊市/签到同一口径(major+1,封顶 12) */
  const tier = computed(() => Math.min(12, usePlayer().major + 1))

  /** 跨日推进(纯对日照账):各日记账按新的一日重置 */
  function ensure(now: number = Date.now()): number {
    const day = dayNumberOf(now)
    if (pigDay.value !== day) {
      pigDay.value = day
      pigDepositedTodayN.value = 0
    }
    if (mysteryDay.value !== day) {
      mysteryDay.value = day
      mysteryReroll.value = 0
      mysterySold.value = []
    }
    festDay.value = day
    return day
  }

  // ---------- 一、福猪储蓄 ----------

  /** 每日存入上限(石量,随阶) */
  const pigDailyCapStone = computed(() => stoneByTier(tier.value, PIG_DAILY_CAP_N))
  /** 今日剩余可存点数 */
  const pigDailyLeftN = computed(() => Math.max(0, PIG_DAILY_CAP_N - pigDepositedTodayN.value))
  /** 已存满的最高档(0 = 未满) */
  const pigStage = computed(() => pigStageOf(pigSavedN.value))
  /** 三档渲染行(是否存满 / 是否当前待开档) */
  const pigRows = computed(() => {
    const stage = pigStageOf(pigSavedN.value)
    return PIG_STAGES.map((def, i) => ({ def, filled: pigSavedN.value >= def.needN, isNext: i === stage }))
  })
  /** 待开启档可得的石量预览 */
  const pigPreviewStone = computed<GNum>(() => {
    const stage = pigStageOf(pigSavedN.value)
    return stage > 0 ? pigOpenReward(stage, tier.value)!.stone : gn(0)
  })

  /**
   * 结算自上次以来的灵石产出增量:按 PIG_DEPOSIT_RATE 自动存入福猪(受每日上限约束),
   * 同时从行囊扣除等额灵石(存入 = 挪进猪肚子,不是凭空多一份)。
   * 灵石不足时**不推进基线**,留待下次再试;上限到顶则推进基线(超出的产出不再累积)。
   */
  function syncPig(now: number = Date.now()) {
    ensure(now)
    const earned = Math.max(0, Math.floor(useGame().counters['stonesEarned'] ?? 0))
    // 转世 / 换档导致计数回退:基线跟着落,不产生负增量
    if (earned < pigEarnBaseline.value) pigEarnBaseline.value = earned
    const delta = earned - pigEarnBaseline.value
    if (delta <= 0) return
    if (pigDailyLeftN.value <= 0) {
      pigEarnBaseline.value = earned // 今日上限已满,不再累积,防膨胀
      return
    }
    const n = pigAllowedN(delta, tier.value, pigDepositedTodayN.value)
    if (n > 0) {
      const cost = stoneByTier(tier.value, n)
      if (useResources().spendStone(cost)) {
        pigSavedN.value += n
        pigDepositedTodayN.value += n
        pigEarnBaseline.value = earned
      }
      // 灵石不足:不推进基线,下次再试
    }
    // n === 0(产出太小不足一点):留待下次累计,不推进基线
  }

  /** 开启福猪:取出已存满那一档的本金并获赠 */
  function openPig(now: number = Date.now()): { ok: boolean; reason: string; stone?: GNum; stage?: number; bonusN?: number } {
    syncPig(now)
    const stage = pigStageOf(pigSavedN.value)
    if (stage <= 0) return { ok: false, reason: '福猪尚浅,再存些时日' }
    const r = pigOpenReward(stage, tier.value)!
    pigSavedN.value = Math.max(0, pigSavedN.value - r.principalN)
    useResources().addStone(r.stone)
    pigOpens.value += 1
    return { ok: true, reason: '', stone: r.stone, stage, bonusN: r.bonusN }
  }

  // ---------- 二、神秘商店 ----------

  /** 今日是否开张(周末,北京日);日号 0(未推进)视为未开 */
  const mysteryOpen = computed(() =>
    mysteryDay.value > 0 && mysteryOpenOn(weekdayOfDay(mysteryDay.value))
  )
  /** 今日货架(确定性:同日同轮同阶一致);未开张为空 */
  const mysteryRows = computed<MysteryGood[]>(() =>
    mysteryOpen.value ? mysteryShelf(mysteryDay.value, mysteryReroll.value, tier.value) : []
  )
  /** 今日剩余刷新次数 */
  const mysteryRerollLeft = computed(() => Math.max(0, MYSTERY_REROLL_PER_DAY - mysteryReroll.value))

  function isMysterySold(key: string): boolean {
    return mysterySold.value.includes(key)
  }

  /** 手操刷新:换一批新货,已售键一并作废;次数到顶即止 */
  function rerollMystery(now: number = Date.now()): { ok: boolean; reason: string } {
    ensure(now)
    if (!mysteryOpen.value) return { ok: false, reason: '神秘商店只在周末开张' }
    if (mysteryReroll.value >= MYSTERY_REROLL_PER_DAY) return { ok: false, reason: '今日刷新次数已尽' }
    mysteryReroll.value += 1
    mysterySold.value = []
    return { ok: true, reason: '' }
  }

  /** 买入一格:不足一分不动(与坊市同一条 spendStone 纪律);买走即售罄 */
  function buyMystery(key: string, now: number = Date.now()): { ok: boolean; reason: string; gave?: string } {
    ensure(now)
    if (!mysteryOpen.value) return { ok: false, reason: '神秘商店只在周末开张' }
    const good = mysteryRows.value.find((g) => g.key === key)
    if (!good) return { ok: false, reason: '无此货' }
    if (mysterySold.value.includes(key)) return { ok: false, reason: '已售罄' }
    const res = useResources()
    if (!res.spendStone(good.price)) return { ok: false, reason: '灵石不足' }
    const inv = useInventory()
    if (good.kind === 'ticket') useTowers().addTicket(good.ticket ?? 1)
    else if (good.kind === 'page' && good.pageRank) res.addPage(good.pageRank, good.pages ?? 1)
    else if (good.kind === 'wudao') res.addWudao(good.wudao ?? 0)
    else if (good.kind === 'pill' && good.pillId) inv.addPill(good.pillId, good.qty)
    else if (good.kind === 'equip' && good.equip) inv.acquire(good.equip)
    mysterySold.value = [...mysterySold.value, key]
    useGame().track('mysteryBuys')
    return { ok: true, reason: '', gave: `${good.name} ×${good.qty}` }
  }

  // ---------- 三、节日档期 ----------

  /** 当前节日(非档期 null) */
  const festivalDef = computed(() => activeFestivalByDay(festDay.value))
  const festivalActive = computed(() => festivalDef.value !== null)
  /** 当前档期名称(非档期空串) */
  const festivalName = computed(() => festivalDef.value?.name ?? '')
  /** 档期剩余天数(含今日) */
  const festivalDaysLeft = computed(() => festivalDaysLeftByDay(festDay.value))
  /** 档期灵石产出加成(非档期恒为 1) */
  const festivalBonus = computed(() => festivalDef.value?.stoneMult ?? 1)
  /** 每日赐福可领(档期内且今日未领) */
  const festivalGiftCanClaim = computed(() => festivalActive.value && festivalGiftDay.value !== festDay.value)
  const festivalGiftStone = computed(() => stoneByTier(tier.value, FESTIVAL_GIFT_N))
  /** 档期兑换可做(档期内且今日未换) */
  const festivalExchangeCanDo = computed(() => festivalActive.value && festivalExchangeDay.value !== festDay.value)

  function festivalExchangeCost(def = festivalDef.value): GNum {
    return def ? stoneByTier(tier.value, def.exchange.costN) : gn(0)
  }

  /** 每日赐福:档期内每日一次,灵石 + 道韵 */
  function claimFestivalGift(now: number = Date.now()): { ok: boolean; reason: string; stone?: GNum; wudao?: number } {
    ensure(now)
    const def = activeFestival(now)
    if (!def) return { ok: false, reason: '眼下非节庆档期' }
    if (festivalGiftDay.value === festDay.value) return { ok: false, reason: '今日赐福已领' }
    festivalGiftDay.value = festDay.value
    const stone = stoneByTier(tier.value, FESTIVAL_GIFT_N)
    useResources().addStone(stone)
    useResources().addWudao(FESTIVAL_GIFT_WUDAO)
    useGame().track('festivalGifts')
    return { ok: true, reason: '', stone, wudao: FESTIVAL_GIFT_WUDAO }
  }

  /** 档期专属兑换:花灵石换档期法器 + 道韵 + 残页,每日一次 */
  function exchangeFestival(now: number = Date.now()): { ok: boolean; reason: string; name?: string } {
    ensure(now)
    const def = activeFestival(now)
    if (!def) return { ok: false, reason: '眼下非节庆档期' }
    if (festivalExchangeDay.value === festDay.value) return { ok: false, reason: '今日已换过' }
    const res = useResources()
    const cost = stoneByTier(tier.value, def.exchange.costN)
    if (!res.spendStone(cost)) return { ok: false, reason: '灵石不足' }
    festivalExchangeDay.value = festDay.value
    res.addWudao(def.exchange.wudao)
    res.addPage(def.exchange.pageRank, def.exchange.pages)
    const eq = generateEquipment(tier.value, createRandom(festDay.value * 131 + def.exchange.costN), def.exchange.equipRank)
    useInventory().acquire(eq)
    useGame().track('festivalExchanges')
    return { ok: true, reason: '', name: def.exchange.name }
  }

  // ---------- 坏档自愈 ----------

  function sanitize() {
    const int0 = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0)
    pigDay.value = int0(pigDay.value)
    pigDepositedTodayN.value = Math.min(PIG_DAILY_CAP_N, int0(pigDepositedTodayN.value))
    pigSavedN.value = int0(pigSavedN.value)
    pigEarnBaseline.value = int0(pigEarnBaseline.value)
    pigOpens.value = int0(pigOpens.value)
    mysteryDay.value = int0(mysteryDay.value)
    mysteryReroll.value = Math.min(MYSTERY_REROLL_PER_DAY, int0(mysteryReroll.value))
    if (!Array.isArray(mysterySold.value)) mysterySold.value = []
    mysterySold.value = [...new Set(mysterySold.value.filter((k) => typeof k === 'string'))]
    festDay.value = int0(festDay.value)
    festivalGiftDay.value = int0(festivalGiftDay.value)
    festivalExchangeDay.value = int0(festivalExchangeDay.value)
  }

  return {
    // 福猪
    pigDay, pigDepositedTodayN, pigSavedN, pigEarnBaseline, pigOpens,
    pigDailyCapStone, pigDailyLeftN, pigStage, pigRows, pigPreviewStone, syncPig, openPig,
    // 神秘商店
    mysteryDay, mysteryReroll, mysterySold, mysteryOpen, mysteryRows, mysteryRerollLeft,
    isMysterySold, rerollMystery, buyMystery,
    // 节日
    festDay, festivalGiftDay, festivalExchangeDay, festivalDef, festivalActive, festivalName,
    festivalDaysLeft, festivalBonus, festivalGiftCanClaim, festivalGiftStone,
    festivalExchangeCanDo, festivalExchangeCost, claimFestivalGift, exchangeFestival,
    // 公共
    tier, ensure, sanitize
  }
}, {
  persist: {
    ...persistConfig('activities'),
    afterHydrate: () => { useActivities().sanitize() }
  }
})
