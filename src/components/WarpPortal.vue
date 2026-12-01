<script setup lang="ts">
import { ref } from 'vue'

// 入道传送门:与开屏的「退潮见岸」接得上 —— 岸上的人走下水,向下沉。
//
// 旧版是「静止同心圆 + 向外飞散的粒子」:像在旁边看一个标记,不像**穿过**。
// 重做后是一条**方向明确的旅程**:
//   ① 落水:水花自中心炸开(一圈涟漪向外)
//   ② 下沉:气泡自下而上掠过(视差 = 下沉感),波纹不断掠过镜头
//   ③ 见底:光从下方亮起,「归墟境开」四字下沉到位
//
// 关键在方向:旧版粒子朝**外**飞(扩张),新版气泡朝**上**飞(我在往下走)。
// 一个字就能把「旁观」改成「经历」。

const visible = ref(false)
const title = ref('归墟境开')
const subtitle = ref('一念归墟 · 仙路自此始')

const BUBBLE_COUNT = 34
const RING_COUNT = 5

function show(opts?: { title?: string; subtitle?: string }) {
  title.value = opts?.title ?? '归墟境开'
  subtitle.value = opts?.subtitle ?? '一念归墟 · 仙路自此始'
  visible.value = true
}
function hide() {
  visible.value = false
}
defineExpose({ show, hide })

/** 气泡:确定性伪随机 —— 每次下沉的轨迹一致,不闪 */
function bubbleStyle(index: number): Record<string, string> {
  const x = 8 + ((index * 27) % 84)          // 横向散布 8%~92%
  const size = 2 + ((index * 13) % 30) / 10  // 2~5px
  const delay = ((index * 17) % 90) / 100    // 0~0.9s
  const dur = 1.1 + ((index * 23) % 90) / 100
  const drift = -18 + ((index * 31) % 36)    // 上浮时的横向漂移
  return {
    '--x': `${x}%`,
    '--size': `${size.toFixed(1)}px`,
    '--delay': `${delay}s`,
    '--dur': `${dur}s`,
    '--drift': `${drift}px`
  }
}

/** 波纹:自中心向外掠过的同心圆(不是静止的圈,是一圈圈扩过去) */
function ringStyle(index: number): Record<string, string> {
  return { animationDelay: `${0.35 + index * 0.24}s` }
}
</script>

<template>
  <Teleport to="body">
    <Transition name="warp">
      <div v-if="visible" class="warp-overlay">
        <!-- 水色:随下沉逐渐变深(上方亮、下方暗,像真的在往下走) -->
        <div class="warp-depth" />

        <!-- 气泡:自下而上掠过 —— 方向就是「我在下沉」 -->
        <div class="warp-bubbles">
          <span v-for="i in BUBBLE_COUNT" :key="i" class="warp-bubble" :style="bubbleStyle(i)" />
        </div>

        <!-- 波纹:一圈圈向外扩,像入水后的余波 -->
        <div class="warp-ripples">
          <span v-for="i in RING_COUNT" :key="i" class="warp-ripple" :style="ringStyle(i)" />
        </div>

        <!-- 底光:沉到底时从下方亮起 -->
        <div class="warp-glow" />

        <!-- 字:随下沉落位 -->
        <div class="warp-text">
          <p class="warp-title">{{ title }}</p>
          <p class="warp-subtitle">{{ subtitle }}</p>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style>
/* Teleport 到 body,scoped 失效 —— 全局作用域 + warp- 前缀防撞名 */
.warp-overlay {
  position: fixed;
  inset: 0;
  z-index: 9999;
  overflow: hidden;
  pointer-events: none;
  background: #04070d;
}

/* ---- 水色:上亮下暗,制造「正在往下」的纵深 ---- */
.warp-depth {
  position: absolute;
  inset: 0;
  background: linear-gradient(to bottom,
    rgba(10, 22, 36, 0.4) 0%,
    rgba(6, 14, 24, 0.85) 45%,
    rgba(2, 6, 14, 1) 100%);
  animation: warp-depth-in 1.2s ease-out both;
}
@keyframes warp-depth-in {
  from { opacity: 0; }
  to { opacity: 1; }
}

