<script setup lang="ts">
/*
 * 底部 Banner 控制器。
 *
 * Banner 由 TapTap 平台以**原生浮层**画在网页之上,组件本身不产出可见 DOM ——
 * 它只做三件事:量出底部标签栏的真实高度 → 把 Banner 钉在它上方 → 卸载时销毁实例。
 *
 * 之所以要量而不是写死:标签栏带 env(safe-area-inset-bottom)(刘海屏下更高),
 * 写死会让 Banner 要么压住标签、要么浮起一条缝,两种都不合审核规范。
 *
 * 非 TapTap 环境里 showBanner() 直接返回 false,这里就成了空转,游戏零感知。
 */
import { onBeforeUnmount, onMounted } from 'vue'
import { destroyBanner, hideBanner, showBanner } from '@/core/ads'

/** 底部标签栏高度(含安全区)。量不到返回 0,交给 showBanner 走兜底值。 */
function navHeight(): number {
  const nav = document.querySelector('.bottom-nav')
  const h = nav?.getBoundingClientRect().height ?? 0
  return h > 0 ? Math.round(h) : 0
}

onMounted(() => {
  // 等一帧:挂载瞬间布局可能没落定,此刻量到的会是 0
  requestAnimationFrame(() => showBanner(navHeight()))
})

onBeforeUnmount(() => {
  hideBanner()
  destroyBanner()
})
</script>

<template>
  <!-- 纯控制器:Banner 是平台原生浮层,这里没有可见内容 -->
</template>
