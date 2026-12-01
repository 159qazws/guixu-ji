<script setup lang="ts">
import { computed } from 'vue'
import { useGame } from '@/stores/game'
import GlyphIcon from '@/components/GlyphIcon.vue'

// 山野行迹:把四个地标行为计数摊开给玩家看，离线/在线都可见。
// 只读、不发奖、不新增字段；正式任务进度仍由赛季任务表按日/周基线裁定。

const game = useGame()

const rows = computed(() => [
  { id: 'gridShrineOffers', label: '山神庙 · 上香' },
  { id: 'gridPostRests', label: '荒驿 · 歇脚' },
  { id: 'gridHorseRides', label: '荒驿 · 换马' },
  { id: 'gridLandmarkChoices', label: '地标 · 处置' }
].map((r) => ({ ...r, n: game.counters[r.id] ?? 0 })))
</script>

<template>
  <div class="season-trail" data-season-trail="1">
    <div class="season-trail-head">
      <GlyphIcon name="scroll" :size="12" />
      <span class="season-trail-title">山野行迹</span>
      <span class="season-trail-sub">只记脚步 · 不另发奖</span>
    </div>
    <div class="season-trail-grid">
      <div v-for="r in rows" :key="r.id" class="season-trail-item">
        <b class="tnum">{{ r.n }}</b>
        <small>{{ r.label }}</small>
      </div>
    </div>
  </div>
</template>

<style scoped>
.season-trail { padding: 0.5rem 0.7rem 0.55rem; }
.season-trail-head {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  color: rgb(216 176 106 / 0.68);
}
.season-trail-title { font-size: 11px; letter-spacing: 0.05em; }
.season-trail-sub {
  margin-left: auto;
  color: rgb(255 255 255 / 0.3);
  font-size: 9px;
  white-space: nowrap;
}
.season-trail-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.25rem 0.6rem;
  margin-top: 0.35rem;
}
.season-trail-item {
  display: flex;
  align-items: baseline;
  gap: 0.35rem;
  min-width: 0;
  padding: 0.2rem 0;
  border-top: 1px solid rgb(255 255 255 / 0.06);
}
.season-trail-item b {
  flex: none;
  min-width: 1.4em;
  color: rgb(230 205 150 / 0.78);
  font-family: var(--gx-font-mono);
  font-size: 13px;
  font-weight: 500;
  text-align: right;
  font-variant-numeric: tabular-nums;
}
.season-trail-item small {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: rgb(255 255 255 / 0.38);
  font-size: 9px;
}
</style>
