<script setup lang="ts">
/**
 * 折线走势(图像化组件)。
 *
 * 只画一条线:近段时间的单值读数(修为总量、速率、排名……)。
 * 悬停按指针横向位置取最近的一点 —— 竖线 + 点 + 浮层读数,不给「看不清就猜」。
 *
 * 采样点数上限 48(超出取近端),窄屏不重排、只缩字号;采样不足两点时
 * 显示「采样中」而不是一条假线。
 */
import { computed, ref } from 'vue'
import { VIZ_TONE, type VizTone } from './vizTone'

const props = withDefaults(defineProps<{
  values: number[]
  label: string
  unit?: string
  height?: number
  tone?: VizTone
  loading?: boolean
  format?: (v: number) => string
}>(), {
  height: 56,
  tone: 'ink',
  loading: false
})

const W = 240
const H = computed(() => props.height)
const PAD = 8
const hover = ref<number | null>(null)

const vals = computed(() => props.values.filter((n) => Number.isFinite(n)).slice(-48))
const min = computed(() => (vals.value.length ? Math.min(...vals.value) : 0))
const max = computed(() => (vals.value.length ? Math.max(...vals.value) : 0))
const flat = computed(() => max.value - min.value < 1e-9)
const color = computed(() => VIZ_TONE[props.tone])
const ready = computed(() => !props.loading && vals.value.length >= 2)

function xAt(i: number): number {
  if (vals.value.length <= 1) return W / 2
  return (i / (vals.value.length - 1)) * W
}
function yAt(v: number): number {
  if (flat.value) return H.value / 2
  const k = (v - min.value) / (max.value - min.value)
  return PAD + (1 - k) * (H.value - PAD * 2)
}
const points = computed(() => vals.value.map((v, i) => `${xAt(i).toFixed(1)},${yAt(v).toFixed(1)}`).join(' '))
const last = computed(() => (vals.value.length ? vals.value[vals.value.length - 1] : 0))
const fmtV = (v: number) => (props.format ? props.format(v) : Math.round(v).toLocaleString('en-US'))
const ariaText = computed(() => {
  if (!ready.value) return `${props.label}:采样中`
  return `${props.label}:当前 ${fmtV(last.value)}${props.unit ?? ''},最低 ${fmtV(min.value)},最高 ${fmtV(max.value)}`
})
const focus = computed(() => {
  if (hover.value == null || !vals.value.length) return null
  const i = Math.min(vals.value.length - 1, Math.max(0, hover.value))
  return { i, v: vals.value[i], left: (xAt(i) / W) * 100, top: yAt(vals.value[i]) }
})

/** 指针横坐标 → 最近采样点;svg 铺满容器,按容器宽换算 */
function onMove(e: PointerEvent) {
  if (!ready.value) return
  const box = (e.currentTarget as SVGSVGElement).getBoundingClientRect()
  if (box.width <= 0) return
  const ratio = Math.min(1, Math.max(0, (e.clientX - box.left) / box.width))
  hover.value = Math.round(ratio * (vals.value.length - 1))
}
function onLeave() { hover.value = null }
</script>

