<script setup lang="ts">
/**
 * 水墨图标:把 data/glyphs 的路径渲染成一行内联 SVG。
 *
 * 用法分两种,对应两条无障碍口径:
 *   · 纯装饰(旁边已有文字):不传 label → svg 挂 aria-hidden,读屏器整段跳过;
 *   · 单独表意(icon-only 按钮/角标):传 label → svg 挂 role=img + title,
 *     读屏器念得出「已上锁」而不是一个空盒子。
 *
 * 颜色一律 currentColor:父级给什么色就什么色 —— 顶栏的金/蓝/青/朱各色
 * 因此不用在这里再写一套(见 style.css 的 .tb-coin-* 规则)。
 */
import { computed } from 'vue'
import { GLYPHS, type GlyphName } from '@/data/glyphs'

const props = withDefaults(defineProps<{
  name: GlyphName
  /** 像素边长(正方形) */
  size?: number
  /** 有语义的图标才传:作为 title + role=img 的名字 */
  label?: string
}>(), { size: 18 })

const def = computed(() => GLYPHS[props.name])
const box = computed(() => ({ width: `${props.size}px`, height: `${props.size}px` }))
const filled = computed(() => new Set(def.value.filled ?? []))
</script>

<template>
  <svg
    class="glyph-icon inline-block shrink-0 align-middle"
    :style="box"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    :stroke-width="def.width ?? 1.7"
    stroke-linecap="round"
    stroke-linejoin="round"
    :role="label ? 'img' : undefined"
    :aria-hidden="label ? undefined : 'true'"
  >
    <title v-if="label">{{ label }}</title>
    <path
      v-for="(d, i) in def.paths" :key="i" :d="d"
      :fill="filled.has(i) ? 'currentColor' : 'none'"
      :stroke="filled.has(i) ? 'none' : 'currentColor'"
    />
    <circle
      v-for="(c, i) in def.dots ?? []" :key="'d' + i"
      :cx="c.cx" :cy="c.cy" :r="c.r" fill="currentColor" stroke="none"
    />
  </svg>
</template>
