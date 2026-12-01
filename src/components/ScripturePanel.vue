<script setup lang="ts">
import { computed, ref } from 'vue'
import { useUi } from '@/stores/ui'
import { useMeta } from '@/stores/meta'
import { usePlayer } from '@/stores/player'
import { SCRIPTURES, scriptureDef, type ScriptureDef } from '@/data/scriptures'
import { copyPriceOf, studyCheck } from '@/core/scriptures'
import { realmDef } from '@/data/realms'
import { gnValue } from '@/utils/gnum'
import GlyphIcon from '@/components/GlyphIcon.vue'

/**
 * 藏书阁(典籍收集 + 研读)。
 *
 * 只读 useMeta 的 scriptures / studiedScriptures 与 player.major;
 * 「能不能研读」一律问 core/scriptures 的唯一判定(不自算门槛);
 * 誊抄价一律问 core/scriptures 的 copyPriceOf(灵石走 stoneByTier 唯一尺度)。
 * 研读所得的词条经 metaProviderMods 唯一合并出口注入面板 —— 本面板只展示「读了什么」,不落地加成。
 */
const ui = useUi()
const meta = useMeta()
const player = usePlayer()

const MOD_LABELS: Record<string, string> = {
  attackPct: '攻击', defensePct: '防御', hpPct: '气血', critRate: '暴击', critDamage: '暴伤',
  luck: '气运', cultivationSpeed: '修速', dropRate: '掉落', damageReduction: '减伤',
  armorPen: '破防', speed: '身法'
}
function modText(def: ScriptureDef): string {
  const parts: string[] = []
  for (const [k, v] of Object.entries(def.mods)) {
    parts.push(`${MOD_LABELS[k] ?? k} +${Math.round((v as number) * 1000) / 10}%`)
  }
  return parts.join(' · ') || '——'
}

const owned = computed(() => new Set(meta.scriptures))
const studied = computed(() => new Set(meta.studiedScriptures))

/** 逐部典籍的当下状态:可收集 / 可研读 / 已研读,附缘由 */
const rows = computed(() =>
  SCRIPTURES.map((def) => {
    const isOwned = owned.value.has(def.id)
    const isStudied = studied.value.has(def.id)
    const check = studyCheck(def, {
      major: player.major, owned: meta.scriptures, studied: meta.studiedScriptures
    })
    return {
      def,
      isOwned,
      isStudied,
      canStudy: check.ok,
      studyReason: check.reason,
      price: Math.round(gnValue(copyPriceOf(def))),
      prereqName: def.prereq ? scriptureDef(def.prereq)?.name ?? def.prereq : ''
    }
  })
)

const studiedCount = computed(() => meta.studiedScriptures.length)

const busy = ref(false)
function doCopy(id: string) {
  busy.value = true
  try {
    const r = meta.copyScripture(id)
    if (!r.ok) { ui.toast(r.reason || '誊抄未果', 'bad'); return }
    ui.toast('誊抄得典,已入阁', 'good')
  } finally { busy.value = false }
}
function doStudy(id: string) {
  busy.value = true
  try {
    const r = meta.studyScripture(id)
    if (!r.ok) { ui.toast(r.reason || '研读未成', 'bad'); return }
    ui.toast('研读既成,道行微进', 'good')
  } finally { busy.value = false }
}
</script>

<template>
  <section class="card" data-scripture-panel="1">
    <div class="flex items-center justify-between gap-2">
      <div class="flex items-center gap-1.5">
        <GlyphIcon name="scroll" :size="14" />
        <span class="text-sm text-sunset-soft">藏书阁</span>
      </div>
      <span class="shrink-0 rounded bg-sunset/15 px-1.5 py-0.5 text-[10px] text-sunset-soft">
        已读 {{ studiedCount }} / {{ rows.length }}
      </span>
    </div>
    <div class="mt-0.5 text-[11px] text-ink/55">典籍只从首领身上夺得,亦可于阁中以灵石誊抄;研读得一份常驻词条,跨世累积。</div>

    <div class="mt-2 space-y-2">
      <div
        v-for="row in rows"
        :key="row.def.id"
        class="rounded border border-hairline-strong/40 px-2 py-1.5"
        :data-scripture="row.def.id"
        :data-scripture-state="row.isStudied ? 'studied' : (row.isOwned ? 'owned' : 'none')"
      >
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <div class="flex items-center gap-1.5">
              <span class="text-[12px]" :class="row.isStudied ? 'text-sunset-soft' : (row.isOwned ? 'text-ink/85' : 'text-ink/50')">
                《{{ row.def.name }}》
              </span>
              <span class="rounded bg-hairline/50 px-1 text-[9px] text-ink/50">卷{{ row.def.volume }}</span>
              <span class="text-[9px] text-ink/40">{{ realmDef(row.def.minMajor).name }}起</span>
            </div>
            <div class="mt-0.5 text-[10px] text-ink/45">{{ row.def.origin }}</div>
            <div class="mt-0.5 text-[10px] text-breeze/80">研读得:{{ modText(row.def) }}</div>
            <div v-if="row.prereqName && !row.isStudied" class="mt-0.5 text-[10px] text-ink/40">前置:《{{ row.prereqName }}》</div>
            <div v-if="row.isStudied" class="mt-0.5 font-kai text-[10px] text-twilight/70">{{ row.def.note }}</div>
          </div>

          <div class="shrink-0 text-right">
            <span v-if="row.isStudied" class="text-[10px] text-sunset-soft">已研读</span>
            <template v-else-if="!row.isOwned">
              <button class="btn btn-xs" :disabled="busy" @click="doCopy(row.def.id)">誊抄 {{ row.price }}</button>
            </template>
            <template v-else>
              <button
                class="btn btn-primary btn-xs"
                :disabled="busy || !row.canStudy"
                :title="row.studyReason"
                @click="doStudy(row.def.id)"
              >研读</button>
              <div v-if="!row.canStudy" class="mt-0.5 text-[9px] text-ink/40">{{ row.studyReason }}</div>
            </template>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
