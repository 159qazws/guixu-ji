import { onMounted, onUnmounted, ref, type Ref } from 'vue'

/**
 * 共享走针:同一间隔在全应用只保留一条 setInterval,谁需要「按时对一次表」就挂上来。
 *
 * 背景(实测):PathView / DongfuView / TianjiPanel 各开一条 1s 定时器;useTabDots
 * 又被 App 与 HomeView 各调一次,成了两条 15s 定时器。同一时刻最多四条互不对齐的
 * 时钟,各自触发一次 Vue 更新。同频合流后,一次走针只写一次 now,组件渲染也只跑一趟。
 *
 * 三条纪律:
 *   ① 引用计数归零即停表 —— 页面切走不留后台空转;
 *   ② now 是共享只读快照 —— 想改时间的组件自己算,不许回写这个 ref;
 *   ③ 间隔只认毫秒数 —— 同频复用,不同频各起一条(1s 与 15s 本来就不该并成一条)。
 *
 * 拆成「纯表管理 + 一行生命周期」两层,是为了让表本身能在无 DOM 的测试里直接验
 * (见 useNowTick.spec.ts),不必为了测一条定时器去搭渲染环境。
 */

interface Clock {
  tick: Ref<number>
  timer: ReturnType<typeof setInterval> | null
  refs: number
}

const clocks = new Map<number, Clock>()

/** 取(或建)该间隔的表;此时**不**起表 —— 起停由 startClock / stopClock 管 */
export function ensureClock(intervalMs: number): Clock {
  let clock = clocks.get(intervalMs)
  if (!clock) {
    clock = { tick: ref(Date.now()), timer: null, refs: 0 }
    clocks.set(intervalMs, clock)
  }
  return clock
}

/** 挂上一个使用者:首个使用者负责起表 */
export function startClock(clock: Clock, intervalMs: number): void {
  clock.refs += 1
  clock.tick.value = Date.now()
  if (!clock.timer) clock.timer = setInterval(() => { clock.tick.value = Date.now() }, intervalMs)
}

/** 摘掉一个使用者:最后一个走的人停表 */
export function stopClock(clock: Clock): void {
  clock.refs -= 1
  if (clock.refs > 0 || !clock.timer) return
  clearInterval(clock.timer)
  clock.timer = null
}

export function useNowTick(intervalMs = 1000): Ref<number> {
  const clock = ensureClock(intervalMs)
  onMounted(() => startClock(clock, intervalMs))
  onUnmounted(() => stopClock(clock))
  return clock.tick
}
