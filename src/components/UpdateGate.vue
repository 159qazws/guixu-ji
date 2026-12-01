<script setup lang="ts">
import { computed } from 'vue'
import { useCloud } from '@/stores/cloud'

// 版本闸的执行层 —— 服务端说「你太旧了」时挡在游戏前面。
//
// 两种强度,服务端定(见 data/release):
//   · force:低于最低可用版本 → 没有关闭钮,点不掉,游戏也在 App.vue 里被停表;
//   · hint :可玩但落后最新版 → 只提示,「稍后再试」按 latest 记已读,同一版不再弹。
// 云关闭 / 拉取失败时 update 为 null,本层不渲染 —— 版本闸不能把单机玩法锁死。

const cloud = useCloud()

const info = computed(() => cloud.update)
const show = computed(() => {
  const i = info.value
  return !!i && (i.force || (i.hint && !cloud.updateDismissed))
})

/** H5 包体的更新方式就是重新加载：TapTap 会按最新包体下发资源 */
function reenter(): void {
  window.location.reload()
}

/** 可选出口:后台填了下载/商店地址才出现(H5 通常留空) */
function download(): void {
  const url = info.value?.url
  if (url) window.open(url, '_blank', 'noopener')
}
</script>

<template>
  <Teleport to="body">
    <div v-if="show" class="net-gate" role="alertdialog" aria-modal="true" aria-label="需要更新">
      <div class="card w-full max-w-sm text-center">
        <div class="net-gate-dot" aria-hidden="true" />
        <h3 class="text-sunset-soft">{{ info!.force ? '版本过旧' : '发现新版本' }}</h3>
        <p class="text-xs leading-relaxed text-ink/60">
          <template v-if="info!.force">当前版本已无法继续游戏，请重新进入以加载最新版。</template>
          <template v-else>已有新版本，重新进入即可加载，不影响当前进度。</template>
        </p>
        <p class="text-[11px] text-ink/35">
          当前 {{ info!.client || '未知' }} · 最新 {{ info!.latestClientVersion }}
        </p>
        <p v-if="info!.note" class="whitespace-pre-line text-xs leading-relaxed text-ink/60">{{ info!.note }}</p>
        <button class="btn btn-primary w-full" @click="reenter">重新进入游戏</button>
        <button v-if="info!.url" class="btn w-full" @click="download">前往下载</button>
        <button v-if="!info!.force" class="btn w-full" @click="cloud.dismissUpdate()">稍后再试</button>
      </div>
    </div>
  </Teleport>
</template>
