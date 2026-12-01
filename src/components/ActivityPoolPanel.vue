<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { activeRotation, calendarView, periodIndexOf } from '@/core/calendar'
import { activityById, type ActivityDef } from '@/data/activityPool'
import { useActivities } from '@/stores/activities'
import { playSfx } from '@/core/sfx'
import GlyphIcon from '@/components/GlyphIcon.vue'

/**
 * 常驻活动池(长线运营 · 活动层)。
 *
 * 导航页:把「常驻位有哪些、当前轮换出位的是谁、本期到何时」列清,并给每个活动一个
 * **真入口按钮**(跳到既有页签:坊市福猪 / 神秘商店、主页节庆、战斗世界BOSS)。
 * 活动真正的规则与发放仍在既有 store/界面,本面板不新造第二套玩法,也不把内部符号名
 * 露给玩家看 —— outlet 只留给可达性审计。
 */
const act = useActivities()
const router = useRouter()

const now = ref(Date.now())
/** 运营日历视图(唯一出口,服务端 /api/calendar 同源复用) */
const view = computed(() => calendarView(now.value))
/** 当前轮换出位的活动(取用唯一出口 activeRotation) */
const rotate = computed(() => activeRotation(now.value))
/** 轮换位在表中的完整定义(经 activityById 复取,确保出位活动必在表内) */
const rotateDef = computed<ActivityDef | null>(() => {
  const r = rotate.value
  return r ? activityById(r.id) ?? r : null
})

/** 各常驻活动的开张状态(取商店自身口径,不另造判定) */
function stateOf(a: ActivityDef): { text: string; open: boolean } {
  switch (a.id) {
    case 'act_mystery':
      return act.mysteryOpen ? { text: '今日开张', open: true } : { text: '周末开张', open: false }
    case 'act_festival':
      return act.festivalActive
        ? { text: `${act.festivalName} · 余 ${act.festivalDaysLeft} 日`, open: true }
        : { text: '非档期', open: false }
    case 'act_worldboss':
      return { text: '每日一战', open: true }
    default:
      return { text: '常开', open: true }
  }
}

function refresh() {
  now.value = Date.now()
}

function go(a: ActivityDef) {
  playSfx('click')
  const { name, tab, boss } = a.to
  void router.push({ name, query: { ...(tab ? { tab } : {}), ...(boss ? { boss } : {}) } })
}
</script>

<template>
  <div class="space-y-3" data-activity-pool>
    <section class="card border-dusk/50" data-calendar-head="1">
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-2">
          <GlyphIcon name="star" :size="14" class="text-twilight" />
          <span class="text-sm text-twilight">运营日历</span>
        </div>
        <button class="btn btn-xs" @click="refresh">刷新</button>
      </div>
      <div class="mt-1 text-[11px] text-ink/55">
        第 {{ periodIndexOf(now) }} 期 · 本期第 {{ view.periodStartDay }} ~ {{ view.periodEndDay }} 日(每 {{ view.rotationPeriodDays }} 日一换)
      </div>
    </section>

    <section class="card" data-activity-always="1">
      <p class="card-title">常驻活动</p>
      <div
        v-for="a in view.always"
        :key="a.id"
        class="flex items-center justify-between gap-2 border-t border-hairline/40 py-1.5 first:border-t-0"
      >
        <div class="min-w-0">
          <div class="text-[11px] text-sunset-soft">{{ a.title }}</div>
          <div class="truncate text-[10px] text-ink/45">{{ a.note }}</div>
        </div>
        <div class="flex shrink-0 items-center gap-2">
          <span
            class="text-[10px]"
            :class="stateOf(a).open ? 'text-sunset-soft' : 'text-ink/40'"
          >{{ stateOf(a).text }}</span>
          <button class="btn btn-xs" :disabled="!stateOf(a).open" :data-activity-go="a.id" @click="go(a)">前往</button>
        </div>
      </div>
    </section>

    <section v-if="rotateDef" class="card border-sunset/45" data-activity-rotate="1">
      <p class="card-title">本期轮换</p>
      <div class="flex items-center justify-between gap-2">
        <div class="min-w-0">
          <div class="text-sm text-sunset-soft">{{ rotateDef.title }}</div>
          <div class="mt-0.5 text-[11px] text-ink/55">{{ rotateDef.note }}</div>
        </div>
        <button class="btn btn-xs shrink-0" :data-activity-go="rotateDef.id" @click="go(rotateDef)">前往</button>
      </div>
      <div class="mt-1 text-[10px] text-ink/40">下期自动换出</div>
    </section>

    <section v-else class="card text-xs text-ink/50">本期无轮换活动。</section>
  </div>
</template>
