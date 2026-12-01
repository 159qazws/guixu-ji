<script setup lang="ts">
/**
 * 剧情浮层(自 PathView 拆出):道侣专属剧情与同游者合籍剧情共用这一块,
 * 不另造第二套弹窗 —— 两种剧情的差别只在标题与正文,壳子同一份。
 *
 * 用 v-model 双向绑定「当前展开的那段」:null = 关着。
 */
export type LoreModalData = { title: string; text: string; closing: string }

const loreModal = defineModel<LoreModalData | null>({ default: null })

function closeLore() {
  loreModal.value = null
}
</script>

<template>
  <div v-if="loreModal" class="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4"
       data-lore-modal="1" @click.self="closeLore">
    <div class="card w-full max-w-md space-y-2">
      <h3 class="card-title">{{ loreModal.title }}</h3>
      <p class="text-[13px] leading-relaxed text-ink/70">{{ loreModal.text }}</p>
      <p class="text-[12px] leading-relaxed text-sunset/80">{{ loreModal.closing }}</p>
      <div class="flex justify-end">
        <button class="btn btn-xs" @click="closeLore">合上</button>
      </div>
    </div>
  </div>
</template>
