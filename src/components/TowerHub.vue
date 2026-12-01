<script setup lang="ts">
import { defineAsyncComponent } from 'vue'
import TabHub from '@/components/TabHub.vue'
import type { HubTab } from '@/components/tabHub'

/**
 * 塔(战斗一级 tab 的二级页签):把原先并列平铺的「镇虚塔」与「五塔」合成一个面板,
 * 内部再切「镇虚塔 / 五塔」。两座塔共用同一套战斗管线,只是战绩分片不同,
 * 合到一处既省一屏,也让「爬塔」只有一个入口。
 */
const TowerPanel = defineAsyncComponent(() => import('@/components/TowerPanel.vue'))
const TowersPanel = defineAsyncComponent(() => import('@/components/TowersPanel.vue'))

const tabs: HubTab[] = [
  { key: 'zhenxu', label: '镇虚塔', icon: 'formation', comp: TowerPanel },
  { key: 'wuta', label: '五塔', icon: 'star', comp: TowersPanel }
]
</script>

<template>
  <TabHub :tabs="tabs" />
</template>
