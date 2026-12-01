<script setup lang="ts">
import { computed, ref } from 'vue'
import { usePlayer } from '@/stores/player'
import { useUi } from '@/stores/ui'
import { petDef } from '@/data/pets'
import {
  PET_EXPEDITIONS, expeditionBonus, expeditionDef, expeditionEggChance
} from '@/data/petExpedition'
import { materialDef } from '@/data/materials'
import { realmDef } from '@/data/realms'
import { fmtDuration, fmtG } from '@/utils/format'

/**
 * 灵兽远征队:把家里的兽派出去走一趟。
 * 只产材料 / 灵石 / 兽卵 —— 不产任何战斗词条,加成路径仍只有 petMods 一条。
 */
const props = defineProps<{ nowTick: number }>()

const player = usePlayer()
const ui = useUi()

/** 当前选中的远征(空串 = 还没选) */
const pickedId = ref('')
/** 当前勾选的兽 */
const picked = ref<string[]>([])

const active = computed(() => {
  const st = player.petExpedition
  if (!st) return null
  const def = expeditionDef(st.defId)
  if (!def) return null
  return {
    def,
    left: Math.max(0, st.endsAt - props.nowTick),
    ready: props.nowTick >= st.endsAt,
    names: st.petIds.map((id) => petDef(id)?.name ?? id)
  }
})

const idlePets = computed(() =>
  player.idlePets().map((id) => petDef(id)).filter((p): p is NonNullable<typeof p> => !!p)
)

const pickedDef = computed(() => expeditionDef(pickedId.value))

const bonus = computed(() => expeditionBonus(picked.value.map((id) => {
  const def = petDef(id)
  return { quality: def?.quality ?? 1, rank: player.petRankOf(id), level: player.petLevelOf(id) }
})))

const previewDrops = computed(() =>
  pickedDef.value ? pickedDef.value.baseDrops + Math.floor(bonus.value / 4) : 0
)

const previewEgg = computed(() =>
  pickedDef.value ? expeditionEggChance(pickedDef.value, bonus.value) : 0
)

function choose(defId: string) {
  if (active.value) return
  const def = expeditionDef(defId)
  if (!def) return
  if (player.major < def.minMajor) {
    ui.toast(`需${realmDef(def.minMajor).name}境方可遣队`, 'bad')
    return
  }
  pickedId.value = pickedId.value === defId ? '' : defId
  picked.value = []
}

function toggle(id: string) {
  const def = pickedDef.value
  if (!def) return
  if (picked.value.includes(id)) {
    picked.value = picked.value.filter((x) => x !== id)
    return
  }
  if (picked.value.length >= def.slots) {
    ui.toast(`至多派 ${def.slots} 只兽`, 'bad')
    return
  }
  picked.value = [...picked.value, id]
}

function send() {
  const def = pickedDef.value
  if (!def) { ui.toast('先选一条去路', 'bad'); return }
  const r = player.sendExpedition(def.id, picked.value)
  if (!r.ok) { ui.toast(r.reason, 'bad'); return }
  ui.toast(`${def.name}:遣队出山`, 'good')
  pickedId.value = ''
  picked.value = []
}

function claim() {
  const r = player.claimExpedition(props.nowTick)
  if (!r.ok) { ui.toast(r.reason, 'bad'); return }
  const reward = r.reward!
  const parts = Object.entries(reward.materials)
    .map(([id, n]) => `${materialDef(id)?.name ?? id}×${n}`)
  ui.toast(
    `远征归来:${parts.length ? parts.join('、') : '空手'} · 灵石 ${fmtG(reward.stone)}`,
    'good'
  )
}

function recall() {
  if (player.recallExpedition()) ui.toast('队伍已召回,这趟白跑了', 'info')
}
</script>

<template>
  <section class="card border-sunset/40" data-pet-expedition="1">
    <div class="flex items-center justify-between">
      <span class="text-sm text-sunset-soft">灵兽远征</span>
      <span class="text-[10px] text-ink/40">同时只容一队在外</span>
    </div>
    <p class="mt-1 text-[10px] text-ink/45">
      闲着也是闲着。派出去跑一趟,回来带材料 —— 不带战力,家底还是那几条加成。
    </p>

    <!-- 在外的一队 -->
    <div v-if="active" class="mt-2 rounded border border-sunset/40 p-2" data-expedition-active="1">
      <div class="flex items-center justify-between gap-2">
        <span class="text-sm text-ink">{{ active.def.name }}</span>
        <span class="text-xs" :class="active.ready ? 'text-sunset-soft' : 'text-ink/50'">
          {{ active.ready ? '已归,待领取' : `尚需 ${fmtDuration(active.left / 1000)}` }}
        </span>
      </div>
      <div class="mt-1 text-[10px] text-ink/45">同行:{{ active.names.join('、') }}</div>
      <div class="mt-2 flex gap-2">
        <button v-if="active.ready" class="btn btn-xs" data-expedition-claim="1" @click="claim">领取</button>
        <button v-else class="btn btn-xs" data-expedition-recall="1" @click="recall">召回</button>
      </div>
    </div>

    <!-- 挑选去路 -->
    <template v-else>
      <div class="mt-2 flex flex-col gap-1">
        <button
          v-for="d in PET_EXPEDITIONS"
          :key="d.id"
          class="flex items-center justify-between rounded border px-2 py-1 text-left"
          :class="pickedId === d.id ? 'border-sunset/60 bg-sunset/10' : 'border-ink/10'"
          :data-expedition="d.id"
          @click="choose(d.id)"
        >
          <span class="min-w-0">
            <span class="text-xs text-ink">{{ d.name }}</span>
            <span class="ml-1 text-[10px] text-ink/40">{{ d.hours }} 时辰 · {{ d.slots }} 位</span>
          </span>
          <span class="shrink-0 text-[10px]" :class="player.major >= d.minMajor ? 'text-ink/45' : 'text-sunset-soft/70'">
            {{ player.major >= d.minMajor ? '可遣' : `${realmDef(d.minMajor).name}境` }}
          </span>
        </button>
      </div>

      <!-- 选兽 -->
      <template v-if="pickedDef">
        <div class="mt-2 text-[10px] text-ink/45">
          {{ pickedDef.desc }} 已选 {{ picked.length }}/{{ pickedDef.slots }}
        </div>
        <div v-if="idlePets.length" class="mt-1 flex flex-wrap gap-1">
          <button
            v-for="p in idlePets"
            :key="p.id"
            class="btn btn-xs"
            :class="picked.includes(p.id) ? 'border-sunset/60' : ''"
            :data-expedition-pet="p.id"
            @click="toggle(p.id)"
          >
            {{ p.name }}
          </button>
        </div>
        <div v-else class="mt-1 text-[10px] text-ink/40">家里的兽都在随行或已在路上,先遣返一只。</div>
        <div class="mt-1 text-[10px] text-ink/50">
          队伍贡献 {{ bonus }} · 预计材料 {{ previewDrops }} 件
          <span v-if="previewEgg > 0">· 兽卵 {{ Math.round(previewEgg * 100) }}%</span>
        </div>
        <button class="btn btn-xs mt-2" data-expedition-send="1" @click="send">遣队</button>
      </template>
    </template>
  </section>
</template>
