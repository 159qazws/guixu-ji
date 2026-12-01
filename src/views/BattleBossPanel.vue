<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { bossTypeById } from '@/data/bossTypes'
import BossOverview from './boss/BossOverview.vue'
import BossDetailPage from './boss/BossDetailPage.vue'

/**
 * BOSS(战斗一级 tab 的二级页签)。
 *
 * 按 ?boss=<id> 在一览与单类 BOSS 二级页之间切换:
 *   · 无 ?boss 或 id 非法 → 六类一览(BossOverview,每类一条可走的入口);
 *   · ?boss=<id>          → 该类 BOSS 的专页(BossDetailPage,开战/直路)。
 *
 * 用查询参数而非内层页签栏:一是与 TabHub 的 ?tab= 同一套约定,二是浏览器
 * 前进/后退与深链都能用,不需要再动 TabHub。
 */
const route = useRoute()

const selected = computed(() => {
  const id = route.query.boss
  return typeof id === 'string' && bossTypeById(id) ? id : ''
})
</script>

<template>
  <BossDetailPage v-if="selected" :key="selected" :boss-id="selected" />
  <BossOverview v-else />
</template>
