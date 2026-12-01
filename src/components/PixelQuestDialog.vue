<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { artOf, PLAYER_ART } from '@/data/art'
import { PIXEL_QUEST_ACTS, PIXEL_QUEST_TEXT, type PixelQuestAct } from '@/data/pixelQuest'
import {
  actionFor,
  canStandAt,
  collectedCount,
  createPixelQuestState,
  interactPixelQuest,
  itemAt,
  movePixelQuest,
  startSecondAct,
  startSnowPlus,
  type PixelQuestState
} from '@/core/pixelQuest'
import { playSfx, type SfxId } from '@/core/sfx'
import bgHome from '@/assets/ai/bg_home.webp'
import type { LampRecordId } from '@/data/lampRecord'
import {
  rainAmbienceOn,
  rainVolFactor,
  setRainDucked,
  setRainGust,
  startRainAmbience,
  stopRainAmbience
} from '@/core/rainAmbience'
import { useSettings } from '@/stores/settings'

const props = defineProps<{ open: boolean; startAct?: PixelQuestAct }>()
const emit = defineEmits<{ (e: 'close'): void; (e: 'done', kind: LampRecordId): void }>()

const state = ref<PixelQuestState>(createPixelQuestState(props.startAct ?? 1))
const dialog = ref<HTMLElement | null>(null)
const closeBtn = ref<HTMLButtonElement | null>(null)
const replayBtn = ref<HTMLButtonElement | null>(null)
const continueBtn = ref<HTMLButtonElement | null>(null)
const snowPlusBtn = ref<HTMLButtonElement | null>(null)
const playerArt = PLAYER_ART
const npcArt = computed(() => {
  if (state.value.act === 2) return artOf('enemy', 'e_boatkeeper')
  if (state.value.act === 3) return artOf('enemy', 'e_gatekeeper')
  return artOf('enemy', 'e_lampbearer')
})
const actConfig = computed(() => PIXEL_QUEST_ACTS[state.value.act])
const isSnow = computed(() => state.value.act === 3 || state.value.act === 4)
const isSnowPlus = computed(() => state.value.act === 4)
const isRain = computed(() => state.value.act === 5)
/** 第二阵:手里没干油又踩进水,雨丝紧一档,1.4 秒后自己回落到常态。 */
const gustOn = ref(false)
let gustTimer: ReturnType<typeof setTimeout> | null = null
/** 雨夜底噪是否真的起来了(音开关关着 / 无 WebAudio 时为 false) */
const rainAmb = ref(false)
/** 组件不一定装在 pinia 下(单测直接 mount);取不到设置就按默认静音,不抛错、不出声 */
function openRainAmbience(): boolean {
  let enabled = false
  let factor = 0.6
  try {
    const s = useSettings()
    enabled = !!s.sfxOn
    factor = rainVolFactor(s.sfxVol)
  } catch {
    enabled = false
  }
  return startRainAmbience({ enabled, volFactor: factor })
}
const collected = computed(() => collectedCount(state.value))
const itemName = computed(() => actConfig.value.itemName)
const itemTotal = computed(() => actConfig.value.items.length)
const lampsLit = computed(() => state.value.lampsLit)
const lampsTotal = computed(() => actConfig.value.lampTotal)
const action = computed(() => actionFor(state.value))
const rows = computed(() => actConfig.value.map.map((row, y) => row.map((tile, x) => ({ x, y, tile }))))
const boardBg = computed(() => isSnow.value
  ? `linear-gradient(rgba(36,52,63,.84), rgba(15,24,33,.94)), url(${bgHome})`
  : `linear-gradient(rgba(5,10,16,.86), rgba(5,10,16,.94)), url(${bgHome})`)
const finalTitle = computed(() => {
  if (state.value.act === 5) return PIXEL_QUEST_TEXT.rainDone
  if (state.value.act === 4) return PIXEL_QUEST_TEXT.snowPlusDone
  if (state.value.act === 3) return PIXEL_QUEST_TEXT.snowDone
  return PIXEL_QUEST_TEXT.done
})
const finalSub = computed(() => {
  if (state.value.act === 5) return PIXEL_QUEST_TEXT.rainDoneSub
  if (state.value.act === 4) return PIXEL_QUEST_TEXT.snowPlusDoneSub
  if (state.value.act === 3) return PIXEL_QUEST_TEXT.snowDoneSub
  return PIXEL_QUEST_TEXT.doneSub
})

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

