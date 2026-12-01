<script setup lang="ts">
import { computed, ref } from 'vue'
import { useEndgame } from '@/stores/endgame'
import { useInventory } from '@/stores/inventory'
import { useUi } from '@/stores/ui'
import { usePlayer } from '@/stores/player'
import { SOUL_TYPES, SOUL_SLOTS, soulGradeDef, soulMods, soulName } from '@/data/souls'
import { previewSoul } from '@/core/soulForge'
import { refineEquipment } from '@/core/soulService'
import { templateDef } from '@/data/equipment'
import { statLabel, statValueText } from '@/utils/statFormat'
import { endgameUnlocked } from '@/core/expedition'
import QualityTag from '@/components/QualityTag.vue'
import CountMeter from '@/components/CountMeter.vue'
import InkEmpty from '@/components/InkEmpty.vue'
import ContentMotif from '@/components/ContentMotif.vue'
import { contentMotif } from '@/data/contentArt'

const eg = useEndgame()
const inv = useInventory()
const ui = useUi()
const player = usePlayer()

const tab = ref<'wear' | 'forge'>('wear')
const pending = ref<string | null>(null)

const unlocked = computed(() => endgameUnlocked())
const worn = computed(() => eg.activeSouls())
const candidates = computed(() => inv.items.filter((i) => !Object.values(inv.equipped).includes(i.uid)))

function wear(uid: string) {
  const r = eg.wearSoul(uid)
  if (!r.ok) ui.toast(r.reason, 'bad')
}
function takeOff(uid: string) { eg.removeSoul(uid) }
function dissolve(uid: string) {
  if (pending.value !== uid) { pending.value = uid; ui.toast('再点一次即散去(不可逆)', 'info'); return }
  eg.dissolveSoul(uid)
  pending.value = null
  ui.toast('形意已散', 'info')
}
function refine(uid: string) {
  if (pending.value !== uid) { pending.value = uid; ui.toast('再点一次即烧毁原器(不可逆)', 'info'); return }
  const r = refineEquipment(uid)
  pending.value = null
  if (!r.ok) ui.toast(r.reason, 'bad')
}
function previewOf(uid: string) {
  const it = inv.items.find((i) => i.uid === uid)
  return it ? previewSoul(it) : null
}
</script>

