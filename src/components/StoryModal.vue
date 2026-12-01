<script setup lang="ts">
import { computed, onMounted, onUnmounted } from 'vue'
import { storyDef, type StoryChoice } from '@/data/story'
import { chooseStory, dismissStory } from '@/core/mainline'
import { playSfx } from '@/core/sfx'

// 主线剧情弹窗:逐行铺陈;无分支时单按钮「继续」,有分支时给选项。
// 视觉沿用 EventModal 同一套(卡片/底色/字号),不另起一套观感。
// 点继续 → dismissStory()(出队 + 落 seenStories);选项 → chooseStory()(记分支 + 推进)。

const props = defineProps<{ storyId: string }>()
const beat = computed(() => storyDef(props.storyId))
const hasChoices = computed(() => !!beat.value?.choices?.length)

// 逐行入场的延迟封顶:主线正文动辄数十行,若按行号线性叠加,末尾那行要等好几秒才现身。
// 故只让前 8 行依次入场,其后的行共用同一档延迟(整段几乎同时浮现),总时长压在一秒内。
const STAGGER_STEP = 70
const STAGGER_CAP = 8
const lineDelay = (i: number) => 120 + Math.min(i, STAGGER_CAP) * STAGGER_STEP
const choiceDelay = (i: number) => 120 + (Math.min(beat.value?.lines.length ?? 0, STAGGER_CAP + 1) + i) * STAGGER_STEP

function next() {
  playSfx('click')
  dismissStory()
}

function choose(c: StoryChoice) {
  playSfx('click')
  chooseStory(props.storyId, c.id)
}

// 退出兜底:某些 WebView 下卡片被顶出视口、按钮够不着时,仍能用 Esc / 右上角 × 关闭。
function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    e.preventDefault()
    next()
  }
}
onMounted(() => window.addEventListener('keydown', onKey))
onUnmounted(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <Transition name="dialog">
    <div v-if="beat" class="fixed inset-0 z-40 overflow-y-auto overscroll-contain bg-black/85">
      <!-- 遮罩自身可滚:即便卡片因视口过矮被撑开,顶部标题与底部按钮也总能滚到 -->
      <div class="flex min-h-full items-center justify-center p-4">
        <div class="dialog-card card flex max-h-[86vh] w-full max-w-sm flex-col">
          <div class="relative shrink-0">
            <h3 class="pop-in px-6 text-center text-sunset-soft">{{ beat.title }}</h3>
            <!-- 常驻关闭钮:不依赖正文滚到底,任何尺寸下都能退出 -->
            <button
              type="button"
              class="absolute right-0 top-1/2 -translate-y-1/2 px-1 text-ink/50 transition-colors hover:text-ink"
              aria-label="关闭剧情"
              @click="next"
            >✕</button>
          </div>
          <!-- 正文:长剧情改由卡片内部滚动承载,不再顶破屏幕;读到底才见落定按钮 -->
          <div class="story-body -mr-1 min-h-0 flex-1 space-y-1.5 overflow-y-auto overscroll-contain pr-1" data-story-body="1">
            <p
              v-for="(line, i) in beat.lines" :key="i"
              class="stagger-row text-sm leading-relaxed text-ink/80"
              :style="{ animationDelay: `${lineDelay(i)}ms` }"
            >{{ line }}</p>
          </div>
          <!-- 分支:给选项,选了才往下走;无分支:单按钮继续 -->
          <div v-if="hasChoices" class="mt-2 shrink-0 space-y-1.5">
            <button
              v-for="(c, i) in beat.choices" :key="c.id"
              class="btn stagger-row w-full !text-xs"
              :style="{ animationDelay: `${choiceDelay(i)}ms` }"
              @click="choose(c)"
            >{{ c.label }}</button>
          </div>
          <button v-else class="btn btn-primary mt-2 w-full shrink-0 !text-xs" @click="next">继续</button>
        </div>
      </div>
    </div>
  </Transition>
</template>
