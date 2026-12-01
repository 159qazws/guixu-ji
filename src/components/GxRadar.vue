<script setup lang="ts">
/**
 * 四维雷达(图像化组件):道体的攻 / 防 / 血 / 速。
 *
 * 数值跨度量级很大(气血常是攻击的百倍),线性归一化会把图形压成一条线,
 * 所以按 log10(1+v) 归一 —— 形状仍能读出「哪一项是长板」,不是精确比例。
 * 精确读数在下方 chips 里,悬停顶点时也同步高亮。
 *
 * 响应式:整块宽 100% + 自身上限;窄屏只缩字号,不重排。
 */
import { computed, ref } from 'vue'
import { VIZ_TONE, type VizTone } from './vizTone'

export type RadarAxis = { key: string; label: string; value: number }

const props = withDefaults(defineProps<{
  axes: RadarAxis[]
  label?: string
  tone?: VizTone
  /** 桌面端最大宽度(px);窄屏自动缩到容器宽 */
  width?: number
  format?: (v: number) => string
}>(), {
  label: '道体四维',
  tone: 'ink',
  width: 260
})

const CX = 100
const CY = 96
const R = 64
const LABEL_R = 80

const active = ref<number | null>(null)
const color = computed(() => VIZ_TONE[props.tone])

const items = computed(() => props.axes.slice(0, 8).map((a, i, arr) => {
  const angle = -Math.PI / 2 + (Math.PI * 2 * i) / arr.length
  return { ...a, angle, cos: Math.cos(angle), sin: Math.sin(angle) }
}))

/** 对数归一:巨量纲的项不至于把其余项压成原点 */
const maxLog = computed(() => {
  const m = Math.max(1, ...items.value.map((a) => Math.max(0, Number.isFinite(a.value) ? a.value : 0)))
  return Math.log10(1 + m)
})
function radiusOf(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0
  return (Math.log10(1 + value) / maxLog.value) * R
}
function pt(i: number, r: number): [number, number] {
  const a = items.value[i]
  return [CX + a.cos * r, CY + a.sin * r]
}
const shape = computed(() => items.value.map((a, i) => {
  const [x, y] = pt(i, Math.max(2, radiusOf(a.value)))
  return `${x.toFixed(1)},${y.toFixed(1)}`
}).join(' '))

const grid = computed(() => [0.25, 0.5, 0.75, 1].map((k) =>
  items.value.map((a) => {
    const x = CX + a.cos * R * k
    const y = CY + a.sin * R * k
    return `${x.toFixed(1)},${y.toFixed(1)}`
  }).join(' ')
))
const spokes = computed(() => items.value.map((_, i) => {
  const [x, y] = pt(i, R)
  return { x1: CX, y1: CY, x2: x, y2: y }
}))
const labels = computed(() => items.value.map((a, i) => {
  const x = Math.min(178, Math.max(22, CX + a.cos * LABEL_R))
  const y = Math.min(188, Math.max(12, CY + a.sin * LABEL_R))
  return { key: a.key, label: a.label, value: a.value, x, y, i }
}))
const ariaText = computed(() =>
  `${props.label}:` + items.value.map((a) => `${a.label} ${formatValue(a.value)}`).join(',')
)
const shown = computed(() => {
  if (active.value == null) return null
  const a = items.value[active.value]
  return a ? { label: a.label, value: formatValue(a.value) } : null
})
const formatValue = (v: number) => (props.format ? props.format(v) : Math.round(v).toLocaleString('en-US'))
</script>

