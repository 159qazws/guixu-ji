<script setup lang="ts">
/**
 * 环形进度(图像化小组件)。
 *
 * 用于「差一点就满」的单值读数:本境阶数、章节进度、今日完成度。
 * 与 .bar-gauge 同一套语义色令牌;轨道发丝、弧线一种色,零渐变零投影。
 *
 * 交互:悬停时弧线加亮、整环轻微放大(纯 transform / 颜色,不碰布局);
 * loading 时只把弧线压暗并标 aria-busy,不播循环动画。
 */
import { computed } from 'vue'
import { VIZ_TONE, type VizTone } from './vizTone'

const props = withDefaults(defineProps<{
  value: number
  label: string
  size?: number
  thickness?: number
  tone?: VizTone
  loading?: boolean
  /** 中心读数(缺省按百分比) */
  text?: string
  sub?: string
}>(), {
  size: 64,
  thickness: 3,
  tone: 'ink',
  loading: false
})

const pct = computed(() => (Number.isFinite(props.value) ? Math.min(1, Math.max(0, props.value)) : 0))
const radius = computed(() => Math.max(1, (props.size - props.thickness) / 2))
const circumference = computed(() => 2 * Math.PI * radius.value)
/** 留一点起点缺口,环才读得出方向 */
const offset = computed(() => circumference.value * (1 - pct.value))
const color = computed(() => VIZ_TONE[props.tone])
const center = computed(() => props.text ?? `${Math.round(pct.value * 100)}%`)
</script>

<template>
  <span
    class="gx-ring"
    :class="loading && 'is-loading'"
    :style="{ width: `${size}px`, height: `${size}px` }"
    role="progressbar"
    :aria-label="label"
    :aria-valuenow="Math.round(pct * 100)"
    aria-valuemin="0"
    aria-valuemax="100"
    :aria-busy="loading || undefined"
  >
    <svg class="gx-ring-svg" :viewBox="`0 0 ${size} ${size}`" aria-hidden="true" focusable="false">
      <circle
        class="gx-ring-track"
        :cx="size / 2" :cy="size / 2" :r="radius"
        :stroke-width="thickness"
      />
      <circle
        class="gx-ring-arc"
        :cx="size / 2" :cy="size / 2" :r="radius"
        :stroke-width="thickness"
        :stroke-dasharray="circumference"
        :stroke-dashoffset="offset"
        :style="{ stroke: color }"
      />
    </svg>
    <span class="gx-ring-center">
      <span class="gx-ring-text">{{ center }}</span>
      <span v-if="sub" class="gx-ring-sub">{{ sub }}</span>
    </span>
  </span>
</template>

<style scoped>
.gx-ring {
  position: relative;
  display: inline-grid;
  place-items: center;
  flex: none;
  transition: transform 0.18s ease;
}
.gx-ring:hover { transform: scale(1.035); }
.gx-ring.is-loading { opacity: 0.55; }
.gx-ring-svg { position: absolute; inset: 0; width: 100%; height: 100%; }
.gx-ring-track {
  fill: none;
  stroke: var(--gx-hairline-strong);
}
.gx-ring-arc {
  fill: none;
  stroke-linecap: round;
  transition: stroke-dashoffset 0.45s cubic-bezier(0.22, 1, 0.36, 1), stroke 0.2s linear;
}
.gx-ring:hover .gx-ring-arc { filter: brightness(1.35); }
.gx-ring-center {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  line-height: 1.05;
  text-align: center;
}
.gx-ring-text {
  font-family: var(--gx-font-mono);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  color: var(--gx-ink);
}
.gx-ring-sub {
  margin-top: 1px;
  font-size: 8px;
  color: var(--gx-mute);
}
@media (prefers-reduced-motion: reduce) {
  .gx-ring,
  .gx-ring-arc { transition: none; }
  .gx-ring:hover { transform: none; }
}
:global(.fx-reduced) .gx-ring,
:global(.fx-reduced) .gx-ring-arc { transition: none !important; }
:global(.fx-reduced) .gx-ring:hover { transform: none; }
</style>
