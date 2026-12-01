<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAdventure } from '@/stores/adventure'
import { useBosses } from '@/stores/bosses'
import { useCloud } from '@/stores/cloud'
import { regionDef } from '@/data/regions'
import { enemyDef } from '@/data/enemies'
import { bossThreatLine } from '@/data/tactics'
import {
  BOSS_TYPES, TIANJI_MIN_MAJOR, WILD_BOSS_DAILY_LIMIT,
  WORLD_BOSS_DAILY_ATTEMPTS, WORLD_BOSS_OFFLINE_HINT
} from '@/data/bossTypes'
import GlyphIcon from '@/components/GlyphIcon.vue'

/**
 * 六类 BOSS 总览(战斗一级 tab · BOSS 二级页签的首屏)。
 *
 * 每一类都有一条**能走通**的入口:点「进入」把 ?boss=<id> 写进查询,
 * 由 BattleBossPanel 切到该类 BOSS 的二级页(那里才是真正的开战/直路)。
 * 个人 BOSS 若已挂起,顶部再给一条直达战场的捷径。
 */
const adv = useAdventure()
const bosses = useBosses()
const cloud = useCloud()
const router = useRouter()
const route = useRoute()

/** 个人 BOSS = 当前在途的诸域(走格子)区域;关主就在格子末尾 */
const pending = computed(() => {
  const g = adv.grid
  if (!g) return null
  const region = regionDef(g.regionId)
  return region ? { region, def: enemyDef(region.boss) } : null
})

type Row = { id: string; name: string; entry: string; drops: string[]; limit: string; state: string; ready: boolean; badge?: string }
const rows = computed<Row[]>(() =>
  BOSS_TYPES.map((b) => {
    let state = '照表所列'
    let ready = false
    let badge = ''
    switch (b.id) {
      case 'personal':
        ready = !!pending.value
        state = pending.value ? '首领已至,可应战' : '随历练奇遇出现'
        break
      case 'world': {
        // 世界 BOSS 是全服合力讨伐:血条 / 伤害榜 / 每日次数都在服务端,仅在线可用
        const online = cloud.requireOnline
        ready = online
        badge = online ? '' : '需联网'
        state = online
          ? `全服共享固定血条 · 每人每日 ${WORLD_BOSS_DAILY_ATTEMPTS} 次`
          : WORLD_BOSS_OFFLINE_HINT
        break
      }
      case 'wild':
        ready = bosses.wildBossReady()
        state = ready ? `今日可战(上限 ${WILD_BOSS_DAILY_LIMIT} 次)` : '未到刷新日或今日已打满'
        break
      case 'tianji':
        ready = bosses.tianjiUnlocked()
        state = ready
          ? `已解锁,可问天机 · 擂台段位「${bosses.arenaRankDef().name}」`
          : `需大境界 ${TIANJI_MIN_MAJOR}+(金丹)`
        break
      case 'sect_forbidden':
        ready = bosses.sectForbiddenReady()
        state = ready ? '可闯(须已入主机缘门派)' : '叛门余威未消,禁地闭门'
        break
      case 'forbidden':
        ready = true
        state = `当前强度 ×${bosses.forbiddenPower().toFixed(1)}(随击杀递增)`
        break
    }
    return { id: b.id, name: b.name, entry: b.entry, drops: b.drops, limit: b.limit, state, ready, badge }
  })
)

function goFight() {
  if (!pending.value) return
  // 走格子探索页:在途进度即在此,继续走到末尾即应战关主
  router.push({ name: 'adventure-grid' })
}
function enter(id: string) {
  router.push({ query: { ...route.query, boss: id } })
}
</script>

<template>
  <div class="space-y-3">
    <!-- 个人 BOSS(历练首领):挂起即在,一键直达战场 -->
    <section v-if="pending" class="card border-violet-500/60 bg-violet-950/25">
      <div class="flex items-center justify-between gap-2">
        <div class="min-w-0">
          <div class="text-sm text-violet-200"><GlyphIcon name="boss" :size="13" class="mr-1 align-middle" />首领已至 · {{ pending.region.name }}</div>
          <div class="mt-0.5 truncate text-xs text-violet-200/70">{{ pending.def?.name }} —— {{ bossThreatLine(pending.def) }}</div>
        </div>
        <button class="btn btn-primary shrink-0 btn-sm" @click="goFight">前往应战 →</button>
      </div>
    </section>

    <section class="card text-xs text-ink/50">
      六类 BOSS 一览。点「进入」即可到该类 BOSS 的专页开战或处置。
      <div class="text-[10px] text-ink/40">战斗一律复用既有管线,这里只做总览与入口。</div>
    </section>

    <div
      v-for="r in rows" :key="r.id"
      class="card"
      :class="r.ready ? 'border-bronze/45' : 'opacity-80'"
      :data-boss="r.id"
    >
      <div class="flex items-center justify-between gap-2">
        <span class="text-sm" :class="r.ready ? 'text-bronze-bright' : 'text-ink/70'">{{ r.name }}</span>
        <span class="shrink-0 rounded px-1.5 py-0.5 text-[10px]" :class="r.ready ? 'bg-bronze/15 text-bronze-bright' : 'bg-void-800/70 text-ink/45'">
          {{ r.badge || (r.ready ? '可战' : '未开') }}
        </span>
      </div>
      <div class="text-[11px] text-ink/55">{{ r.state }}</div>
      <div class="text-[10px] text-ink/40">入口:{{ r.entry }} · 限次:{{ r.limit }}</div>
      <div class="flex items-end justify-between gap-2">
        <div class="flex flex-wrap gap-x-2 text-[10px] text-bronze/75">
          <span v-for="(d, i) in r.drops" :key="i">· {{ d }}</span>
        </div>
        <button class="btn shrink-0 btn-sm" :data-enter="r.id" @click="enter(r.id)">进入 →</button>
      </div>
    </div>
  </div>
</template>
