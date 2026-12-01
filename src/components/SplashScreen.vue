<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useSettings } from '@/stores/settings'

// 开屏:一段有叙事的五幕(总长 6.4s)
//
//   1 漫     满屏潮水自下涌起,天光未开
//   2 退     潮水自两侧退去,露出墟底
//   3 剑起   墟底亮起,剑阵显形
//   4 剑散   八柄飞剑向四面八方射去(这一幕是主角,给足 1.9s)
//   5 收     落款落下,静置片刻,全场淡出
//
// 关于总长:曾放到 9.2s,实测太长 —— 开屏是**每次冷启都要等一遍**的东西,
// 而玩家总时长里它的边际价值最低。6.4s 是「每一幕都看得清」与「不至于烦」的折中;
// 嫌长还有点击跳过。要再调就改 duration 与 BEAT,两处一起改,别再单改一处。
//
// 「诸水皆归」之后是「剑离墟」—— 水退去,沉在底下的东西露出来,各自飞走。
//
// 为什么要「点击任意处跳过」:
//   开屏在每次冷启时都要等一遍。看过三遍的玩家只想进去玩 —— 跳过是必备的礼貌,
//   不是可选项。点击后立即转场(不播完剩下的幕),且不打断已经在飞的剑。
//
// 飞剑为什么用 JS 驱动而不是 CSS 动画:
//   试过三版 CSS 方案(play-state 切换 / class 补 animation-name / 换 keyframe 名),
//   在本页的多层 transition + Teleport 场景下都出现「动画名生效但 opacity 恒为 0」——
//   即动画被判定为「早已播完」。CSS 的动画时间轴与元素挂载时刻耦合太深,难控。
//   改用 rAF 逐帧算位置与透明度:进度由我们自己算,起点明确、必定可见。

const props = withDefaults(defineProps<{
  duration?: number
  title?: string
  subtitle?: string
}>(), {
  duration: 6400,
  title: '归墟纪',
  subtitle: '诸水皆归 · 一念开天'
})

const emit = defineEmits<{ done: [] }>()

const phase = ref<0 | 1 | 2 | 3 | 4>(0)
const leaving = ref(false)
/** 已请求离场:防止「跳过」与「自然结束」两条路重复触发转场 */
let finished = false

/** 序幕节奏(ms):每一幕的起点 */
const BEAT = { tideOut: 750, swordsRise: 1750, swordsFly: 2500, caption: 4300 }

/** 水痕:退潮留下的横向波光 */
const ripples = computed(() => Array.from({ length: 7 }, (_, i) => ({
  delay: +(0.95 + i * 0.05).toFixed(2),
  y: 56 + i * 4.5,
  op: +(0.26 - i * 0.03).toFixed(3)
})))

// ── 填充画面:开屏原来只有八柄剑 + 落款,大片黑底显得空 ──
// 三层纵深,各司其职:远处星子给「天」,近处灵尘给「动」,中心归墟之眼给「深」。
// 全部是挂载即存在的元素 + CSS 动画(与潮水/落款同一路数,不存在
// 「动画被判定已播完」那个坑 —— 那个坑只出在挂载后再补 animation-name 的写法上)。

/** 星子:上半屏的静态微光,错开闪烁 */
const stars = computed(() => Array.from({ length: 46 }, (_, i) => ({
  x: +(((i * 61) % 97) + 1.5).toFixed(1),
  y: +(((i * 37) % 54) + 2).toFixed(1),
  size: +((1 + (i % 3) * 0.5).toFixed(1)),
  op: +(0.2 + ((i * 13) % 5) * 0.11).toFixed(2),
  delay: +(((i * 29) % 40) / 10).toFixed(1),
  dur: +(3 + ((i * 7) % 4)).toFixed(1)
})))

/** 灵尘:自下而上缓缓浮起的微光,让静态画面有呼吸 */
const motes = computed(() => Array.from({ length: 24 }, (_, i) => ({
  x: +(((i * 43) % 94) + 3).toFixed(1),
  size: +((2 + (i % 4) * 1.6).toFixed(1)),
  delay: +(((i * 31) % 55) / 10).toFixed(2),
  dur: +(6 + ((i * 17) % 7)).toFixed(1),
  drift: +(((i % 5) - 2) * 12).toFixed(0),
  op: +(0.14 + ((i * 19) % 4) * 0.09).toFixed(2)
})))

