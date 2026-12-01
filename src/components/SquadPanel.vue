<script setup lang="ts">
import { computed } from 'vue'
import { useCompanions } from '@/stores/companions'
import { usePlayer } from '@/stores/player'
import { useUi } from '@/stores/ui'
import { artOf } from '@/data/art'
import { buildPlayerSnap } from '@/core/playerSnap'
import { COMPANION_DEPLOY_MAX, daoistDef, warriorUnitRatio } from '@/data/companions'
import { petDef, petUnitRatio } from '@/data/pets'
import { fmt } from '@/utils/format'
import { gnValue } from '@/utils/gnum'
import type { DaoistType } from '@/types'

// 编队:一套界面管两样人 —— 上阵的战神道侣 + 随行的灵兽。
//
// 为什么道侣与灵兽共用一屏:战场上他们是**同一种东西**(我方编队里的一格独立单位:
// 各有气血、会挨打、会出手),分两屏排只会让人忘了「一共能带几个」。
// 编排入口仍只有一处:道侣走上阵、灵兽走随行,底层各归各的 store ——
// 这里只是把两条既有入口并到眼前,不新造第二套编制。
//
// 数值**不在这里算**:预览整段取自 buildPlayerSnap()(面板真值 → 解算输入的唯一出口),
// 与真正开打时喂给引擎的是同一份快照。这里若另算一遍,迟早与实战漂移。

const comp = useCompanions()
const player = usePlayer()
const ui = useUi()

/** 实战快照:预览与开打同一份 —— 见 playerSnap 的文件头纪律 */
const snap = computed(() => buildPlayerSnap())

/** 主角一览(与编队对照着看,才读得出队友是主角的几成) */
const hero = computed(() => {
  const s = snap.value
  return {
    name: player.name || '我',
    atk: fmt(gnValue(s.attack)),
    def: fmt(gnValue(s.defense)),
    hp: fmt(gnValue(s.maxHp))
  }
})

/**
 * 队友的「折几成」标注:快照只交折算后的真值,不交比例,故按名字回查定义。
 * 找不到就返回 null(界面不编数字)。
 */
function ratioOf(name: string): number | null {
  for (const id of comp.deployed) {
    const st = comp.daoistStateOf(id)
    const def = daoistDef(id)
    if (st && def && st.mode === 'warrior' && def.name === name) return warriorUnitRatio(def, st)
  }
  if (player.petId) {
    const pd = petDef(player.petId)
    if (pd && pd.name === name) return petUnitRatio(pd)
  }
  return null
}

/** 我方编队预览(主角之外):名字 / 折几成 / 三维。取自快照,与实战逐字一致 */
const squadView = computed(() => (snap.value.squad ?? []).map((u) => {
  const r = ratioOf(u.name)
  return {
    name: u.name,
    icon: u.icon || u.name.slice(0, 1),
    ratio: r === null ? '' : `折主角 ${Math.round(r * 100)}%`,
    atk: fmt(gnValue(u.attack)),
    def: fmt(gnValue(u.defense)),
    hp: fmt(gnValue(u.maxHp))
  }
}))

/** 已激活的道侣:战神形态的可上阵(至多 2 位),女神形态走面板借力、不出战 */
const daoistRows = computed(() => comp.activeDaoists.map((st) => {
  const def = daoistDef(st.id)
  return {
    id: st.id,
    name: def?.name ?? st.id,
    mode: st.mode,
    deployed: comp.isDeployed(st.id)
  }
}))

/** 上阵的道侣数(只算战神形态 —— 与 playerSnap 的编队口径逐字一致) */
const deployedWarriors = computed(() => daoistRows.value.filter((r) => r.deployed && r.mode === 'warrior').length)

function toggleDaoist(id: string) {
  const on = comp.isDeployed(id)
  const r = comp.deployCompanion(id, !on)
  if (!r.ok) { ui.toast(r.reason, 'bad'); return }
  ui.toast(on ? '已下阵' : '已上阵', 'info')
}

function modeText(m: DaoistType) { return m === 'warrior' ? '战神' : '女神' }

/** 已收服的灵兽(未收服的不列 —— 拿不到的兽不该看起来像能带) */
const petRows = computed(() => player.ownedPetIds
  .map((id) => petDef(id))
  .filter((p): p is NonNullable<typeof p> => !!p)
  .map((p) => ({ id: p.id, name: p.name, following: player.petId === p.id })))

function togglePet(id: string) {
  if (player.petId === id) { player.setPet(''); ui.toast('灵兽已遣返', 'info'); return }
  if (!player.setPet(id)) { ui.toast('尚未收服此兽', 'bad'); return }
  ui.toast('灵兽随行,将随你上阵', 'good')
}

