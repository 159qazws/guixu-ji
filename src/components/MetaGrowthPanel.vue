<script setup lang="ts">
import { computed, ref } from 'vue'
import { useUi } from '@/stores/ui'
import { useSettings } from '@/stores/settings'
import { useMeta } from '@/stores/meta'
import { metaEnabled } from '@/core/metagrowth'
import { attachmentLabel } from '@/core/mail/attachments'
import GlyphIcon from '@/components/GlyphIcon.vue'
import ScripturePanel from '@/components/ScripturePanel.vue'

/**
 * P3 长线成长面板(修行簿 / 传承 / 收集总目标 / 里程碑纪元)。
 *
 * 只读 useMeta().view(唯一出口 core/metagrowth 现算),不自行遍历数据表。
 * 加成走 player 的 mods 注入唯一出口 —— 面板只做「展示 + 纪元领奖」两件事,
 * 领奖经一封本地邮件投递(复用邮件领取出口)。
 * 动效:进度条过渡只在「系统未减动效 且 游戏内未关特效」时启用,否则瞬时到位。
 */
const ui = useUi()
const settings = useSettings()
const meta = useMeta()

const on = computed(() => metaEnabled())
const view = computed(() => meta.view)

/** 本档进度百分比(距下一级;满级 100) */
const levelPct = computed(() => {
  const v = view.value
  if (v.expToNext === null) return 100
  const base = v.levelDef?.exp ?? 0
  const span = (v.expToNext ?? 0) + (v.exp - base)
  if (span <= 0) return 0
  return Math.min(100, Math.round(((v.exp - base) / span) * 100))
})

/** 动效是否可用:系统 prefers-reduced-motion 与游戏内减动效开关双降级 */
const motionOk = computed(() => {
  if (settings.reduceFx) return false
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return !window.matchMedia('(prefers-reduced-motion: reduce)').matches
  }
  return true
})

/** 词条键 → 展示名(仅本系统用到的键) */
const MOD_LABELS: Record<string, string> = {
  attackPct: '攻击', defensePct: '防御', hpPct: '气血', critRate: '暴击',
  dropRate: '掉落', luck: '气运', cultivationSpeed: '修速', breakthroughRate: '破境'
}
function modText(mods: Record<string, number>): string {
  const parts: string[] = []
  for (const [k, v] of Object.entries(mods)) {
    const label = MOD_LABELS[k] ?? k
    parts.push(`${label} +${Math.round((v as number) * 1000) / 10}%`)
  }
  return parts.join(' · ') || '暂无'
}

