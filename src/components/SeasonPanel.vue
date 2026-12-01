<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useCloud } from '@/stores/cloud'
import { useUi } from '@/stores/ui'
import {
  activeSeason, claimableTiers, readSeasonView, seasonEnabled, type SeasonView
} from '@/core/season'
import { SEASON_OFFLINE_HINT } from '@/data/season'
import SeasonGoalTrack from '@/components/SeasonGoalTrack.vue'
import SeasonTrail from '@/components/SeasonTrail.vue'
import { attachmentLabel } from '@/core/mail/attachments'
import type { HubTab } from '@/components/tabHub'
import TabHub from '@/components/TabHub.vue'
import GlyphIcon from '@/components/GlyphIcon.vue'
import SeasonTaskPanel from '@/components/SeasonTaskPanel.vue'
import SeasonThemePanel from '@/components/SeasonThemePanel.vue'
import { seasonBossEnabled } from '@/core/seasonBoss'

/**
 * 赛季通行证(长线运营 · 仅在线可玩)。
 *
 * 进度落服务端存档分片,离线无从推算,故未开云时整块置灰提示「需联网 · 赛季玩法」。
 * 面板只做三件事:展示进度条与双轨奖励、领取已达档、购高级通行证 —— 全部经
 * stores/cloud 的 act 权威链(离线走本地兜底),奖励**经邮件投递**,不新造发奖路径。
 * 面板分「通行证 / 战令任务」两页:后者见 SeasonTaskPanel,任务经验正好汇入本页档位。
 */
const cloud = useCloud()
const ui = useUi()

/** 面板两级页签(借鉴参考游戏战令面板的「通行证 + 战令任务」布局) */
const panelTabs = computed<HubTab[]>(() => {
  const tabs: HubTab[] = [
    { key: 'pass', label: '通行证' },
    { key: 'tasks', label: '战令任务' },
  ]
  // 主题讨伐是本地玩法(造敌/解算/发信全在本地),离线照常可玩,故单列一页
  if (seasonBossEnabled()) tabs.push({ key: 'theme', label: '主题讨伐' })
  return tabs
})

/** 系统开关(功能开关默认关);关时整块不渲染 */
const on = computed(() => seasonEnabled())

/** 当前时刻的一次采样(用于取赛季定义与截止展示,挂载后刷新) */
const now = ref(Date.now())
/** 当前赛季定义(取用唯一出口 activeSeason,不自行遍历数据表) */
const def = computed(() => activeSeason(now.value))

const view = ref<SeasonView | null>(null)
const track = ref<'free' | 'paid'>('free')
const busy = ref(false)

const online = computed(() => cloud.requireOnline)
/** 每档所需经验(视图给出更准,回落用定义) */
const expPerTier = computed(() => view.value?.expPerTier ?? def.value?.expPerTier ?? 1)
/** 当前档内进度百分比 */
const expPct = computed(() => {
  const v = view.value
  if (!v) return 0
  return Math.min(100, Math.round((v.expInto / expPerTier.value) * 100))
})

async function refresh() {
  now.value = Date.now()
  // 先用本地赛季分片成形:进度本就落在这里,读它不需要网络。
  // 云端快照只作校正(在线且拿到权威视图时覆盖)—— 否则一次请求失败/晚到,
  // 面板就会空成「暂无进行中的赛季」,玩家明明在赛季里却什么都看不到。
  view.value = readSeasonView(now.value)
  if (!cloud.requireOnline) return
  const remote = await cloud.getSeason()
  if (remote) view.value = remote
}

onMounted(() => { void refresh() })
// 登录 / 开云是异步的:requireOnline 由 false 翻 true 时补取一次权威视图
watch(() => cloud.requireOnline, (on) => { if (on) void refresh() })

/** 未领的已达档(免费轨口径);高级轨另看通行证 */
const pendingFree = computed(() => {
  const v = view.value
  if (!v || !def.value) return []
  const claimed = v.rows.filter((r) => r.freeClaimed).map((r) => r.tier)
  return claimableTiers(v.exp, def.value, claimed)
})

async function doClaim(tier: number) {
  if (!online.value) { ui.toast(SEASON_OFFLINE_HINT, 'bad'); return }
  busy.value = true
  try {
    const r = await cloud.claimSeason(tier, track.value)
    if (!r.ok) { ui.toast(r.reason || '领取未果', 'bad'); return }
    ui.toast(track.value === 'paid' ? `高级轨第 ${tier} 档已领取` : `第 ${tier} 档已领取`, 'good')
    await refresh()
  } finally {
    busy.value = false
  }
}

/** 一键领取全部已可达的免费档 */
async function claimAllFree() {
  if (!online.value) { ui.toast(SEASON_OFFLINE_HINT, 'bad'); return }
  const tiers = pendingFree.value
  if (tiers.length === 0) { ui.toast('暂无可领档位', 'info'); return }
  busy.value = true
  try {
    let got = 0
    for (const t of tiers) {
      const r = await cloud.claimSeason(t, 'free')
      if (r.ok) got += 1
    }
    ui.toast(got > 0 ? `已领取 ${got} 档` : '领取未果', got > 0 ? 'good' : 'bad')
    await refresh()
  } finally {
    busy.value = false
  }
}

