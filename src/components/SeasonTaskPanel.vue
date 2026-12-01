<script setup lang="ts">
import { computed, ref } from 'vue'
import { useNowTick } from '@/composables/useNowTick'
import { useCloud } from '@/stores/cloud'
import { useSeason } from '@/stores/season'
import { useUi } from '@/stores/ui'
import { readSeasonTaskView, type SeasonTaskRow } from '@/core/seasonTasks'
import { attachmentLabel } from '@/core/mail/attachments'
import { weekNumberOf } from '@/core/daily'
import { SEASON_WEEKLY_TASKS, WEEKLY_CHEST_REWARD } from '@/data/seasonTasks'
import { SEASON_OFFLINE_HINT } from '@/data/season'
import type { HubTab } from '@/components/tabHub'
import TabHub from '@/components/TabHub.vue'
import GlyphIcon from '@/components/GlyphIcon.vue'

/**
 * 战令任务分页(借鉴参考游戏 ZhanLingTaskPanel.prefab 的信息架构:每日 / 每周两级分类)。
 *
 * 进度只读既有 game.counters(见 core/seasonTasks),领取经 stores/cloud 的 act 权威链,
 * 经验由 stores/season 的 accrue(SEASON_EXP_BY_ACTION 唯一出口)折算 —— 页面上不另设发经验的口。
 */
const emit = defineEmits<{ claimed: [] }>()

const season = useSeason()
const cloud = useCloud()
const ui = useUi()

const busy = ref(false)

/** 每日 / 每周两级分类(与参考游戏同构) */
const tabs: HubTab[] = [
  { key: 'daily', label: '每日' },
  { key: 'weekly', label: '每周' },
]

const online = computed(() => cloud.requireOnline)

/** 离线只读:仍在本地开账、显示进度,但不给领取入口 */
const preview = computed(() => !online.value)

// 建立本日 / 本周计数基线:越界则按当下计数器重开,界面随即由 0 起算。
// 与 stores/daily 的「进面板即 ensure」同拍;时刻取实时值,免得面板开着跨了 0 点还按旧周期显示。
season.ensureTasks()

function rowsOf(k: string): SeasonTaskRow[] {
  const v = readSeasonTaskView(Date.now())
  return k === 'weekly' ? v.weekly : v.daily
}

function pendingOf(k: string): number {
  return rowsOf(k).filter((r) => r.done && !r.claimed).length
}

/** 周课宝箱:已完成的周课项数 / 本周是否已领 */
function weeklyChestDone(): number {
  return rowsOf('weekly').filter((r) => r.done).length
}
/** 本周是否已领:要跟着「现在属于哪一周」走,否则跨周后面板还停在「已领」(读 tick 才有响应式依赖) */
const nowTick = useNowTick(30000)
const weeklyChestClaimed = computed(() => season.weeklyChestWeek === weekNumberOf(nowTick.value))

function doClaimChest() {
  if (preview.value) { ui.toast(SEASON_OFFLINE_HINT, 'bad'); return }
  const r = season.claimWeeklyChest()
  if (!r.ok) { ui.toast(r.reason, 'bad'); return }
  ui.toast('周课宝箱已投递至邮箱', 'good')
  emit('claimed')
}