<template>
  <div class="gx-radar" :style="{ maxWidth: `${width}px` }">
    <svg
      class="gx-radar-svg" viewBox="0 0 200 200" role="img"
      :aria-label="ariaText" preserveAspectRatio="xMidYMid meet"
    >
      <polygon
        v-for="(g, i) in grid" :key="`g${i}`"
        class="gx-radar-grid" :points="g"
      />
      <line
        v-for="(s, i) in spokes" :key="`s${i}`"
        class="gx-radar-spoke"
        :x1="s.x1" :y1="s.y1" :x2="s.x2" :y2="s.y2"
      />
      <polygon class="gx-radar-shape" :points="shape" :style="{ stroke: color }" />
      <template v-for="(p, i) in items" :key="p.key">
        <circle
          class="gx-radar-dot"
          :cx="pt(i, Math.max(2, radiusOf(p.value)))[0]"
          :cy="pt(i, Math.max(2, radiusOf(p.value)))[1]"
          :r="active === i ? 3.4 : 2.2"
          :style="{ fill: color }"
        />
        <!-- 命中区放大,鼠标不必压在 2px 的点上 -->
        <circle
          class="gx-radar-hit"
          :cx="pt(i, Math.max(2, radiusOf(p.value)))[0]"
          :cy="pt(i, Math.max(2, radiusOf(p.value)))[1]"
          r="10"
          @pointerenter="active = i"
          @pointerleave="active = null"
        />
      </template>
      <text
        v-for="l in labels" :key="`l${l.key}`"
        class="gx-radar-label"
        :class="active === l.i && 'is-active'"
        :x="l.x" :y="l.y"
        text-anchor="middle" dominant-baseline="middle"
      >{{ l.label }}</text>
    </svg>

    <div class="gx-radar-readout" aria-hidden="true">
      <span v-if="shown" class="gx-radar-focus">{{ shown.label }} {{ shown.value }}</span>
      <span v-else class="gx-radar-focus gx-radar-focus-mute">悬停顶点看读数</span>
    </div>

    <!-- 精确读数:图形给形,chips 给数 —— 不给只靠眼睛估的负担 -->
    <ul class="gx-radar-chips">
      <li
        v-for="(a, i) in items" :key="a.key"
        class="gx-radar-chip"
        :class="active === i && 'is-active'"
        @pointerenter="active = i"
        @pointerleave="active = null"
      >
        <span class="gx-radar-chip-k">{{ a.label }}</span>
        <span class="gx-radar-chip-v">{{ formatValue(a.value) }}</span>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.gx-radar {
  width: 100%;
  margin-inline: auto;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.gx-radar-svg { display: block; width: 100%; height: auto; }
.gx-radar-grid { fill: none; stroke: var(--gx-hairline); stroke-width: 1; }
.gx-radar-spoke { stroke: var(--gx-hairline); stroke-width: 1; }
.gx-radar-shape {
  fill: color-mix(in srgb, var(--gx-ink) 7%, transparent);
  stroke-width: 1.5;
  transition: opacity 0.2s ease, filter 0.2s ease;
}
.gx-radar:hover .gx-radar-shape { filter: brightness(1.2); }
.gx-radar-dot { transition: r 0.15s ease; }
.gx-radar-hit { fill: transparent; cursor: crosshair; }
.gx-radar-label {
  font-size: 9px;
  fill: var(--gx-mute);
  transition: fill 0.15s ease;
  user-select: none;
}
.gx-radar-label.is-active { fill: var(--gx-ink); font-weight: 600; }
.gx-radar-readout {
  display: flex;
  justify-content: center;
  min-height: 13px;
  font-family: var(--gx-font-mono);
  font-size: 10px;
  color: var(--gx-ink);
}
.gx-radar-focus-mute { color: var(--gx-mute); }
.gx-radar-chips {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 2px 8px;
  margin-top: 2px;
}
.gx-radar-chip {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px;
  padding: 2px 6px;
  border: 1px solid transparent;
  border-radius: var(--gx-radius);
  transition: border-color 0.15s ease, background-color 0.15s ease;
}
.gx-radar-chip.is-active {
  border-color: var(--gx-hairline-strong);
  background: var(--gx-surface-soft);
}
.gx-radar-chip-k { font-size: 9px; color: var(--gx-mute); }
.gx-radar-chip-v {
  font-family: var(--gx-font-mono);
  font-size: 10px;
  font-variant-numeric: tabular-nums;
  color: var(--gx-body);
}
@media (max-width: 360px) {
  .gx-radar-label { font-size: 8px; }
  .gx-radar-chips { grid-template-columns: minmax(0, 1fr); }
}
@media (prefers-reduced-motion: reduce) {
  .gx-radar-shape,
  .gx-radar-dot,
  .gx-radar-label,
  .gx-radar-chip { transition: none; }
}
:global(.fx-reduced) .gx-radar-shape,
:global(.fx-reduced) .gx-radar-dot,
:global(.fx-reduced) .gx-radar-label,
:global(.fx-reduced) .gx-radar-chip { transition: none !important; }
</style>
