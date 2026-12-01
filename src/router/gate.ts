// 路由准入判定 —— 抽成纯函数,单独可测。
//
// 为什么要单独一层:守卫里若直接堆 if,「已登录停在登录页 / 未建号」两条
// 规则的相互作用(尤其谁先谁后)很容易被一次顺手编辑改坏,而它坏了要么把人锁在门外、
// 要么让登录闸门形同虚设。纯函数 + 单测能把这两条钉死。
//
// 登录不再是游玩前提:玩家可以直接「单机游玩」进入,云存档 / 排行榜等在线能力
// 由 cloud.requireOnline(开云 + 已登录)自行闸门,只在用到时才要求联网。
// 返回值 = 需要改写的目标路由名;null = 放行(不改写)。

export interface GateState {
  /** 是否已有会话(core/cloud/session 持久化而来的登录态) */
  loggedIn: boolean
  /** 是否已建号(game.started) */
  started: boolean
}

export function gateRedirect(toName: string, s: GateState): string | null {
  // 登录页是独立终态:未登录可停在这(玩家可选择单机或登录);已登录则按进度送走。
  if (toName === 'login') return s.loggedIn ? (s.started ? 'home' : 'welcome') : null
  // 未建号:只能停在欢迎 / 建号页(单机与在线通用的进度闸门)
  if (!s.started && toName !== 'welcome' && toName !== 'create') return 'welcome'
  return null
}
