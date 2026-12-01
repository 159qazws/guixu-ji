<script setup lang="ts">
import { defineAsyncComponent } from 'vue'
import TabHub from '@/components/TabHub.vue'
import type { HubTab } from '@/components/tabHub'

/**
 * 伙伴(§1.2):编队 / 道侣 / 友人 / 师承 / 灵兽 / 器魂 / 星命。
 *
 * PathView 的 companion/friend/mentor/pet 四个页签在此收口。
 * **道侣与友人分作两屏**:道侣是「女神与战神」名册(激活、上阵、佩戴法宝),
 * 友人是路上遇见的人(情谊、随行、结为道侣)——两套系统,混在一屏里读不出各是什么。
 * **编队单独一屏**:上阵的战神道侣 + 随行的灵兽,是战场上「我方编队」的全貌 ——
 * 分头在两处排,容易忘了自己一共能带几个(见 components/SquadPanel.vue)。
 * 器魂/星命是既有独立视图,原样并入。
 * 星命(AstrologyView)已按 IA 去掉「问卦」——问卦并入坊市的算卦面板,此处不再重复。
 * 终局(CelestialView)改挂战斗页 —— 它讲的是远征/天界/试炼,与战斗侧同源。
 */
const PathView = defineAsyncComponent(() => import('@/views/PathView.vue'))
const SquadPanel = defineAsyncComponent(() => import('@/components/SquadPanel.vue'))
const SoulsView = defineAsyncComponent(() => import('@/views/SoulsView.vue'))
const AstrologyView = defineAsyncComponent(() => import('@/views/AstrologyView.vue'))

const tabs: HubTab[] = [
  { key: 'squad', label: '编队', icon: 'formation', comp: SquadPanel },
  { key: 'companion', label: '道侣', icon: 'companion', comp: PathView, props: { initialTab: 'companion' } },
  { key: 'friend', label: '友人', icon: 'person', comp: PathView, props: { initialTab: 'friend' } },
  { key: 'mentor', label: '师承', icon: 'scroll', comp: PathView, props: { initialTab: 'mentor' } },
  { key: 'pet', label: '灵兽', icon: 'sprout', comp: PathView, props: { initialTab: 'pet' } },
  { key: 'souls', label: '器魂', icon: 'gem', comp: SoulsView },
  { key: 'astro', label: '星命', icon: 'star', comp: AstrologyView }
]
</script>

<template>
  <TabHub :tabs="tabs" sync />
</template>
