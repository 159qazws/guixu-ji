<script setup lang="ts">
import SectTab from './path/SectTab.vue'

/**
 * 门派(一级 tab):唯一入口。
 *
 * 原先「门派」既是底部的门派 tab、又是 PathView 里的一个二级页签,两处承载同一份内容。
 * 现在只留这一处 —— SectTab 内部收成二级菜单:「本门 / 名声门派 / 禁地 · 任务」,
 * 其中「禁地 · 任务」(威望、门派技能、禁地、门派任务)**入门后才铺页签**。
 * SectTab 挂载时自带 refreshSectTasks()(周二/周六刷新对齐),照旧生效。
 */
</script>

<template>
  <div class="space-y-4">
    <SectTab />
  </div>
</template>
