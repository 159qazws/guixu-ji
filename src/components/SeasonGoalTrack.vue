<script setup lang="ts">
import { computed } from 'vue'
import { SEASON_GOALS } from '@/data/seasonGoals'
import GlyphIcon from '@/components/GlyphIcon.vue'

// 赛季里程「本季三愿」:只按当前档位点亮,不新增领取或发奖。
// 单独成组件是为了让「离线兜底」与「在线通行证」共用同一份渲染,不复制第二套文案。

const props = defineProps<{ tier: number }>()

const goals = computed(() => SEASON_GOALS.map((g) => ({ ...g, reached: props.tier >= g.tier })))
const reachedCount = computed(() => goals.value.filter((g) => g.reached).length)
</script>

<template>
  <div class="season-goals" data-season-goals="1">
    <div class="season-goals-head">
      <GlyphIcon name="star" :size="13" />
      <span class="season-goals-title">本季三愿</span>
      <span class="season-goals-count">已燃 {{ reachedCount }}/{{ goals.length }}</span>
    </div>
    <div class="season-goal-track">
      <div
        v-for="g in goals" :key="g.id"
        class="season-goal"
        :class="g.reached ? 'season-goal--on' : ''"
      >
        <span class="season-goal-dot" />
        <span class="season-goal-main">
          <b>{{ g.name }}</b>
          <small>{{ g.line }}</small>
        </span>
        <span class="season-goal-tier">{{ g.reached ? '已达' : `第 ${g.tier} 档` }}</span>
      </div>
    </div>
  </div>
</template>

<style scoped>
/* 一条纵向里程线，点亮节点用暖金，未至节点保持发丝灰。
   不替代上方进度条：进度表达「本档多少」，这里表达「三愿走到哪」。 */
.season-goals { padding: 0.55rem 0.7rem 0.6rem; }
.season-goals-head {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  color: rgb(216 176 106 / 0.75);
}
.season-goals-title { font-size: 11px; letter-spacing: 0.06em; }
.season-goals-count {
  margin-left: auto;
  color: rgb(255 255 255 / 0.4);
  font-family: var(--gx-font-mono);
  font-size: 10px;
  font-variant-numeric: tabular-nums;
}
.season-goal-track { margin-top: 0.35rem; }
.season-goal {
  position: relative;
  display: grid;
  grid-template-columns: 11px minmax(0, 1fr) auto;
  align-items: start;
  gap: 0.5rem;
  min-height: 2.25rem;
  padding: 0.3rem 0 0.35rem;
}
.season-goal::before {
  content: '';
  position: absolute;
  left: 5px;
  top: 0;
  bottom: 0;
  width: 1px;
  background: rgb(255 255 255 / 0.1);
}
.season-goal:first-child::before { top: 0.45rem; }
.season-goal:last-child::before { bottom: calc(100% - 0.45rem); }
.season-goal-dot {
  position: relative;
  z-index: 1;
  width: 11px;
  height: 11px;
  margin-top: 1px;
  border: 1px solid rgb(255 255 255 / 0.26);
  border-radius: 9999px;
  background: #0b1220;
}
.season-goal--on .season-goal-dot {
  border-color: rgb(216 176 106 / 0.8);
  background: rgb(216 176 106 / 0.9);
  box-shadow: 0 0 8px rgb(216 176 106 / 0.32);
}
.season-goal-main { min-width: 0; }
.season-goal-main b {
  display: block;
  color: rgb(255 255 255 / 0.55);
  font-size: 12px;
  font-weight: 500;
}
.season-goal--on .season-goal-main b { color: rgb(230 205 150 / 0.9); }
.season-goal-main small {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: rgb(255 255 255 / 0.34);
  font-size: 10px;
}
.season-goal-tier {
  color: rgb(255 255 255 / 0.34);
  font-family: var(--gx-font-mono);
  font-size: 10px;
  white-space: nowrap;
}
.season-goal--on .season-goal-tier { color: rgb(216 176 106 / 0.7); }
</style>
