<script setup lang="ts">
/**
 * 丹药详情弹窗(自 CultivationView 拆出)。
 *
 * 点「以药辅道」的丹药先看详情,窗内点「服用」才真扣丹 —— 功效一律从 data/pills 的
 * instant / buffId 直读并回查 data/buffs,与结算 core/pillService.usePill 同一份数据,
 * 不另写一套文案。三条退出路(遮罩 / 关闭 / 再想想)与指引弹窗同一套。
 */
import { computed } from 'vue'
import type { PillDef } from '@/types'
import { useInventory } from '@/stores/inventory'
import { usePill } from '@/core/pillService'
import { buffDef } from '@/data/buffs'
import { pillDef, pillEffectText } from '@/data/pills'
import { qualityByRank } from '@/data/qualities'

const inv = useInventory()
/** 当前展开详情的丹药 id;null = 窗关着 */
const detailPillId = defineModel<string | null>('pillId', { default: null })

const detailPill = computed(() => {
  const def = detailPillId.value ? pillDef(detailPillId.value) : undefined
  if (!def) return null
  return {
    def,
    count: inv.pills[def.id] ?? 0,
    quality: qualityByRank(def.quality),
    effect: pillEffectText(def),
    guide: pillGuideText(def)
  }
})

/** 服用指导:何时服最划算、有哪些忌讳 */
function pillGuideText(def: PillDef): string {
  if (def.kind === 'buff' && def.buffId && buffDef(def.buffId)) {
    return '闭关参悟、历练、战斗前服下最划算;同类状态以续时计、不叠层,别等快过期才补。'
  }
  const ins = def.instant
  if (ins?.healPct) return '宜在战斗或战后气血见底时服用;气血充盈时服只是白耗一枚。'
  if (ins?.expSecs) return '宜在临门突破前服:修为到顶即可进阶,免得被本级上限截掉。'
  if (ins?.qiPct) return '宜在灵气将尽、需连续出手时服,回灵即刻入账。'
  return '任意时刻可服。'
}

function closePillDetail() {
  detailPillId.value = null
}

function confirmUsePill() {
  const id = detailPillId.value
  if (!id) return
  usePill(id)
  detailPillId.value = null
}
</script>

<template>
  <Transition name="dialog">
    <div
      v-if="detailPill"
      class="fixed inset-0 z-40 flex items-center justify-center bg-black/80 p-4"
      data-pill-detail="1"
      @click.self="closePillDetail"
    >
      <div class="dialog-card card max-h-[82vh] w-full max-w-sm overflow-y-auto">
        <div class="flex items-center justify-between">
          <h3 class="card-title">丹药详情 · {{ detailPill.def.name }}</h3>
          <button class="btn btn-xs" data-close-pill="1" @click="closePillDetail">关闭</button>
        </div>

        <div class="flex flex-wrap items-center gap-1.5 text-[10px]">
          <span
            class="rounded border px-1"
            :style="{
              color: detailPill.quality.color,
              borderColor: `${detailPill.quality.color}66`,
              background: `${detailPill.quality.color}1a`
            }"
          >{{ detailPill.quality.name }}</span>
          <span class="text-ink/45">{{ detailPill.def.kind === 'buff' ? '持续丹' : '瞬时丹' }}</span>
          <span class="text-ink/45">存 {{ detailPill.count }} 枚</span>
        </div>

        <div class="space-y-0.5 text-[11px]">
          <div class="text-ink/45">功效</div>
          <div class="leading-relaxed text-ink/75">{{ detailPill.def.desc }}</div>
          <div class="text-ink/45">具体效果</div>
          <div class="leading-relaxed text-ink/75">{{ detailPill.effect }}</div>
          <div class="text-ink/45">服用指导</div>
          <div class="leading-relaxed text-ink/75">{{ detailPill.guide }}</div>
        </div>

        <p class="text-[9px] leading-relaxed text-ink/35">
          以上要点仅在服用本丹时适用;服用即从行囊扣 1 枚,不可返还。
        </p>

        <div class="flex gap-1.5">
          <button class="btn btn-primary flex-1 btn-sm" data-use-pill="1" @click="confirmUsePill">
            服用(存 {{ detailPill.count }})
          </button>
          <button class="btn btn-sm" data-close-pill="1" @click="closePillDetail">再想想</button>
        </div>
      </div>
    </div>
  </Transition>
</template>
