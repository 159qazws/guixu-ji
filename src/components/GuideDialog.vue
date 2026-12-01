<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { GUIDE_ITEMS, GUIDE_LEGENDS, GUIDE_SECTIONS, GUIDE_TIPS, type GuideItem, type GuideLegend } from '@/data/guide'
import { playSfx } from '@/core/sfx'

/**
 * 指引:获取教程 + 攻略 + 物品获取 + 图例,合在一处常驻可查。
 *
 * 三条自由退出的路(与套装弹窗同一约定):右上「关闭」/ 点遮罩 / 按 ESC。
 * 内容全部来自 data/guide(纯数据),这里只负责渲染与分页 —— 不复制第二份文案。
 *
 * focus:各页的图例入口(GuideLink)点开时传条目 id,落「图例」栏并高亮该条、滚到可见处。
 */
const props = defineProps<{ open: boolean; focus?: string }>()
const emit = defineEmits<{ close: [] }>()

const router = useRouter()

const tab = ref<'get' | 'tips' | 'item' | 'legend'>('get')
const focusId = ref('')

// 图例按页分组:同页的排在一组,便于定位后一眼看全同页说明
const legendGroups = computed<{ page: string; items: GuideLegend[] }[]>(() => {
  const groups: { page: string; items: GuideLegend[] }[] = []
  for (const l of GUIDE_LEGENDS) {
    const g = groups.find((x) => x.page === l.page)
    if (g) g.items.push(l)
    else groups.push({ page: l.page, items: [l] })
  }
  return groups
})

// 物品按类别分组:同类的排在一组,顺着「货币→丹药→…→凭证」的次序
const itemGroups = computed<{ group: string; items: GuideItem[] }[]>(() => {
  const groups: { group: string; items: GuideItem[] }[] = []
  for (const it of GUIDE_ITEMS) {
    const g = groups.find((x) => x.group === it.group)
    if (g) g.items.push(it)
    else groups.push({ group: it.group, items: [it] })
  }
  return groups
})

/** 一键前往产出界面:跳到对应一级 tab + 二级页签,并把指引关掉 */
function go(it: GuideItem) {
  if (!it.to) return
  playSfx('click')
  router.push({ name: it.to.name, query: it.to.tab ? { tab: it.to.tab } : {} })
  emit('close')
}

// ESC 退出:第三条路。只在开着时挂监听,关掉即摘,不给全局留钩子。
function onEsc(e: KeyboardEvent) {
  if (e.key === 'Escape') emit('close')
}
watch(() => props.open, (on) => {
  if (on) {
    window.addEventListener('keydown', onEsc)
    focusId.value = props.focus ?? ''
    tab.value = focusId.value ? 'legend' : 'get'
    if (focusId.value) {
      // 等弹窗渲染完再滚:否则目标元素还没挂上
      nextTick(() => {
        document.querySelector(`[data-legend="${focusId.value}"]`)?.scrollIntoView({ block: 'center' })
      })
    }
  } else {
    window.removeEventListener('keydown', onEsc)
    focusId.value = ''
  }
})
onBeforeUnmount(() => window.removeEventListener('keydown', onEsc))
</script>

<template>
  <Transition name="dialog">
    <div
      v-if="open"
      class="fixed inset-0 z-40 flex items-center justify-center bg-canvas/85 p-4"
      data-guide-dialog="1"
      @click.self="emit('close')"
    >
      <div class="dialog-card card flex max-h-[82vh] w-full max-w-sm flex-col gap-2">
        <div class="flex items-center justify-between">
          <h3 class="card-title">指引 / GUIDE</h3>
          <button class="btn btn-xs" data-close-guide="1" @click="emit('close')">关闭</button>
        </div>

        <!-- 四栏:获取教程 / 攻略 / 物品 / 图例(分段控件,选中反白) -->
        <div class="hub-tabs grid-cols-4">
          <button
            class="hub-tab" role="tab" :aria-selected="tab === 'get'"
            data-guide-tab="get" @click="tab = 'get'"
          >获取</button>
          <button
            class="hub-tab" role="tab" :aria-selected="tab === 'tips'"
            data-guide-tab="tips" @click="tab = 'tips'"
          >攻略</button>
          <button
            class="hub-tab" role="tab" :aria-selected="tab === 'item'"
            data-guide-tab="item" @click="tab = 'item'"
          >物品</button>
          <button
            class="hub-tab" role="tab" :aria-selected="tab === 'legend'"
            data-guide-tab="legend" @click="tab = 'legend'"
          >图例</button>
        </div>

        <div class="min-h-0 flex-1 space-y-2 overflow-y-auto pr-0.5">
          <!-- 获取教程:按一级 tab 分组的系统清单 —— 在哪找 / 怎么开 / 能得到什么 -->
          <template v-if="tab === 'get'">
            <section v-for="s in GUIDE_SECTIONS" :key="s.id" class="space-y-1.5">
              <div class="card-title text-sunset-soft">{{ s.title }}</div>
              <div
                v-for="(sys, i) in s.systems" :key="s.id + i"
                class="gx-item space-y-0.5"
              >
                <div class="text-xs text-ink">{{ sys.name }}</div>
                <div class="text-[10px] text-mute">在:{{ sys.where }}</div>
                <div class="text-[10px] text-breeze">开:{{ sys.unlock }}</div>
                <div class="text-[10px] leading-relaxed text-body">{{ sys.gain }}</div>
              </div>
            </section>
          </template>

          <!-- 攻略:几条不点破但省事的心得 -->
          <template v-else-if="tab === 'tips'">
            <div
              v-for="t in GUIDE_TIPS" :key="t.id"
              class="gx-item space-y-0.5"
            >
              <div class="text-xs text-sunset-soft">{{ t.title }}</div>
              <div class="text-[11px] leading-relaxed text-body">{{ t.text }}</div>
            </div>
          </template>

          <!-- 物品:每样东西从哪来;有落点的给「前往」,点一下直接跳去产出界面 -->
          <template v-else-if="tab === 'item'">
            <section v-for="g in itemGroups" :key="g.group" class="space-y-1.5">
              <div class="card-title text-sunset-soft">{{ g.group }}</div>
              <div
                v-for="it in g.items" :key="it.id"
                class="gx-item space-y-1"
                :data-item="it.id"
              >
                <div class="flex items-center justify-between gap-2">
                  <span class="text-xs text-ink">{{ it.name }}</span>
                  <button
                    v-if="it.to"
                    class="btn shrink-0 btn-xs"
                    :data-guide-go="it.id" @click="go(it)"
                  >前往 ▸</button>
                </div>
                <div class="text-[10px] leading-relaxed text-mute">{{ it.from }}</div>
              </div>
            </section>
          </template>

          <!-- 图例:原先散在各页的说明段,归拢于此;入口点开时高亮并滚到对应条 -->
          <template v-else>
            <section v-for="g in legendGroups" :key="g.page" class="space-y-1.5">
              <div class="card-title text-sunset-soft">{{ g.page }}</div>
              <div
                v-for="l in g.items" :key="l.id"
                class="gx-item space-y-0.5"
                :class="focusId === l.id ? 'is-on' : ''"
                :data-legend="l.id"
              >
                <div class="text-xs text-ink">{{ l.title }}</div>
                <div class="text-[11px] leading-relaxed text-body">{{ l.text }}</div>
              </div>
            </section>
          </template>
        </div>

        <p class="font-mono text-[9px] text-mute">随时可退出 · 关掉遮罩或按 ESC 同样可关</p>
      </div>
    </div>
  </Transition>
</template>
