<script setup lang="ts">
/**
 * 修炼页(外壳)。
 *
 * 拆分纪律(见 docs/ROADMAP §5.1,与 CharacterView 同一手法):
 *   · 各块自取 store(store 是全局单例,不会分裂状态);
 *   · **同一份派生数据只在一处算** —— 平滑数字(战力/修为/寿元/灵石/道韵)只有这一处起,
 *     再分发给需要它的两块(横幅与两条主进度),免得同一屏两处各自缓动、读数打架;
 *   · 页签私有的输入态(如丹药详情的 id)随所属组件走,不留在外壳。
 *
 * 外壳只做三件事:起一次平滑读数、摆放各块、在「以药辅道」与丹药详情弹窗之间转发一次点击。
 */
import { computed, ref } from 'vue'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { useUi } from '@/stores/ui'
import { useSmoothNumber, useSmoothRatio } from '@/composables/useSmoothNumber'
import { gnValue } from '@/utils/gnum'
import { canRebirth } from '@/core/reincarnation'
import RealmChapterCard from '@/components/RealmChapterCard.vue'
import ShentaiPanel from '@/components/ShentaiPanel.vue'
import GuideLink from '@/components/GuideLink.vue'
import RealmHero from './cultivation/RealmHero.vue'
import CultivationProgressCard from './cultivation/CultivationProgressCard.vue'
import BreakthroughCard from './cultivation/BreakthroughCard.vue'
import StatusPillCard from './cultivation/StatusPillCard.vue'
import StudyCard from './cultivation/StudyCard.vue'
import GongfaCyclePanel from '@/components/GongfaCyclePanel.vue'
import PillDetailDialog from './cultivation/PillDetailDialog.vue'

const player = usePlayer()
const res = useResources()
const ui = useUi()

// 平滑显示:数字滚动 + 进度条缓动(只影响观感,不碰真值)
const expRatioRaw = computed(() => Math.min(1, gnValue(player.exp) / Math.max(1, gnValue(player.expReq))))
const smooth = {
  power: useSmoothNumber(computed(() => player.power), { rate: 0.2, jumpAbove: 1e13 }),
  exp: useSmoothNumber(computed(() => gnValue(player.exp)), { rate: 0.25, jumpAbove: 1e13 }),
  expRatio: useSmoothRatio(expRatioRaw),
  qi: useSmoothNumber(computed(() => res.qi), { rate: 0.25, jumpAbove: 1e12 }),
  qiRatio: useSmoothRatio(computed(() => res.qiRatio)),
  cult: useSmoothNumber(computed(() => player.cultPerSec), { rate: 0.15, jumpAbove: 1e10 }),
  age: useSmoothNumber(computed(() => player.ageYears), { rate: 0.3, jumpAbove: 500 }),
  // 页眉这两项也要平滑,否则同一屏里一半在动一半在跳
  stone: useSmoothNumber(computed(() => gnValue(res.spiritStone)), { jumpAbove: 1e12 }),
  wudao: useSmoothNumber(computed(() => res.wudao), { jumpAbove: 1e9 })
}

/** 丹药详情的展开态属于「以药辅道」那一块,外壳只转发一次点击 */
const detailPillId = ref<string | null>(null)
function openPill(id: string) {
  detailPillId.value = id
}

/** 兵解转世:门槛不合就把话说清;合乎则开死生 dialog 走轮回流程 */
function tryDissolve() {
  const gate = canRebirth()
  if (!gate.ok) { ui.toast(gate.reason, 'bad'); return }
  ui.deathDialog = true
}
</script>

<template>
  <div class="space-y-4">
    <!-- 境界横幅 + 境界总览 -->
    <RealmHero :smooth="smooth" />

    <!-- 本境·章:总览回答「我几层」,这张卡回答「这一境在讲什么、这段该干什么、破境之后开什么」。
         读数全部来自 core/realmChapter(纯函数),这里只传 major/sub,不自算。 -->
    <RealmChapterCard :major="player.major" :sub="player.sub" />

    <!-- 修为与灵气:两条主进度 + 就地可展开来路 -->
    <CultivationProgressCard :smooth="smooth" />

    <!-- 突破:决意之前先把信息给足(劫势四维 / 风险 / 建议),再让玩家按下去 -->
    <BreakthroughCard />

    <!-- 状态 + 以药辅道:点丹先看详情,窗内再确认服用 -->
    <StatusPillCard @open-pill="openPill" />

    <!-- 闭关参悟 + 所修功法速览 -->
    <StudyCard />

    <!-- 周天盘:功法不再是一条条独立技能,顺序本身成为构筑 -->
    <GongfaCyclePanel />

    <!-- 神台·神通:神通安于神台方计面板,可升级,同台凑组合再得一层加成 -->
    <ShentaiPanel />

    <!-- 此生:兵解转世。原在设置页里埋得深,挪到主页(修炼页)随手可及。
         「中止历练」已随时间驱动历练退役移除 —— 诸域改为走格子,进出由探索页自理。 -->
    <section class="card" data-block="thislife">
      <h3 class="card-title">此生</h3>
      <div class="flex gap-2">
        <button class="btn flex-1" @click="tryDissolve">兵解转世</button>
      </div>
      <GuideLink legend="x_rebirth" />
    </section>

    <!-- 指引弹窗已抬到 App 外壳(全站一份),本页只留境界卡左上角的入口 -->

    <!-- 丹药详情:详细说明 + 服用指导;窗内确认才真服(三条退出路同指引弹窗) -->
    <PillDetailDialog v-model:pill-id="detailPillId" />
  </div>
</template>
