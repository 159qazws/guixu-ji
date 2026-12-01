<script setup lang="ts">
import { defineAsyncComponent } from 'vue'
import TabHub from '@/components/TabHub.vue'
import type { HubTab } from '@/components/tabHub'

/**
 * 战斗(一级 tab):诸域 / 秘境 / 挂机地 / 世界记忆 / 塔 / BOSS / 命题 / 逆旅 / 终局 九个二级页签。
 *
 * 归属判断:原先「历练」只是主页的一个页签,塔(镇虚塔+五塔)与 BOSS 各自散落;
 * 按 IA 收敛,战斗下收。诸域/秘境/挂机地/世界记忆 原先是同一长页(AdventureView)里
 * 靠「快捷」条跳转的四节,现各自独立成页,由顶部页签直接进入。
 *
 * 命题(人生命题)与逆旅(逆旅契)原先挂在 PathView:经查二者是「这一世」的元进度
 * (立题得见识、签契改规则),既不属于门派、也不属于角色面板(人物),按 IA 说明
 * (theme/trial 归此处),作为战斗侧的第二入口挂载;PathView 不再自建页签栏。
 *
 * 终局(CelestialView)从伙伴页挪来:道途/天界/远征/试炼/纪元本就是战斗侧的天花板,
 * 与逆旅一脉相承,挂在打斗旁边比埋在伙伴里更顺路。
 */
const MainlineView = defineAsyncComponent(() => import('@/views/MainlineView.vue'))
const SecretRealmView = defineAsyncComponent(() => import('@/views/SecretRealmView.vue'))
const IdleMapView = defineAsyncComponent(() => import('@/views/IdleMapView.vue'))
const WorldMemoryView = defineAsyncComponent(() => import('@/views/WorldMemoryView.vue'))
const TowerHub = defineAsyncComponent(() => import('@/components/TowerHub.vue'))
const BattleBossPanel = defineAsyncComponent(() => import('@/views/BattleBossPanel.vue'))
const PathView = defineAsyncComponent(() => import('@/views/PathView.vue'))
const CelestialView = defineAsyncComponent(() => import('@/views/CelestialView.vue'))

const tabs: HubTab[] = [
  { key: 'region', label: '诸域', icon: 'sect', comp: MainlineView },
  { key: 'secret', label: '秘境', icon: 'danger', comp: SecretRealmView },
  { key: 'idle', label: '挂机地', icon: 'clock', comp: IdleMapView },
  { key: 'memory', label: '世界记忆', icon: 'scroll', comp: WorldMemoryView },
  { key: 'tower', label: '塔', icon: 'formation', comp: TowerHub },
  { key: 'boss', label: 'BOSS', icon: 'boss', comp: BattleBossPanel },
  { key: 'theme', label: '命题', icon: 'task', comp: PathView, props: { initialTab: 'theme' } },
  { key: 'trial', label: '逆旅', icon: 'breath', comp: PathView, props: { initialTab: 'trial' } },
  { key: 'celestial', label: '终局', icon: 'star', comp: CelestialView }
]
</script>

<template>
  <TabHub :tabs="tabs" sync />
</template>
