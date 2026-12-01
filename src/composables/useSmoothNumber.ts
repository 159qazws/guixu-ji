import { onUnmounted, ref, watch, type Ref } from 'vue'

// 非浏览器环境(测试/SSR)没有 rAF:降级为直接吸附,绝不因为动效把逻辑弄崩
const raf: (cb: FrameRequestCallback) => number = typeof requestAnimationFrame === 'function'
  ? requestAnimationFrame
  : ((cb) => { cb(0); return 0 })
const cancelRaf: (h: number) => void = typeof cancelAnimationFrame === 'function' ? cancelAnimationFrame : () => {}

// 全应用共享**一个** rAF:修炼页同时挂着 9 个平滑数(战力/修为/灵气/寿元/灵石…),
// 早先每个实例各自请求 rAF,一帧内 9 个回调分 9 个任务跑,Vue 在回调之间各刷一次,
// 峰值就是每帧 9 次组件重渲染。改成单条帧循环后,同一帧的多次 shown 写入被 Vue
// 合并成一次渲染。逐实例的追赶节奏(rate/吸附/瞬移)与原来完全一致。
const active = new Set<() => void>()
let sharedRafId = 0
function frame() {
  sharedRafId = 0
  // 迭代中只有「收敛实例自我删除」这一种变更;不收敛的保留到下一帧统一再约
  active.forEach((step) => step())
  if (active.size > 0) sharedRafId = raf(frame)
}
function enqueue(step: () => void) {
  active.add(step)
  if (!sharedRafId) sharedRafId = raf(frame)
}
function dequeue(step: () => void) {
  active.delete(step)
  if (active.size === 0 && sharedRafId) {
    cancelRaf(sharedRafId)
    sharedRafId = 0
  }
}

// 数值平滑:把「每秒硬跳」的数变成连续滚动的数。
//
// 三条纪律:
//   ① 只平滑「显示」,不动真值 —— 面板永远显示真实数据,只是让数字滚过去;
//   ② 追上就停 —— 差值小于阈值直接吸附,不无限逼近;
//   ③ 大跳不拖 —— 差距过大(如离线归来一次涨几年的量)直接瞬移,否则要滚半天。

export interface SmoothOptions {
  /** 每秒追赶真值的比例(0~1),越大越快 */
  rate?: number
  /** 小于该差值直接吸附 */
  snapBelow?: number
  /** 超过该倍数直接瞬移(防离线大跳滚太久) */
  jumpAbove?: number
  /** 初始值 */
  immediate?: boolean
}

export function useSmoothNumber(source: Ref<number>, opts: SmoothOptions = {}) {
  const rate = opts.rate ?? 0.18
  const snapBelow = opts.snapBelow ?? 0.01
  const jumpAbove = opts.jumpAbove ?? 1e6

  const shown = ref(opts.immediate === false ? 0 : source.value)
  const changed = ref(false)
  let inQueue = false
  let flashTimer: ReturnType<typeof setTimeout> | null = null

  // 一步追赶:收敛则自行出队,否则留在队列里等下一帧
  const step = () => {
    const target = source.value
    const cur = shown.value
    const diff = target - cur
    if (Math.abs(diff) < snapBelow) {
      shown.value = target
      inQueue = false
      active.delete(step)
      return
    }
    shown.value = cur + diff * rate
  }

  function kick() {
    if (Math.abs(source.value - shown.value) > jumpAbove) {
      shown.value = source.value
      return
    }
    if (!inQueue) {
      inQueue = true
      enqueue(step)
    }
  }

  // flush: 'sync' —— 大跳(离线归来等)必须立刻瞬移,不能等下一帧
  //
  // immediate 跟随 `immediate: false`:那种用法是「从 0 滚到实数」,而挂载时真值
  // 往往已经就位(离线弹窗一挂载 summary 就是终值),只等 source 「变化」的话
  // 动画永远不启动,数字会一直停在 0。首帧就得 kick 一次。
  watch(source, (next, prev) => {
    if (next !== prev) {
      changed.value = true
      kick()
      if (flashTimer) clearTimeout(flashTimer)
      flashTimer = setTimeout(() => { changed.value = false }, 900)
    }
  }, { flush: 'sync', immediate: opts.immediate === false })

  onUnmounted(() => {
    if (inQueue) {
      inQueue = false
      dequeue(step)
    }
    if (flashTimer) clearTimeout(flashTimer)
  })

  return { shown, changed }
}

/** 进度条平滑:0~1 的比例值,带缓动 */
export function useSmoothRatio(source: Ref<number>, rate = 0.22) {
  return useSmoothNumber(source, { rate, snapBelow: 0.0005, jumpAbove: 0.5 })
}