<template>
  <div class="gx-spark" :style="{ '--gx-spark-h': `${H}px` }">
    <div class="gx-spark-head">
      <span class="gx-spark-label">{{ label }}</span>
      <span v-if="ready" class="gx-spark-now">
        <b>{{ fmtV(last) }}</b><span v-if="unit" class="gx-spark-unit">{{ unit }}</span>
      </span>
      <span v-else class="gx-spark-wait">{{ loading ? '取数中…' : '采样中…' }}</span>
    </div>

    <div class="gx-spark-body">
      <svg
        class="gx-spark-svg"
        :viewBox="`0 0 ${W} ${H}`"
        preserveAspectRatio="none"
        role="img"
        :aria-label="ariaText"
        @pointermove="onMove"
        @pointerleave="onLeave"
      >
        <!-- 底轨 + 中线:给走势一把可参照的尺,零填充零渐变 -->
        <line class="gx-spark-axis" x1="0" :y1="H - 1" :x2="W" :y2="H - 1" />
        <line class="gx-spark-axis" x1="0" :y1="H / 2" :x2="W" :y2="H / 2" opacity="0.5" />
        <template v-if="ready">
          <polyline
            class="gx-spark-line"
            :points="points"
            :style="{ stroke: color }"
            vector-effect="non-scaling-stroke"
          />
          <circle
            v-if="focus" class="gx-spark-cursor"
            :cx="xAt(focus.i)" :cy="focus.top" r="2.6"
            :style="{ fill: color }"
          />
          <!-- 末端点:让「现在」有个落点,不播呼吸动画 -->
          <circle
            v-else class="gx-spark-end"
            :cx="xAt(vals.length - 1)" :cy="yAt(last)" r="2.2"
            :style="{ fill: color }"
          />
        </template>
      </svg>
      <span
        v-if="focus"
        class="gx-spark-tip"
        :style="{ left: `${focus.left}%`, top: `${Math.max(0, focus.top - 20)}px` }"
      >{{ fmtV(focus.v) }}<span v-if="unit">{{ unit }}</span></span>
      <span v-if="!ready" class="gx-spark-skeleton" aria-hidden="true" />
    </div>

    <div v-if="ready" class="gx-spark-foot">
      <span>低 {{ fmtV(min) }}</span>
      <span v-if="hover != null && focus">第 {{ focus.i + 1 }} 点</span>
      <span v-else>近 {{ vals.length }} 次采样</span>
      <span>高 {{ fmtV(max) }}</span>
    </div>
  </div>
</template>

<style scoped>
.gx-spark { width: 100%; display: flex; flex-direction: column; gap: 2px; }
.gx-spark-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 6px;
}
.gx-spark-label { font-size: 10px; color: var(--gx-mute); }
.gx-spark-now {
  font-family: var(--gx-font-mono);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  color: var(--gx-ink);
}
.gx-spark-unit { margin-left: 2px; font-size: 9px; color: var(--gx-mute); }
.gx-spark-wait { font-size: 10px; color: var(--gx-mute); }
.gx-spark-body {
  position: relative;
  height: var(--gx-spark-h);
  transition: opacity 0.2s ease;
}
.gx-spark-svg {
  display: block;
  width: 100%;
  height: 100%;
  touch-action: pan-y;
  cursor: crosshair;
}
.gx-spark-axis { stroke: var(--gx-hairline); stroke-width: 1; }
.gx-spark-line {
  fill: none;
  stroke-width: 1.5;
  stroke-linejoin: round;
  stroke-linecap: round;
  transition: opacity 0.3s ease;
  animation: gxSparkIn 0.45s ease-out both;
}
.gx-spark-end,
.gx-spark-cursor { transition: r 0.15s ease; }
.gx-spark-tip {
  position: absolute;
  z-index: 1;
  transform: translateX(-50%);
  padding: 1px 4px;
  border: 1px solid var(--gx-hairline-strong);
  border-radius: var(--gx-radius);
  background: var(--gx-canvas);
  font-family: var(--gx-font-mono);
  font-size: 9px;
  font-variant-numeric: tabular-nums;
  color: var(--gx-ink);
  pointer-events: none;
  white-space: nowrap;
}
.gx-spark-skeleton {
  position: absolute;
  inset: 0;
  border-left: 1px dashed var(--gx-hairline-strong);
  border-bottom: 1px dashed var(--gx-hairline-strong);
  opacity: 0.6;
}
.gx-spark-foot {
  display: flex;
  justify-content: space-between;
  gap: 6px;
  font-family: var(--gx-font-mono);
  font-size: 9px;
  font-variant-numeric: tabular-nums;
  color: var(--gx-mute);
}
@keyframes gxSparkIn {
  from { opacity: 0; }
  to { opacity: 1; }
}
@media (prefers-reduced-motion: reduce) {
  .gx-spark-line { animation: none; }
}
:global(.fx-reduced) .gx-spark-line { animation: none !important; }
@media (max-width: 360px) {
  .gx-spark-label,
  .gx-spark-wait { font-size: 9px; }
}
</style>