async function doBuyPass() {
  if (!online.value) { ui.toast(SEASON_OFFLINE_HINT, 'bad'); return }
  busy.value = true
  try {
    const r = await cloud.buySeasonPass()
    if (!r.ok) { ui.toast(r.reason || '开通未果', 'bad'); return }
    ui.toast('高级通行证已开通', 'good')
    await refresh()
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div v-if="on" class="space-y-3" data-season-panel>
    <!-- 通行证 / 战令任务 / 主题讨伐 三页;
         前两页的进度记于云端,离线置灰;主题讨伐纯本地,离线照常可玩 -->
    <TabHub :tabs="panelTabs">
      <template #default="{ active }">
        <!-- 主题讨伐:本地玩法,不因离线降级 -->
        <SeasonThemePanel v-if="active === 'theme'" />

        <!-- 战令任务:进度读本地 counters,离线也能只读预览;领取口在面板内收为「需联网」 -->
        <SeasonTaskPanel v-else-if="active === 'tasks'" @claimed="refresh" />

        <!-- 通行证离线兜底:进度与领取记于云端,只提示需联网 -->
        <section v-else-if="!online" class="card opacity-70" data-season-offline="1">
          <SeasonGoalTrack v-if="view" :tier="view.tier" class="-mx-1 -mt-1 mb-1 border-b border-hairline/40" />
          <SeasonTrail class="-mx-1 border-b border-hairline/40" />
          <div class="flex items-center gap-2 text-sm text-ink/60">
            <GlyphIcon name="star" :size="14" />
            <span>{{ SEASON_OFFLINE_HINT }}</span>
          </div>
          <p class="mt-1 text-[11px] text-ink/40">赛季进度记于云端,开启云同步后即可参与。</p>
        </section>

        <div v-else class="space-y-3">
          <template v-if="view">
            <!-- 赛季头:名 / 主题 / 进度条 -->
            <section class="card border-sunset/45" data-season-head="1">
              <div class="flex items-center justify-between gap-2">
                <div class="min-w-0">
                  <div class="text-sm text-sunset-soft">{{ view.name }}</div>
                  <div class="mt-0.5 truncate text-[11px] text-ink/55">{{ view.theme }}</div>
                </div>
                <span class="shrink-0 rounded bg-sunset/15 px-1.5 py-0.5 text-[10px] text-sunset-soft">
                  第 {{ view.tier }} / {{ view.maxTier }} 档
                </span>
              </div>
              <div class="mt-2 h-2 w-full overflow-hidden rounded-full bg-canvas-card/70">
                <div class="h-full rounded-full bg-sunset/70" :style="{ width: expPct + '%' }" />
              </div>
              <div class="mt-1 flex justify-between text-[10px] text-ink/45">
                <span>本档进度 {{ view.expInto }} / {{ view.expPerTier }}</span>
                <span>累计经验 {{ view.exp }}</span>
              </div>
            </section>

            <!-- 本季三愿:只读档位里程，补方向感，不另设奖励或领取链路 -->
            <section v-if="view" class="card" data-season-goals="1">
              <SeasonGoalTrack :tier="view.tier" />
              <div class="border-t border-hairline/40">
                <SeasonTrail />
              </div>
            </section>

            <!-- 轨切换 + 购通行证 -->
            <section class="card">
              <div class="flex items-center justify-between gap-2">
                <div class="flex gap-1">
                  <button class="btn btn-xs" :class="track === 'free' ? 'btn-primary' : ''" @click="track = 'free'">免费轨</button>
                  <button class="btn btn-xs" :class="track === 'paid' ? 'btn-primary' : ''" @click="track = 'paid'">高级轨</button>
                </div>
                <div class="flex items-center gap-2">
                  <span v-if="view.passPurchased" class="text-[10px] text-sunset-soft">已开通</span>
                  <button v-if="!view.passPurchased" class="btn btn-xs" :disabled="busy" @click="doBuyPass">购通行证</button>
                </div>
              </div>
              <div v-if="track === 'paid' && !view.passPurchased" class="mt-1 text-[10px] text-ink/45">
                高级轨需先开通通行证,方可领取本轨奖励。
              </div>
              <div v-else-if="track === 'free' && pendingFree.length > 0" class="mt-2 flex justify-end">
                <button class="btn btn-xs" :disabled="busy" @click="claimAllFree">一键领取({{ pendingFree.length }})</button>
              </div>
            </section>

            <!-- 档位列表 -->
            <section class="card" data-season-rows="1">
              <div
                v-for="r in view.rows"
                :key="r.tier"
                class="flex items-center justify-between gap-2 border-t border-hairline/40 py-1.5 first:border-t-0"
              >
                <div class="min-w-0">
                  <div class="text-[11px]" :class="r.reached ? 'text-sunset-soft' : 'text-ink/50'">
                    第 {{ r.tier }} 档
                  </div>
                  <div class="truncate text-[10px] text-ink/45">
                    {{ (track === 'paid' ? r.paid : r.free).map((a) => attachmentLabel(a)).join(' · ') || '——' }}
                  </div>
                </div>
                <button
                  v-if="(track === 'paid' ? r.paidClaimable : r.freeClaimable)"
                  class="btn btn-xs shrink-0"
                  :disabled="busy"
                  @click="doClaim(r.tier)"
                >领取</button>
                <span
                  v-else-if="track === 'paid' ? r.paidClaimed : r.freeClaimed"
                  class="shrink-0 text-[10px] text-ink/40"
                >已领</span>
                <span v-else class="shrink-0 text-[10px] text-ink/35">{{ r.reached ? '可领' : '未达' }}</span>
              </div>
            </section>
          </template>

          <section v-else class="card text-xs text-ink/50">暂无进行中的赛季,敬请期待下一季。</section>
        </div>
      </template>
    </TabHub>
  </div>
</template>
