<script setup lang="ts">
/**
 * 内容纹样:把 data/contentArt 的徽记渲染成一行内联 SVG。
 *
 * 渲染口径与 GlyphIcon **完全一致**(24×24 视框、只描边/只填充、颜色走 currentColor、
 * 纯装饰挂 aria-hidden)—— 两者共用 GlyphDef 形制,只是取用表换成 CONTENT_MOTIFS,
 * 不另造第二套渲染规则。
 *
 * 颜色由父级给:物品按品阶色阶(qualityByRank(...).color),秘境给中性青铜色。
 */
import { computed } from 'vue'
import { CONTENT_MOTIFS, type MotifName } from '@/data/contentArt'

const props = withDefaults(defineProps<{
  name: MotifName
  /** 像素边长(正方形) */
  size?: number
  /** 有语义的场合才传:作为 title + role=img 的名字 */
  label?: string
}>(), { size: 18 })

const def = computed(() => CONTENT_MOTIFS[props.name])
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
