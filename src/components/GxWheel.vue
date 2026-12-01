<script setup lang="ts">
/**
 * 环形分段图(图像化组件):把一组同类摊成一圈 —— 二十八宿、紫微十二宫。
 *
 * 段数与每段占角由数据决定,不写死;当前段亮起、悬停段在环心读名。
 * 只画环形扇区与发丝描边,零渐变零投影;颜色走 vizTone 语义色。
 *
 * 无障碍:整环 role=img,aria-label 念出「当前段 + 段数」;分段本身不进焦点,
 * 读数始终落在环心(不是只有悬停才看得到)。
 */
import { computed, ref } from 'vue'
import { VIZ_TONE, type VizTone } from './vizTone'

export type WheelSegment = {
  key: string
  label: string
  /** 缺省 ink;四象之类可各自染一色 */
  tone?: VizTone
  /** 悬停/当前时环心下方的一行说明 */
  hint?: string
}

const props = withDefaults(defineProps<{
  segments: WheelSegment[]
  label: string
  /** 当前段(如值日宿 / 命宫) */
  activeKey?: string
  /** 桌面端最大边长(px);窄屏自动缩到容器宽 */
  size?: number
  /** 环心主读数(缺省取当前段名) */
  centerText?: string
  /** 环心副读数 */
  centerSub?: string
}>(), { size: 280 })

const C = 100
const R_OUT = 78
const R_IN = 66
const R_LABEL = 92
const hover = ref<string | null>(null)

const count = computed(() => props.segments.length)

/**
 * 扇区路径。角从正上方起顺时针铺:段与段之间留一道固定缺口,
 * 否则相邻两段会连成一条看不出边界的环。
 */
const arcs = computed(() => {
  const n = Math.max(1, count.value)
  const gap = n >= 20 ? 1.2 : n >= 12 ? 2 : 3
  const share = 360 / n
  return props.segments.map((s, i) => {
    const a0 = -90 + share * i + gap / 2
    const a1 = -90 + share * (i + 1) - gap / 2
    const [x0, y0] = pt(R_OUT, a0)
    const [x1, y1] = pt(R_OUT, a1)
    const [x2, y2] = pt(R_IN, a1)
    const [x3, y3] = pt(R_IN, a0)
    // 只有一段时弧会超过半圈,大弧标志必须跟着变,否则画出的是缺口那一小截
    const large = a1 - a0 > 180 ? 1 : 0
    const d = `M ${x0} ${y0} A ${R_OUT} ${R_OUT} 0 ${large} 1 ${x1} ${y1}` +
      ` L ${x2} ${y2} A ${R_IN} ${R_IN} 0 ${large} 0 ${x3} ${y3} Z`
    const mid = share * (i + 0.5) - 90
    const [lx, ly] = pt(R_LABEL, mid)
    return {
      key: s.key,
      label: s.label,
      tone: s.tone ?? 'ink',
      d,
      x: Math.min(184, Math.max(16, lx)),
      y: Math.min(192, Math.max(10, ly + 3))
    }
  })
})

function pt(r: number, deg: number): [number, number] {
  const rad = (deg * Math.PI) / 180
  return [round(C + r * Math.cos(rad)), round(C + r * Math.sin(rad))]
}
function round(v: number): number {
  return Number(v.toFixed(1))
}

/** 当前段:activeKey 指谁是谁;指不到时退回第一段,不编一个不存在的名字 */
const current = computed(() =>
  props.segments.find((s) => s.key === props.activeKey) ?? props.segments[0]
)
const focus = computed(() =>
  props.segments.find((s) => s.key === hover.value) ?? current.value
)
const centerMain = computed(() => props.centerText ?? current.value?.label ?? '')
const centerSub = computed(() => props.centerSub ?? '')
const focusText = computed(() => {
  const f = focus.value
  if (!f) return ''
  return f.hint ? `${f.label} · ${f.hint}` : f.label
})
const ariaText = computed(() => {
  if (!current.value) return `${props.label}:暂无数据`
  const extra = current.value.hint ? `,${current.value.hint}` : ''
  return `${props.label}:当前 ${current.value.label}${extra},共 ${count.value} 段`
})
</script>

<template>
  <div class="gx-wheel" :style="{ maxWidth: `${size}px` }">
    <svg
      class="gx-wheel-svg" viewBox="0 0 200 200" role="img"
      :aria-label="ariaText" preserveAspectRatio="xMidYMid meet"
    >
      <path
        v-for="a in arcs" :key="a.key"
        class="gx-wheel-seg"
        :class="{ 'is-active': a.key === activeKey, 'is-focus': a.key === hover }"
        :d="a.d"
        :style="{ '--seg-tone': VIZ_TONE[a.tone] }"
        @pointerenter="hover = a.key"
        @pointerleave="hover = null"
      />
      <text
        v-for="a in arcs" :key="`t${a.key}`"
        class="gx-wheel-label"
        :class="{ 'is-active': a.key === activeKey, 'is-focus': a.key === hover }"
        :x="a.x" :y="a.y"
        text-anchor="middle"
      >{{ a.label }}</text>

      <text class="gx-wheel-center" x="100" y="98" text-anchor="middle">{{ centerMain }}</text>
      <text v-if="centerSub" class="gx-wheel-center-sub" x="100" y="112" text-anchor="middle">{{ centerSub }}</text>
    </svg>

    <div class="gx-wheel-readout" aria-hidden="true">{{ focusText }}</div>
  </div>
</template>

<style scoped>
.gx-wheel {
  display: flex;
  flex-direction: column;
  gap: 2px;
  width: 100%;
  margin-inline: auto;
}
.gx-wheel-svg { display: block; width: 100%; height: auto; }
.gx-wheel-seg {
  fill: color-mix(in srgb, var(--seg-tone) 8%, transparent);
  stroke: var(--gx-hairline-strong);
  stroke-width: 0.8;
  transition: fill 0.18s ease, stroke 0.18s ease;
}
.gx-wheel-seg.is-active {
  fill: color-mix(in srgb, var(--seg-tone) 26%, transparent);
  stroke: var(--seg-tone);
  stroke-width: 1.4;
}
.gx-wheel-seg.is-focus { filter: brightness(1.25); }
.gx-wheel-label {
  font-size: 8px;
  fill: var(--gx-mute);
  user-select: none;
  transition: fill 0.15s ease;
}
.gx-wheel-label.is-active { fill: var(--gx-ink); font-weight: 600; }
.gx-wheel-label.is-focus { fill: var(--gx-body); }
.gx-wheel-center {
  font-family: var(--gx-font);
  font-size: 13px;
  fill: var(--gx-ink);
  user-select: none;
}
.gx-wheel-center-sub {
  font-size: 9px;
  fill: var(--gx-mute);
  user-select: none;
}
.gx-wheel-readout {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-height: 13px;
  text-align: center;
  font-family: var(--gx-font-mono);
  font-size: 10px;
  color: var(--gx-mute);
}
@media (prefers-reduced-motion: reduce) {
  .gx-wheel-seg,
  .gx-wheel-label { transition: none; }
}
:global(.fx-reduced) .gx-wheel-seg,
:global(.fx-reduced) .gx-wheel-label { transition: none !important; }
</style>
