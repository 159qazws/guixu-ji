<script setup lang="ts">
/**
 * 师承(自 PathView 拆出)。
 *
 * 师承不是职业,只给一条方向性理念。师尊会评价你的实际行为(纯叙事,无惩罚):
 * 拜入其一得一条常驻词条;契合度只影响师尊对你的评语,不另给数值。
 * 评价读数来自 data/mentors 的 mentorAffinity / affinityRatio / mentorPathLine。
 */
import { computed } from 'vue'
import { usePlayer } from '@/stores/player'
import { useGame } from '@/stores/game'
import { useUi } from '@/stores/ui'
import { MENTORS, mentorAffinity, affinityRatio, mentorPathLine } from '@/data/mentors'
import { artOf } from '@/data/art'

const player = usePlayer()
const game = useGame()
const ui = useUi()

const mentorEval = computed(() =>
  MENTORS.map((m) => {
    const ev = mentorAffinity(m, game.counters)
    return {
      def: m,
      ev,
      ratio: affinityRatio(ev.score),
      pathLine: mentorPathLine(m, ev.score),
      counters: game.counters
    }
  })
)

function pickMentor(id: string) {
  if (player.setMentor(id)) ui.toast(`师承「${MENTORS.find((m) => m.id === id)?.name}」`, 'good')
}
</script>

<template>
  <!-- 师承 -->
  <section class="card text-xs text-ink/50">
    师承不是职业,只给一条方向性理念。师尊会评价你的实际行为(纯叙事,无惩罚)。
    <div class="mt-1 text-ink/40">拜入其一,得一条常驻词条;契合度只影响师尊对你的评语,不另给数值。</div>
  </section>
  <div v-for="row in mentorEval" :key="row.def.id" class="card" :class="player.mentorId === row.def.id && 'border-sunset/60'" data-mentor="1">
    <!-- 抬头:师尊立绘 + 名号 + 拜入 -->
    <div class="flex items-start justify-between gap-2">
      <div class="flex min-w-0 items-start gap-2">
        <span class="art-avatar" :title="row.def.master">
          <img v-if="artOf('mentor', row.def.id)" class="art-avatar-img"
               loading="lazy" decoding="async"
               :src="artOf('mentor', row.def.id)!" :alt="row.def.master" />
          <template v-else>{{ row.def.master.slice(0, 1) }}</template>
        </span>
        <div class="min-w-0">
          <div class="text-sm text-sunset-soft">{{ row.def.name }} · {{ row.def.title }}</div>
          <div class="text-[11px] text-ink/45">师尊 {{ row.def.master }}</div>
        </div>
      </div>
      <button class="btn shrink-0 btn-xs" :disabled="player.mentorId === row.def.id" @click="pickMentor(row.def.id)">
        {{ player.mentorId === row.def.id ? '已拜' : '拜入' }}
      </button>
    </div>

    <!-- 道(总纲):这一门到底讲什么 -->
    <p class="border-l-2 border-sunset/40 pl-2 text-[11px] leading-relaxed text-ink/60">{{ row.def.doctrine }}</p>

    <!-- 师的来历:给「人」一点分量 -->
    <p class="text-[10px] leading-relaxed text-ink/40">{{ row.def.lore }}</p>

    <!-- 词条:拜入即得的常驻加成 -->
    <div class="rounded bg-canvas-card/60 px-2 py-1 text-[10px] text-sunset/85">
      <span class="text-ink/45">拜入即得:</span>{{ row.def.modDesc }}
    </div>

    <!-- 门规:要你做什么、忌什么 -->
    <div class="space-y-0.5">
      <div class="text-[10px] text-ink/40">门规</div>
      <div v-for="(p, i) in row.def.precepts" :key="i" class="flex gap-1.5 text-[10px] leading-relaxed text-ink/50">
        <span class="shrink-0 text-sunset/60">·</span><span>{{ p }}</span>
      </div>
    </div>

    <!-- 契合度:已拜者才显示进度与师尊评语 -->
    <div v-if="player.mentorId === row.def.id" class="space-y-1.5 border-t border-hairline pt-1.5">
      <div class="flex items-center justify-between text-[10px]">
        <span class="text-ink/45">契合度</span>
        <span class="tabular text-sunset/85">{{ Math.round(row.ratio * 100) }}%</span>
      </div>
      <div class="h-1.5 overflow-hidden rounded bg-hairline">
        <div class="bar-fill h-full bg-sunset/70" :style="{ width: row.ratio * 100 + '%' }" />
      </div>
      <!-- 师尊当前评语:按契合门槛取最高一档 -->
      <p class="text-[11px] leading-relaxed text-ink/60">{{ row.pathLine }}</p>
      <p class="text-[11px] leading-relaxed" :class="row.ev.aligned ? 'text-breeze/80' : row.ev.score < -0.2 ? 'text-sunset-soft/80' : 'text-ink/45'">
        {{ row.ev.lines[0] }}
      </p>
      <!-- 行为账:期待与相左的实际计数,让评语「有据可查」 -->
      <div class="flex flex-wrap gap-x-3 gap-y-0.5 text-[10px]">
        <span v-for="e in row.def.expects" :key="e.counter" class="text-breeze/70">
          {{ e.label }} {{ row.counters[e.counter] ?? 0 }}
        </span>
        <span v-for="a in row.def.against" :key="a.counter" class="text-sunset-soft/60">
          {{ a.label }} {{ row.counters[a.counter] ?? 0 }}
        </span>
      </div>
    </div>
  </div>
</template>
