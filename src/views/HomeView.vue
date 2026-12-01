<script setup lang="ts">
import { computed, defineAsyncComponent } from 'vue'
import TabHub from '@/components/TabHub.vue'
import type { HubTab } from '@/components/tabHub'
import DailyPanel from '@/components/DailyPanel.vue'
import FestivalPanel from '@/components/FestivalPanel.vue'
import TodayPanel from '@/components/TodayPanel.vue'
import { useActivities } from '@/stores/activities'
import { useSocial, type SocialTab } from '@/stores/social'
import { useTabDots } from '@/composables/useTabDots'
import { playSfx } from '@/core/sfx'
import { flag } from '@/core/featureFlags'
import CodexTab from '@/views/character/CodexTab.vue'
import SeasonPanel from '@/components/SeasonPanel.vue'
import ActivityPoolPanel from '@/components/ActivityPoolPanel.vue'
import MetaGrowthPanel from '@/components/MetaGrowthPanel.vue'

/**
 * 主页(§1.2):修炼 / 人物 / 日常 / 图鉴。
 *
 * 收敛说明:
 *  · 「历练」入口移除 —— 它其实整页都在讲战斗,已归入战斗一级 tab(诸域 / 秘境 / 挂机地 / 世界记忆)。
 *  · 「命题 / 逆旅」不再挂 PathView(按 IA 归战斗侧),主页不再出现 PathView。
 *  · 「图鉴」只保留这一处入口:CodexTab(成就/结局/敌人/法宝/奇缘/回响)与
 *    PathView 里的灵材谱/百工技艺合并为唯一版图鉴(见 CodexTab 内的合并子页签)。
 *  · 「日常」为 IA 未列但红线不许丢的既有入口(DailyPanel:签到/新科试炼/膜拜/日常任务),
 *    它只属于主页,故保留为第四个二级页签。
 */
const CultivationView = defineAsyncComponent(() => import('@/views/CultivationView.vue'))
const CharacterView = defineAsyncComponent(() => import('@/views/CharacterView.vue'))
const LeaderboardView = defineAsyncComponent(() => import('@/views/LeaderboardView.vue'))

// §17 节日活动:只在现实日期处于档期时才出现的入口(非档期整条页签不渲染)。
// ensure() 对日照账,festDay 推进后 festivalActive 重算 —— 档期一到即现身,一过即隐去。
const act = useActivities()
act.ensure()

// 二级页签红点:与底部「主页」那颗一级点**同源**(core/tabDots 现算其或),
// 拆出来只是为了让待办落到正确的页签上 —— 节庆礼没领就在「节庆」上亮,不误挂「日常」。
const homeDots = useTabDots().home

const tabs = computed<HubTab[]>(() => {
  const base: HubTab[] = [
    { key: 'cultivate', label: '修炼', icon: 'breath', comp: CultivationView },
    { key: 'character', label: '人物', icon: 'person', comp: CharacterView },
    { key: 'daily', label: '日常', icon: 'task', comp: DailyPanel, dot: homeDots.value.daily },
    { key: 'codex', label: '图鉴', icon: 'scroll', comp: CodexTab },
    // 榜单为公开只读:打开时自主检查网络,在线则实时拉榜,离线整块不展示
    { key: 'rank', label: '榜单', icon: 'fame', comp: LeaderboardView }
  ]
  if (act.festivalActive) base.push({ key: 'festival', label: act.festivalName, icon: 'star', comp: FestivalPanel, dot: homeDots.value.festival })
  // P1 运营系统:功能开关打开后才出现的入口(默认关,关时整条页签不渲染)
  if (flag('content.season')) base.push({ key: 'season', label: '赛季', icon: 'seal', comp: SeasonPanel })
  if (flag('content.activityPool')) base.push({ key: 'activity', label: '活动', icon: 'gem', comp: ActivityPoolPanel })
  // P3 长线成长:常驻成长系统(默认开,flag 关时整条页签不渲染)
  if (flag('content.meta')) base.push({ key: 'meta', label: '修行簿', icon: 'scroll', comp: MetaGrowthPanel })
  return base
})

// 仙友(聊天/好友/私聊)入口:主页最上方的醒目一条,点哪一枚就空降到对应页签。
// 拉取交给弹窗自己在 open 翻转时做(挂在外壳里唯一一份,不必两处各拉一遍)。
const social = useSocial()
function openSocial(t: SocialTab) {
  playSfx('click')
  social.openDialog(t)
}
</script>

<template>
  <div class="space-y-3">
    <!-- 仙友:聊天 / 好友 / 私聊 / 赠礼的一级入口。放主页最顶,一眼可见、一点即达。 -->
    <section class="card social-entry" data-social-entry>
      <div class="flex items-center justify-between gap-2">
        <div class="min-w-0">
          <p class="card-title">仙友</p>
          <p class="mt-0.5 truncate text-[11px] text-mute">世界频道 · 结交好友 · 私聊赠礼</p>
        </div>
        <div class="flex shrink-0 items-center gap-1">
          <button class="btn btn-xs" data-social-open="world" @click="openSocial('world')">世界</button>
          <button class="btn btn-xs" data-social-open="friends" @click="openSocial('friends')">
            好友<i v-if="social.badge > 0" class="ink-count ml-1">{{ social.badge }}</i>
          </button>
          <button class="btn btn-primary btn-xs" data-social-open="dm" @click="openSocial('dm')">私聊</button>
        </div>
      </div>
    </section>

    <!-- 今日可做:把散在各页的待办聚成一张清单,点一条直接落到对应页签 -->
    <TodayPanel />

    <TabHub :tabs="tabs" sync />
  </div>
</template>

<style scoped>
/* 仙友条:只把描边提亮一档,把「社交入口」从下方页签里分出来。
   x.ai 不做渐变高亮 —— 层级靠发丝的明度差,不靠加色。 */
.social-entry {
  border-color: rgb(255 255 255 / 0.18);
}
</style>