/* ---- 气泡:自下而上(方向是关键) ---- */
.warp-bubbles { position: absolute; inset: 0; }
.warp-bubble {
  position: absolute;
  left: var(--x);
  bottom: -8%;
  width: var(--size);
  height: var(--size);
  border-radius: 50%;
  background: radial-gradient(circle at 35% 35%, rgba(220, 240, 255, 0.95), rgba(140, 180, 210, 0.35));
  box-shadow: 0 0 6px rgba(160, 200, 230, 0.5);
  opacity: 0;
  animation: warp-bubble-rise var(--dur) linear infinite;
  animation-delay: var(--delay);
}
@keyframes warp-bubble-rise {
  0% { opacity: 0; transform: translate(0, 0) scale(0.6); }
  15% { opacity: 0.85; }
  80% { opacity: 0.5; }
  100% { opacity: 0; transform: translate(var(--drift), -108vh) scale(1.1); }
}

/* ---- 波纹:一圈圈向外扩 ---- */
.warp-ripples {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
}
.warp-ripple {
  position: absolute;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  border: 1.5px solid rgba(150, 195, 225, 0.55);
  opacity: 0;
  animation: warp-ripple-out 2.2s cubic-bezier(0.2, 0.7, 0.35, 1) infinite;
}
@keyframes warp-ripple-out {
  0% { opacity: 0.75; transform: scale(0.4); }
  70% { opacity: 0.18; }
  100% { opacity: 0; transform: scale(6.5); }
}

/* ---- 底光:沉到底时自下方亮起 ---- */
.warp-glow {
  position: absolute;
  left: 50%;
  bottom: -18%;
  width: 150%;
  height: 62%;
  transform: translateX(-50%);
  background: radial-gradient(ellipse at 50% 100%, rgba(150, 200, 235, 0.42), rgba(90, 140, 180, 0.16) 45%, transparent 72%);
  opacity: 0;
  animation: warp-glow-in 1.6s ease-out 0.55s both;
}
@keyframes warp-glow-in {
  from { opacity: 0; transform: translateX(-50%) translateY(24px); }
  to { opacity: 1; transform: translateX(-50%) translateY(0); }
}

/* ---- 字:随下沉落位 ---- */
.warp-text {
  position: absolute;
  left: 0;
  right: 0;
  top: 40%;
  text-align: center;
  opacity: 0;
  animation: warp-text-down 1.1s cubic-bezier(0.25, 1.2, 0.4, 1) 0.75s both;
}
@keyframes warp-text-down {
  from { opacity: 0; transform: translateY(-22px); }
  to { opacity: 1; transform: translateY(0); }
}
.warp-title {
  margin: 0;
  font-size: 24px;
  letter-spacing: 0.42em;
  color: #e7ecf5;
  text-shadow: 0 0 20px rgba(143, 179, 201, 0.6);
}
.warp-subtitle {
  margin: 8px 0 0;
  font-size: 11px;
  letter-spacing: 0.38em;
  color: rgba(231, 236, 245, 0.5);
}

.warp-enter-active, .warp-leave-active { transition: opacity 0.34s ease; }
.warp-enter-from, .warp-leave-to { opacity: 0; }

/* 尊重「减少动态效果」:直接呈现终态 */
@media (prefers-reduced-motion: reduce) {
  .warp-bubble, .warp-ripple { display: none; }
  .warp-depth, .warp-glow, .warp-text { animation: none; opacity: 1; }
}

/* 游戏内「减少动效」开关:本层 Teleport 到 body,靠 App.vue 镜像到 <html>
   的 .fx-reduced 祖先类生效(与系统偏好同档处理)。 */
.fx-reduced .warp-bubble,
.fx-reduced .warp-ripple { display: none; }
.fx-reduced .warp-depth,
.fx-reduced .warp-glow,
.fx-reduced .warp-text { animation: none; opacity: 1; }
.fx-reduced .warp-enter-active,
.fx-reduced .warp-leave-active { transition: none; }
</style>