const busy = ref(false)
function doClaim(id: string) {
  busy.value = true
  try {
    const r = meta.claimEra(id)
    if (!r.ok) { ui.toast(r.reason || '领取未果', 'bad'); return }
    ui.toast('纪元结算已入邮箱,请前往领取', 'good')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div v-if="on" class="space-y-3" data-meta-panel>
    <!-- 修行簿:等级 + 进度 + 当前词条 -->
    <section class="card border-sunset/45" data-meta-level="1">
      <div class="flex items-center justify-between gap-2">
        <div class="min-w-0">
          <div class="flex items-center gap-1.5">
            <GlyphIcon name="star" :size="14" />
            <span class="text-sm text-sunset-soft">修行簿 · {{ view.levelName }}</span>
          </div>
          <div class="mt-0.5 text-[11px] text-ink/55">账号阅历,跨世累计,不随转世清零。</div>
        </div>
        <span class="shrink-0 rounded bg-sunset/15 px-1.5 py-0.5 text-[10px] text-sunset-soft">
          Lv {{ view.level }}
        </span>
      </div>
      <div class="mt-2 h-2 w-full overflow-hidden rounded-full bg-canvas-card/70">
        <div
          class="h-full rounded-full bg-sunset/70"
          :class="motionOk ? 'transition-all duration-500' : ''"
          :style="{ width: levelPct + '%' }"
        />
      </div>
      <div class="mt-1 flex justify-between text-[10px] text-ink/45">
        <span>累计阅历 {{ view.exp }}</span>
        <span>{{ view.expToNext === null ? '已至满级' : `距下一级 ${view.expToNext}` }}</span>
      </div>
      <div class="mt-1 text-[11px] text-ink/60">等级加成:{{ modText(view.levelMods) }}</div>
    </section>

    <!-- 传承阶 -->
    <section class="card" data-meta-prestige="1">
      <div class="flex items-center justify-between gap-2">
        <span class="text-sm text-sunset-soft">传承 · {{ view.prestigeTier }} 阶</span>
        <span class="text-[10px] text-ink/45">转世 × 道果 双维派生</span>
      </div>
      <div class="mt-1 text-[11px] text-ink/60">
        {{ view.prestigeDef ? `本阶加成:${modText(view.prestigeMods)}` : '尚未入传承——转世一次或凝出道果,即启此阶。' }}
      </div>
    </section>

    <!-- 破境记录:本世连渡/连败 + 生涯最高(跨世刻痕,不随转世清零) -->
    <section class="card" data-meta-records="1">
      <div class="flex items-center justify-between gap-2">
        <span class="text-sm text-sunset-soft">破境记录</span>
        <span class="text-[10px] text-ink/45">生涯最高跨世累计</span>
      </div>
      <div class="mt-2 grid grid-cols-2 gap-x-3 gap-y-2">
        <div data-meta-rec="curWin">
          <div class="text-[10px] text-ink/55">本世连渡</div>
          <div class="text-[13px]" :class="view.records.curWin > 0 ? 'text-breeze' : 'text-ink/40'">
            {{ view.records.curWin }} 次{{ view.records.curWin === 0 ? '(已断连)' : '' }}
          </div>
        </div>
        <div data-meta-rec="bestWin">
          <div class="text-[10px] text-ink/55">生涯最高连渡</div>
          <div class="text-[13px] text-breeze">{{ view.records.bestWin }} 次</div>
        </div>
        <div data-meta-rec="curFail">
          <div class="text-[10px] text-ink/55">本世连败</div>
          <div class="text-[13px]" :class="view.records.curFail > 0 ? 'text-sunset-soft' : 'text-ink/40'">
            {{ view.records.curFail }} 次
          </div>
        </div>
        <div data-meta-rec="bestFail">
          <div class="text-[10px] text-ink/55">生涯最长连败</div>
          <div class="text-[13px] text-sunset-soft">{{ view.records.bestFail }} 次</div>
        </div>
      </div>
      <!-- 道基铭刻:最近一次渡劫留下的评语(纯身份记录,不挂任何加成) -->
      <div v-if="view.records.epitaph" class="mt-2 flex items-center gap-2 border-t border-hairline-strong/40 pt-2" data-meta-rec="epitaph">
        <span class="text-[10px] text-ink/55">道基铭刻</span>
        <span class="font-kai text-[13px] tracking-[0.2em] text-twilight">{{ view.records.epitaph }}</span>
      </div>
    </section>

    <!-- 破境谱:走过的境界(跨世保留) —— 逐格点亮,四档里程碑并进唯一加成出口 -->
    <section class="card" data-meta-codex="1">
      <div class="flex items-center justify-between gap-2">
        <span class="text-sm text-sunset-soft">破境谱</span>
        <span class="text-[10px] text-ink/45">{{ view.codex.seen }}/{{ view.codex.total }} 境</span>
      </div>
      <div class="mt-2 grid grid-cols-4 gap-1">
        <span
          v-for="row in view.codex.rows" :key="row.major"
          class="rounded border px-1 py-1 text-center text-[10px] leading-tight"
          :class="row.seen ? 'border-sunset-soft/60 bg-hairline text-ink/85' : 'border-hairline-strong bg-canvas/50 text-ink/30'"
          :data-codex-realm="row.major"
        >{{ row.name }}</span>
      </div>
      <div class="mt-2 space-y-0.5">
        <div
          v-for="t in view.codex.tiers" :key="t.def.need"
          class="flex items-center justify-between text-[10px]"
          :class="t.reached ? 'text-breeze/85' : 'text-ink/40'"
        >
          <span>{{ t.def.name }} · 点亮 {{ t.def.need }} 境</span>
          <span>{{ modText(t.def.mods) }}</span>
        </div>
      </div>
    </section>

    <!-- 收集总目标 -->
    <section class="card" data-meta-collection="1">
      <div class="text-sm text-sunset-soft">收集总目标</div>
      <div
        v-for="row in view.collection"
        :key="row.category"
        class="mt-2"
        :data-meta-collect="row.category"
      >
        <div class="flex justify-between text-[10px] text-ink/55">
          <span>{{ row.name }}</span>
          <span>{{ row.seen }} / {{ row.total }}</span>
        </div>
        <div class="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-canvas-card/70">
          <div
            class="h-full rounded-full bg-sunset/60"
            :class="motionOk ? 'transition-all duration-500' : ''"
            :style="{ width: Math.round(row.ratio * 100) + '%' }"
          />
        </div>
      </div>
      <div class="mt-2 text-[11px] text-ink/60">已达成加成:{{ modText(view.collectionMods) }}</div>
    </section>

    <!-- 藏书阁:典籍收集 + 研读(独立卡片,自成一段) -->
    <ScripturePanel />

    <!-- 里程碑纪元 -->
    <section class="card" data-meta-eras="1">
      <div class="text-sm text-sunset-soft">里程碑纪元</div>
      <div
        v-for="row in view.eras"
        :key="row.era.id"
        class="flex items-center justify-between gap-2 border-t border-hairline/40 py-1.5 first:border-t-0"
        :data-meta-era="row.era.id"
      >
        <div class="min-w-0">
          <div class="text-[11px]" :class="row.reached ? 'text-sunset-soft' : 'text-ink/50'">
            {{ row.era.name }}
          </div>
          <div class="truncate text-[10px] text-ink/45">
            需 Lv{{ row.era.minLevel }} · {{ row.era.goal.name }} ·
            {{ row.era.reward.map((a) => attachmentLabel(a)).join(' · ') || '——' }}
          </div>
        </div>
        <button
          v-if="!row.claimed && row.reached"
          class="btn btn-xs shrink-0"
          :disabled="busy"
          @click="doClaim(row.era.id)"
        >领取</button>
        <span v-else-if="row.claimed" class="shrink-0 text-[10px] text-ink/40">已领</span>
        <span v-else class="shrink-0 text-[10px] text-ink/35">未达</span>
      </div>
    </section>
  </div>
</template>