/** 归墟之眼:中心的同心环,缓慢外扩 —— 给「深」,也让画面中心不空 */
const rings = computed(() => Array.from({ length: 4 }, (_, i) => ({
  delay: +(i * 1.6).toFixed(1),
  dur: 6.4
})))

export interface SwordState {
  angle: number
  dist: number
  len: number
  w: number
  /** 起飞时刻(ms,相对开屏开始) */
  start: number
  /** 飞行时长(ms) */
  dur: number
  /** 当前进度 0~1 */
  p: number
  /** 已飞出的距离(px) */
  moved: number
  opacity: number
}

/** 八柄剑,八向 —— 要「看得清每一柄」,不是一片糊过去的剑光 */
const SWORDS = 8

/**
 * 剑阵:确定性伪随机 —— 每次开屏一致,不闪。
 * 角度均分 360°(每 45° 一柄),只做小幅抖动,保证「四面八方」是真的八向,
 * 而不是随机撒点后看起来像一团。
 */
function buildSwords(): SwordState[] {
  return Array.from({ length: SWORDS }, (_, i) => ({
    angle: i * 45 + ((i * 17) % 13) - 6,
    // 飞得远:要真正飞出屏外,而不是在中心抖一下(屏高按 900 估,对角约 520+)
    dist: 520 + ((i * 67) % 220),
    len: 58 + ((i * 23) % 46),          // 剑身 58~104px,比原来长,看得见
    w: 3 + ((i * 5) % 3) * 0.8,         // 剑宽 3~4.6px,细了在这个时长里会看不清
    // 起飞错开:先是剑起那一幕成阵,再依次射出 —— 间隔要小,整体仍像一次齐射
    start: BEAT.swordsFly + ((i * 37) % 280),
    dur: 1150 + ((i * 61) % 380),       // 飞行 1.15~1.5s
    p: 0,
    moved: 0,
    opacity: 0
  }))
}

const swords = ref<SwordState[]>(buildSwords())

let raf = 0
let t0 = 0
/** 兜底计时器:rAF 被容器挂起时的唯一出路 */
let fallback = 0

/**
 * 降级:系统「减少动态效果」或游戏内 fx-reduced 开关任一为真,飞剑的逐帧运动整段跳过。
 * CSS 只能停 CSS 动画,八柄剑是 rAF 逐帧驱动的 —— 原先媒体查询里写着「剑不飞」,
 * 但 JS 没有对应闸门,剑实际上还在飞,这里补上。幕次推进仍照常(天光/落款按时到位)。
 */
const reduceMotion =
  useSettings().reduceFx ||
  (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches)

/** 转场:淡出并通知外层。两条触发路径(自然结束 / 点击跳过)共用一个出口 */
function finish() {
  if (finished) return
  finished = true
  leaving.value = true
  setTimeout(() => emit('done'), 560)
}

/** 点击任意处跳过 —— 剩下的幕不再播,立即转场 */
function skip() {
  finish()
}

/** 页面重新可见:若已经到点就直接转场(补上 rAF 挂起期间欠下的那一拍) */
function onVisible() {
  if (document.hidden || finished) return
  if (performance.now() - t0 >= props.duration) finish()
}

