<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { TOWERS, TOWER_DIFFICULTY_NOTES, TRIAL_TOWER_MAX_BATTLES, type TowerDef } from '@/data/towers'
import { useTowers } from '@/stores/towers'
import { useUi } from '@/stores/ui'
import { beginTowerRunOf, fightTowerFloorOf, retreatTowerRunOf, canChallengeTower } from '@/core/towers'
import { playSfx } from '@/core/sfx'
import CountMeter from '@/components/CountMeter.vue'

// 五塔面板(§11):天下第一楼 / 灵石楼 / 宝石楼 / 藏经阁阅历楼 / 试剑涯。
// 与既有「镇虚塔·无尽之梯」并列 —— 二者共用同一套爬塔战斗管线,本组件只渲染与派发手势。
// 视觉语言沿用既有卡片:.card / .card-title / .gx-rule,零图片零依赖。

const t = useTowers()
const ui = useUi()

onMounted(() => t.ensureDaily())

const rows = computed(() =>
  TOWERS.map((def) => {
    const s = t.progress[def.id]
    const active = t.session?.towerId === def.id
    return { def, top: s?.topFloor ?? 0, daily: s?.dailyTop ?? 0, battles: s?.battles ?? 0, active, floor: active ? (t.session?.floor ?? 0) : 0 }
  })
)

const activeRow = computed(() => rows.value.find((r) => r.active) ?? null)

/** 战斗反馈:只显示当前在爬那座塔的最近一战 */
const feedback = computed(() => {
  const fb = t.lastFeedback
  if (!fb || !activeRow.value || fb.towerId !== activeRow.value.def.id) return null
  return fb
})

/** 一座塔的产出简写(用于列表里一句话说明「打它出什么」) */
function rewardBrief(def: TowerDef): string {
  switch (def.rewardKind) {
    case 'all': return '经验 · 金币 · 宝石 · 灵石'
    case 'stone': return '灵石'
    case 'gem': return '每 3 层 1 颗 2 级宝石'
    case 'read': return '阅历'
    case 'sword': return '收益 ×6 · 无掉落'
    default: return ''
  }
}

function gateHint(id: string): string {
  const g = canChallengeTower(id)
  return g.ok ? '' : g.reason
}

function enter(id: string) {
  playSfx('click')
  const r = beginTowerRunOf(id)
  if (!r.ok) ui.toast(r.reason, 'bad')
}

function fight() {
  playSfx('click')
  const id = activeRow.value?.def.id
  if (!id) return
  const fb = fightTowerFloorOf(id)
  if (!fb) return
  playSfx(fb.win ? (fb.firstClear ? 'breakthroughOk' : 'eventPick') : 'breakthroughFail')
}

function retreat() {
  playSfx('click')
  retreatTowerRunOf()
}

/** 一战反馈文案:胜写实得,败写退回 */
function feedbackText(): string {
  const fb = feedback.value
  if (!fb) return ''
  if (!fb.win) return `第 ${fb.floor} 层未破,退回第 ${fb.retreatedTo ?? 1} 层重整 —— 不折分毫`
  const parts: string[] = []
  if (fb.reward.expSecs > 0) parts.push('经验')
  if (fb.reward.coin > 0) parts.push(`金币 +${fb.reward.coin}`)
  if (fb.reward.read > 0) parts.push(`阅历 +${fb.reward.read}`)
  if (fb.stone > 0) parts.push(`灵石 +${fb.stone}`)
  if (fb.gemGained) parts.push('宝石 1 颗')
  if (fb.equipGained) parts.push('守将遗下装备一件')
  const tail = parts.length ? ` · ${parts.join(' · ')}` : ''
  return fb.firstClear ? `首通第 ${fb.floor} 层!${tail}` : `再破第 ${fb.floor} 层${tail}`
}
</script>

<template>
  <section class="card border-sunset/30" data-block="towers">
    <div class="flex items-center justify-between">
      <h3 class="card-title">五塔 · 挑战</h3>
      <span class="text-[10px] text-ink/40">层数有限 · 奖励固定</span>
    </div>
    <div class="gx-rule" />

    <p class="text-[10px] leading-relaxed text-ink/45">
      五座玩法塔与镇虚无尽塔共用同一套战斗;通关层数是永久进度,败阵退回本塔最高层重整。
    </p>

    <!-- 在爬:当前层 + 开战 / 收塔 -->
    <template v-if="activeRow">
      <div class="flex items-center justify-between">
        <span class="text-sm text-sunset-soft">{{ activeRow.def.name }}</span>
        <span class="flex items-center gap-1.5 text-[10px] text-ink/45">
          <CountMeter :value="activeRow.floor" :max="activeRow.def.maxFloor" variant="bar" :label="`${activeRow.def.name}层数`" />
          <template v-if="activeRow.def.resetRule === 'battles'"> · 门票 {{ t.trialTickets }}</template>
        </span>
      </div>

      <p
        v-if="feedback"
        :key="feedback.at"
        class="log-line rounded border px-2 py-1 text-[11px]"
        :class="feedback.win
          ? 'border-breeze/30 bg-midnight/20 text-breeze/90'
          : 'border-sunset/30 bg-sunset/10 text-sunset-soft/80'"
      >{{ feedbackText() }}</p>

      <div class="flex gap-2">
        <button class="btn btn-primary flex-1 !text-xs" @click="fight">开战</button>
        <button class="btn !text-xs" @click="retreat">收塔</button>
      </div>
    </template>

    <!-- 未爬:五塔列表 -->
    <div v-else class="space-y-1">
      <div
        v-for="r in rows" :key="r.def.id"
        class="rounded border border-hairline px-2 py-1.5"
      >
        <div class="flex items-center justify-between">
          <span class="text-xs text-sunset-soft">{{ r.def.name }}</span>
          <CountMeter :value="r.top" :max="r.def.maxFloor" variant="bar" :label="`${r.def.name}最高层`" />
        </div>
        <div class="text-[10px] text-ink/45">{{ r.def.desc }}</div>
        <div class="mt-0.5 flex items-center justify-between gap-2">
          <span class="min-w-0 truncate text-[10px]" :class="gateHint(r.def.id) ? 'text-sunset-soft/70' : 'text-ink/35'">
            <template v-if="gateHint(r.def.id)">{{ gateHint(r.def.id) }}</template>
            <template v-else-if="r.def.resetRule === 'daily-free'">今日已登 {{ r.daily }} 层</template>
            <template v-else-if="r.def.resetRule === 'battles'"><CountMeter class="mr-0.5" :value="r.battles" :max="TRIAL_TOWER_MAX_BATTLES" variant="bar" :label="`${r.def.name}场次`" /> · 门票 {{ t.trialTickets }}</template>
            <template v-else>{{ rewardBrief(r.def) }}</template>
          </span>
          <button class="btn shrink-0 btn-xs" @click="enter(r.def.id)">登塔</button>
        </div>
      </div>
      <p class="text-[10px] leading-relaxed text-ink/40">
        {{ TOWER_DIFFICULTY_NOTES.before162 }}{{ TOWER_DIFFICULTY_NOTES.after162 }}
      </p>
    </div>
  </section>
</template>
