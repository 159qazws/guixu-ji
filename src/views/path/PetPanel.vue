<script setup lang="ts">
/**
 * 灵兽(自 PathView 拆出)。
 *
 * 选伙伴 = 选路线风格。性格决定历练时的行为倾向,数值只在其次。
 * 界面按「能不能带」分两批:未收服的只列来路、不给随行按钮 —— 拿不到的兽不该看起来像能带。
 * 来路 / 价格 / 孵化门槛一律读 data/petSource 与 store 的既有出口,不在此自算。
 */
import { computed, ref } from 'vue'
import { usePlayer } from '@/stores/player'
import { useInventory } from '@/stores/inventory'
import { useResources } from '@/stores/resources'
import { useUi } from '@/stores/ui'
import { useNowTick } from '@/composables/useNowTick'
import { PETS, personalityEffects, personalityDesc, petSkillDef } from '@/data/pets'
import {
  PET_EGG_MATERIAL_ID, eggPathOf, marketPets, petObtainDifficulty, petPathsOf, petPrice, petSourceDef
} from '@/data/petSource'
import { artOf } from '@/data/art'
import { fmtDuration } from '@/utils/format'
import { gnValue } from '@/utils/gnum'
import PetGrowthPanel from '@/components/PetGrowthPanel.vue'
import PetExpeditionPanel from '@/components/PetExpeditionPanel.vue'

const player = usePlayer()
const inv = useInventory()
const res = useResources()
const ui = useUi()
// 时间源与外壳同一条共享 1s 表:孵化剩余时长要逐秒往前走
const nowTick = useNowTick()

function canAfford(price: number): boolean {
  return gnValue(res.spiritStone) >= price
}

function pickPet(id: string) {
  // 未收服的不可随行 —— setPet 会拒绝,这里如实告诉玩家为什么
  if (!player.ownsPet(id)) {
    const def = PETS.find((p) => p.id === id)
    ui.toast(`尚未收服${def ? `「${def.name}」` : ''} —— 需先依来路取得`, 'bad')
    return
  }
  const ok = player.setPet(player.petId === id ? '' : id)
  ui.toast(ok && player.petId ? '灵兽随行' : '已遣返灵兽', 'info')
}

/** 灵兽来路(供 UI 逐条列出) */
function petPathsFor(id: string) {
  return petPathsOf(id).map((p) => ({ ...p, meta: petSourceDef(p.source) }))
}

/** 灵兽详情:点进一只兽看属性 / 来路,已收服者可在其中养成(修炼 / 升格 / 神通) */
const detailPetId = ref('')
const petSkillName = (id: string) => petSkillDef(id)?.name ?? id

/** 坊市购得:真扣灵石,买到即收服(但仍需玩家自己去令其随行) */
function buyPet(id: string) {
  const def = PETS.find((p) => p.id === id)
  if (!def) return
  if (!player.ownsPet(id)) {
    const price = petPrice(def)
    if (!res.spendStone({ m: price, e: 0 })) { ui.toast('灵石不足', 'bad'); return }
    player.acquirePet(id)
    ui.toast(`市上购得「${def.name}」`, 'good')
    return
  }
  // 已拥有:这个按钮转为「随行 / 遣返」
  pickPet(id)
}

/** 已收服 / 未收服:界面按「能不能带」分两批,未收服的不给随行按钮 */
const ownedPets = computed(() => PETS.filter((p) => player.ownsPet(p.id)))
const unownedPets = computed(() => PETS.filter((p) => !player.ownsPet(p.id)))

/** 坊市价:没有 market 来路的返回 null(界面上就不出那个按钮) */
function petMarketPrice(id: string): number | null {
  const row = marketPets().find((m) => m.def.id === id)
  return row ? row.price : null
}

// ---------- 蛋中孵化(§2.3 egg 来路) ----------

