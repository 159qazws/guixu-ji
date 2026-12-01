// 主页「今日可做」清单的**唯一口径**。
//
// 只做一件事:把各处已经存在的待办信号摊平、按紧急度排序、附上直达目标。
// 纪律:
//   · 不新造计数、不新造判定 —— 入参全部来自既有 store / 既有 core 读数;
//   · 不读网络 —— 世界 BOSS 只按「在线可用」给一个入口,不在这里拉快照;
//   · 界面不各写一遍判定,HomeView 只渲染本函数的结论并照 target 跳转。
//
// 排序(数字越小越先做):
//   有折损/有截止的 → 可领未领的 → 每日一课 → 长期可做 → 纯入口。
// 这是「今天先点哪」的顺序,不是收益高低的排序。

/** 条目的语气:领取 / 去做 / 只是入口 */
export type TodayTone = 'claim' | 'do' | 'info'

/** 直达目标:一级路由 + 该页的二级页签(带 ?tab=) */
export interface TodayTarget {
  path: string
  tab?: string
}

export interface TodayItem {
  id: string
  title: string
  detail: string
  tone: TodayTone
  /** 越小越靠前 */
  priority: number
  target: TodayTarget
}

export interface TodayInput {
  /** 今日尚未签到 */
  signinPending?: boolean
  /** 节庆档期内礼包未领 */
  festivalGift?: boolean
  /** 已达成未领的日常任务数 */
  questClaimable?: number
  /** 已达成未领的门派任务数 */
  sectTaskClaimable?: number
  /** 已达成未领的赛季战令任务数 */
  seasonTaskClaimable?: number
  /** 新境未稳(破境率折损中) */
  btUnstable?: boolean
  /** 大关在即、本境界劫影未试炼 */
  btTrialReady?: boolean
  /** 本赛季主题讨伐今日剩余次数 */
  seasonBossLeft?: number
  /** 药田成熟块数 */
  cropsReady?: number
  /** 新科试炼今日未交卷 */
  quizPending?: boolean
  /** 文会三雅(灯谜 / 对句)有未交的卷 */
  paperPending?: boolean
  /** 今日尚未膜拜 */
  memorialPending?: boolean
  /** 今日免费卜卦未用 */
  divineFree?: boolean
  /** 云功能在线:世界 BOSS 只有在线可打 */
  worldBossOnline?: boolean
}

export function buildTodayList(input: TodayInput): TodayItem[] {
  const items: TodayItem[] = []
  const n = (v: number | undefined) => Math.max(0, Math.floor(v ?? 0))

  if (input.signinPending) {
    items.push({
      id: 'signin', title: '每日签到', detail: '今日尚未签到',
      tone: 'claim', priority: 10, target: { path: '/home', tab: 'daily' }
    })
  }
  if (input.festivalGift) {
    items.push({
      id: 'festival', title: '节庆礼', detail: '档期礼包未领',
      tone: 'claim', priority: 15, target: { path: '/home', tab: 'festival' }
    })
  }
  if (n(input.questClaimable) > 0) {
    items.push({
      id: 'quest', title: '日常任务', detail: `${n(input.questClaimable)} 项已达成待领`,
      tone: 'claim', priority: 20, target: { path: '/home', tab: 'daily' }
    })
  }
  if (n(input.sectTaskClaimable) > 0) {
    items.push({
      id: 'sectTask', title: '门派任务', detail: `${n(input.sectTaskClaimable)} 项已达成待领`,
      tone: 'claim', priority: 25, target: { path: '/sect' }
    })
  }
  if (n(input.seasonTaskClaimable) > 0) {
    items.push({
      id: 'seasonTask', title: '赛季战令', detail: `${n(input.seasonTaskClaimable)} 项任务待领`,
      tone: 'claim', priority: 30, target: { path: '/home', tab: 'season' }
    })
  }
  if (input.btUnstable) {
    items.push({
      id: 'btUnstable', title: '境界巩固', detail: '新境未稳 · 破境率折损中',
      tone: 'do', priority: 35, target: { path: '/home', tab: 'cultivate' }
    })
  }
  if (input.btTrialReady) {
    items.push({
      id: 'btTrial', title: '劫前试炼', detail: '大关在即 · 可先斗一场劫影',
      tone: 'do', priority: 40, target: { path: '/home', tab: 'cultivate' }
    })
  }
  if (n(input.seasonBossLeft) > 0) {
    items.push({
      id: 'seasonBoss', title: '赛季讨伐', detail: `今日余 ${n(input.seasonBossLeft)} 次`,
      tone: 'do', priority: 45, target: { path: '/home', tab: 'season' }
    })
  }
  if (n(input.cropsReady) > 0) {
    items.push({
      id: 'crops', title: '药田', detail: `${n(input.cropsReady)} 块灵植成熟`,
      tone: 'claim', priority: 50, target: { path: '/dongfu' }
    })
  }
  if (input.quizPending) {
    items.push({
      id: 'quiz', title: '新科试炼', detail: '今日卷子未交',
      tone: 'do', priority: 55, target: { path: '/home', tab: 'daily' }
    })
  }
  if (input.paperPending) {
    items.push({
      id: 'paper', title: '文会三雅', detail: '灯谜 / 对句未交卷',
      tone: 'do', priority: 60, target: { path: '/home', tab: 'daily' }
    })
  }
  if (input.memorialPending) {
    items.push({
      id: 'memorial', title: '膜拜', detail: '今日尚未膜拜',
      tone: 'do', priority: 65, target: { path: '/home', tab: 'daily' }
    })
  }
  if (input.divineFree) {
    items.push({
      id: 'divine', title: '免费卜卦', detail: '今日一卦未用',
      tone: 'do', priority: 70, target: { path: '/market', tab: 'divine' }
    })
  }
  if (input.worldBossOnline) {
    items.push({
      id: 'worldBoss', title: '世界 BOSS', detail: '全服合力 · 每日 1 次',
      tone: 'info', priority: 80, target: { path: '/adventure', tab: 'boss' }
    })
  }

  return items.sort((a, b) => a.priority - b.priority || (a.id < b.id ? -1 : 1))
}

/**
 * 今日是否已圆满:清单里只剩「纯入口」。
 *
 * 判定只在这里做一次 —— 界面拿到 items 后调本函数,不自己数 tone;
 * 空清单同样算圆满(今天确实没有待办了)。世界 BOSS 这类 info 条目不算未了。
 */
export function todayAllClear(items: readonly TodayItem[]): boolean {
  return items.every((it) => it.tone === 'info')
}
