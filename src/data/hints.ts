// 情境轻提示:不做强制教程,只在「玩家第一次撞见某件事」时递一句话。
//
// 纪律:
// 1) 本文件保持纯净 —— 不 import 任何 store。触发条件全部由外部把状态快照递进来
//    (HintBar 组装快照,nextHint 纯函数判定),spec 才能把每条边界钉死;
// 2) 每条 id 一旦进 ui.seenHints 就永不再出(一次性);
// 3) 文案短句、不书面、不啰嗦 —— 像洞府里前辈顺口提的一句,不是说明书。

export interface HintDef {
  id: string
  text: string
}

/** 触发判定要用的状态快照(由 HintBar 从各 store 组装,这里只读数值) */
export interface HintSnapshot {
  major: number
  expFull: boolean
  /** 突破失败过一次(本会话内观察到 ui.breakthrough.ok === false 即记) */
  btFailed: boolean
  injured: boolean
  /** 灵根条数(≥3 视为杂灵根) */
  rootsCount: number
  /** 当前灵石持有量 */
  stones: number
  /** 已解锁建筑里最便宜的下一次升级价;null = 没有可升的(未解锁或全满) */
  cheapestBuildingCost: number | null
  marketUnlocked: boolean
  /** 际遇链已开过头一段(任意链进度 ≥1) */
  chainStarted: boolean
  /** 有人随行 */
  following: boolean
}

/**
 * 全部提示,按优先级排列 —— nextHint 顺着数,撞见第一条「没看过且条件已到」的。
 * 优先级即修行的时间线:开局灵根 → 修为满 → 失败安慰 → 受伤 → 筑基 → 攒钱 → 坊市 → 链 → 同游
 * → 元婴/秘境 → 化神/技能位 → 真仙/终局。
 */
export const HINTS: HintDef[] = [
  {
    id: 'mixed_roots',
    text: '这几条根生得杂,修行慢些 —— 可洞府里条条灵脉都投得进。慢,换的是广。'
  },
  {
    id: 'first_exp_full',
    text: '修为满了。去修为页试试突破,溢出的修为会攒着,不白费。'
  },
  {
    id: 'first_bt_fail',
    text: '失手是常事。灵气攒满些,带颗丹再来 —— 关就在原地,不会跑。'
  },
  {
    id: 'first_injured',
    text: '道伤压着修为。修为页上有「以灵气疗伤」,积余的灵气就是干这个用的。'
  },
  {
    id: 'first_zhuji',
    text: '到筑基了。去洞府看看灵脉 —— 投点下去,修行才走得快。'
  },
  {
    id: 'first_afford_building',
    text: '灵石攒出余钱了。回洞府把灵田、丹炉立起来,家底自己会慢慢生钱。'
  },
  {
    id: 'first_market',
    text: '坊市开市了。货随辰走,看中的趁早买,错过这村等一时辰。'
  },
  {
    id: 'first_chain',
    text: '有些际遇是连成串的。走完一条 —— 换一世,它还认得你。'
  },
  {
    id: 'first_companion',
    text: '有人同行了。路上有个照应,只是每时要花些灵石,养着这份同行。'
  },
  {
    id: 'mid_yuanying',
    text: '婴成出窍了。秘境能再往下走,道侣也能带上阵 —— 两位各佩一件法宝,招式就和你的排成一条链。'
  },
  {
    id: 'mid_huashen',
    text: '化神了,第 5 个技能位开了。控制接得上,越级才有底气。'
  },
  {
    id: 'late_celestial',
    text: '到真仙了。终局页开了 —— 先择道途,再破四界,归墟在最后。'
  }
]

/** 杂灵根的判定线:三条及以上(单根天资/双根走精,都算「专」) */
export const MIXED_ROOTS_MIN = 3

function met(id: string, s: HintSnapshot): boolean {
  switch (id) {
    case 'mixed_roots': return s.rootsCount >= MIXED_ROOTS_MIN
    case 'first_exp_full': return s.expFull
    case 'first_bt_fail': return s.btFailed
    case 'first_injured': return s.injured
    case 'first_zhuji': return s.major >= 1
    case 'first_afford_building': return s.cheapestBuildingCost !== null && s.stones >= s.cheapestBuildingCost
    case 'first_market': return s.marketUnlocked
    case 'first_chain': return s.chainStarted
    case 'first_companion': return s.following
    case 'mid_yuanying': return s.major >= 3
    case 'mid_huashen': return s.major >= 4
    case 'late_celestial': return s.major >= 9
    default: return false
  }
}

/**
 * 挑出当前该显示的一条:按 HINTS 顺序,跳过看过的,返回第一条条件已到的。
 * 没有就返回 null —— 不强凑,轻提示本就不该常驻。
 */
export function nextHint(snap: HintSnapshot, seen: Record<string, boolean>): HintDef | null {
  for (const h of HINTS) {
    if (seen[h.id]) continue
    if (met(h.id, snap)) return h
  }
  return null
}

/**
 * 清洗 seenHints:只留「字符串键 + 严格 true」的条目,超长截断(防存档被灌垃圾)。
 * 不按已知 id 过滤 —— 留出前向兼容的余地。
 */
export function sanitizeSeenHints(raw: unknown): Record<string, boolean> {
  const out: Record<string, boolean> = {}
  if (!raw || typeof raw !== 'object') return out
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof k === 'string' && k.length > 0 && k.length <= 64 && v === true) out[k] = true
    if (Object.keys(out).length >= 64) break
  }
  return out
}
