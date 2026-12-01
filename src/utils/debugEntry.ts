/**
 * 仅开发用的调试入口(ROADMAP §5.3)。
 *
 * 由来:docs/ROADMAP.md §5.3 记的原话 ——「我这几轮反复遇到『改存档被运行中的应用覆盖』,
 * 导致很难构造特定测试状态。建议加一个仅开发的调试入口:URL 参数(如 `?debug=1&seed=...`)
 * 允许注入存档,或暴露一个 `window.__guixu_debug` 用于设置 store。」
 *
 * 这里就做这件事,但**刻意只做最小那一半**:
 *   · 不注入存档、不改存档格式 —— 注入存档会引入第二套「谁是权威」的判定,
 *     与「存档唯一出口」红线相冲;改为直接调 store 的既有公开方法摆状态,
 *     摆完之后照常走 persistPlugin 落盘,读写路径仍只有一条。
 *   · 不碰结算、不加数值、不新增持久化字段。
 *
 * 两道闸保证它进不了生产:
 *   ① `import.meta.env.DEV` 在生产构建里是 false,isDebugEnabled 恒 false;
 *   ② 还必须显式带 `?debug=1` 才装句柄(默认关闭,免得日常开发误碰)。
 * 两者都不满足时,main.ts 里那次调用会在构建期被折叠成 no-op。
 *
 * 用法(dev 下):
 *   http://localhost:5173/?debug=1
 *   控制台:__guixu_debug.dump()            // 看当前关键读数
 *           __guixu_debug.setRealm(2, 0)    // 摆到金丹·初期
 *           __guixu_debug.gainExp('1e6')    // 塞修为(走既有 gainExp)
 */

import { NS } from './storage'
import { usePlayer } from '@/stores/player'
import { useGame } from '@/stores/game'

/** URL 上的开关键 */
export const DEBUG_FLAG = 'debug'
/** 挂到 globalThis 上的句柄名 */
export const DEBUG_GLOBAL = '__guixu_debug'

/** 生产构建里 import.meta.env.DEV 为 false —— 这条式子会直接被折叠成 false */
const IS_DEV = (import.meta as { env?: { DEV?: boolean } }).env?.DEV === true

export interface DebugParams {
  enabled: boolean
  major?: number
  sub?: number
}

/**
 * 解析 URL query 里的调试参数。
 *
 * 只认白名单里的键 —— 不认识的键一律丢弃,免得哪天有人加个同名参数
 * 就被悄悄当成调试开关。`debug=0` / `debug=abc` 都不算开启:
 * 开关必须显式是 `1`,与「默认关闭」同一条纪律。
 */
export function parseDebugParams(search: string): DebugParams {
  const q = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search)
  const raw = q.get(DEBUG_FLAG)
  const out: DebugParams = { enabled: raw === '1' }
  if (!out.enabled) return out
  const major = Number(q.get('major'))
  const sub = Number(q.get('sub'))
  if (Number.isInteger(major) && major >= 0) out.major = major
  if (Number.isInteger(sub) && sub >= 0) out.sub = sub
  return out
}

function currentSearch(): string {
  const loc = (globalThis as { location?: { search?: string } }).location
  return loc?.search ?? ''
}

/** 是否该装调试句柄:必须同时满足「dev 构建」与「URL 带 ?debug=1」 */
export function isDebugEnabled(): boolean {
  if (!IS_DEV) return false
  return parseDebugParams(currentSearch()).enabled
}

/**
 * 关键读数的只读快照 —— 供控制台一眼对照,不落盘、不改状态。
 * 字段刻意少而稳:只挑浏览器实测时最常要看的那几个。
 */
export function buildDebugSnapshot() {
  const player = usePlayer()
  const game = useGame()
  const keys: string[] = []
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(NS + '.')) keys.push(k)
  } catch { /* 隐私模式:读不到就算了 */ }
  return {
    t: new Date().toISOString(),
    player: {
      name: player.name,
      major: player.major,
      sub: player.sub,
      realmName: player.realmName,
      dead: player.dead
    },
    game: {
      started: game.started
    },
    save: keys.sort()
  }
}

export interface DebugHandle {
  dump: typeof buildDebugSnapshot
  setRealm: (major: number, sub?: number) => void
  gainExp: (exp: string) => void
  help: () => string
}

/**
 * 装上全局调试句柄。
 *
 * 只在 isDebugEnabled() 为真时挂;否则直接返回一个空壳,调用方无需判空。
 * 所有写操作都走 store 的既有公开方法(advanceRealm / gainExp / sanitize),
 * 不在本模块里重算任何数值 —— 与项目「逻辑只放 core,store 是唯一写口」同一取向。
 */
export function installDebugHandle(): DebugHandle {
  if (!isDebugEnabled()) return noopHandle()
  return applyDebugHandle()
}

/** 闸门关着时返回的空壳:调用方无需判空 */
function noopHandle(): DebugHandle {
  return { dump: buildDebugSnapshot, setRealm: () => {}, gainExp: () => {}, help: () => '' }
}

/**
 * 真正装句柄的那一段(**不含 DEV 闸**)。
 *
 * 单独拆出来是为了可测:vitest 跑在 node 环境,import.meta.env.DEV 为 undefined,
 * 直接测 installDebugHandle() 永远拿到空壳 —— 那样 spec 只能验证「闸门关着」,
 * 验证不到「闸门开着时到底做什么」。这里让 spec 直调本函数,把真正的摆状态逻辑测透,
 * 同时 installDebugHandle 在生产/非 debug URL 下依旧一个字节都不会执行到这里。
 */
export function applyDebugHandle(): DebugHandle {
  const g = globalThis as Record<string, unknown>

  const handle: DebugHandle = {
    dump: buildDebugSnapshot,
    setRealm(major: number, sub?: number) {
      const player = usePlayer()
      // 直赋 ref:advanceRealm 会真的走突破结算(扣劫、给奖励),调试时不该有副作用。
      // 边界由 store 自己的 sanitize 兜(与读档同一条钳位逻辑)。
      player.major = Math.max(0, Math.min(11, Math.floor(major)))
      if (typeof sub === 'number') player.sub = Math.max(0, Math.min(9, Math.floor(sub)))
      player.sanitize()
    },
    gainExp(exp: string) {
      usePlayer().gainExp(exp as never)
    },
    help() {
      return [
        '__guixu_debug.dump()            查看当前关键读数(只读)',
        '__guixu_debug.setRealm(major, sub)  直接摆境界(0~11 / 0~9)',
        '__guixu_debug.gainExp("1e6")    塞修为(走既有 gainExp)',
        '去掉 URL 上的 ?debug=1 并刷新即可关闭'
      ].join('\n')
    }
  }

  g[DEBUG_GLOBAL] = handle
  return handle
}