function manhattan(x: number, y: number): number {
  return Math.abs(state.value.x - x) + Math.abs(state.value.y - y)
}

function isPlayer(x: number, y: number): boolean {
  return state.value.x === x && state.value.y === y
}

function isNpc(x: number, y: number): boolean {
  return actConfig.value.npc.x === x && actConfig.value.npc.y === y
}

function isLamp(x: number, y: number): boolean {
  return actConfig.value.lamp.x === x && actConfig.value.lamp.y === y
}

/** 雨夜的积水格:踩上去会打湿一盏干灯油。 */
function isWetSpot(x: number, y: number): boolean {
  return !!actConfig.value.wetSpots?.some((s) => s.x === x && s.y === y)
}

function itemAtCell(x: number, y: number) {
  return itemAt(x, y, state.value.act)
}

function itemVisible(x: number, y: number): boolean {
  const item = itemAtCell(x, y)
  return !!item && !state.value.collected.includes(item.id)
}

function canTap(x: number, y: number): boolean {
  return state.value.phase !== 'done' && manhattan(x, y) === 1 && canStandAt(x, y, state.value.act)
}

function tileLabel(x: number, y: number, tile: string): string {
  const names: Record<string, string> = {
    path: '驿道', grass: '草地', water: '水洼', tree: '树影',
    stone: '碑石', crystal: '天晶碎片', oil: '灯油', ember: '火炭',
    npc: actConfig.value.npcName, lamp: actConfig.value.lampName
  }
  return `第 ${x + 1} 列第 ${y + 1} 行 · ${names[tile] ?? tile}`
}

function step(dx: number, dy: number) {
  const before = state.value
  const r = movePixelQuest(before, dx, dy)
  const next = r.ok ? r.state : { ...before, message: r.reason || before.message }
  state.value = next
  // 烘干是在「站上干处」那一刻发生的,不在按图上 —— 声音跟着这一步走
  if (r.ok && next.wetOils < before.wetOils) safeSfx('lampDry')
}

function tapTile(x: number, y: number) {
  if (!canTap(x, y)) return
  step(x - state.value.x, y - state.value.y)
}

/** 组件不一定装在 pinia 下(单测直接 mount):取不到设置就不出声,绝不影响玩法 */
function safeSfx(id: SfxId) {
  try { playSfx(id) } catch { /* 无 pinia:静默 */ }
}

function doAction() {
  const before = state.value
  const r = interactPixelQuest(before)
  const next = r.ok ? r.state : { ...before, message: r.reason || before.message }
  state.value = next
  if (!r.ok) return
  // 手上给一点回应:点灯 > 捧油 > 烘干,一次动作只响一下
  if (!before.lampLit && next.lampLit) safeSfx('lampLit')
  else if (next.collected.length > before.collected.length) safeSfx('lampPick')
  else if (next.wetOils < before.wetOils) safeSfx('lampDry')
}

function replay() {
  // 再入梦:独立短梦回各自起点,双灯回第一夜
  const act = state.value.act === 4 ? 4 : state.value.act === 3 ? 3 : state.value.act === 5 ? 5 : 1
  state.value = createPixelQuestState(act)
}

function continueSecond() {
  const r = startSecondAct(state.value)
  state.value = r.ok ? r.state : { ...state.value, message: r.reason || state.value.message }
}

function continueSnowPlus() {
  const r = startSnowPlus(state.value)
  state.value = r.ok ? r.state : { ...state.value, message: r.reason || state.value.message }
}

function close() {
  emit('close')
}

function onKeydown(e: KeyboardEvent) {
  if (!dialog.value) return
  if (e.key === 'Escape') {
    e.preventDefault()
    close()
    return
  }
  const dirs: Record<string, [number, number]> = {
    ArrowUp: [0, -1], w: [0, -1], W: [0, -1],
    ArrowDown: [0, 1], s: [0, 1], S: [0, 1],
    ArrowLeft: [-1, 0], a: [-1, 0], A: [-1, 0],
    ArrowRight: [1, 0], d: [1, 0], D: [1, 0]
  }
  const dir = dirs[e.key]
  if (!dir) return
  e.preventDefault()
  step(dir[0], dir[1])
}

