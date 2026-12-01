<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import {
  LAMP_RECORD_COVER,
  LAMP_RECORD_INSCRIPTION,
  LAMP_RECORD_TEXT,
  LAMP_RECORD_TOTAL,
  lampRecordRows,
  normalizeLampSeen,
  type LampRecordId
} from '@/data/lampRecord'

const props = defineProps<{ open: boolean; seen?: string[] }>()
const emit = defineEmits<{ (e: 'close'): void }>()

const dialog = ref<HTMLElement | null>(null)
/** 外壳;每次打开都复位到顶部,避免上次滚到题记、这次一进来就是半截。 */
const shell = ref<HTMLElement | null>(null)
const closeBtn = ref<HTMLButtonElement | null>(null)
const rows = computed(() => lampRecordRows(props.seen ?? []))
const litCount = computed(() => normalizeLampSeen(props.seen ?? []).length)
const openId = ref<LampRecordId | null>(null)
/** 这一趟翻开过旧事的灯;只在本次打开期间记,关掉即清,不落存档。 */
const readIds = ref<LampRecordId[]>([])
const allStoriesRead = computed(() =>
  litCount.value === LAMP_RECORD_TOTAL && readIds.value.length === LAMP_RECORD_TOTAL
)
/** 四盏全亮后,副标题多带一段「已翻 n/4」,给收束句一个可见的进度。 */
const subtitle = computed(() => {
  const base = `${LAMP_RECORD_TEXT.sub} · ${litCount.value}/${LAMP_RECORD_TOTAL}`
  if (litCount.value !== LAMP_RECORD_TOTAL) return base
  return `${base} · ${LAMP_RECORD_TEXT.readProgress} ${readIds.value.length}/${LAMP_RECORD_TOTAL}`
})

function toggle(id: LampRecordId) {
  if (openId.value === id) {
    openId.value = null
    return
  }
  openId.value = id
  if (!readIds.value.includes(id)) readIds.value = [...readIds.value, id]
}

let prevOverflow = ''
let bodyLocked = false

function lockBody(lock: boolean) {
  if (typeof document === 'undefined') return
  if (lock === bodyLocked) return
  bodyLocked = lock
  if (lock) {
    prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
  } else {
    document.body.style.overflow = prevOverflow
  }
}

function close() {
  emit('close')
}

function onKeydown(e: KeyboardEvent) {
  if (!props.open) return
  if (e.key === 'Escape') {
    e.preventDefault()
    close()
  }
}

function onBackdrop(e: MouseEvent) {
  if (e.target === dialog.value) close()
}

