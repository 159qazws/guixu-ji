// 底部一级页签的红点口径(唯一出口)。
//
// 立规:红点只标「**此刻有可领/可处置的实质事项**」——领了、打完了、收了,点就该灭。
// 不标「有日常内容可做」(否则签到/试炼之类天天在,红点永远亮着,等于没有红点)。
//
// 纯函数,入参全为已摊平的原始值;由 composables/useTabDots 从各 store 装配。
// 这样口径可单测,且界面层不重复写第二份判定。

/** 与 App.vue 底部七页签一一对应 */
export type TabDotKey = 'home' | 'companion' | 'battle' | 'sect' | 'market' | 'dongfu' | 'bag'

export interface TabDotInput {
  /** 当前北京日编号(判签到的日照账;全项目唯一「日」源 = core/daily.dayNumberOf) */
  today: number
  /** 上次签到领取的北京日 */
  lastSigninDay: number
  /** 今日已达成且未领的日常任务数 */
  questClaimable: number
  /** 节庆礼当日未领 */
  festivalGiftCanClaim: boolean
  /** 今日免费卜卦尚未用掉 */
  freeDivineDraw: boolean
  /** 已有药田成熟可收 */
  cropsReady: boolean
  /** 本期门派任务里「已达成但还没领奖」的条数 */
  sectTaskClaimable: number
  /** 灵兽远征已到点、奖励尚未领取 */
  expeditionReady: boolean
}

/**
 * 主页内部两个二级页签各自的红点。
 *
 * 与主页一级红点**同源**:一级那颗就是这两者的或(`computeTabDots` 里现算),
 * 所以口径只此一份 —— 拆开只是为了让「日常」与「节庆」各亮各的落点,
 * 不至于节庆礼没领却在「日常」页签上亮(玩家点进去会发现不是那回事)。
 */
export interface HomeSubDots {
  /** 日常:签到未领 / 日常任务可领 */
  daily: boolean
  /** 节庆:档期礼包未领 */
  festival: boolean
}

export function computeHomeSubDots(i: TabDotInput): HomeSubDots {
  return {
    daily: i.today !== i.lastSigninDay || i.questClaimable > 0,
    festival: i.festivalGiftCanClaim
  }
}

export function computeTabDots(i: TabDotInput): Record<TabDotKey, boolean> {
  const sub = computeHomeSubDots(i)
  return {
    // 主页 → 日常:签到未领 / 日常任务可领 / 节庆礼未领
    home: sub.daily || sub.festival,
    // 伙伴 → 灵兽远征:到点未领 —— 不点进去,归队的那队兽就一直空等
    companion: i.expeditionReady,
    bag: false,
    // 门派:本期任务已达成、奖还没领 —— 不点进去就白做一趟
    sect: i.sectTaskClaimable > 0,
    // 战斗:诸域改为走格子后不再有「后台挂起待应战」的首领,故不点亮
    battle: false,
    // 坊市 → 算卦:今日免费一卦未用
    market: i.freeDivineDraw,
    // 洞府:药田有成可收
    dongfu: i.cropsReady
  }
}