onMounted(() => {
  t0 = performance.now()
  // 冷启动时容器常先建 WebView、再把它显示出来 —— 这期间 rAF 是**整段挂起**的,
  // 逐帧推进永远走不到终点,开屏就成了「一直黑屏进不去」。开屏只是氛围,
  // 绝不能挡住入口,故再挂一条计时器兜底:到点无论 rAF 有没有跑都转场。
  fallback = window.setTimeout(finish, props.duration + 800)
  document.addEventListener('visibilitychange', onVisible)
  // 后台加载的冷启动:玩家此刻根本看不到,这遍开屏直接跳过,别在切到前台后再堵一次
  if (document.hidden) { finish(); return }
  const step = () => {
    const t = performance.now() - t0
    // 幕次推进
    const ph = t >= BEAT.caption ? 4 : t >= BEAT.swordsFly ? 3 : t >= BEAT.swordsRise ? 2 : t >= BEAT.tideOut ? 1 : 0
    if (ph !== phase.value) phase.value = ph as typeof phase.value

    // 逐帧算每一柄剑:进度、位移、透明度。
    // 必须生成**新对象**:原地改属性在深层嵌套下不保证触发重渲染(实测位移就是因此丢的)。
    // 降级路径下整段跳过:剑保持初始态(opacity 0),不产出逐帧对象,也省下重渲染。
    if (!reduceMotion) {
      swords.value = swords.value.map((s) => {
        const p = Math.max(0, Math.min(1, (t - s.start) / s.dur))
        if (p === s.p) return s
        // 缓出:起步快、末端慢 —— 像被掷出去,而不是匀速平移
        const eased = 1 - (1 - p) ** 2.6
        // 透明度:起手淡入,末段淡出 —— 尾部消失才像「飞远」而非「被裁掉」
        const opacity = p <= 0 ? 0 : p < 0.1 ? p / 0.1 : p > 0.72 ? Math.max(0, (1 - p) / 0.28) : 1
        return { ...s, p, moved: eased * s.dist, opacity }
      })
    }

    if (t >= props.duration) { finish(); return }
    raf = requestAnimationFrame(step)
  }
  raf = requestAnimationFrame(step)
})

onUnmounted(() => {
  if (raf) cancelAnimationFrame(raf)
  if (fallback) clearTimeout(fallback)
  document.removeEventListener('visibilitychange', onVisible)
})

/** 单柄剑的位移:沿自身角度向外推 */
function swordTransform(s: SwordState): string {
  return `rotate(${s.angle}deg) translateY(${-s.moved.toFixed(1)}px)`
}
</script>

<template>
  <Teleport to="body">
    <div class="gx-splash" :class="[`gx-phase-${phase}`, { 'gx-leaving': leaving }]" @click="skip" data-splash="1">
      <!-- 天光:整场的环境光,先暗后明 -->
      <div class="gx-sky" />

      <!-- 星子:上半屏的微光,撑住「天」这一层 -->
      <div class="gx-stars">
        <span
          v-for="(s, i) in stars" :key="i"
          class="gx-star"
          :style="{
            left: s.x + '%', top: s.y + '%',
            width: s.size + 'px', height: s.size + 'px',
            '--op': s.op,
            animationDelay: s.delay + 's',
            animationDuration: s.dur + 's'
          }"
        />
      </div>

      <!-- 归墟之眼:中心同心环,缓慢外扩 -->
      <div class="gx-eye">
        <span
          v-for="(r, i) in rings" :key="i"
          class="gx-ring"
          :style="{ animationDelay: r.delay + 's', animationDuration: r.dur + 's' }"
        />
      </div>

      <!-- 潮水:左右两片,自下满屏,再向两侧退去 -->
      <div class="gx-tide gx-tide-l" />
      <div class="gx-tide gx-tide-r" />

      <!-- 剑光:墟底亮起(第三幕起) -->
      <div class="gx-forge-light" />

      <!-- 灵尘:自下浮起的微光,给画面「活气」 -->
      <div class="gx-motes">
        <span
          v-for="(m, i) in motes" :key="i"
          class="gx-mote"
          :style="{
            left: m.x + '%',
            width: m.size + 'px', height: m.size + 'px',
            '--op': m.op, '--drift': m.drift + 'px',
            animationDelay: m.delay + 's',
            animationDuration: m.dur + 's'
          }"
        />
      </div>

      <!-- 八柄飞剑:位置与透明度由 JS 逐帧给(见脚本注释) -->
      <div class="gx-swords">
        <span
          v-for="(s, i) in swords" :key="i"
          class="gx-sword"
          :style="{
            width: s.w.toFixed(1) + 'px',
            height: s.len + 'px',
            opacity: s.opacity.toFixed(3),
            transform: swordTransform(s)
          }"
        />
      </div>

      <!-- 水痕:退潮后残留的横向波光 -->
      <div class="gx-ripples">
        <span
          v-for="(r, i) in ripples" :key="i"
          class="gx-ripple"
          :style="{ top: r.y + '%', '--op': r.op, animationDelay: r.delay + 's' }"
        />
      </div>

      <!-- 压角:让四周稍暗,视线收拢到中心(在文字之下,免得把落款也压暗) -->
      <div class="gx-vignette" />

      <!-- 落款 -->
      <div class="gx-caption">
        <h1 class="gx-title">
          <span v-for="(ch, i) in title.split('')" :key="i" class="gx-char" :style="{ animationDelay: (4.3 + i * 0.15) + 's' }">{{ ch }}</span>
        </h1>
        <p class="gx-sub">{{ subtitle }}</p>
      </div>

      <!-- 跳过提示:看过三遍的人只想进去玩,这一点必须一眼可见 -->
      <div class="gx-skip" data-skip-hint="1">点击任意处进入</div>
    </div>
  </Teleport>