async function doClaim(row: SeasonTaskRow) {
  if (!online.value) { ui.toast(SEASON_OFFLINE_HINT, 'bad'); return }
  busy.value = true
  try {
    const r = await cloud.claimSeasonTask(row.def.id)
    if (!r.ok) { ui.toast(r.reason || '领取未果', 'bad'); return }
    ui.toast(r.gain > 0 ? `已领「${row.def.name}」· 战令经验 +${r.gain}` : `已领「${row.def.name}」`, 'good')
    emit('claimed') // 经验已入账,请承载页重取一次赛季视图,免得切回通行证看到旧进度
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="space-y-3" data-season-task-panel>
    <!-- 页首:任务说明 + 本条分栏的可领数 -->
    <section class="card border-sunset/45" data-season-task-head="1">
      <div class="flex items-center gap-2">
        <GlyphIcon name="task" :size="14" />
        <div class="min-w-0 flex-1">
          <div class="card-title">战令任务</div>
          <div class="mt-0.5 text-[10px] text-ink/50">
            {{ preview ? '进度按本地计数显示。' : '达成即领，所得折算战令经验，汇入通行证各档。' }}
          </div>
          <div
            v-if="preview"
            class="mt-1 flex items-center gap-1 text-[10px] text-sunset-soft"
            data-season-task-offline="1"
          >
            <GlyphIcon name="lock" :size="11" />
            <span>离线预览 · 只读 · 领取、战令经验与周课宝箱需联网</span>
          </div>
        </div>
      </div>
    </section>

    <TabHub :tabs="tabs">
      <template #default="{ active }">
        <div class="space-y-2">
          <div class="flex items-center gap-2 text-[10px] text-ink/50">
            <GlyphIcon name="clock" :size="12" />
            <span>{{ active === 'weekly' ? '每周一 0 点重开' : '每日 0 点重开' }}</span>
            <span class="chip-ink ml-auto shrink-0">{{ preview ? '只读' : `${pendingOf(active)} 可领` }}</span>
          </div>

          <section class="card" data-season-task-rows="1">
            <div
              v-for="r in rowsOf(active)"
              :key="r.def.id"
              :data-task-id="r.def.id"
              class="flex items-center gap-2 border-t border-hairline/40 py-1.5 first:border-t-0"
            >
              <div class="min-w-0 flex-1">
                <div class="text-[11px]" :class="r.claimed ? 'text-ink/40' : r.done ? 'text-sunset-soft' : 'text-ink/70'">
                  {{ r.def.name }}
                </div>
                <div class="truncate text-[10px] text-ink/45">{{ r.def.requirement }}</div>
              </div>
              <span class="tnum shrink-0 text-[10px]" :class="r.done ? 'text-sunset-soft' : 'text-ink/45'">
                {{ r.progress }}/{{ r.target }}
              </span>
              <span v-if="r.claimed" class="shrink-0 text-[10px] text-ink/40">已领</span>
              <span v-else-if="r.done && preview" class="shrink-0 text-[10px] text-ink/45">需联网</span>
              <button
                v-else-if="r.done"
                class="btn btn-xs shrink-0"
                :disabled="busy"
                @click="doClaim(r)"
              >领取</button>
              <span v-else class="shrink-0 text-[10px] text-ink/35">未达</span>
            </div>
          </section>

          <!-- 周课宝箱:本周全部周课达成后领一次(奖励走邮件) -->
          <section v-if="active === 'weekly'" class="card border-sunset/35" data-weekly-chest="1">
            <div class="flex items-center gap-2">
              <div class="min-w-0 flex-1">
                <div class="card-title">周课宝箱</div>
                <div class="mt-0.5 truncate text-[10px] text-ink/50">
                  {{ WEEKLY_CHEST_REWARD.map(attachmentLabel).join(' · ') }}
                </div>
              </div>
              <span class="tnum shrink-0 text-[10px]" :class="weeklyChestDone() >= SEASON_WEEKLY_TASKS.length ? 'text-sunset-soft' : 'text-ink/45'">
                {{ weeklyChestDone() }}/{{ SEASON_WEEKLY_TASKS.length }}
              </span>
              <span v-if="weeklyChestClaimed" class="shrink-0 text-[10px] text-ink/40">已领</span>
              <span v-else-if="preview" class="shrink-0 text-[10px] text-ink/45">需联网</span>
              <button
                v-else
                class="btn btn-xs shrink-0"
                data-weekly-chest-claim
                :disabled="weeklyChestDone() < SEASON_WEEKLY_TASKS.length"
                @click="doClaimChest"
              >开箱</button>
            </div>
          </section>
        </div>
      </template>
    </TabHub>
  </div>
</template>