function art(kind: 'daoist' | 'pet', id: string): string | null { return artOf(kind, id) }
</script>

<template>
  <div class="space-y-2">
    <div class="px-1 text-[11px] text-ink/50">
      编队:上阵的战神道侣(至多 {{ COMPANION_DEPLOY_MAX }} 位)+ 随行灵兽(1 只)。
      他们与你并肩,各成一格独立单位 —— 会挨打、会出手。
    </div>

    <!-- 当前编队:上阵的到底是哪几位、各是什么成色,一眼看完 -->
    <div class="card">
      <div class="text-xs text-sunset-soft">当前编队</div>
      <div class="mt-1 space-y-1">
        <div class="flex items-center justify-between gap-2 text-xs">
          <span class="truncate">{{ hero.name }}(主角)</span>
          <span class="tnum shrink-0 text-[10px] text-ink/50">攻 {{ hero.atk }} · 防 {{ hero.def }} · 血 {{ hero.hp }}</span>
        </div>
        <div v-for="u in squadView" :key="u.name" class="flex items-center justify-between gap-2 text-xs">
          <span class="truncate">
            {{ u.name }}
            <span v-if="u.ratio" class="ml-1 text-[10px] text-sunset/80">{{ u.ratio }}</span>
          </span>
          <span class="tnum shrink-0 text-[10px] text-ink/50">攻 {{ u.atk }} · 防 {{ u.def }} · 血 {{ u.hp }}</span>
        </div>
        <div v-if="!squadView.length" class="text-[10px] text-ink/40">
          尚无队友 —— 在下面把道侣或灵兽排进来,他们就会随你上阵。
        </div>
      </div>
    </div>

    <!-- 战神道侣:只有战神形态出战,女神形态在「道侣」页借力给主角 -->
    <div class="card">
      <div class="flex items-baseline justify-between">
        <span class="text-xs">战神道侣</span>
        <span class="text-[10px] text-ink/40">{{ deployedWarriors }}/{{ COMPANION_DEPLOY_MAX }}</span>
      </div>
      <div v-if="daoistRows.length" class="mt-1 space-y-1">
        <div v-for="r in daoistRows" :key="r.id" class="flex items-center justify-between gap-2">
          <div class="flex min-w-0 items-center gap-2">
            <span class="art-avatar art-avatar-sm" :title="r.name">
              <img v-if="art('daoist', r.id)" class="art-avatar-img" loading="lazy" decoding="async" :src="art('daoist', r.id)!" :alt="r.name" />
              <template v-else>{{ r.name.slice(0, 1) }}</template>
            </span>
            <span class="truncate text-xs">{{ r.name }}</span>
            <span class="shrink-0 rounded px-1 text-[9px]"
                  :class="r.mode === 'warrior' ? 'bg-sunset/20 text-sunset-soft' : 'bg-hairline text-ink/50'">
              {{ modeText(r.mode) }}
            </span>
          </div>
          <button
            v-if="r.deployed || r.mode === 'warrior'"
            class="btn btn-xs" :disabled="!r.deployed && deployedWarriors >= COMPANION_DEPLOY_MAX"
            @click="toggleDaoist(r.id)"
          >{{ r.deployed ? '下阵' : '上阵' }}</button>
          <span v-else class="shrink-0 text-[10px] text-ink/35">女神不出战</span>
        </div>
      </div>
      <div v-else class="mt-1 text-[10px] text-ink/40">
        尚未激活任何道侣 —— 先在「道侣」页激活一位,再改作战神形态,即可上阵。
      </div>
    </div>

    <!-- 随行灵兽:同时只带一只,必须已收服(与面板加成同一道闸) -->
    <div class="card">
      <div class="text-xs">随行灵兽</div>
      <div v-if="petRows.length" class="mt-1 space-y-1">
        <div v-for="p in petRows" :key="p.id" class="flex items-center justify-between gap-2">
          <div class="flex min-w-0 items-center gap-2">
            <span class="art-avatar art-avatar-sm" :title="p.name">
              <img v-if="art('pet', p.id)" class="art-avatar-img" loading="lazy" decoding="async" :src="art('pet', p.id)!" :alt="p.name" />
              <template v-else>{{ p.name.slice(0, 1) }}</template>
            </span>
            <span class="truncate text-xs">{{ p.name }}</span>
          </div>
          <button class="btn btn-xs" @click="togglePet(p.id)">{{ p.following ? '遣返' : '随行' }}</button>
        </div>
      </div>
      <div v-else class="mt-1 text-[10px] text-ink/40">
        尚未收服任何灵兽 —— 先在「灵兽」页看看它们的来路。
      </div>
    </div>
  </div>
</template>