</template>

<style>
/* Teleport 到 body,scoped 失效 —— 全局作用域 + gx- 前缀防撞名 */
.gx-splash {
  position: fixed;
  inset: 0;
  z-index: 9998;
  overflow: hidden;
  background: #04060b;
  transition: opacity 0.5s ease;
}
.gx-leaving { opacity: 0; }

/* ---- 天光:自下而上的冷青光,随幕次渐亮 ---- */
.gx-sky {
  position: absolute;
  inset: 0;
  background: radial-gradient(ellipse 120% 60% at 50% 108%, rgba(90, 130, 160, 0.22), transparent 70%);
  opacity: 0;
  transition: opacity 1.4s ease;
}
.gx-phase-1 .gx-sky, .gx-phase-2 .gx-sky, .gx-phase-3 .gx-sky, .gx-phase-4 .gx-sky { opacity: 1; }
.gx-phase-2 .gx-sky, .gx-phase-3 .gx-sky, .gx-phase-4 .gx-sky {
  background: radial-gradient(ellipse 120% 62% at 50% 106%, rgba(120, 168, 200, 0.32), transparent 72%);
}

/* ---- 潮水:两片水幕,自下满屏,再向两侧退去 ---- */
.gx-tide {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 51%;
  background: linear-gradient(to top, rgba(24, 44, 68, 0.98), rgba(10, 20, 34, 0.96));
  box-shadow: 0 0 40px 12px rgba(20, 36, 56, 0.9);
}
.gx-tide::after {
  content: '';
  position: absolute;
  top: 0;
  bottom: 0;
  width: 2px;
  background: linear-gradient(to bottom, transparent, rgba(160, 200, 225, 0.8), transparent);
  opacity: 0.85;
}
.gx-tide-l { left: 0; animation: gx-tide-rise 0.78s cubic-bezier(0.3, 0.9, 0.3, 1) both; }
.gx-tide-l::after { right: 0; }
.gx-tide-r { right: 0; animation: gx-tide-rise 0.78s cubic-bezier(0.3, 0.9, 0.3, 1) both; }
.gx-tide-r::after { left: 0; }
@keyframes gx-tide-rise {
  from { transform: translateY(100%); }
  to { transform: translateY(0); }
}
.gx-phase-1 .gx-tide, .gx-phase-2 .gx-tide, .gx-phase-3 .gx-tide, .gx-phase-4 .gx-tide {
  transition: transform 1.5s cubic-bezier(0.45, 0, 0.15, 1), opacity 1.5s ease;
  opacity: 0;
}
.gx-phase-1 .gx-tide-l, .gx-phase-2 .gx-tide-l, .gx-phase-3 .gx-tide-l, .gx-phase-4 .gx-tide-l { transform: translateX(-104%); }
.gx-phase-1 .gx-tide-r, .gx-phase-2 .gx-tide-r, .gx-phase-3 .gx-tide-r, .gx-phase-4 .gx-tide-r { transform: translateX(104%); }

