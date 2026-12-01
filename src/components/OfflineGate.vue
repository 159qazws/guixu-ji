<template>
  <!-- 不再封锁界面:只给一条非阻塞的联网提示,玩家可继续游玩。
       云存档等在线能力会在玩家主动调用时自行要求联网。 -->
  <transition name="offline-banner">
    <div
      v-if="visible"
      class="offline-banner fixed left-1/2 top-0 z-[120] flex max-w-[calc(100%-1rem)] -translate-x-1/2 items-center gap-2 rounded-b-sm border border-b-0 border-x-0 border-sunset/40 bg-canvas/92 px-2.5 py-1.5 text-[11px] leading-[1.4] text-sunset-soft"
    >
      <span class="inline-block h-1.5 w-1.5 flex-none rounded-full bg-sunset" aria-hidden="true" />
      <span>网络已断开,云能力暂不可用;本地仍可继续游玩</span>
      <span v-if="retryAt > 0" class="font-mono text-mute">{{ retryIn }}s 后重连</span>
      <button class="btn btn-xs" :disabled="retrying" @click="retry">重试</button>
    </div>
  </transition>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useCloud } from '@/stores/cloud'
import { RECONNECT_MS, isOffline } from '@/core/net'

const cloud = useCloud()

// 只在「开云 + 已登录」时提示:单机玩家断网照玩,不该弹这条。
const visible = computed(() => cloud.requireOnline && isOffline())

const retryAt = ref(0)
const retryIn = ref(0)
const retrying = ref(false)
let tickTimer: ReturnType<typeof setInterval> | null = null

watch(visible, (v) => {
  if (v) {
    retryAt.value = Date.now() + RECONNECT_MS
    retryIn.value = Math.ceil(RECONNECT_MS / 1000)
    tickTimer = setInterval(() => {
      const left = Math.max(0, Math.ceil((retryAt.value - Date.now()) / 1000))
      retryIn.value = left
      if (left <= 0) retry()
    }, 1000)
  } else {
    retryAt.value = 0
    retryIn.value = 0
    if (tickTimer) { clearInterval(tickTimer); tickTimer = null }
  }
}, { immediate: true })

async function retry() {
  if (retrying.value) return
  retrying.value = true
  try { await cloud.retryNow() } catch { /* 状态会随 isOffline 变化 */ }
  retrying.value = false
  if (visible.value) {
    retryAt.value = Date.now() + RECONNECT_MS
    retryIn.value = Math.ceil(RECONNECT_MS / 1000)
  }
}

onBeforeUnmount(() => { if (tickTimer) clearInterval(tickTimer) })
</script>

<style scoped>
.offline-banner-enter-active,
.offline-banner-leave-active {
  transition: transform 0.2s ease, opacity 0.2s ease;
}
.offline-banner-enter-from,
.offline-banner-leave-to {
  opacity: 0;
  transform: translateX(-50%) translateY(-100%);
}
</style>