watch(() => props.open, async (open) => {
  if (open) {
    state.value = createPixelQuestState(props.startAct ?? 1)
    lockBody(true)
    // 雨夜起一层底噪;非雨夜确保没有残留
    rainAmb.value = state.value.act === 5 ? openRainAmbience() : false
    if (state.value.act !== 5) stopRainAmbience()
    await nextTick()
    closeBtn.value?.focus()
  } else {
    stopRainAmbience()
    rainAmb.value = false
    lockBody(false)
  }
}, { immediate: true })

// 灯一亮,檐下就干了:雨声压一档;灯灭(重开一局)再放回来
watch(() => state.value.lampLit, (lit) => setRainDucked(lit), { immediate: true })

watch(() => state.value.gusts, (count, prev) => {
  if (!count || count === prev) return
  gustOn.value = true
  setRainGust(true)
  if (gustTimer) clearTimeout(gustTimer)
  gustTimer = setTimeout(() => { gustOn.value = false; setRainGust(false) }, 1400)
})

watch([() => state.value.phase, () => state.value.act], ([phase, act]) => {
  if (phase !== 'done') return
  // 只有「一整局走完」才记灯:第一夜完成不算,第二夜=双灯,雪灯/风雪各记一盏。
  if (act === 2) emit('done', 'double')
  else if (act === 3) emit('done', 'snow')
  else if (act === 4) emit('done', 'snow-plus')
  else if (act === 5) emit('done', 'rain')
  nextTick(() => {
    if (act === 1) continueBtn.value?.focus()
    else if (act === 3) snowPlusBtn.value?.focus()
    else replayBtn.value?.focus()
  })
})

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
  if (props.open) lockBody(true)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  if (gustTimer) clearTimeout(gustTimer)
  stopRainAmbience()
  lockBody(false)
})
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      ref="dialog"
      class="pq-overlay fixed inset-0 z-[90] flex items-center justify-center bg-black/80 p-3"
      data-pixel-quest-dialog="1"
      :data-pixel-quest-act="state.act"
    >
      <section class="pq-shell w-full max-w-[360px] rounded-xl border border-bronze-bright/35 bg-[#0b111a] p-2.5 shadow-2xl">
        <header class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <h2 class="text-sm text-sunset-soft">{{ PIXEL_QUEST_TEXT.title }}</h2>
            <p class="pq-subtitle mt-0.5 text-[9px] text-ink/40">{{ actConfig.subtitle }} · {{ actConfig.tagline }} · 无奖励</p>
          </div>
          <button
            ref="closeBtn"
            class="btn btn-xs shrink-0"
            data-pixel-quest-close="1"
            @click="close"
          >离开</button>
        </header>

        <div class="mt-1.5 flex items-center justify-between gap-2 text-[10px] text-ink/55">
          <span data-pixel-quest-collected="1" :data-count="collected">{{ itemName }} <b class="text-sunset-soft">{{ collected }}/{{ itemTotal }}</b><span v-if="state.wetOils > 0" class="pq-wet" data-pixel-quest-wet="1"> · 湿 {{ state.wetOils }}</span></span>
          <span data-pixel-quest-lit="1" :data-lit="state.lampLit ? '1' : '0'">灯 · {{ state.lampLit ? '已亮' : '未亮' }}</span>
          <span data-pixel-quest-lamps="1" :data-lamps="lampsLit" :data-lamp-total="lampsTotal">{{ actConfig.lampHud }} {{ lampsLit }}/{{ lampsTotal }}</span>
        </div>

        <div
          class="pq-board mt-1.5 grid overflow-hidden rounded-md border border-hairline-strong/80"
          :class="{ 'pq-snow': isSnow, 'pq-snow-plus': isSnowPlus, 'pq-rain': isRain, 'pq-lamp-glow': state.lampLit, 'pq-gust': gustOn }"
          :style="{ backgroundImage: boardBg }"
          :data-pixel-pos="`${state.x},${state.y}`"
          :data-pixel-scene="isSnowPlus ? 'snow-plus' : isSnow ? 'snow' : isRain ? 'rain' : 'night'"
          :data-pixel-gust="gustOn ? '1' : '0'"
          :data-pixel-gust-count="state.gusts"
          :data-pixel-rain-amb="rainAmb && rainAmbienceOn() ? '1' : '0'"
          data-pixel-quest-grid="1"
        >
          <div class="grid grid-cols-9 gap-0">
            <button
              v-for="cell in rows.flat()"
              :key="`${cell.x}-${cell.y}`"
              type="button"
              class="pq-tile relative aspect-square min-w-0"
              :class="[`pq-cell-${cell.tile}`, { 'pq-adj': canTap(cell.x, cell.y) }]"
              :disabled="!canTap(cell.x, cell.y)"
              :aria-label="tileLabel(cell.x, cell.y, cell.tile)"
              :data-pixel-tile="`${cell.x},${cell.y}`"
              :data-pixel-type="cell.tile"
              @click="tapTile(cell.x, cell.y)"
            >
              <span v-if="cell.tile === 'tree'" class="pq-tree" aria-hidden="true" />
              <span v-else-if="cell.tile === 'stone'" class="pq-stone" aria-hidden="true" />
              <span v-else-if="cell.tile === 'water'" class="pq-water" aria-hidden="true" />
              <span v-else-if="cell.tile === 'oil'" class="pq-oil" aria-hidden="true" />
              <span v-if="isWetSpot(cell.x, cell.y)" class="pq-puddle" aria-hidden="true" />

              <span
                v-if="isLamp(cell.x, cell.y)"
                class="pq-lamp"
                :class="{ 'pq-lamp-lit': state.lampLit }"
                aria-hidden="true"
              />

              <span
                v-if="itemVisible(cell.x, cell.y) && itemAtCell(cell.x, cell.y)?.kind === 'crystal'"
                class="pq-crystal"
                aria-hidden="true"
              />
              <span
                v-else-if="itemVisible(cell.x, cell.y) && itemAtCell(cell.x, cell.y)?.kind === 'oil'"
                class="pq-oil"
                aria-hidden="true"
              />
              <span
                v-else-if="itemVisible(cell.x, cell.y)"
                class="pq-ember"
                aria-hidden="true"
              />

              <img
                v-if="isNpc(cell.x, cell.y) && npcArt"
                :src="npcArt"
                class="pq-npc"
                alt=""
                aria-hidden="true"
              />
              <span v-else-if="isNpc(cell.x, cell.y)" class="pq-npc-fallback" aria-hidden="true">{{ state.act === 1 ? '灯' : state.act === 2 ? '渡' : state.act === 5 ? '雨' : '雪' }}</span>

              <img
                v-if="isPlayer(cell.x, cell.y) && playerArt"
                :src="playerArt"
                class="pq-player"
                alt=""
                aria-hidden="true"
                data-pixel-quest-player="1"
              />
              <span v-else-if="isPlayer(cell.x, cell.y)" class="pq-player-fallback" aria-hidden="true">你</span>
            </button>
          </div>
        </div>

        <p class="pq-message mt-1.5 min-h-[2.1em] rounded border border-hairline/60 bg-canvas-card/40 px-2 py-1 text-[10px] leading-relaxed text-ink/70" aria-live="polite" data-pixel-quest-message="1">
          {{ state.message }}
        </p>

        <div class="mt-1.5 flex items-stretch gap-2">
          <button
            class="pq-action min-h-[44px] flex-1 rounded border px-2 text-left transition flex flex-col justify-center"
            :class="action.disabled || action.kind === 'none'
              ? 'border-hairline-strong bg-canvas-card/30 text-ink/35'
              : 'border-sunset/55 bg-sunset/10 text-sunset-soft active:translate-y-px'"
            :disabled="action.disabled || action.kind === 'none'"
            data-pixel-quest-action="1"
            @click="doAction"
          >
            <span class="block text-xs">{{ action.label }}</span>
            <span class="mt-0.5 block text-[9px] opacity-70">{{ action.disabled ? action.reason : action.hint }}</span>
          </button>

          <div class="grid shrink-0 grid-cols-3 grid-rows-3 gap-0.5" data-pixel-quest-dpad="1">
            <span />
            <button class="pq-dir" data-pixel-dir="up" aria-label="向上" @click="step(0, -1)">↑</button>
            <span />
            <button class="pq-dir" data-pixel-dir="left" aria-label="向左" @click="step(-1, 0)">←</button>
            <span class="pq-dir-center" aria-hidden="true">·</span>
            <button class="pq-dir" data-pixel-dir="right" aria-label="向右" @click="step(1, 0)">→</button>
            <span />
            <button class="pq-dir" data-pixel-dir="down" aria-label="向下" @click="step(0, 1)">↓</button>
            <span />
          </div>
        </div>

        <p class="pq-hint mt-1 text-center text-[9px] text-ink/30">点相邻格 / 方向键 / WASD 移动 · Esc 离开</p>
      </section>

      <div v-if="state.phase === 'done' && state.act === 1" class="pq-done absolute inset-0 z-10 flex items-center justify-center bg-black/55 p-5" data-pixel-quest-done="1" data-pixel-quest-act1-done="1">
        <div class="card w-full max-w-[280px] border-sunset/40 text-center">
          <h3 class="text-sm text-sunset-soft">{{ PIXEL_QUEST_TEXT.firstDone }}</h3>
          <p class="mt-1 text-[10px] leading-relaxed text-ink/55">{{ PIXEL_QUEST_TEXT.firstDoneSub }}</p>
          <button ref="continueBtn" class="btn btn-sm btn-primary mt-2 w-full" data-pixel-quest-continue="1" @click="continueSecond">{{ PIXEL_QUEST_TEXT.continue }}</button>
          <div class="mt-1.5 grid grid-cols-2 gap-1.5">
            <button class="btn btn-sm" data-pixel-quest-replay="1" @click="replay">{{ PIXEL_QUEST_TEXT.replay }}</button>
            <button class="btn btn-sm" data-pixel-quest-leave="1" @click="close">{{ PIXEL_QUEST_TEXT.leave }}</button>
          </div>
        </div>
      </div>

      <div v-else-if="state.phase === 'done'" class="pq-done absolute inset-0 z-10 flex items-center justify-center bg-black/55 p-5" data-pixel-quest-done="1" data-pixel-quest-final="1" :data-pixel-quest-final-kind="state.act === 5 ? 'rain' : state.act === 4 ? 'snow-plus' : isSnow ? 'snow' : 'double'">
        <div class="card w-full max-w-[280px] border-sunset/40 text-center">
          <h3 class="text-sm text-sunset-soft">{{ finalTitle }}</h3>
          <p class="mt-1 text-[10px] leading-relaxed text-ink/55">{{ finalSub }}</p>
          <button
            v-if="state.act === 3"
            ref="snowPlusBtn"
            class="btn btn-sm btn-primary mt-2 w-full"
            data-pixel-quest-snow-plus="1"
            @click="continueSnowPlus"
          >{{ PIXEL_QUEST_TEXT.snowPlus }}</button>
          <div class="mt-1.5 grid grid-cols-2 gap-1.5">
            <button ref="replayBtn" class="btn btn-sm" data-pixel-quest-replay="1" @click="replay">{{ PIXEL_QUEST_TEXT.replay }}</button>
            <button class="btn btn-sm btn-primary" data-pixel-quest-leave="1" @click="close">{{ PIXEL_QUEST_TEXT.leave }}</button>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.pq-overlay {
  padding: 12px;
  padding-top: max(12px, env(safe-area-inset-top));
  padding-right: max(12px, env(safe-area-inset-right));
  padding-bottom: max(12px, env(safe-area-inset-bottom));
  padding-left: max(12px, env(safe-area-inset-left));
  overscroll-behavior: contain;
}
.pq-shell {
  /* 320×420 这类短屏:棋盘+方向键会超出一屏,外壳自己滚,方向键才够得到 */
  max-height: 100%;
  overflow-y: auto;
  overscroll-behavior: contain;
}
/* 矮屏(横屏/小屏机):收窄棋盘并藏副标题,让方向键落在首屏内,而不是要用户先滚 */
@media (max-height: 560px) {
  .pq-shell { padding: 8px; }
  .pq-subtitle, .pq-hint { display: none; }
  .pq-message { min-height: 0; margin-top: 4px; padding: 3px 6px; }
  .pq-shell > .pq-board { max-width: min(100%, calc((100vh - 300px) * 9 / 7)); margin-inline: auto; }
}
.pq-board {
  position: relative;
  aspect-ratio: 9 / 7;
  background-position: center;
  background-size: cover;
  image-rendering: pixelated;
  touch-action: manipulation;
  user-select: none;
}
.pq-board.pq-snow::after {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 4;
  pointer-events: none;
  background-image:
    radial-gradient(circle, rgb(226 238 244 / 0.42) 1px, transparent 1.4px),
    radial-gradient(circle, rgb(226 238 244 / 0.24) 1px, transparent 1.2px);
  background-size: 23px 19px, 31px 27px;
  background-position: 4px 6px, 12px 3px;
  opacity: 0.55;
}
.pq-tile {
  border: 1px solid rgb(70 86 105 / 0.22);
  background: rgb(20 29 37 / 0.72);
  overflow: hidden;
  color: transparent;
  cursor: default;
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
}
.pq-tile:disabled { opacity: 1; }
/* 格内装饰一律不接指针：点格只由格子按钮接，立绘牌越界也不会挡住邻格 */
.pq-tile > * { pointer-events: none; }
.pq-cell-npc { z-index: 2; overflow: visible; }
.pq-tile.pq-adj {
  border-color: rgb(216 176 106 / 0.55);
  box-shadow: inset 0 0 0 1px rgb(216 176 106 / 0.18);
  cursor: pointer;
}
.pq-tile.pq-adj:hover { background: rgb(46 55 62 / 0.9); }
.pq-cell-path { background: rgb(55 51 42 / 0.86); }
.pq-cell-grass { background: rgb(26 45 36 / 0.88); }
.pq-cell-water { background: rgb(23 49 65 / 0.9); }
.pq-cell-tree { background: rgb(13 24 19 / 0.95); }
.pq-cell-stone { background: rgb(42 44 45 / 0.95); }
.pq-cell-oil { background: rgb(48 40 27 / 0.92); }
.pq-cell-ember { background: rgb(50 42 38 / 0.92); }
.pq-snow { box-shadow: inset 0 0 28px rgb(186 210 224 / 0.1); }
.pq-rain { box-shadow: inset 0 0 30px rgb(120 160 190 / 0.12); }
/* 灯一点亮,雨丝就薄下去一档:檐下这圈干地撑住了 */
.pq-rain.pq-lamp-glow::after { opacity: 0.3; animation-duration: 1.6s; }
.pq-puddle {
  position: absolute;
  left: 22%;
  top: 58%;
  width: 56%;
  height: 28%;
  border-radius: 50%;
  background: radial-gradient(ellipse at center, rgb(150 190 210 / 0.5), rgb(70 110 130 / 0.28) 62%, transparent 74%);
  box-shadow: inset 0 0 6px rgb(210 235 245 / 0.28);
  pointer-events: none;
}
.pq-wet { color: rgb(150 190 210 / 0.9); }
/* 第二阵:雨丝加密加快 1.4 秒,像檐外忽然又紧了一阵 */
.pq-rain.pq-gust::after {
  opacity: 0.9;
  animation-duration: 0.42s;
}
.pq-rain.pq-gust { box-shadow: inset 0 0 44px rgb(120 160 190 / 0.2); }
.pq-rain::after {
  content: '';
  position: absolute;
  inset: -18%;
  z-index: 4;
  pointer-events: none;
  background-image: repeating-linear-gradient(
    104deg,
    rgb(198 222 238 / 0.3) 0 1px,
    transparent 1px 9px
  );
  background-size: 120% 120%;
  opacity: 0.55;
  animation: pq-rainfall 0.9s linear infinite;
}
@keyframes pq-rainfall {
  from { transform: translate3d(0, -14px, 0); }
  to { transform: translate3d(16px, 14px, 0); }
}
@media (prefers-reduced-motion: reduce) {
  .pq-rain::after { animation: none; }
}
.pq-snow-plus::after {
  background-image:
    radial-gradient(circle, rgb(232 242 247 / 0.5) 1px, transparent 1.5px),
    radial-gradient(circle, rgb(226 238 244 / 0.3) 1px, transparent 1.4px),
    radial-gradient(circle, rgb(240 247 250 / 0.22) 1px, transparent 1.2px);
  background-size: 17px 13px, 26px 19px, 35px 27px;
  background-position: 2px 4px, 10px 1px, 16px 8px;
  opacity: 0.82;
  animation: pq-snowdrift 5.5s linear infinite;
}
.pq-snow-plus::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 5;
  pointer-events: none;
  background: repeating-linear-gradient(
    165deg,
    transparent 0 36px,
    rgb(225 238 245 / 0.22) 36px 38px,
    transparent 38px 84px
  );
  opacity: 0.28;
  animation: pq-wind 3.6s linear infinite;
}
.pq-lamp-glow {
  box-shadow:
    inset 0 0 32px rgb(255 190 110 / 0.14),
    inset 0 0 72px rgb(255 158 68 / 0.08);
  transition: box-shadow 0.6s ease;
}
.pq-snow .pq-cell-grass { background: rgb(58 70 76 / 0.92); }
.pq-snow .pq-cell-path { background: rgb(78 74 66 / 0.9); }
.pq-snow .pq-cell-tree { background: rgb(24 38 40 / 0.95); }
.pq-snow .pq-cell-water { background: rgb(58 86 98 / 0.9); }
.pq-snow .pq-cell-stone { background: rgb(72 77 79 / 0.95); }
.pq-snow .pq-tree::before {
  content: '';
  position: absolute;
  left: 50%;
  top: 0;
  width: 54%;
  height: 20%;
  transform: translateX(-50%);
  clip-path: polygon(50% 0, 100% 100%, 0 100%);
  background: rgb(216 232 238 / 0.58);
}

