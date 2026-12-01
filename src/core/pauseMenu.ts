/**
 * 暂停菜单的开启闸(纯逻辑,无 DOM)。
 *
 * 本作是挂机制:真正「冻结引擎」会断掉离线收益与在线时长结算的一致性,所以暂停菜单
 * 停在**界面层** —— 盖住画面、接管手势与按键,引擎照常走。它要解决的问题是
 * 「别在强制阅读的浮层上面再叠一层」:身死、破境、离线归来、剧情这几类弹窗本来
 * 就是模态的,此时再弹暂停菜单,玩家会看到两个遮罩互相压着。
 *
 * 闸口只回答一件事:现在能不能开;不能开时给一句能读的原因(拿去当按钮的 title)。
 */

export interface PauseBlockers {
  /** 离线归来结算 */
  offline: boolean
  /** 破境 / 渡劫结算 */
  breakthrough: boolean
  /** 剧情播放中(序章、关卡简报、章末收束) */
  story: boolean
  /** 身死弹窗 */
  death: boolean
  /** 转世结算 */
  reincarnation: boolean
  /** 图例弹窗 */
  guide: boolean
}

export type PauseBlockReason =
  | 'offline' | 'breakthrough' | 'story' | 'death' | 'reincarnation' | 'guide' | ''

/** 优先级:越靠前越「不可被打断」 */
const ORDER: { key: keyof PauseBlockers; reason: PauseBlockReason; label: string }[] = [
  { key: 'death', reason: 'death', label: '身死结算未完' },
  { key: 'breakthrough', reason: 'breakthrough', label: '破境结算未完' },
  { key: 'offline', reason: 'offline', label: '离线结算未完' },
  { key: 'reincarnation', reason: 'reincarnation', label: '转世结算未完' },
  { key: 'story', reason: 'story', label: '剧情播放中' },
  { key: 'guide', reason: 'guide', label: '请先关掉图例' }
]

export interface PauseGate {
  ok: boolean
  reason: PauseBlockReason
  /** 可直接挂到按钮 title / aria-describedby 的人话说明 */
  hint: string
}

/** 现在能不能开暂停菜单;不能则给出最靠前那条阻拦原因 */
export function pauseGate(b: PauseBlockers): PauseGate {
  for (const row of ORDER) {
    if (b[row.key]) return { ok: false, reason: row.reason, hint: row.label }
  }
  return { ok: true, reason: '', hint: '' }
}
