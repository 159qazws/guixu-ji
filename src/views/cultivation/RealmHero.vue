<script setup lang="ts">
/**
 * 境界横幅 + 境界总览(自 CultivationView 拆出)。
 *
 * 拆分纪律(见 docs/ROADMAP §5.1):store 是全局单例,各组件自己取;但同一份派生读数
 * 只在一处算 —— 平滑数字由外壳算一次,经 `smooth` 传进来,这里不再起第二套 useSmoothNumber,
 * 免得同一屏里两处各自缓动、读数打架。
 */
import { computed } from 'vue'
import type { SmoothValues } from './smoothTypes'
import { PLAYER_ART } from '@/data/art'
import { REALMS_SPEC } from '@/data/tables/realmsSpec'
import { MAX_MAJOR, realmDef, worldOf } from '@/data/realms'
import { SUB_PER_MAJOR } from '@/data/constants'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { useUi } from '@/stores/ui'
import { breakthroughInfo } from '@/core/breakthrough'
import { fmt, fmtG } from '@/utils/format'

/** 外壳算好的平滑读数(只影响观感,不碰真值) */
const props = defineProps<{
  smooth: {
    power: SmoothValues
    age: SmoothValues
    stone: SmoothValues
    wudao: SmoothValues
  }
}>()

const player = usePlayer()
const res = useResources()
const ui = useUi()

const info = computed(() => breakthroughInfo())
/** 当前境界 id(与 realmsSpec 一一对应),供境界横幅取图(见 style.css 的 .realm-hero) */
const realmId = computed(() => REALMS_SPEC[player.major]?.id ?? '')
/** 主角立绘(全局唯一,无 id):主画面横幅右下那枚肖像 */
const playerArt = PLAYER_ART

// ---------- 境界总览(参照参考游戏 JingJiePanel:当前 / 下一境界同屏对照) ----------
// 「破境」这一件事原先散在两处:横幅只报当前境,突破卡只报下一步。这里补一张总账,
// 把当前境名与释义、本境十阶的进度点阵、下一境(含跨大境时的释义)收在一处 ——
// 与横幅/突破卡同源(REALMS 表与 breakthroughInfo),不自己造第二套境界读数。
const realmOverview = computed(() => {
  const cur = realmDef(player.major)
  const nextMajor = player.major + 1
  const crossing = info.value.majorStep && nextMajor <= MAX_MAJOR
  return {
    world: worldOf(player.major) === 'immortal' ? '仙界' : '人间界',
    curDesc: cur.desc,
    layer: player.sub,
    layers: SUB_PER_MAJOR,
    nextName: info.value.targetName,
    nextDesc: crossing ? realmDef(nextMajor).desc : '',
    atMax: player.major >= MAX_MAJOR && player.sub >= SUB_PER_MAJOR - 1
  }
})
</script>

<template>
  <!-- 境界:主画面以图为主 —— 本境界水墨横幅大图铺满整幅,主角立绘缀于右下,
       道号/称号/境界名/战力/寿/灵石/道韵叠在图上。境界一进,底图即换(取类见 style.css 的 .realm-hero)。 -->
  <section class="realm-hero" :class="realmId" data-realm-hero="1">
    <div class="realm-hero-veil" aria-hidden="true" />
    <!-- 指引入口:横幅左上角。开局即知去哪查「东西怎么来」,不用翻遍每个页签。 -->
    <button class="realm-hero-guide" data-guide-entry="1" @click="ui.openGuide()">指引</button>
    <div class="realm-hero-body">
      <div class="realm-hero-chips">
        <!-- 自题道号:飞升后取代本名居首,是玩家给自己定的名分 -->
        <span v-if="player.daoName" class="rh-chip">{{ player.daoName }}</span>
        <span v-if="player.activeTitle" class="rh-chip">{{ player.activeTitle.name }}</span>
        <span v-if="player.dead" class="rh-chip rh-chip-dead">道消</span>
      </div>
      <div class="realm-hero-foot">
        <div class="min-w-0">
          <div class="realm-hero-name">{{ player.realmName }}</div>
          <p class="realm-hero-desc">{{ player.realm.desc }}</p>
          <div class="realm-hero-stats">
            <span :class="props.smooth.power.changed.value && 'value-flash'">战力 {{ fmt(props.smooth.power.shown.value) }}</span>
            <span class="dot">·</span>
            <span>寿 {{ fmt(props.smooth.age.shown.value) }}/{{ fmt(player.lifespanMax) }}</span>
          </div>
          <div class="realm-hero-res">
            灵石 <b :class="props.smooth.stone.changed.value && 'value-flash'">{{ fmtG(res.spiritStone) }}</b>
            <span class="dot">·</span>
            道韵 <b :class="props.smooth.wudao.changed.value && 'value-flash'">{{ fmt(res.wudao) }}</b>
          </div>
        </div>
        <span v-if="playerArt" class="realm-hero-portrait" aria-hidden="true">
          <img :src="playerArt" :alt="player.name || '主角'" decoding="async" />
        </span>
      </div>
    </div>
  </section>

  <!-- 境界总览(参照参考游戏 JingJiePanel):当前境 / 本境十阶点阵 / 下一境 同屏一张总账 -->
  <section class="card" data-block="realm-overview">
    <div class="flex items-baseline justify-between">
      <p class="card-title">境界总览</p>
      <span class="text-[10px] text-ink/40">{{ realmOverview.world }}</span>
    </div>
    <div class="flex items-baseline justify-between">
      <span class="font-kai text-sm text-sunset-soft">{{ player.realmName }}</span>
      <span class="text-[10px] text-ink/45">本境第 {{ realmOverview.layer + 1 }} / {{ realmOverview.layers }} 阶</span>
    </div>
    <!-- 十阶点阵:已过实心、当前亮金、未至灰点 —— 「走到哪了」一眼可见 -->
    <div class="flex gap-1" data-realm-ladder :aria-label="`本境第 ${realmOverview.layer + 1} 阶`">
      <span
        v-for="i in realmOverview.layers" :key="i"
        class="h-1.5 flex-1 rounded-full"
        :class="i - 1 < realmOverview.layer ? 'bg-sunset/60' : i - 1 === realmOverview.layer ? 'bg-sunset-soft' : 'bg-canvas-mid'"
      />
    </div>
    <p class="text-[10px] leading-relaxed text-ink/45">{{ realmOverview.curDesc }}</p>
    <div class="flex items-center justify-between rounded bg-canvas-card/60 px-2 py-1.5 text-[11px]">
      <span class="text-ink/50">下一境</span>
      <span class="flex items-center gap-1.5">
        <span class="font-kai text-ink/80">{{ realmOverview.atMax ? '已至绝巅' : realmOverview.nextName }}</span>
        <span v-if="info.majorStep" class="rounded bg-sunset/15 px-1.5 py-0.5 text-[10px] text-sunset-soft">大关 · 渡劫</span>
      </span>
    </div>
    <p v-if="realmOverview.nextDesc" class="text-[10px] leading-relaxed text-ink/45">{{ realmOverview.nextDesc }}</p>
  </section>
</template>
