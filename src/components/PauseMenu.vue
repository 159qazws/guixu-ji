<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import { playSfx } from '@/core/sfx'
import { useSettings } from '@/stores/settings'

/**
 * 暂停菜单(界面层挂起)。
 *
 * 为什么不是「冻结引擎」:本作是挂机制,冻结心跳会连带断掉离线收益与在线时长结算,
 * 与既有设计冲突。所以这里做的是**界面挂起** —— 压一层遮罩、接管手势与 Esc,
 * 引擎照常走;关掉即回到原处,进度一秒不差。
 *
 * 层级纪律:只在 App 里「没有更高优先级的模态」时才允许打开(见 core/pauseMenu 的闸),
 * 因此它永远是最上面那一层,不会和身死/破境/剧情叠着互相压。
 */
const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ (e: 'close'): void; (e: 'guide'): void; (e: 'settings'): void; (e: 'home'): void }>()

const settings = useSettings()
/** 游戏内减动效开关:Teleport 到 body 后不在 .fx-reduced 祖先下,故自己挂这个类 */
const fxClass = computed(() => (settings.reduceFx ? 'fx-reduced' : ''))

const cardEl = ref<HTMLElement | null>(null)
const primaryEl = ref<HTMLButtonElement | null>(null)
/** 打开前的焦点位置:关闭时还回去,键盘玩家的 Tab 顺序不被打乱 */
let prevFocus: HTMLElement | null = null

function close() {
  if (props.open) emit('close')
}

function onKeydown(ev: KeyboardEvent) {
  if (ev.key === 'Escape') {
    ev.preventDefault()
    close()
    return
  }
  // 焦点圈在菜单内:Tab 到底再回到第一颗,不逃到被遮住的下层页面
  if (ev.key === 'Tab' && cardEl.value) {
    const list = [...cardEl.value.querySelectorAll<HTMLElement>('button, [href], [tabindex]:not([tabindex="-1"])')]
    if (!list.length) return
    const first = list[0]
    const last = list[list.length - 1]
    const act = document.activeElement as HTMLElement | null
    if (!ev.shiftKey && act === last) { ev.preventDefault(); first.focus() }
    else if (ev.shiftKey && act === first) { ev.preventDefault(); last.focus() }
  }
}

watch(() => props.open, async (open) => {
  if (open) {
    prevFocus = (document.activeElement as HTMLElement | null) ?? null
    window.addEventListener('keydown', onKeydown)
    playSfx('click')
    await nextTick()
    primaryEl.value?.focus()
  } else {
    window.removeEventListener('keydown', onKeydown)
    // 还原焦点:只在原元素还在文档里时还原,否则会抛错或落到 body
    if (prevFocus && document.body.contains(prevFocus)) prevFocus.focus()
    prevFocus = null
  }
}, { immediate: true })

onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <Teleport to="body">
    <Transition name="pause-pop">
      <div v-if="open" class="pause-veil" :class="fxClass" @click.self="close">
        <div
          ref="cardEl"
          class="pause-card card"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pause-title"
          aria-describedby="pause-desc"
        >
          <div id="pause-title" class="pause-title">暂且歇手</div>
          <p id="pause-desc" class="pause-desc">
            画面停在此处,修行照旧 —— 挂机进度不受影响。
          </p>

          <button ref="primaryEl" class="btn btn-primary pause-btn pause-btn-primary" type="button" @click="close">
            继续修行
          </button>
          <div class="pause-row">
            <button class="btn pause-btn" type="button" @click="emit('guide')">图例与说明</button>
            <button class="btn pause-btn" type="button" @click="emit('settings')">设置</button>
          </div>
          <button class="btn btn-ghost pause-btn pause-btn-ghost" type="button" @click="emit('home')">回主界面</button>
          <p class="pause-foot">Esc 可随时收起</p>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
/* 遮罩:x.ai 的浮层不靠模糊玻璃,靠把底层压到近黑 —— 也省掉一整层 backdrop-filter 的
   合成开销(中低端机上它是最贵的一项)。0.82 足以让下层「退成背景」而不至于全黑。 */
.pause-veil {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgb(10 10 10 / 0.82);
}

/* 卡片形制全交给全局 .card + .dialog-card;这里只补本组件的排布与文案层级。
   .card 的 14px 内距满足不了暂停菜单需要的留白,故本组件把内距加到 22px。 */
.pause-card {
  width: min(340px, 100%);
  padding: 22px 20px 16px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  text-align: center;
}

.pause-title {
  font-size: 19px;
  font-weight: 400;
  letter-spacing: 0.18em;
  color: var(--gx-ink);
}

.pause-desc {
  margin: 0 0 4px;
  font-size: 12px;
  line-height: 1.7;
  color: var(--gx-mute);
}

/* 按钮形制(胶囊、三态、禁用)全部由全局 .btn / .btn-primary / .btn-ghost 提供。
   这里只做本菜单特有的「等宽两列 + 抬高到 44px 的手指目标」。 */
.pause-row {
  display: flex;
  gap: 10px;
}
.pause-btn {
  flex: 1;
  min-height: 44px;
  padding: 11px 14px;
  font-size: 14px;
}
.pause-btn-ghost {
  flex: none;
  min-height: 38px;
  font-size: 13px;
}

.pause-foot {
  margin: 2px 0 0;
  font-size: 11px;
  color: rgb(255 255 255 / 0.32);
  font-family: var(--gx-font-mono);
  letter-spacing: 0.04em;
}

/* 进场:遮罩淡入 + 卡片微微抬起;退场反向。两段都短(≤180ms),不拖沓 */
.pause-pop-enter-active,
.pause-pop-leave-active {
  transition: opacity 160ms ease;
}

.pause-pop-enter-active .pause-card,
.pause-pop-leave-active .pause-card {
  transition: transform 180ms cubic-bezier(0.22, 1, 0.36, 1), opacity 160ms ease;
}

.pause-pop-enter-from,
.pause-pop-leave-to {
  opacity: 0;
}

.pause-pop-enter-from .pause-card,
.pause-pop-leave-to .pause-card {
  transform: translateY(10px) scale(0.98);
  opacity: 0;
}

/* 尊重系统「减少动态效果」与游戏内减动效开关:两处都命中时只留淡入淡出 */
@media (prefers-reduced-motion: reduce) {
  .pause-pop-enter-active .pause-card,
  .pause-pop-leave-active .pause-card,
  .pause-btn {
    transition: none;
  }
  .pause-pop-enter-from .pause-card,
  .pause-pop-leave-to .pause-card {
    transform: none;
  }
}

/* 游戏内减动效开关:与全站 .fx-reduced 同一口径(系统偏好见上面的媒体查询) */
.pause-veil.fx-reduced .pause-card,
.pause-veil.fx-reduced .pause-btn {
  transition: none;
}

.pause-veil.fx-reduced .pause-btn:active {
  transform: none;
}
</style>
