import { defineStore } from 'pinia'
import { ref } from 'vue'
import { persistConfig } from '@/utils/storage'
import { dayNumberOf, weekNumberOf } from '@/core/daily'
import { newMail } from '@/core/mail/mailbox'
import { seasonTaskById, SEASON_WEEKLY_TASKS, WEEKLY_CHEST_REWARD, type SeasonTaskDef } from '@/data/seasonTasks'
import { SEASON_EXP_BY_ACTION, currentSeason, type SeasonDef } from '@/data/season'
import { THEME_BOSS_DAILY, themeShopById } from '@/data/seasonBoss'
import { seasonTierOf, tierReward } from '@/core/season'
import { useMail } from '@/stores/mail'
import { useGame } from '@/stores/game'

// 赛季进度分片(长线运营的赛季通行证)。
//
// 定位:赛季进度是**玩家进度**,落存档分片(不建云数据表),服务端经 createEnv 重建。
//   · exp 由既有动作经验累计(SEASON_EXP_BY_ACTION 唯一来源),封顶 maxTier 所需经验;
//   · 领取与购通行证**改本分片** —— 在线时经服务端 act 裁定回吐,离线时走本地兜底;
//   · 奖励**经邮件投递**(复用既有邮件领取出口),不新造第二套发奖路径;
//   · 战令任务(每日/每周)只看既有 counters,达成即经 accrue 折算经验 —— 不另立发经验路径。
// 存档零迁移:新增字段全部可选,sanitize 自愈一次;跨季由 seasonId 对齐自动作废旧季。

