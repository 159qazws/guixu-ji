// 自定义道号:飞升之后,由玩家给自己题一个名号。
//
// 与 titles.ts 的「称号」分得很清:
//   · 称号是**挣来的** —— 有解锁条件、可以随时换;
//   · 道号是**自取的** —— 飞升即可题,但**题名一次,终身不改**。
//
// 关于加成:先前刻意不给属性,理由是「能随时改 + 有加成 = 免费增益开关」。
// 现在改成一次性,那个理由就不成立了 —— 你只能选一次,代价是永远放弃其余选择,
// 这就是构筑而非白送。所以题名给一份常驻加成(见 data/daoName.ts 的 daoNameMods),
// 数值刻意压小:它是「立誓」的那一份,不是战力主体。
//
// 纯逻辑(长度/清洗/校验/加成)在 data/daoName.ts;这里只做需要 store 的封装层。

import { usePlayer } from '@/stores/player'
import { useUi } from '@/stores/ui'
import { canSetDaoName, checkDaoName } from '@/data/daoName'

export * from '@/data/daoName'

/** 现在还能不能题名:飞升 + 尚未题过 */
export function canTitleNow(): { ok: boolean; reason: string } {
  const player = usePlayer()
  if (player.daoNameSet) return { ok: false, reason: '道号已定,不可更改' }
  if (!canSetDaoName(player.major)) return { ok: false, reason: '尚未飞升,不足以自题道号' }
  return { ok: true, reason: '' }
}

/**
 * 题名。**一次定生死**:成功之后不可再改、不可抹去。
 *
 * UI 必须在调用前自行确认(这是不可逆操作);这里只做最终把关 ——
 * 即使有人绕过界面直接调,也不会覆盖已定的道号。
 */
export function setDaoName(raw: string): boolean {
  const ui = useUi()
  const player = usePlayer()

  const gate = canTitleNow()
  if (!gate.ok) {
    ui.toast(gate.reason, 'bad')
    return false
  }
  const res = checkDaoName(raw)
  if (!res.ok) {
    ui.toast(res.reason, 'bad')
    return false
  }

  player.daoName = res.value
  player.daoNameSet = true
  ui.toast(`道号已定:${res.value} —— 此名终身不改`, 'good')
  return true
}

/** 已题名后不许抹去 —— 保留这个导出只为把规则说清楚,调用即被拒 */
export function clearDaoName(): { ok: boolean; reason: string } {
  const ui = useUi()
  const player = usePlayer()
  if (!player.daoNameSet) return { ok: true, reason: '' }
  ui.toast('道号一经题定,不可抹去', 'bad')
  return { ok: false, reason: '道号已定' }
}
