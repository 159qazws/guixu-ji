<script setup lang="ts">
/**
 * 人生页外壳(2026-10-26 拆分后)。
 *
 * 本组件不自建页签栏 —— 二级页签一律由承载页用 TabHub 铺开,这里只按 initialTab 渲染对应一屏:
 *   · 伙伴页(CompanionView)复用:道侣 / 友人 / 师承 / 灵兽
 *     —— 道侣(女神与战神名册)与友人(路上遇见的人)是**两套系统**,各占一屏,不混在一起;
 *   · 战斗页(BattleView)复用:命题 / 逆旅。
 * 剧情浮层只有一份(LoreModal):道侣与友人都经 `read-lore` 上报,不各自造弹窗。
 */
import { ref } from 'vue'
import { useRoute } from 'vue-router'
import LifeThemePanel from './path/LifeThemePanel.vue'
import LifeTrialPanel from './path/LifeTrialPanel.vue'
import MentorPanel from './path/MentorPanel.vue'
import PetPanel from './path/PetPanel.vue'
import DaoistPanel from './path/DaoistPanel.vue'
import FriendPanel from './path/FriendPanel.vue'
import LoreModal from './path/LoreModal.vue'
import type { LoreModalData } from './path/LoreModal.vue'

const TABS = ['theme', 'trial', 'mentor', 'pet', 'companion', 'friend'] as const
type TabId = typeof TABS[number]

const props = defineProps<{ initialTab?: TabId }>()
const route = useRoute()
const initialTab = (() => {
  if (props.initialTab && (TABS as readonly string[]).includes(props.initialTab)) return props.initialTab
  const q = route.query.tab
  return typeof q === 'string' && (TABS as readonly string[]).includes(q) ? (q as TabId) : 'theme'
})()
const tab = ref<TabId>(initialTab)

/** 两页共用的剧情浮层:null = 关着 */
const loreModal = ref<LoreModalData | null>(null)
</script>

<template>
  <div class="space-y-4">
    <template v-if="tab === 'theme'">
      <LifeThemePanel />
    </template>
    <template v-else-if="tab === 'trial'">
      <LifeTrialPanel />
    </template>
    <template v-else-if="tab === 'mentor'">
      <MentorPanel />
    </template>
    <template v-else-if="tab === 'pet'">
      <PetPanel />
    </template>
    <DaoistPanel v-else-if="tab === 'companion'" @read-lore="loreModal = $event" />
    <FriendPanel v-else-if="tab === 'friend'" @read-lore="loreModal = $event" />
    <LoreModal v-model="loreModal" />
  </div>
</template>
