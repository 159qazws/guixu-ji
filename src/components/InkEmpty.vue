<script setup lang="ts">
/**
 * 空态水墨:低信息区域的那一大片留白,不该只剩一行灰字。
 *
 * 原先全站约 15 处空态是「一行 10px 灰字 + 大半屏空白」(行囊 5 处、洞府 3 处、
 * 门派 2 处、修行 2 处……),读起来像页面坏了。这里补一幅淡墨远山 + 一轮淡月 + 几道水纹:
 * 不抢戏(整幅 opacity 0.2 上下)、零位图成本(矢量,约 0.4 KB)、
 * 与 .app-bg / .ink-ambience 同一套色(全走 currentColor),故在任何底图上都不违和。
 *
 * 纯装饰:整幅 aria-hidden;真正的信息由 text 或默认插槽承担。
 */
withDefaults(defineProps<{
  /** 一行说明;不传则只用插槽 */
  text?: string
}>(), { text: '' })
</script>

<template>
  <div class="ink-empty flex flex-col items-center gap-1.5 px-4 py-5 text-ink/35">
    <svg class="ink-empty-art" viewBox="0 0 160 72" fill="none" aria-hidden="true">
      <!-- 远山两重:后淡前浓,靠 opacity 拉开层次,不占额外颜色 -->
      <path d="M58 62 92 30l30 32z" fill="currentColor" opacity="0.1" />
      <path d="M6 62 44 22l22 26 16-14 30 28z" fill="currentColor" opacity="0.15" />
      <!-- 月 -->
      <circle cx="122" cy="19" r="8.5" fill="currentColor" opacity="0.16" />
      <!-- 水纹三笔 -->
      <path
        d="M16 55h24M60 60h20M96 53h28" stroke="currentColor" stroke-width="1.4"
        stroke-linecap="round" opacity="0.22"
      />
    </svg>
    <p v-if="text" class="text-center text-[10px] leading-relaxed">{{ text }}</p>
    <slot />
  </div>
</template>

<style scoped>
/* 整幅淡到只作肌理:不压过正文,也不与底图争黑 */
.ink-empty-art {
  width: 132px;
  height: 60px;
  opacity: 0.85;
}
</style>
