<script setup lang="ts">
import { computed } from 'vue'
import { eventDef } from '@/data/events'
import { useResources } from '@/stores/resources'
import { useUi } from '@/stores/ui'
import { resolveAdventureEvent } from '@/core/exploration'
import { playSfx } from '@/core/sfx'
import { gnValue } from '@/utils/gnum'

const props = defineProps<{ eventId: string }>()
const ev = computed(() => eventDef(props.eventId))
const res = useResources()
const ui = useUi()

const affordable = (idx: number) => {
  const c = ev.value?.choices[idx]
  if (!c?.cost) return true
  return gnValue(res.spiritStone) >= c.cost.stone
}

function choose(idx: number) {
  playSfx('eventPick') // 亲手选的路口才出声;离线代拍板不弹此层,自然不响
  const text = resolveAdventureEvent(idx)
  if (text === null) ui.toast('缘悭一面,此事难谐', 'bad')
  else ui.toast(text, 'info')
}
</script>

<template>
  <Transition name="dialog">
    <div v-if="ev" class="fixed inset-0 z-40 flex items-center justify-center bg-canvas/85 p-4">
      <div class="dialog-card card w-full max-w-sm">
        <h3 class="pop-in text-center text-lg text-ink">{{ ev.title }}</h3>
        <p class="stagger-row text-sm leading-relaxed text-body" :style="{ animationDelay: '120ms' }">{{ ev.text }}</p>
        <!-- 抉择逐条出现:这是「路口」的呈现,该让人看清每一条再选。
             走 .btn(全站唯一按钮皮)而不是内联描边。
             .btn 的 :active 自带 0.97 微沉与底色提亮,「选了这一条」当场看得见。 -->
        <button
          v-for="(c, i) in ev.choices" :key="i"
          class="btn btn-block stagger-row text-left text-xs"
          :style="{ animationDelay: `${220 + i * 90}ms` }"
          :disabled="!affordable(i)"
          @click="choose(i)"
        >
          {{ c.label }}<span v-if="c.hint" class="text-mute">({{ c.hint }})</span>
        </button>
      </div>
    </div>
  </Transition>
</template>