/** 这只兽要孵几枚卵(无蛋路返回 0,界面据此决定是否出「孵化」按钮) */
function eggNeed(id: string): number {
  const path = eggPathOf(id)
  return path ? (path.eggCount ?? 1) : 0
}
/** 现下能不能开孵:门槛到、未收服、无在孵、兽卵够 */
function canHatch(id: string): boolean {
  const path = eggPathOf(id)
  if (!path || player.ownsPet(id)) return false
  if (player.major < (path.reqMajor ?? 0)) return false
  if (player.incubating) return false
  return inv.materialCount(PET_EGG_MATERIAL_ID) >= (path.eggCount ?? 1)
}
function startHatch(id: string) {
  const r = player.startEggHatch(id)
  if (!r.ok) { ui.toast(r.reason, 'bad'); return }
  const def = PETS.find((p) => p.id === id)
  ui.toast(`守起「${def?.name ?? '灵兽'}」的卵,静待破壳`, 'info')
}

/** 正在孵的那枚:名字 + 剩余时长 */
const incubatingName = computed(() =>
  player.incubating ? (PETS.find((p) => p.id === player.incubating!.petId)?.name ?? '灵兽') : ''
)
const hatchLeft = computed(() =>
  player.incubating ? fmtDuration(Math.max(0, (player.incubating.endsAt - nowTick.value) / 1000)) : ''
)
</script>

