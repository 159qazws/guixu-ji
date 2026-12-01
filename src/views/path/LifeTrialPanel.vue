<script setup lang="ts">
/**
 * 逆旅契(自 PathView 拆出)。
 *
 * 一世一份,签下不退 —— 可退的花费是假的花费,唯一的回报是履历。
 * 门槛与立契动作一律走 core/lifeTrialService 的既有出口,界面只摆不算。
 */
import { computed } from 'vue'
import { usePlayer } from '@/stores/player'
import { LIFE_TRIALS, canSignLifeTrial, signLifeTrial, activeLifeTrial } from '@/core/lifeTrialService'

const player = usePlayer()

const curTrial = computed(() => activeLifeTrial())
const curTrialDef = computed(() => (curTrial.value ? LIFE_TRIALS.find((x) => x.id === curTrial.value!.trialId) : undefined))

function signTrial(id: string) {
  signLifeTrial(id)
}
</script>

<template>
  <!-- 逆旅契 -->
  <section v-if="curTrial" class="card border-sunset/50">
    <div class="text-sm text-sunset-soft">已签:{{ curTrialDef?.name }}</div>
    <div class="text-xs text-ink/60">{{ curTrialDef?.ruleText }}</div>
    <p class="text-[10px] text-ink/40">一世一份,签下不退 —— 可退的花费是假的花费。唯一的回报是履历。</p>
  </section>
  <template v-if="!curTrial">
    <div v-for="t in LIFE_TRIALS" :key="t.id" class="card">
      <div class="flex items-center justify-between">
        <span class="text-sm">{{ t.seal }} {{ t.name }}</span>
        <button class="btn btn-xs" :disabled="!canSignLifeTrial(t.id).ok" @click="signTrial(t.id)">立契(道果 {{ t.cost }})</button>
      </div>
      <div class="text-xs text-ink/50">{{ t.desc }} · {{ t.ruleText }}</div>
      <div v-if="!canSignLifeTrial(t.id).ok" class="text-[10px] text-ink/40">{{ canSignLifeTrial(t.id).reason }}</div>
    </div>
  </template>
  <p class="text-center text-[10px] text-ink/40">道果 {{ player.reincarnation.daoFruit }}</p>
</template>
