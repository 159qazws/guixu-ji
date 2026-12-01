<script setup lang="ts">
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import WarpPortal from '@/components/WarpPortal.vue'
import { useGame } from '@/stores/game'

const router = useRouter()
const game = useGame()

const warp = ref<InstanceType<typeof WarpPortal> | null>(null)

/** 动身的那一刻:先放传送门,播完再跳 —— 不把跳转和特效挤在同一帧 */
function begin() {
  const target = game.started ? 'home' : 'create'
  warp.value?.show({
    title: game.started ? '重返归墟' : '归墟境开',
    subtitle: game.started ? '道途未竟 · 且行且悟' : '一念归墟 · 仙路自此始'
  })
  setTimeout(() => router.push({ name: target }), 1600)
}
</script>

<template>
  <div class="flex min-h-full flex-col items-center justify-center gap-6 px-6 py-10 text-center">
    <div>
      <h1 class="text-4xl tracking-widest text-sunset-soft">归墟纪</h1>
      <p class="mt-2 text-sm text-ink/60">一念归墟 · 一念开天 —— 文字修仙放置</p>
    </div>
    <button class="btn btn-primary px-8 py-3" @click="begin">
      {{ game.started ? '继续修行' : '踏入仙途' }}
    </button>
    <WarpPortal ref="warp" />
  </div>
</template>