watch(() => props.open, async (open) => {
  if (open) {
    lockBody(true)
    await nextTick()
    if (shell.value) shell.value.scrollTop = 0
    closeBtn.value?.focus()
  } else {
    openId.value = null
    readIds.value = []
    lockBody(false)
  }
}, { immediate: true })

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
  if (props.open) lockBody(true)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  lockBody(false)
})
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      ref="dialog"
      class="lr-overlay fixed inset-0 z-[90] flex items-center justify-center bg-black/80 p-3"
      data-lamp-record="1"
      :data-lamp-lit-count="litCount"
      @click="onBackdrop"
    >
      <section
        ref="shell"
        class="lr-shell w-full max-w-[360px] rounded-xl border border-bronze-bright/35 bg-[#0b111a] p-3 shadow-2xl"
        data-lamp-scrollable="1"
      >
        <header
          class="lr-head sticky top-0 z-10 -mx-3 mb-1 flex items-start justify-between gap-2 rounded-t-xl bg-[#0b111a] px-3 pb-1.5 pt-3"
          data-lamp-head="1"
        >
          <div class="min-w-0">
            <h2 class="text-sm text-sunset-soft">{{ LAMP_RECORD_TEXT.title }}</h2>
            <p class="mt-0.5 text-[9px] text-ink/40" data-lamp-sub="1" :data-lamp-read="readIds.length">{{ subtitle }}</p>
          </div>
          <button ref="closeBtn" class="btn btn-xs shrink-0" data-lamp-record-close="1" @click="close">
            {{ LAMP_RECORD_TEXT.close }}
          </button>
        </header>

        <p v-if="litCount === LAMP_RECORD_TOTAL" class="lr-cover" data-lamp-cover="1">{{ LAMP_RECORD_COVER }}</p>

        <ul class="lr-list mt-2 space-y-1.5">
          <li
            v-for="row in rows"
            :key="row.id"
            class="flex items-start gap-2 rounded border px-2 py-2"
            :class="[
              row.lit ? 'border-sunset/35 bg-sunset/[0.06]' : 'border-hairline/60 bg-canvas-card/40',
              row.lit ? 'lr-card cursor-pointer' : 'lr-card'
            ]"
            :data-lamp-id="row.id"
            :data-lamp-lit="row.lit ? '1' : '0'"
            :data-lamp-open="openId === row.id ? '1' : '0'"
            :role="row.lit ? 'button' : undefined"
            :tabindex="row.lit ? 0 : undefined"
            :aria-expanded="row.lit ? openId === row.id : undefined"
            @click="row.lit && toggle(row.id)"
            @keydown.enter.prevent="row.lit && toggle(row.id)"
            @keydown.space.prevent="row.lit && toggle(row.id)"
          >
            <span class="mt-0.5 shrink-0" :class="row.lit ? 'lr-lantern' : 'lr-lantern lr-unlit'" aria-hidden="true"></span>
            <span class="min-w-0 flex-1">
              <span class="flex items-baseline justify-between gap-2">
                <span class="text-[11px]" :class="row.lit ? 'text-sunset-soft' : 'text-ink/60'">{{ row.name }}</span>
                <span
                  class="shrink-0 rounded px-1 py-0.5 text-[8px]"
                  :class="row.lit ? 'bg-sunset/15 text-sunset-soft' : 'bg-canvas-card/60 text-ink/35'"
                  :data-lamp-state="row.lit ? 'lit' : 'unlit'"
                >{{ row.lit ? LAMP_RECORD_TEXT.lit : LAMP_RECORD_TEXT.unlit }}</span>
              </span>
              <span class="mt-0.5 block text-[9px] text-ink/30">{{ row.scene }}</span>
              <span class="mt-0.5 block text-[9px] leading-relaxed text-ink/45">{{ row.lit ? row.lore : row.hint }}</span>
              <span v-if="row.lit" class="mt-0.5 block text-right text-[8px] text-ink/30" data-lamp-story-toggle="1">
                {{ openId === row.id ? LAMP_RECORD_TEXT.storyClose : LAMP_RECORD_TEXT.storyToggle }} ▾
              </span>
              <span
                v-if="row.lit && openId === row.id"
                class="lr-story mt-1 block"
                :data-lamp-story="row.id"
              >
                <span v-for="(line, idx) in row.story" :key="idx" class="block">{{ line }}</span>
              </span>
            </span>
          </li>
        </ul>

        <section
          v-if="litCount === LAMP_RECORD_TOTAL"
          class="lr-inscription mt-2 rounded border border-sunset/25 bg-sunset/[0.04] px-2 py-2"
          data-lamp-inscription="1"
        >
          <div class="flex items-center gap-1.5">
            <span class="lr-mark" aria-hidden="true"></span>
            <h3 class="text-[11px] text-sunset-soft">{{ LAMP_RECORD_INSCRIPTION.title }}</h3>
          </div>
          <p
            v-for="(line, idx) in LAMP_RECORD_INSCRIPTION.lines"
            :key="idx"
            class="mt-1 text-[9px] leading-relaxed text-ink/50"
          >{{ line }}</p>
          <p class="mt-1 text-[8px] text-ink/30">{{ LAMP_RECORD_INSCRIPTION.foot }}</p>
          <p
            v-if="allStoriesRead"
            class="mt-1 border-t border-sunset/15 pt-1 text-[9px] leading-relaxed text-sunset-soft/80"
            data-lamp-afterword="1"
          >{{ LAMP_RECORD_INSCRIPTION.afterword }}</p>
        </section>

        <p class="lr-foot mt-2 border-t border-hairline/40 pt-1.5 text-center text-[9px] text-ink/30">{{ LAMP_RECORD_TEXT.footer }}</p>
      </section>
    </div>
  </Teleport>
</template>

