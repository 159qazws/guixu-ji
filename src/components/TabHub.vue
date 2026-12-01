<script setup lang="ts">
import { computed, getCurrentInstance, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { HubTab } from './tabHub'
import GlyphIcon from './GlyphIcon.vue'
import { animGovernor, ANIM_MS } from '@/core/anim'

/**
 * 统一二级页签栏(一级 tab 内)。
 *
 * 两种用法:
 *  1) 组件模式:每个页签带 comp,切换即挂载对应组件(如主页的 修炼/人物/图鉴)。
 *  2) 插槽模式:页签不带 comp,承载页用默认插槽按 `active` 自行 v-if 渲染内容
 *     (如洞府/行囊,内容同源、不拆组件)。
 *
 * 深链一致性:仅**顶层承载页**传 `sync`。此时页签初值取自 `?tab=`、切换时回写
 * `router.replace`(保留其余查询参数),并监听 query 变化(前进/后退、外部跳转)。
 * 嵌套页签(如人物页内的 道基/功法/称号)不传 sync,免得两层页签抢同一个 query。
 */
const props = defineProps<{ tabs: HubTab[]; initial?: string; sync?: boolean }>()

const route = useRoute()
const router = useRouter()

const isKey = (k: unknown): k is string =>
  typeof k === 'string' && props.tabs.some((t) => t.key === k)

function initialKey(): string {
  if (props.initial && isKey(props.initial)) return props.initial
  if (props.sync && isKey(route.query.tab)) return route.query.tab as string
  return props.tabs[0]?.key ?? ''
}

const active = ref(initialKey())
const current = computed(() => props.tabs.find((t) => t.key === active.value) ?? props.tabs[0])

if (props.sync) {
  // query 变则页签跟:后退回到上一个页签,外部深链也认
  watch(
    () => route.query.tab,
    (v) => { active.value = isKey(v) ? v : (props.tabs[0]?.key ?? '') }
  )
}

function pick(k: string) {
  active.value = k
  if (props.sync) router.replace({ query: { ...route.query, tab: k } })
}

/**
 * 页签多到一行放不下时,把当前项滚进视野。
 *
 * 竖屏下 7~11 个二级页签若折行,会稳定吃掉两行首屏高度;改成横向滚动后,
 * 必须补这一段,否则深链落到最后一个页签时人只看见最前面几个。
 * 用 offsetLeft 手算,不调 scrollIntoView —— 后者会顺带滚动整个页面。
 */
const barRef = ref<HTMLElement | null>(null)
function revealActive(behavior: ScrollBehavior = 'smooth') {
  const bar = barRef.value
  if (!bar) return
  const btn = [...bar.querySelectorAll<HTMLElement>('[data-tab-key]')]
    .find((el) => el.dataset.tabKey === active.value)
  if (!btn) return
  const pad = 12
  const left = btn.offsetLeft
  const right = left + btn.offsetWidth
  const viewLeft = bar.scrollLeft
  const viewRight = viewLeft + bar.clientWidth
  if (left < viewLeft + pad) scrollBarTo(Math.max(0, left - pad), behavior)
  else if (right > viewRight - pad) scrollBarTo(right - bar.clientWidth + pad, behavior)
}

/** happy-dom 里 scrollTo 不保证存在;测试环境只落 scrollLeft,不抛错 */
function scrollBarTo(left: number, behavior: ScrollBehavior) {
  const bar = barRef.value
  if (!bar) return
  if (typeof bar.scrollTo === 'function') bar.scrollTo({ left, behavior })
  else bar.scrollLeft = left
}

onMounted(() => nextTick(() => revealActive('auto')))
watch(active, () => nextTick(() => revealActive()))

/**
 * 键盘换页:焦点落在页签栏内时,←/→ 循环、Home/End 首尾。
 *
 * 参考参考游戏的键盘导航,但只收在页签栏内部 —— 不做全局字母快捷键,
 * 免得与输入框、弹窗、战斗操作抢键。切换后焦点跟到新页签,键盘用户不必再 Tab 一轮。
 */
function onTabsKeydown(e: KeyboardEvent) {
  const n = props.tabs.length
  if (!n) return
  const i = props.tabs.findIndex((t) => t.key === active.value)
  let next = -1
  if (e.key === 'ArrowRight') next = (i + 1) % n
  else if (e.key === 'ArrowLeft') next = (i - 1 + n) % n
  else if (e.key === 'Home') next = 0
  else if (e.key === 'End') next = n - 1
  if (next < 0) return
  e.preventDefault()
  pick(props.tabs[next].key)
  const buttons = (e.currentTarget as HTMLElement | null)?.querySelectorAll<HTMLElement>('[role="tab"]')
  buttons?.[next]?.focus()
}

/**
 * 换页动效:内容区轻升淡入,页签栏不动。
 *
 * 通道按实例分开(嵌套 TabHub 互不抢占),但连点换页仍要走冷却:
 * 上一段还没落定就再切,直接不重播 —— 宁可少一次,也不让两层位移叠在一起。
 * 时长含最多 60ms 的逐子元素延迟,所以占位比动画本体多留 80ms。
 */
// 通道名必须全局唯一:若用实例内的自增序号,每个实例都从 1 开始,嵌套的两层
// 页签(乃至测试里连着 mount 的多个实例)会撞进同一个通道、互抢冷却。
// 组件实例 uid 是进程内全局自增的,正好拿来当通道后缀。
const swapChannel = `tab-swap:${getCurrentInstance()?.uid ?? 0}`
const SWAP_MS = ANIM_MS.scene + 80
const swapping = ref(false)
let swapTimer: ReturnType<typeof setTimeout> | null = null

watch(active, () => {
  if (!animGovernor.request(swapChannel, { priority: 'transition', duration: SWAP_MS, cooldown: 120 })) return
  swapping.value = true
  if (swapTimer) clearTimeout(swapTimer)
  swapTimer = setTimeout(() => {
    swapping.value = false
    swapTimer = null
  }, SWAP_MS)
})

onUnmounted(() => {
  if (swapTimer) clearTimeout(swapTimer)
  animGovernor.release(swapChannel)
})
</script>

<template>
  <div class="space-y-3" :class="{ 'hub-swap': swapping }">
    <div class="hub-tabs" role="tablist" ref="barRef" @keydown="onTabsKeydown">
      <button
        v-for="t in tabs"
        :key="t.key"
        class="hub-tab"
        :class="{ 'hub-tab--icon': !!t.icon }"
        :aria-current="t.key === active"
        role="tab"
        :data-tab-key="t.key"
        :data-tab-icon="t.icon ?? undefined"
        @click="pick(t.key)"
      >
        <!-- 图标是装饰:页签文字已经在念同一个意思,读屏器不必再念一遍图形名 -->
        <GlyphIcon v-if="t.icon" :name="t.icon" :size="13" class="hub-tab-glyph" />
        <span class="hub-tab-text">{{ t.label }}</span><i v-if="t.dot" class="ink-dot hub-tab-dot" aria-hidden="true" />
      </button>
    </div>
    <!-- key 绑页签 key:同一组件被多个二级页签复用(如 PathView 的命题/逆旅),
         换页签必须重建实例,否则新 props 不会重新落地初始页签。 -->
    <component v-if="current?.comp" :is="current.comp" :key="current.key" v-bind="current.props ?? {}" />
    <slot v-else :active="active" />
  </div>
</template>