.pq-tree {
  position: absolute;
  left: 50%;
  bottom: 18%;
  width: 46%;
  height: 58%;
  transform: translateX(-50%);
  clip-path: polygon(50% 0, 100% 100%, 0 100%);
  background: linear-gradient(#254c3b, #0c1a14);
}
.pq-tree::after {
  content: '';
  position: absolute;
  left: 46%;
  bottom: -18%;
  width: 8%;
  height: 28%;
  background: #3a2a1e;
}
.pq-stone {
  position: absolute;
  left: 22%;
  top: 28%;
  width: 56%;
  height: 48%;
  border-radius: 32% 28% 18% 22%;
  background: linear-gradient(135deg, #6b7070, #2a3033);
  box-shadow: inset -2px -2px 0 rgb(0 0 0 / 0.35);
}
.pq-water {
  position: absolute;
  inset: 18% 10%;
  border-radius: 45%;
  border-top: 1px solid rgb(147 190 208 / 0.45);
  border-bottom: 1px solid rgb(147 190 208 / 0.28);
  background: repeating-linear-gradient(0deg, rgb(89 150 177 / 0.18) 0 2px, transparent 2px 6px);
}
.pq-crystal {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 38%;
  height: 48%;
  transform: translate(-50%, -50%);
  clip-path: polygon(50% 0, 100% 34%, 76% 100%, 24% 100%, 0 34%);
  background: linear-gradient(160deg, #fff3c2, #e4b85e 46%, #8f5b22);
  filter: drop-shadow(0 0 4px rgb(255 211 120 / 0.85));
  animation: pq-pulse 1.6s ease-in-out infinite;
}
.pq-oil {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 34%;
  height: 42%;
  transform: translate(-50%, -50%);
  border-radius: 50% 50% 44% 44%;
  background: radial-gradient(circle at 50% 32%, #ffe8b0, #d99a4e 52%, #73431c);
  box-shadow: 0 0 6px rgb(255 193 104 / 0.8), inset -2px -2px 0 rgb(64 35 10 / 0.3);
}
.pq-oil::after {
  content: '';
  position: absolute;
  left: 50%;
  top: -18%;
  width: 2px;
  height: 24%;
  transform: translateX(-50%);
  background: #f8d384;
  box-shadow: 0 0 3px rgb(255 214 132 / 0.9);
}
.pq-ember {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 36%;
  height: 30%;
  transform: translate(-50%, -50%) rotate(-16deg);
  border-radius: 42% 34% 38% 30%;
  background: radial-gradient(circle at 36% 32%, #ffd08a, #c77033 48%, #4c2418 100%);
  box-shadow: 0 0 5px rgb(229 130 64 / 0.55), inset -2px -1px 0 rgb(38 18 12 / 0.38);
}
.pq-ember::after {
  content: '';
  position: absolute;
  left: 28%;
  top: 24%;
  width: 22%;
  height: 18%;
  border-radius: 50%;
  background: rgb(255 232 190 / 0.55);
}
.pq-lamp {
  position: absolute;
  left: 50%;
  bottom: 12%;
  width: 14%;
  height: 66%;
  transform: translateX(-50%);
  background: linear-gradient(#6b5232, #d9b06a);
  border-radius: 2px;
  box-shadow: 0 0 0 1px rgb(0 0 0 / 0.35);
}
.pq-lamp::before {
  content: '';
  position: absolute;
  left: 50%;
  top: -18%;
  width: 240%;
  height: 38%;
  transform: translateX(-50%);
  border-radius: 50% 50% 40% 40%;
  background: radial-gradient(circle at 50% 45%, rgb(255 226 150 / 0.95), rgb(216 144 58 / 0.55) 50%, transparent 72%);
  opacity: 0.55;
}
.pq-lamp-lit::before { opacity: 1; filter: drop-shadow(0 0 6px rgb(255 198 92 / 0.9)); }
.pq-npc {
  position: absolute;
  left: 50%;
  top: 50%;
  z-index: 2;
  width: 132%;
  height: 132%;
  max-width: none;
  transform: translate(-50%, -50%);
  border-radius: 50%;
  object-fit: cover;
  border: 1px solid rgb(236 205 145 / 0.8);
  filter: brightness(1.28) contrast(1.12);
  box-shadow: 0 2px 8px rgb(0 0 0 / 0.7), 0 0 10px rgb(216 176 106 / 0.22);
}
.pq-npc-fallback {
  position: absolute;
  left: 50%;
  top: 50%;
  z-index: 2;
  display: grid;
  width: 90%;
  height: 90%;
  transform: translate(-50%, -50%);
  place-items: center;
  border-radius: 50%;
  border: 1px solid rgb(216 176 106 / 0.55);
  background: #1a1410;
  color: #d8b06a;
  font-size: 9px;
}
.pq-player {
  position: absolute;
  left: 50%;
  top: 50%;
  z-index: 3;
  width: 78%;
  height: 78%;
  object-fit: cover;
  transform: translate(-50%, -50%);
  border-radius: 50%;
  border: 1px solid rgb(236 205 145 / 0.85);
  box-shadow: 0 0 0 2px rgb(20 20 20 / 0.7), 0 0 8px rgb(216 176 106 / 0.45);
}
.pq-player-fallback {
  position: absolute;
  left: 50%;
  top: 50%;
  z-index: 3;
  display: grid;
  width: 78%;
  height: 78%;
  transform: translate(-50%, -50%);
  place-items: center;
  border-radius: 50%;
  border: 1px solid rgb(236 205 145 / 0.85);
  background: #e9e5db;
  color: #2b2a25;
  font-size: 9px;
}
.pq-action {
  font-size: 11px;
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
}
.pq-dir {
  display: grid;
  width: 44px;
  height: 44px;
  place-items: center;
  border: 1px solid rgb(150 175 210 / 0.35);
  border-radius: 4px;
  background: rgb(20 30 44 / 0.7);
  color: rgb(210 220 236 / 0.75);
  font-size: 16px;
  line-height: 1;
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
}
.pq-dir:active { transform: translateY(1px); background: rgb(50 62 78 / 0.85); }
.pq-dir-center {
  display: grid;
  width: 44px;
  height: 44px;
  place-items: center;
  color: rgb(216 176 106 / 0.4);
  font-size: 11px;
}
@keyframes pq-snowdrift {
  0% { background-position: 2px 4px, 10px 1px, 16px 8px; }
  100% { background-position: -32px 40px, -18px 30px, -8px 44px; }
}
@keyframes pq-wind {
  0% { background-position: 0 0; }
  100% { background-position: 170px 0; }
}
@keyframes pq-pulse {
  0%, 100% { filter: drop-shadow(0 0 3px rgb(255 211 120 / 0.65)); }
  50% { filter: drop-shadow(0 0 7px rgb(255 211 120 / 1)); }
}
@media (prefers-reduced-motion: reduce) {
  .pq-crystal { animation: none; }
  .pq-tile.pq-adj, .pq-dir, .pq-action { transition: none; }
  .pq-snow-plus::after, .pq-snow-plus::before { animation: none; }
}
</style>