<template>
  <!-- 灵兽 -->
  <!-- 单只兽的详情 / 养成(点列表里的「详情」进来,「返回」回列表) -->
  <PetGrowthPanel v-if="detailPetId" :pet-id="detailPetId" @close="detailPetId = ''" />

  <template v-else>
  <section class="card text-xs text-ink/50">
    选伙伴 = 选路线风格。性格决定历练时的行为倾向,数值只在其次。
    <div class="mt-1 text-ink/40">
      已收服 {{ ownedPets.length }} / {{ PETS.length }} —— 灵兽须先取得,方能随行。
    </div>
    <div class="mt-1 text-ink/40">兽卵 ×{{ inv.materialCount(PET_EGG_MATERIAL_ID) }}(高阶首领带出,可用于孵化)</div>
  </section>

  <!-- 正在孵化的那枚 -->
  <section v-if="player.incubating" class="card border-sunset/50" data-incubating="1">
    <div class="flex items-center justify-between">
      <span class="text-sm text-sunset-soft">正在孵化 · {{ incubatingName }}</span>
      <span class="text-xs text-ink/50">破壳尚需 {{ hatchLeft }}</span>
    </div>
    <p class="text-[10px] text-ink/40">守卵时不必盯着 —— 时长走完自会破壳。</p>
  </section>

  <!-- 灵兽远征:让闲置的兽也出去跑一趟 -->
  <PetExpeditionPanel :now-tick="nowTick" />

  <!-- 已收服:可随行的那批 -->
  <template v-if="ownedPets.length">
    <div class="px-1 text-[11px] text-sunset-soft">已收服({{ ownedPets.length }})</div>
    <div v-for="p in ownedPets" :key="p.id" class="card" :class="player.petId === p.id && 'border-sunset/60'" data-owned="1">
      <div class="flex items-center justify-between gap-2">
        <div class="flex min-w-0 items-center gap-2">
          <span class="art-avatar art-avatar-sm" :title="p.name">
            <img v-if="artOf('pet', p.id)" class="art-avatar-img" loading="lazy" decoding="async" :src="artOf('pet', p.id)!" :alt="p.name" />
            <template v-else>{{ p.name.slice(0, 1) }}</template>
          </span>
          <span class="text-sm">{{ p.name }}</span>
        </div>
        <div class="flex shrink-0 items-center gap-1">
          <button class="btn btn-xs" @click="detailPetId = p.id" data-pet-detail="1">详情</button>
          <button class="btn btn-xs" @click="pickPet(p.id)">{{ player.petId === p.id ? '遣返' : '随行' }}</button>
        </div>
      </div>
      <div class="text-xs text-ink/50">{{ p.desc }}</div>
      <div class="text-[10px] text-sunset-soft/60">{{ personalityDesc(p.personality) }}</div>
      <div v-if="player.petLevelOf(p.id) || player.petRankOf(p.id) || player.petSkillOf(p.id)"
           class="flex flex-wrap gap-x-2 text-[10px] text-sunset/80" data-pet-grown="1">
        <span>修行 {{ player.petLevelOf(p.id) }} 层</span>
        <span>升格 {{ player.petRankOf(p.id) }}</span>
        <span v-if="player.petSkillOf(p.id)">神通 {{ petSkillName(player.petSkillOf(p.id)) }}</span>
      </div>
      <div v-if="player.petId === p.id" class="flex flex-wrap gap-x-2 text-[10px] text-sunset/80">
        <span>遇敌间隔 ×{{ personalityEffects(p.id).exploreDurMult.toFixed(2) }}</span>
        <span>凶险 ×{{ personalityEffects(p.id).dangerMult.toFixed(2) }}</span>
        <span v-if="personalityEffects(p.id).dropLuck">掉落 +{{ Math.round(personalityEffects(p.id).dropLuck * 100) }}%</span>
      </div>
    </div>
  </template>

  <!-- 未收服:只列来路,不给「随行」按钮 —— 拿不到的兽不该看起来像能带 -->
  <div v-if="unownedPets.length" class="px-1 pt-1 text-[11px] text-ink/45">未收服({{ unownedPets.length }})</div>
  <div v-for="p in unownedPets" :key="p.id" class="card opacity-70" data-owned="0">
    <div class="flex items-center justify-between gap-2">
      <div class="flex min-w-0 items-center gap-2">
        <span class="art-avatar art-avatar-sm" :title="p.name">
          <img v-if="artOf('pet', p.id)" class="art-avatar-img" loading="lazy" decoding="async" :src="artOf('pet', p.id)!" :alt="p.name" />
          <template v-else>{{ p.name.slice(0, 1) }}</template>
        </span>
        <span class="text-sm text-ink/60">{{ p.name }}</span>
      </div>
      <span class="flex shrink-0 items-center gap-1">
        <span class="text-[10px] text-ink/40">难度 {{ petObtainDifficulty(p).toFixed(1) }}/6</span>
        <button class="btn btn-xs" @click="detailPetId = p.id" data-pet-detail="1">详情</button>
      </span>
    </div>
    <div class="text-xs text-ink/40">{{ p.desc }}</div>
    <div class="text-[10px] text-sunset-soft/50">{{ personalityDesc(p.personality) }}</div>
    <div class="space-y-0.5 border-t border-hairline pt-1">
      <div class="text-[10px] text-ink/40">来路</div>
      <div v-for="(path, i) in petPathsFor(p.id)" :key="i" class="flex items-start gap-1.5 text-[10px] leading-relaxed">
        <span class="shrink-0 rounded bg-hairline px-1 text-sunset/80">{{ path.meta.glyph }}</span>
        <span class="text-ink/50">
          {{ path.meta.name }}
          <span class="text-ink/35">· {{ path.detail }}</span>
          <span v-if="path.reqMajor" class="text-ink/30">(需 {{ path.reqMajor + 1 }} 大境界)</span>
        </span>
      </div>
      <button
        v-if="petMarketPrice(p.id) !== null"
        class="btn btn-xs"
        :disabled="!canAfford(petMarketPrice(p.id)!)"
        @click="buyPet(p.id)"
      >坊市购得({{ petMarketPrice(p.id) }} 灵石)</button>
      <button
        v-if="eggNeed(p.id) > 0"
        class="btn btn-xs"
        :disabled="!canHatch(p.id)"
        @click="startHatch(p.id)"
        data-hatch="1"
      >孵化(兽卵 {{ inv.materialCount(PET_EGG_MATERIAL_ID) }}/{{ eggNeed(p.id) }})</button>
    </div>
  </div>
  </template>
</template>