<template>
  <div class="space-y-4">
    <section class="card text-center">
      <div class="text-xs text-ink/50">道源</div>
      <div class="text-xl text-sunset-soft">{{ eg.daoSource }}</div>
      <p v-if="!unlocked" class="mt-1 text-[10px] text-sunset-soft">未至真仙,尚不能凝形意</p>
    </section>

    <div class="flex gap-2">
      <button class="btn flex-1" :class="tab === 'wear' && 'btn-primary'" @click="tab = 'wear'">已凝形意</button>
      <button class="btn flex-1" :class="tab === 'forge' && 'btn-primary'" @click="tab = 'forge'">凝炼台</button>
    </div>

    <template v-if="tab === 'wear'">
      <section class="card text-xs">
        <div class="text-sunset-soft">何谓器魂</div>
        <p class="leading-relaxed text-ink/50">
          销毁一件器物,凝出它词条方向的「一缕形意」。定型只看方向不看数值 ——
          凡品短剑与神品长剑,走的都是「锋」这一路。
          形意是**叠加**上去的一层路数:装备照常作数。槽位只有 {{ SOUL_SLOTS }} 道,而类型有 {{ SOUL_TYPES.length }} 类,必舍其三。
        </p>
      </section>

      <section class="card">
        <div class="flex items-center justify-between text-xs">
          <span class="flex items-center gap-1.5">
            <span class="text-sunset-soft">形意槽</span>
            <CountMeter :value="worn.length" :max="SOUL_SLOTS" label="形意槽已装" />
          </span>
          <span class="text-ink/40">{{ player.activeTitle?.name ?? '' }}</span>
        </div>
        <div v-for="s in worn" :key="s.uid" class="flex items-center justify-between text-sm">
          <span class="flex min-w-0 items-center gap-1.5">
            <span
              v-if="contentMotif('soul', s.type)"
              class="grid h-5 w-5 shrink-0 place-items-center rounded border border-hairline-strong bg-canvas-card/60"
              :style="{ color: soulGradeDef(s.grade).color }"
            >
              <ContentMotif :name="contentMotif('soul', s.type)!" :size="14" />
            </span>
            <span :style="{ color: soulGradeDef(s.grade).color }">{{ soulName(s) }}</span>
          </span>
          <button class="btn btn-xs" @click="takeOff(s.uid)">卸下</button>
        </div>
        <div v-for="s in worn" :key="'m' + s.uid" class="flex flex-wrap gap-x-2 text-[10px] text-sunset/80">
          <span v-for="(v, k) in soulMods(s)" :key="k">{{ statLabel(String(k)) }} {{ statValueText(String(k), v as number) }}</span>
        </div>
        <InkEmpty v-if="!worn.length" text="尚无装配。" />
      </section>

      <section v-if="eg.souls.length" class="card">
        <div class="text-xs text-sunset-soft">散置形意(未装配)</div>
        <div v-for="s in eg.souls.filter(x => !eg.equippedSouls.includes(x.uid))" :key="s.uid" class="flex items-center justify-between text-sm">
          <span class="flex min-w-0 items-center gap-1.5">
            <span
              v-if="contentMotif('soul', s.type)"
              class="grid h-5 w-5 shrink-0 place-items-center rounded border border-hairline-strong bg-canvas-card/60"
              :style="{ color: soulGradeDef(s.grade).color }"
            >
              <ContentMotif :name="contentMotif('soul', s.type)!" :size="14" />
            </span>
            <span :style="{ color: soulGradeDef(s.grade).color }">{{ soulName(s) }}</span>
          </span>
          <span class="flex gap-1">
            <button class="btn btn-xs" @click="wear(s.uid)">装配</button>
            <button class="btn btn-xs" :class="pending === s.uid && '!text-sunset-soft'" @click="dissolve(s.uid)">散去</button>
          </span>
        </div>
      </section>
    </template>

    <template v-else>
      <section class="card text-xs text-ink/50">
        凝炼需 20 道源,并**销毁原器**。已装备的器物不在此列。
      </section>
      <div v-for="it in candidates.slice(0, 20)" :key="it.uid" class="card">
        <div class="flex items-center justify-between text-sm">
          <span class="flex items-center gap-1">{{ templateDef(it.templateId).name }} <QualityTag :rank="it.qualityRank" :sign="it.sign" /></span>
          <button class="btn btn-xs" :class="pending === it.uid && '!text-sunset-soft'" :disabled="!unlocked" @click="refine(it.uid)">凝炼</button>
        </div>
        <div v-if="previewOf(it.uid)" class="text-[11px] text-ink/50">
          <span v-if="previewOf(it.uid)!.type" class="inline-flex items-center gap-1">
            <span
              v-if="contentMotif('soul', previewOf(it.uid)!.type!.id)"
              class="grid h-4 w-4 shrink-0 place-items-center rounded"
              :style="{ color: soulGradeDef(previewOf(it.uid)!.gradeRank).color }"
            >
              <ContentMotif :name="contentMotif('soul', previewOf(it.uid)!.type!.id)!" :size="12" />
            </span>
            将成:{{ previewOf(it.uid)!.type!.name }}
          </span>
          <span v-else class="text-ink/40">词条无方向,凝不出形意</span>
          <span class="ml-2 text-ink/40">品阶 {{ soulGradeDef(previewOf(it.uid)!.gradeRank).name }}</span>
        </div>
      </div>
      <InkEmpty v-if="!candidates.length" text="行囊空空 —— 暂无可用以凝炼的器物。" class="card" />
    </template>
  </div>
</template>
