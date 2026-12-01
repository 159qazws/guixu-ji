<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { usePlayer } from '@/stores/player'
import { useGame } from '@/stores/game'
import { useCultivation } from '@/stores/cultivation'
import { useResources } from '@/stores/resources'
import { ELEMENTS } from '@/data/linggen'
import { rollLinggen } from '@/core/linggenGen'
import { starterGongfa } from '@/data/gongfa'
import { affinityLines, fortuneLine, impurityTier } from '@/core/linggenAffinity'
import { createRandom } from '@/utils/random'
import { engine } from '@/core/engine'
import type { LinggenProfile } from '@/types'

// 建号:抽一副灵根牌面(1~5 根 + 资质),重掷不限次。
// 牌面给的是「倾向」(同源功法更易参悟 / 同源机缘更易撞见 / 某类天劫解法半开),
// 不是直给数值 —— 具体见 core/linggenAffinity 的设计红线。
const router = useRouter()
const player = usePlayer()
const game = useGame()
const cult = useCultivation()
const res = useResources()

const nameInput = ref('')
const rerolls = ref(0)
const rng = createRandom()
// 浅拷贝一份:即使重掷抽到同样组合,引用也变、Vue 也会刷新
const draw = (): LinggenProfile => JSON.parse(JSON.stringify(rollLinggen(rng)))
const profile = ref<LinggenProfile>(draw())

const lines = computed(() => affinityLines(profile.value.roots))
const fortune = computed(() => fortuneLine(profile.value.roots))
const impurity = computed(() => impurityTier(profile.value.roots))
const avgApt = computed(() =>
  Math.round(profile.value.roots.reduce((s, r) => s + r.aptitude, 0) / profile.value.roots.length)
)

function reroll() {
  profile.value = draw()
  rerolls.value += 1
}

// 开局功法:从入门层随机一部 —— 每局起点不同,而不是人人同一部。
// 与灵根同一套重掷思路:不满意可以一起重掷。
const starterPool = starterGongfa()
const starter = ref(starterPool[rng.int(0, starterPool.length - 1)])

function rerollStarter() {
  starter.value = starterPool[rng.int(0, starterPool.length - 1)]
}

function start() {
  game.startNow(Date.now())
  player.initCharacter(nameInput.value.trim(), JSON.parse(JSON.stringify(profile.value)))
  // 随机到的功法即刻学下并设为主修
  cult.learn(starter.value.id)
  cult.setMain(starter.value.id)
  res.setQi(Math.floor(player.qiCapValue / 2))
  engine.start()
  router.push({ name: 'home' })
}
</script>

<template>
  <div class="mx-auto mt-6 max-w-md space-y-4">
    <h2 class="text-center text-xl tracking-widest text-sunset-soft">转世之身 · 灵根初铸</h2>

    <label class="block text-sm">
      <span class="text-ink/60">道号</span>
      <input
        v-model="nameInput" maxlength="12" placeholder="无名散修"
        class="mt-1 w-full rounded border border-hairline-strong bg-canvas px-3 py-2 outline-none focus:border-sunset"
      />
    </label>

    <div class="card">
      <div class="flex items-center justify-between">
        <span class="text-sm text-sunset-soft">{{ profile.gradeName }}</span>
        <span class="text-xs text-ink/50">{{ profile.roots.length }} 根 · 均资质 {{ avgApt }}</span>
      </div>

      <!-- 圆章式灵根展示:修真小说里最眼熟的一排 -->
      <div class="flex flex-wrap justify-center gap-2">
        <div
          v-for="r in profile.roots" :key="r.element"
          class="flex h-12 w-12 flex-col items-center justify-center rounded-full border text-center"
          :style="{ borderColor: ELEMENTS[r.element].color, color: ELEMENTS[r.element].color }"
        >
          <span class="text-base leading-none">{{ ELEMENTS[r.element].char }}</span>
          <span class="mt-0.5 text-[9px] text-ink/50">{{ r.aptitude }}</span>
        </div>
      </div>

      <div class="flex justify-between text-xs text-ink/60">
        <span>修行成长 ×{{ profile.growthMult.toFixed(2) }}</span>
        <span class="text-ink/40">杂度·{{ impurity.name }}</span>
      </div>
      <p class="text-[11px] leading-relaxed text-ink/50">{{ impurity.note }}</p>

      <ul class="space-y-1 border-t border-hairline pt-2 text-[11px] leading-relaxed text-ink/50">
        <li v-for="(l, i) in lines" :key="i">{{ l }}</li>
      </ul>
      <p class="text-[10px] text-sunset/60">{{ fortune }}</p>
    </div>

    <!-- 开局功法:从入门层随机 —— 与灵根一样,是这一世的起点之一 -->
    <div class="card">
      <div class="flex items-center justify-between">
        <span class="text-sm text-sunset-soft">{{ starter.name }}</span>
        <span class="text-xs text-ink/50">入门功法 · {{ starter.quality }} 品</span>
      </div>
      <p class="text-xs text-ink/50">{{ starter.desc }}</p>
      <div v-if="starter.skill" class="rounded bg-canvas-card/60 px-2 py-1 text-[11px] text-ink/60">
        起手式「{{ starter.skill.name }}」· 伤害 ×{{ starter.skill.mult }}
      </div>
      <p class="text-[10px] leading-relaxed text-ink/35">
        开局功法人人不同 —— 入门层共 {{ starterPool.length }} 部可选。修行路上可另寻更好的功法替换。
      </p>
    </div>

    <div class="flex gap-2">
      <button class="btn flex-1" @click="reroll(); rerollStarter()">重掷(灵根+功法){{ rerolls }} 次</button>
      <button class="btn btn-primary flex-1" @click="start">就此入道</button>
    </div>
  </div>
</template>
