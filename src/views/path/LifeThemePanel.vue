<script setup lang="ts">
/**
 * 人生命题(自 PathView 拆出)。
 *
 * 一世一题,破题得「见识」—— 见识抬高转世资质下限,转世时还可换额外天赋候选。
 * 进度读数取 core/lifeTrialService 的服务层口径(themeCtx),展示与破题结算共用一处。
 */
import { computed } from 'vue'
import { usePlayer } from '@/stores/player'
import { useUi } from '@/stores/ui'
import { LIFE_THEMES, themesForStage, TABOO_NAMES, themeProgress } from '@/data/lifeThemes'
import { themeCtx } from '@/core/lifeTrialService'

const player = usePlayer()
const ui = useUi()

const stageIndex = computed(() => Math.min(4, Math.floor(player.reincarnation.insight / 5)))
const visibleThemes = computed(() => themesForStage(stageIndex.value))
// 进度上下文直接取服务层口径(认知计数已在 themeCtx 内从 lore 分片算出)——
// 展示与破题结算共用一处,不在此就地补算。
const ctx = computed(() => themeCtx())
const curTheme = computed(() => (player.lifeThemeId ? LIFE_THEMES.find((t) => t.id === player.lifeThemeId) : undefined))
const curProgress = computed(() => (curTheme.value ? themeProgress(curTheme.value, ctx.value) : 0))

function pickTheme(id: string) {
  if (player.lifeThemeId) { ui.toast('一世只有一题', 'bad'); return }
  player.lifeThemeId = id
  const def = LIFE_THEMES.find((t) => t.id === id)!
  ui.toast(`此世之题:${def.name}`, 'good')
}
</script>

<template>
  <!-- 人生命题 -->
  <section v-if="curTheme" class="card">
    <div class="flex items-center justify-between">
      <span class="text-sm text-sunset-soft">此世之题 · {{ curTheme.name }}</span>
      <span class="text-xs text-ink/50">{{ Math.round(curProgress * 100) }}%</span>
    </div>
    <div class="bar-gauge">
      <div class="bar-fill" :style="{ width: curProgress * 100 + '%', '--bar-fill': '#8fb3c9' }" />
    </div>
    <p class="text-xs text-ink/60">{{ curTheme.vow }} —— {{ curTheme.goal }}</p>
    <p v-if="curTheme.taboo" class="text-[11px] text-sunset-soft/70">禁忌:{{ TABOO_NAMES[curTheme.taboo] }}(违犯只让此题作废,不受罚)</p>
    <p class="text-[10px] text-ink/40">破题得见识 {{ curTheme.insight }};未成只是落空,下周目再试。</p>
  </section>

  <section v-else class="card text-xs text-ink/50">
    此世尚未立题。立题后按题行事,破题得「见识」——见识抬高转世资质下限,转世时还可换额外天赋候选。
    <div class="pt-1 text-ink/40">当前阶位 {{ stageIndex }} 可见 {{ visibleThemes.length }} 题</div>
  </section>

  <div v-if="!curTheme" class="space-y-1">
    <div v-for="t in visibleThemes" :key="t.id" class="card flex items-center justify-between">
      <div>
        <div class="text-sm">{{ t.name }}<span v-if="t.taboo" class="ml-1 text-[10px] text-sunset-soft/70">忌{{ TABOO_NAMES[t.taboo] }}</span></div>
        <div class="text-xs text-ink/50">{{ t.vow }} · {{ t.goal }}</div>
      </div>
      <button class="btn btn-xs" @click="pickTheme(t.id)">立题</button>
    </div>
  </div>
</template>