/* ---- 万剑:位置与透明度全由 JS 给,这里只管外形 ---- */
.gx-swords {
  position: absolute;
  left: 50%;
  top: 62%;
  width: 0;
  height: 0;
}
.gx-sword {
  position: absolute;
  left: 0;
  top: 0;
  /* 剑尖朝外:亮线,尾端渐隐 —— 像剑光而不是棍子 */
  background: linear-gradient(to top, rgba(183, 212, 232, 0) 0%, rgba(220, 240, 255, 0.9) 45%, #fff 100%);
  border-radius: 1px;
  transform-origin: 50% 100%;
  box-shadow: 0 0 7px rgba(170, 212, 240, 0.85);
  will-change: transform, opacity;
}

/* 剑光:墟底亮起 —— 给这一幕一个光源,不然剑是「飘」的 */
.gx-forge-light {
  position: absolute;
  left: 50%;
  top: 62%;
  width: 240%;
  height: 52%;
  transform: translate(-50%, -50%) scale(0.4);
  background: radial-gradient(ellipse at center, rgba(195, 228, 250, 0.45), rgba(110, 160, 200, 0.16) 42%, transparent 70%);
  opacity: 0;
  transition: opacity 1s ease, transform 1.6s cubic-bezier(0.2, 0.8, 0.3, 1);
}
.gx-phase-2 .gx-forge-light { opacity: 0.85; transform: translate(-50%, -50%) scale(1); }
.gx-phase-3 .gx-forge-light { opacity: 1; transform: translate(-50%, -50%) scale(1.18); }
.gx-phase-4 .gx-forge-light { opacity: 0.3; }

/* ---- 水痕:退潮后残留的横向波光 ---- */
.gx-ripples { position: absolute; inset: 0; }
.gx-ripple {
  position: absolute;
  left: 8%;
  right: 8%;
  height: 1px;
  background: linear-gradient(to right, transparent, rgba(183, 212, 232, 0.9), transparent);
  opacity: 0;
  animation: gx-ripple-in 1.4s ease-out both;
}
@keyframes gx-ripple-in {
  0% { opacity: 0; transform: scaleX(0.4); }
  40% { opacity: var(--op, 0.25); }
  100% { opacity: 0; transform: scaleX(1.06); }
}
.gx-phase-0 .gx-ripple { display: none; }

/* ---- 落款 ---- */
.gx-caption {
  position: absolute;
  left: 0;
  right: 0;
  top: 30%;
  text-align: center;
}
.gx-title {
  margin: 0;
  font-size: 32px;
  letter-spacing: 0.34em;
  color: #e7ecf5;
  text-shadow: 0 0 20px rgba(143, 179, 201, 0.55);
}
.gx-char {
  display: inline-block;
  opacity: 0;
  transform: translateY(-12px);
  animation: gx-char-drop 0.8s cubic-bezier(0.25, 1.4, 0.4, 1) both;
}
@keyframes gx-char-drop {
  to { opacity: 1; transform: translateY(0); }
}
.gx-sub {
  margin: 10px 0 0;
  font-size: 11px;
  letter-spacing: 0.5em;
  color: rgba(231, 236, 245, 0.42);
  opacity: 0;
  /* 与 BEAT.caption 对齐:标题落款之后 0.6s 起,给足时间不被打断 */
  animation: gx-sub-in 1s ease-out 4.9s both;
}
@keyframes gx-sub-in {
  from { opacity: 0; letter-spacing: 0.75em; }
  to { opacity: 1; letter-spacing: 0.5em; }
}

/* ---- 星子:上半屏的微光 ---- */
.gx-stars { position: absolute; inset: 0; }
.gx-star {
  position: absolute;
  border-radius: 50%;
  background: #dceaf7;
  opacity: var(--op, 0.3);
  box-shadow: 0 0 4px rgba(190, 220, 245, 0.7);
  animation-name: gx-twinkle;
  animation-timing-function: ease-in-out;
  animation-iteration-count: infinite;
}
@keyframes gx-twinkle {
  0%, 100% { opacity: calc(var(--op, 0.3) * 0.35); }
  50% { opacity: var(--op, 0.3); }
}

/* ---- 归墟之眼:中心同心环,缓慢外扩 ---- */
.gx-eye {
  position: absolute;
  left: 50%;
  top: 62%;
  width: 0;
  height: 0;
}
.gx-ring {
  position: absolute;
  left: 0;
  top: 0;
  width: 120px;
  height: 120px;
  margin: -60px 0 0 -60px;
  border-radius: 50%;
  border: 1px solid rgba(150, 195, 228, 0.3);
  /* 纯细线会读成「几何线框」,糊一点才像水下晕开的光 —— 这是水底,不是图纸 */
  filter: blur(0.6px);
  opacity: 0;
  animation-name: gx-ring-out;
  animation-timing-function: cubic-bezier(0.2, 0.7, 0.4, 1);
  animation-iteration-count: infinite;
}
@keyframes gx-ring-out {
  0% { transform: scale(0.24); opacity: 0; }
  22% { opacity: 0.42; }
  100% { transform: scale(1.9); opacity: 0; }
}

/* ---- 灵尘:自下浮起,给静态画面呼吸 ---- */
.gx-motes { position: absolute; inset: 0; overflow: hidden; }
.gx-mote {
  position: absolute;
  bottom: -8px;
  border-radius: 50%;
  background: radial-gradient(circle, rgba(205, 232, 252, 0.95), rgba(150, 195, 228, 0) 70%);
  opacity: 0;
  animation-name: gx-mote-rise;
  animation-timing-function: linear;
  animation-iteration-count: infinite;
}
@keyframes gx-mote-rise {
  0% { transform: translate(0, 0) scale(0.6); opacity: 0; }
  12% { opacity: var(--op, 0.25); }
  /* 到顶再淡出,避免在边界上「啪」地消失 */
  82% { opacity: var(--op, 0.25); }
  100% { transform: translate(var(--drift, 0px), -104vh) scale(1.15); opacity: 0; }
}

/* ---- 压角:四角稍暗,视线收拢 ---- */
.gx-vignette {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: radial-gradient(ellipse 78% 62% at 50% 52%, transparent 42%, rgba(2, 4, 8, 0.62) 100%);
}

/* ---- 跳过提示:右下角常驻,轻呼吸 ---- */
.gx-skip {
  position: absolute;
  right: 16px;
  bottom: 22px;
  font-size: 11px;
  letter-spacing: 0.24em;
  color: rgba(231, 236, 245, 0.34);
  opacity: 0;
  animation: gx-skip-in 0.8s ease-out 1.5s both, gx-skip-pulse 2.4s ease-in-out 2.3s infinite;
}
@keyframes gx-skip-in {
  from { opacity: 0; transform: translateY(6px); }
  to { opacity: 1; transform: translateY(0); }
}
@keyframes gx-skip-pulse {
  0%, 100% { opacity: 0.34; }
  50% { opacity: 0.72; }
}

/* 尊重「减少动态效果」:直接呈现终态(剑不飞) */
@media (prefers-reduced-motion: reduce) {
  .gx-tide, .gx-ripple, .gx-motes { display: none; }
  .gx-char, .gx-sub { animation: none; opacity: 1; transform: none; }
  .gx-sky, .gx-forge-light { opacity: 1; animation: none; }
  /* 星子停闪但保留(它们是「布景」不是「动效」),同心环则去掉 —— 环靠扩张才有意义 */
  .gx-star { animation: none; opacity: var(--op, 0.3); }
  .gx-ring { display: none; }
  /* 不播动画时,跳过提示直接常亮 —— 否则它会一直 opacity:0,等于没有 */
  .gx-skip { animation: none; opacity: 0.6; }
}

/* 游戏内「减少动效」开关:本层 Teleport 到 body,靠 App.vue 镜像到 <html>
   的 .fx-reduced 祖先类生效;剑的逐帧运动另有 JS 闸门(reduceMotion)。 */
.fx-reduced .gx-tide,
.fx-reduced .gx-ripple,
.fx-reduced .gx-motes { display: none; }
.fx-reduced .gx-char,
.fx-reduced .gx-sub { animation: none; opacity: 1; transform: none; }
.fx-reduced .gx-sky,
.fx-reduced .gx-forge-light { opacity: 1; animation: none; }
.fx-reduced .gx-star { animation: none; opacity: var(--op, 0.3); }
.fx-reduced .gx-ring { display: none; }
.fx-reduced .gx-skip { animation: none; opacity: 0.6; }
.fx-reduced .gx-splash { transition: none; }
</style>
