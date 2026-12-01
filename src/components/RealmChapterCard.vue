<script setup lang="ts">
/**
 * 本境·章 —— 升级过程的「内容卡」。
 *
 * 只做展示:章名/章题、三段节奏、本段该做什么、本境主课、下一境预告。
 * 所有读数来自 core/realmChapter 的纯函数(props 进、文案出),本组件不自算、不写 store。
 *
 * 为什么单独成卡而不塞进「境界总览」:总览回答「我现在几层」,
 * 这张卡回答「这一境在讲什么、我这段该去干什么、破境之后得到什么」——
 * 前者是仪表,后者是道途。混在一张卡里,两件事都会看不清。
 */
import { computed } from 'vue'
import { chapterOf, chapterProgress, nextLessonOf } from '@/core/realmChapter'

const props = defineProps<{ major: number; sub: number }>()

const ch = computed(() => chapterOf(props.major))
const prog = computed(() => chapterProgress(props.major, props.sub))
const next = computed(() => nextLessonOf(props.major))
</script>

<template>
  <section class="card" data-block="realm-chapter">
    <div class="flex items-baseline justify-between">
      <p class="card-title">本境 · {{ ch.title }}</p>
      <span class="text-[10px] text-ink/35">第 {{ prog.chapterNo }} / {{ prog.chapterTotal }} 章</span>
    </div>
    <p class="font-kai text-[11px] leading-relaxed text-ink/60">{{ ch.theme }}</p>

    <!-- 三段节奏:已过淡、当前亮金、未至灰 —— 「这一境走到哪一段」一眼可见 -->
    <div class="grid grid-cols-3 gap-1" data-chapter-bands>
      <div
        v-for="(b, i) in ch.bands" :key="b.key"
        class="rounded px-1 py-1 text-center transition-colors"
        :class="i < prog.bandIndex
          ? 'bg-canvas-card/70 text-ink/40'
          : i === prog.bandIndex
            ? 'bg-sunset/15 text-sunset-soft'
            : 'bg-canvas/60 text-ink/25'"
      >
        <p class="text-[10px]">{{ b.name }}</p>
        <p class="text-[9px] opacity-70">{{ b.from + 1 }}–{{ b.to + 1 }} 层</p>
      </div>
    </div>

    <!-- 本段:一句小记给代入,一句去处给行动 —— 两句都说,才算「知道该干嘛」 -->
    <div class="space-y-0.5 rounded border border-sunset/25 bg-canvas-card/50 px-2 py-1.5">
      <p class="text-[11px] leading-snug text-ink/80">
        <span class="text-sunset-soft">{{ prog.band.name }}</span>
        <span class="mx-1 text-ink/25">|</span>{{ prog.band.motto }}
      </p>
      <p class="text-[10px] leading-relaxed text-ink/55">这段该做:{{ prog.band.focus }}</p>
      <p class="text-[9px] text-ink/35">
        <template v-if="prog.atRealmEnd">已至本境圆满 —— 再往上,就是另一个天地。</template>
        <template v-else-if="prog.toBandEnd > 0">再 {{ prog.toBandEnd }} 层入下一段</template>
        <template v-else>这是本段最后一层</template>
      </p>
    </div>

    <!-- 本境主课:升级不只是数字变大 —— 每一境都有一套要摸熟的东西 -->
    <div class="flex items-baseline justify-between rounded bg-canvas-card/60 px-2 py-1 text-[11px]">
      <span class="text-ink/45">本境主课</span>
      <span class="font-kai text-ink/80">{{ ch.lesson.name }}</span>
    </div>
    <p class="text-[10px] leading-relaxed text-ink/45">{{ ch.lesson.detail }}</p>

    <!-- 下一境预告:把「为什么要破境」写成一个具体的门,而不是一句「变强了」 -->
    <div
      v-if="next"
      class="space-y-0.5 rounded border border-sunset/20 bg-canvas/40 px-2 py-1.5"
      data-block="next-chapter"
    >
      <p class="text-[10px] text-sunset-soft">
        破此境 → 开「{{ next.realmName }} · {{ next.title }}」
      </p>
      <p class="text-[10px] leading-relaxed text-ink/50">
        主课 {{ next.lessonName }} —— {{ next.detail }}
      </p>
    </div>
    <p v-else class="rounded border border-dashed border-hairline-strong px-2 py-1.5 text-[10px] text-ink/35">
      已至绝巅:此界再没有更高的门。余下的,是你自己的道。
    </p>
  </section>
</template>