export const useSeason = defineStore('season', () => {
  /** 当前进度所属赛季 id(空 = 尚未进入任何赛季) */
  const seasonId = ref('')
  /** 赛季累计经验 */
  const exp = ref(0)
  /** 免费轨已领档位 */
  const claimedFree = ref<number[]>([])
  /** 高级轨已领档位 */
  const claimedPaid = ref<number[]>([])
  /** 是否已购高级通行证(mock 付费,真机接入前恒本地/服务端同判) */
  const passPurchased = ref(false)
  /** 战令任务:每日进度所属北京日界(0 = 尚未建立基线) */
  const taskDay = ref(0)
  /** 战令任务:每周进度所属北京周界(0 = 尚未建立基线) */
  const taskWeek = ref(0)
  /** 每日任务的计数基线(开日那刻的快照;本日进度 = counters − 基线) */
  const taskBaselineDaily = ref<Record<string, number>>({})
  /** 每周任务的计数基线(开周那刻的快照) */
  const taskBaselineWeekly = ref<Record<string, number>>({})
  /** 已领战令任务 id(每日跨日、每周跨周各自作废) */
  const claimedTasks = ref<string[]>([])
  /** 周课宝箱:上次领取的北京周号(0 = 未领;与周界同号即本周已领) */
  const weeklyChestWeek = ref(0)
  /** 主题讨伐:次数所属北京日界(0 = 尚未建立基线) */
  const bossDay = ref(0)
  /** 主题讨伐:今日剩余次数 */
  const bossLeft = ref(0)
  /** 主题讨伐:本赛季击杀数 */
  const bossWins = ref(0)
  /** 主题讨伐:本赛季是否已首通 */
  const bossFirstClear = ref(false)
  /** 主题兑换铺:本赛季各货品已兑换次数 */
  const shopBought = ref<Record<string, number>>({})

  /** 把进度重置到某个赛季(跨季时调用) */
  function resetTo(id: string) {
    seasonId.value = id
    exp.value = 0
    claimedFree.value = []
    claimedPaid.value = []
    passPurchased.value = false
    taskDay.value = 0
    taskWeek.value = 0
    taskBaselineDaily.value = {}
    taskBaselineWeekly.value = {}
    claimedTasks.value = []
    weeklyChestWeek.value = 0
    bossDay.value = 0
    bossLeft.value = 0
    bossWins.value = 0
    bossFirstClear.value = false
    shopBought.value = {}
  }

  /** 对齐当前赛季:store 记的是别的赛季则作废重开;非赛季时段返回 null */
  function align(now: number = Date.now()): SeasonDef | null {
    const def = currentSeason(now)
    if (!def) return null
    if (seasonId.value !== def.id) resetTo(def.id)
    return def
  }

  /** 记一笔动作经验;返回本次入账经验(无赛季 / 该动作不计经验则 0) */
  function accrue(action: string, now: number = Date.now()): number {
    const def = align(now)
    if (!def) return 0
    const gain = SEASON_EXP_BY_ACTION[action] ?? 0
    if (gain <= 0) return 0
    const cap = def.expPerTier * def.maxTier
    exp.value = Math.min(cap, exp.value + gain)
    return gain
  }

  /** 该档现在能否领(免费轨口径;高级轨另看 passPurchased) */
  function canClaim(tier: number, now: number = Date.now()): boolean {
    const def = align(now)
    if (!def) return false
    const reached = seasonTierOf(exp.value, def)
    return Number.isInteger(tier) && tier >= 1 && tier <= reached
  }

  /**
   * 领取一档。落地 = 记已领 + 经邮件投递该档附件(复用邮件领取出口)。
   * 在线权威链由服务端复行同一份判定;此处是离线 / mock 的本地兜底。
   */
  function claim(tier: number, track: 'free' | 'paid', now: number = Date.now()): { ok: boolean; reason: string } {
    const def = align(now)
    if (!def) return { ok: false, reason: '眼下非赛季' }
    const row = tierReward(def, tier)
    if (!row) return { ok: false, reason: '无此档位' }
    if (!canClaim(tier, now)) return { ok: false, reason: '尚未到达该档' }
    if (track === 'paid' && !passPurchased.value) return { ok: false, reason: '需先购通行证' }
    const claimedRef = track === 'paid' ? claimedPaid : claimedFree
    if (claimedRef.value.includes(tier)) return { ok: false, reason: '该档已领取' }
    claimedRef.value = [...claimedRef.value, tier]
    const list = track === 'paid' ? row.paid : row.free
    if (list.length > 0) {
      const built = newMail(
        {
          title: `赛季奖励 · ${def.name} 第 ${tier} 档`,
          body: `道友于「${def.name}」第 ${tier} 档所得,谨奉于此,请点领取入袋。`,
          attachments: list,
        },
        { now, id: `season_${def.id}_${track}_${tier}` },
      )
      if (built.ok) useMail().pushLocalMail(built.mail)
    }
    return { ok: true, reason: '' }
  }

  /** 购高级通行证(mock:真机接入前不校验凭据,接入后交服务端裁定) */
  function buyPass(now: number = Date.now()): { ok: boolean; reason: string } {
    const def = align(now)
    if (!def) return { ok: false, reason: '眼下非赛季' }
    if (passPurchased.value) return { ok: true, reason: '已购通行证' }
    passPurchased.value = true
    return { ok: true, reason: '' }
  }

  /**
   * 对齐战令任务的日 / 周账:跨北京日重开每日、跨北京周重开每周。
   * 重开时把计数基线拨到**当下快照**(本周期进度从 0 起算),并清掉过期周期已领的任务 id。
   * 须在游戏分片(计数)已在场的时机调用,故放在任务面板挂载与领取入口,不在 sanitize 里落基线。
   */
  function ensureTasks(now: number = Date.now()): void {
    if (!align(now)) return
    const day = dayNumberOf(now)
    if (taskDay.value !== day) {
      taskDay.value = day
      taskBaselineDaily.value = { ...useGame().counters }
      claimedTasks.value = claimedTasks.value.filter((id) => seasonTaskById(id)?.cadence !== 'daily')
    }
    const week = weekNumberOf(now)
    if (taskWeek.value !== week) {
      taskWeek.value = week
      taskBaselineWeekly.value = { ...useGame().counters }
      claimedTasks.value = claimedTasks.value.filter((id) => seasonTaskById(id)?.cadence !== 'weekly')
    }
  }

  /**
   * 某任务的当前进度(截到 target 封顶)。
   * 口径与 stores/daily.questProgressOf 同式:基线缺该键即视为 0(那时 counters 本就是 0);
   * 但**未对齐到当前日 / 周**时一律按 0 —— 边界没过就谈进步是虚报。
   */
  function taskProgressOf(def: SeasonTaskDef, now: number = Date.now()): number {
    if (def.cadence === 'daily' && taskDay.value !== dayNumberOf(now)) return 0
    if (def.cadence === 'weekly' && taskWeek.value !== weekNumberOf(now)) return 0
    // 「登录即达」不靠基线:能读到这里,本日就已登录。基线反而可能吞掉本次登录
    // (旧档在开账顺序修正前建的基线就含当日 dailyLogin),故按日对齐直接算达成。
    if (def.counter === 'dailyLogin') return def.target
    const base = def.cadence === 'daily' ? taskBaselineDaily.value : taskBaselineWeekly.value
    const cur = useGame().counters[def.counter] ?? 0
    return Math.max(0, Math.min(def.target, cur - (base[def.counter] ?? 0)))
  }

  /**
   * 领一项战令任务:达成且未领才发。
   * 经验经 accrue(SEASON_EXP_BY_ACTION 唯一出口)入账 —— 不另立第二套发经验路径。
   */
  function claimTask(id: string, now: number = Date.now()): { ok: boolean; reason: string; gain: number } {
    if (!align(now)) return { ok: false, reason: '眼下非赛季', gain: 0 }
    const t = seasonTaskById(id)
    if (!t) return { ok: false, reason: '无此任务', gain: 0 }
    ensureTasks(now)
    if (claimedTasks.value.includes(id)) return { ok: false, reason: '该任务已领', gain: 0 }
    if (taskProgressOf(t, now) < t.target) return { ok: false, reason: '尚未达成', gain: 0 }
    const gain = accrue(t.action, now)
    claimedTasks.value = [...claimedTasks.value, id]
    return { ok: true, reason: '', gain }
  }

  /**
   * 周课宝箱:本周全部周课任务达成后领一次。
   * 只校验进度(不要求逐项先领),奖励经既有邮件出口投递;同一北京周至多一次。
   */
  function claimWeeklyChest(now: number = Date.now()): { ok: boolean; reason: string } {
    const def = align(now)
    if (!def) return { ok: false, reason: '眼下非赛季' }
    ensureTasks(now)
    const week = weekNumberOf(now)
    if (weeklyChestWeek.value === week) return { ok: false, reason: '本周已领' }
    const unfinished = SEASON_WEEKLY_TASKS.filter((t) => taskProgressOf(t, now) < t.target)
    if (unfinished.length > 0) return { ok: false, reason: `周课未竟(还差 ${unfinished.length} 项)` }
    weeklyChestWeek.value = week
    const built = newMail(
      {
        title: `周课宝箱 · ${def.name}`,
        body: '周课俱已了结。这一份薄礼,收着。',
        attachments: WEEKLY_CHEST_REWARD.map((a) => ({ ...a })),
      },
      { now, id: `season_chest_${def.id}_${week}` },
    )
    if (built.ok) useMail().pushLocalMail(built.mail)
    return { ok: true, reason: '' }
  }

  /**
   * 主题讨伐:对齐「今日次数」。
   * 跨北京日时把剩余次数拨满;跨季由 align → resetTo 清零后,这里同样补满。
   * 返回对齐之后的剩余次数(非赛季回 0)。
   */
  function ensureBoss(now: number = Date.now()): number {
    if (!align(now)) return 0
    const day = dayNumberOf(now)
    if (bossDay.value !== day) {
      bossDay.value = day
      bossLeft.value = THEME_BOSS_DAILY
    }
    return bossLeft.value
  }

  /** 扣一次讨伐次数(不足回 false;扣成功才回 true) */
  function consumeBossAttempt(now: number = Date.now()): boolean {
    if (ensureBoss(now) <= 0) return false
    bossLeft.value -= 1
    return true
  }

  /** 记一笔讨伐胜绩;first 为真时同时立起本赛季首通标记 */
  function settleBossWin(first: boolean): void {
    bossWins.value += 1
    if (first) bossFirstClear.value = true
  }

  /** 记一笔兑换(调用方已校验赛季与限购) */
  function recordShopBuy(id: string): void {
    shopBought.value = { ...shopBought.value, [id]: (shopBought.value[id] ?? 0) + 1 }
  }

  /** 坏档自愈:字段归一(跨季不作废 —— 见文件末的说明) */
  function sanitize() {
    if (typeof seasonId.value !== 'string') seasonId.value = ''
    if (!Number.isFinite(exp.value) || exp.value < 0) exp.value = 0
    if (!Array.isArray(claimedFree.value)) claimedFree.value = []
    if (!Array.isArray(claimedPaid.value)) claimedPaid.value = []
    const clean = (arr: number[]) =>
      [...new Set(arr.map(Number).filter((n) => Number.isInteger(n) && n > 0))]
    claimedFree.value = clean(claimedFree.value)
    claimedPaid.value = clean(claimedPaid.value)
    if (typeof passPurchased.value !== 'boolean') passPurchased.value = false
    // 战令任务账:日 / 周边界归一,基线只收非负整数计数,已领 id 去重并丢掉表外 / 非法项
    const asDayInt = (v: unknown) => (Number.isInteger(Number(v)) && Number(v) >= 0 ? Number(v) : 0)
    taskDay.value = asDayInt(taskDay.value)
    taskWeek.value = asDayInt(taskWeek.value)
    const cleanBase = (o: unknown): Record<string, number> => {
      if (!o || typeof o !== 'object' || Array.isArray(o)) return {}
      const out: Record<string, number> = {}
      for (const [k, v] of Object.entries(o as Record<string, unknown>)) {
        const n = Number(v)
        out[k] = Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0
      }
      return out
    }
    taskBaselineDaily.value = cleanBase(taskBaselineDaily.value)
    taskBaselineWeekly.value = cleanBase(taskBaselineWeekly.value)
    if (!Array.isArray(claimedTasks.value)) claimedTasks.value = []
    claimedTasks.value = [
      ...new Set(claimedTasks.value.filter((id) => typeof id === 'string' && !!seasonTaskById(id))),
    ]
    weeklyChestWeek.value = asDayInt(weeklyChestWeek.value)
    // 主题讨伐账:日界 / 次数 / 击杀数归一;首通必须是布尔;兑换账只留表内 id 与正整数
    bossDay.value = asDayInt(bossDay.value)
    bossLeft.value = Math.min(THEME_BOSS_DAILY, asDayInt(bossLeft.value))
    bossWins.value = asDayInt(bossWins.value)
    if (typeof bossFirstClear.value !== 'boolean') bossFirstClear.value = false
    const rawBought = shopBought.value as unknown
    const bought: Record<string, number> = {}
    if (rawBought && typeof rawBought === 'object' && !Array.isArray(rawBought)) {
      for (const [k, v] of Object.entries(rawBought as Record<string, unknown>)) {
        const item = themeShopById(k)
        const n = Number(v)
        if (!item || !Number.isInteger(n) || n <= 0) continue
        bought[k] = Math.min(item.limit, n)
      }
    }
    shopBought.value = bought
    // 跨季不作废:sanitize 只归一字段(读档时也要能读回旧季存档的原始账),
    // 换季由 align() 在各入口显式 resetTo —— 两件事分开,读档才不会把旧档吞掉。
  }

  return {
    seasonId, exp, claimedFree, claimedPaid, passPurchased,
    taskDay, taskWeek, taskBaselineDaily, taskBaselineWeekly, claimedTasks,
    weeklyChestWeek,
    bossDay, bossLeft, bossWins, bossFirstClear, shopBought,
    align, accrue, canClaim, claim, buyPass, resetTo, sanitize,
    ensureTasks, taskProgressOf, claimTask, claimWeeklyChest,
    ensureBoss, consumeBossAttempt, settleBossWin, recordShopBuy,
  }
}, {
  persist: {
    ...persistConfig('season'),
    afterHydrate: () => useSeason().sanitize(),
  },
})
