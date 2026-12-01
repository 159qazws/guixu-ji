<script setup lang="ts">
/**
 * 境界图标:按 realmId 取一张水墨境界图(纯展示,无状态)。
 *
 * 图只从 CSS 类引入(见 style.css 的 .realm-icon.<id>)—— 单文件构建
 * (scripts/single-file.mjs)只内联 CSS 里的 url();若改用 JS import 再绑
 * <img :src>,产物会漏成外部文件、破坏单文件交付。
 *
 * realmId 非法/未知时不渲染图片,改给中性占位 —— 不报错、不空白破版。
 */
import { computed } from 'vue'
import { REALMS_SPEC } from '@/data/tables/realmsSpec'

const props = withDefaults(defineProps<{ realmId: string; size?: number }>(), { size: 40 })

/** 已知境界 id(与 style.css 里的 12 个 .realm-icon.<id> 一一对应) */
const known = computed(() => REALMS_SPEC.some((r) => r.id === props.realmId))
const box = computed(() => ({ width: `${props.size}px`, height: `${props.size}px` }))
</script>

<template>
  <span
    class="realm-icon"
    :class="known ? realmId : 'realm-icon--unknown'"
    :style="box"
    aria-hidden="true"
  />
</template>