<style scoped>
.lr-shell {
  /* 顶部不留外壳内边距:标题栏自带 pt-3,免得负 margin 把标题栏顶出内容区、压住封页那行。 */
  padding-top: 0;
  /* 短屏兜底:灯卡+题记在小屏上可滚,关闭键用 sticky 常驻,不会把「合上」滚出屏。
     max-height 取父层内容盒的 100%,自动扣掉安全区 padding。 */
  max-height: 100%;
  overflow-y: auto;
  overscroll-behavior: contain;
  -webkit-overflow-scrolling: touch;
}

.lr-overlay {
  padding: 12px;
  padding-top: max(12px, env(safe-area-inset-top));
  padding-right: max(12px, env(safe-area-inset-right));
  padding-bottom: max(12px, env(safe-area-inset-bottom));
  padding-left: max(12px, env(safe-area-inset-left));
  overscroll-behavior: contain;
}
.lr-card {
  outline: none;
  transition: background-color 0.15s ease;
}
.lr-card:focus-visible {
  box-shadow: 0 0 0 1px rgb(214 160 84 / 0.7);
}
.lr-story {
  position: relative;
  border-left: 2px solid rgb(214 160 84 / 0.45);
  padding-left: 7px;
  font-size: 9px;
  line-height: 1.75;
  color: rgb(206 208 212 / 0.62);
}
.lr-story::after {
  content: "";
  position: absolute;
  right: 2px;
  bottom: -2px;
  width: 9px;
  height: 9px;
  border: 1px solid rgb(214 160 84 / 0.28);
  border-radius: 1px;
  transform: rotate(9deg);
  pointer-events: none;
}
.lr-lantern {
  position: relative;
  display: block;
  width: 24px;
  height: 32px;
  border-radius: 4px 4px 9px 9px;
  background: linear-gradient(180deg, #f4d387 0%, #e0a552 55%, #b9712e 100%);
  box-shadow: 0 0 10px rgba(240, 200, 120, 0.45);
}
.lr-lantern::before {
  content: "";
  position: absolute;
  top: -4px;
  left: 50%;
  width: 9px;
  height: 3px;
  border-radius: 1px;
  background: #8a6a3a;
  transform: translateX(-50%);
}
.lr-lantern::after {
  content: "";
  position: absolute;
  bottom: -5px;
  left: 50%;
  width: 2px;
  height: 5px;
  background: #8a6a3a;
  transform: translateX(-50%);
}
.lr-unlit {
  background: linear-gradient(180deg, #46515c 0%, #333d47 60%, #232c34 100%);
  box-shadow: none;
}
.lr-cover {
  margin-top: 8px;
  margin-bottom: 2px;
  text-align: center;
  font-size: 9px;
  letter-spacing: 0.18em;
  color: rgb(214 160 84 / 0.55);
  position: relative;
}
.lr-cover::before,
.lr-cover::after {
  content: "";
  position: absolute;
  top: 50%;
  width: 22%;
  height: 1px;
  background: linear-gradient(90deg, transparent, rgb(214 160 84 / 0.28));
}
.lr-cover::before { left: 2%; }
.lr-cover::after { right: 2%; transform: scaleX(-1); }
.lr-inscription {
  position: relative;
}
.lr-inscription::after {
  content: "";
  position: absolute;
  right: 8px;
  bottom: 6px;
  width: 18px;
  height: 18px;
  border: 1px solid rgb(214 160 84 / 0.35);
  border-radius: 2px;
  transform: rotate(8deg);
  pointer-events: none;
}
/* 短屏:封页不单占一行高度,卡片与题记一并收紧,页脚那行与副标题重复,收起来。
   目标——320×568 下 4/4 一进来就完整落在首屏,不必先滚一次。 */
@media (max-height: 620px) {
  .lr-shell {
    padding: 10px;
    padding-top: 0;
  }
  .lr-shell .lr-cover {
    margin-top: 4px;
    margin-bottom: 0;
    letter-spacing: 0.14em;
  }
  .lr-list {
    margin-top: 4px;
  }
  .lr-list > * + * {
    margin-top: 4px;
  }
  .lr-inscription {
    margin-top: 6px;
    padding-top: 6px;
    padding-bottom: 6px;
  }
  .lr-foot {
    display: none;
  }
}
.lr-mark {  display: block;
  width: 3px;
  height: 12px;
  border-radius: 1px;
  background: linear-gradient(180deg, #f0c580, #b9712e);
}
</style>
