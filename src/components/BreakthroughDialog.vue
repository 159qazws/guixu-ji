<script setup lang="ts">
import { computed } from 'vue'
import RealmIcon from '@/components/RealmIcon.vue'
import { REALMS_SPEC } from '@/data/tables/realmsSpec'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { useUi } from '@/stores/ui'
import { pct, fmtG } from '@/utils/format'
import { gnValue } from '@/utils/gnum'
import { playSfx } from '@/core/sfx'
import { tribRunSkill } from '@/core/breakthrough'
import { peekTribWave, skillUsable } from '@/core/tribulationRun'
import { tribWaveForecast } from '@/core/tribulation'
import { tribulationDef } from '@/data/tribulations'
import { tribulationAugmentDef } from '@/data/tribulationAugments'
import { TRIB_SKILLS, tribSkillCost, type TribSkillId } from '@/data/tribSkills'
import { realmPhenomenonOf } from '@/data/realmPhenomena'
import { realmUnlocksOf, nextRealmUnlocks } from '@/core/realmUnlocks'
import { currentLessonOf, nextLessonOf } from '@/core/realmChapter'

const ui = useUi()
const player = usePlayer()
const res = useResources()
/** 当前境界 id;突破成功时 player 已进阶,故这里天然展示的是「新境界」图标 */
const realmId = computed(() => REALMS_SPEC[player.major]?.id ?? '')
/** 破境气象:成功时给这一境一个「天地为之一变」的定音(纯文案,不含数值) */
const phenomenon = computed(() => (ui.breakthrough?.ok ? realmPhenomenonOf(realmId.value) : null))
/** 兽关战报:换个偏赤的色调,与天劫区分开(仅改背景遮罩,无额外动效) */
const isBeast = computed(() => ui.breakthrough?.tribulation?.kind.startsWith('兽关') ?? false)

/**
 * 本境解锁 / 下一境将开:破境最想知道的是「多了哪扇门」。
 * 成则报本境新开,败则预告下一境 —— 文案与去处一律取 core/realmUnlocks 的唯一出口。
 */
const unlockBlock = computed(() => {
  const bt = ui.breakthrough
  if (!bt) return null
  if (bt.ok) {
    const unlocks = realmUnlocksOf(player.major)
    return unlocks.length ? { title: '本境解锁', unlocks } : null
  }
  const next = nextRealmUnlocks(player.major)
  if (!next || next.unlocks.length === 0) return null
  return { title: `下一境将开 · ${next.realmName}`, unlocks: next.unlocks }
})

/** 本境主课 / 下一境主课:同一条纪律,取 core/realmChapter 的唯一出口 */
const lessonBlock = computed(() => {
  const bt = ui.breakthrough
  if (!bt) return null
  if (bt.ok) {
    const cur = currentLessonOf(player.major)
    return { title: '本境主课', name: cur.name, detail: cur.detail }
  }
  const next = nextLessonOf(player.major)
  return next ? { title: '下一境主课', name: next.lessonName, detail: next.detail } : null
})

/**
 * 双模式:渡劫进行中(player.tribRun 非空)→ 逐道出招面板;否则 → 静态战报(现状)。
 * 由 App 外壳按「ui.breakthrough || player.tribRun」决定渲染,故这一层只管分流。
 */
const run = computed(() => player.tribRun)
const kindDef = computed(() => (run.value ? tribulationDef(run.value.kindId) : null))
const augDef = computed(() =>
  run.value?.augmentId ? (tribulationAugmentDef(run.value.augmentId) ?? null) : null)
/** 气血池读数(占劫初比例) */
const poolPct = computed(() => (run.value ? Math.max(0, run.value.pool / run.value.poolInit) : 0))
/** 下一道预计(不掷噪声的均值)—— 与结算同源(core/tribulation 的 tribWaveDamage) */
const peek = computed(() => (run.value && !run.value.done ? peekTribWave(run.value) : null))

/**
 * 逐道预计线:整段劫的「哪几道最重」一次摊开(与结算同源,tribWaveForecast)。
 * 面板由 run 的冻结快照还原 —— 护持/抗性/生机都在开劫那一刻定住,预览与逐道结算同一份数。
 */
const forecast = computed(() => {
  const r = run.value
  if (!r) return [] as number[]
  return tribWaveForecast(
    { resist: r.resist, pool: r.poolInit, regenFrac: r.regenFrac, parts: [] },
    r.fromMajor, augDef.value
  )
})
const forecastMax = computed(() => Math.max(0.01, ...forecast.value))

/** 心魔 ramp 读数:已「硬扛」的道数 × 每道加伤幅度(封顶在结算侧,这里如实报当前状态) */
const demonRamp = computed(() => {
  const r = run.value
  const per = augDef.value?.rampPerIdleWave
  if (!r || !per) return null
  return { idle: r.idleWaves, per }
})

/** 出招列表:次数/代价一律读 data/tribSkills,界面不自己算 */
const skills = computed(() => {
  const r = run.value
  if (!r) return []
  return TRIB_SKILLS.map((def) => {
    const usable = skillUsable(r, def.id)
    const cost = tribSkillCost(def.id, r.fromMajor)
    let affordable = true
    let costText = ''
    if (cost.stone !== undefined) {
      affordable = gnValue(res.spiritStone) >= gnValue(cost.stone)
      costText = `灵石 ${fmtG(cost.stone)}`
    } else if (cost.wudao !== undefined) {
      affordable = res.wudao >= cost.wudao
      costText = `道韵 ${cost.wudao}`
    }
    const used = r.uses[def.id] ?? 0
    const left = def.maxUses > 0 ? def.maxUses - used : -1
    return { def, usable, affordable, costText, left }
  })
})

/** 劫中出招:代价当场扣,跑完最后一道由 tribRunSkill 落账并弹战报 */
function useSkill(id: TribSkillId) {
  playSfx('click')
  tribRunSkill(id)
  const view = ui.breakthrough
  // 跑完即收束:此时 tribRun 已清空、ui.breakthrough 已就位 —— 补上成败定音
  if (!player.tribRun && view?.tribulation) {
    playSfx('tribulation')
    playSfx(view.ok ? 'breakthroughOk' : 'breakthroughFail')
  }
}

/** 进行态下关窗是禁的:一关就再也回不来,只能逐道走完 */
function close() {
  if (run.value) return
  ui.breakthrough = null
}

/**
 * 渡劫诸行逐道出现。
 *
 * 这一段原本整块砸出来,读起来像一段静态说明;逐行延迟后,它变成「一道一道挨过去」——
 * 这是整个游戏情绪最重的时刻之一(成/败就在这几行里),值得给足节奏。
 * 延迟基数 0.18s:最多八道也压在 1.6s 内,不会让人等得不耐烦。
 */
function lineDelay(i: number) { return { animationDelay: `${180 + i * 160}ms` } }
</script>

<template>
  <Transition name="dialog">
    <div class="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4" @click.self="close">
      <!-- 卡片封顶为视口高(flex 列 + max-h-full):渡劫战报行数随战斗回合数浮动,
           数十行时旧写法会让整卡撑出屏幕、底部「出关」被顶飞且无处可退。
           这里让中段战报自己滚动,按钮钉在卡底 —— 无论多少道,永远退得出去。 -->
      <div class="dialog-card card bt-tribulation relative flex max-h-full w-full max-w-sm flex-col text-center" :class="isBeast && 'bt-tribulation-beast'">

        <!-- ============ 进行态:逐道出招 ============ -->
        <template v-if="run">
          <!-- 每落一道闪一记雷光(key 换即重播):渡劫的「过程」要看得见 -->
          <div class="bt-burst bt-bolt" :key="'run-bolt-' + run.cursor" style="animation-duration: 0.6s" aria-hidden="true" />

          <div class="relative min-h-0 overflow-y-auto px-0.5" data-block="trib-run">
            <h3 class="pop-in text-lg text-violet-200">
              {{ kindDef?.name ?? '天劫' }} · 第 {{ Math.min(run.cursor + 1, run.waves) }}/{{ run.waves }} 道
            </h3>
            <p class="stagger-row text-[11px] text-ink/55" :style="{ animationDelay: '120ms' }">
              劫云压顶,每一道落下当场出一个招式接它
            </p>
            <div class="flex justify-center">
              <RealmIcon :realm-id="realmId" :size="48" />
            </div>

            <!-- 气血池:劫初为满,逐道下探;见底即道消 -->
            <div class="space-y-1 rounded bg-void-800 p-2">
              <div class="flex items-baseline justify-between text-[11px]">
                <span class="text-ink/55">气血池</span>
                <span class="tabular" :class="poolPct <= 0.2 ? 'text-red-300' : 'text-bronze-bright'">
                  {{ (poolPct * 100).toFixed(0) }}%
                </span>
              </div>
              <div class="h-2.5 overflow-hidden rounded bg-void-700">
                <div
                  class="bar-fill bar-sheen h-full transition-[width] duration-500 ease-out"
                  :class="poolPct <= 0.2 ? 'bg-red-500/70' : 'bg-bronze/70'"
                  :style="{ width: `${poolPct * 100}%` }"
                />
              </div>
              <div v-if="peek" class="flex justify-between text-[10px]" :class="peek.fatal ? 'text-red-300' : 'text-ink/45'">
                <span>下一道预计受 {{ (peek.forecast * 100).toFixed(0) }}%</span>
                <span v-if="peek.fatal">此道恐将枯竭</span>
              </div>
            </div>

            <!-- 逐道预计线:每道一根,越高越重;当前一道点亮、已落的压暗 —— 一眼看出还有几道硬仗 -->
            <div v-if="forecast.length" class="rounded bg-void-800 p-2" data-block="trib-forecast-line">
              <div class="flex h-8 items-end gap-[2px]">
                <div
                  v-for="(d, i) in forecast" :key="i"
                  class="grow rounded-sm transition-opacity"
                  :class="i < run.cursor ? 'bg-bronze/30'
                    : i === run.cursor ? 'bg-red-400/80' : 'bg-bronze/60'"
                  :style="{ height: `${Math.max(8, (d / forecastMax) * 100)}%` }"
                  :title="`第 ${i + 1} 道 · 约 ${(d * 100).toFixed(0)}%`"
                />
              </div>
              <p class="mt-0.5 text-[9px] text-ink/40">逐道预计(亮者为当前一道,暗者为已落)</p>
            </div>

            <!-- 劫种附加层(心魔劫/幻境劫):把「这一把为什么更难」摆明 -->
            <div v-if="augDef" class="rounded bg-violet-950/30 px-2 py-1 text-left text-[10px] leading-relaxed text-violet-200/80">
              {{ augDef.name }} —— {{ augDef.desc }}
              <!-- 心魔劫:当前已积多少心魔(硬扛道数),让「该出招了」成为看得见的压力 -->
              <span v-if="demonRamp" class="mt-0.5 block text-violet-200">
                已硬扛 {{ demonRamp.idle }} 道 · 心魔每道加伤 +{{ pct(demonRamp.per) }}(出招即断积)
              </span>
            </div>

            <!-- 逐道战况:每出一招追加一行 -->
            <div v-if="run.lines.length" class="rounded bg-void-800 p-2 text-left text-[11px] leading-relaxed text-ink/70">
              <div v-for="(l, i) in run.lines" :key="i" class="log-line">{{ l }}</div>
            </div>
          </div>

          <!-- 出招:当场抉择,代价当场扣(付不起/次数用尽即置灰) -->
          <div class="grid shrink-0 grid-cols-2 gap-1 pt-1" data-block="trib-skills">
            <button
              v-for="s in skills" :key="s.def.id"
              class="rounded border px-1.5 py-1.5 text-left text-[10px] leading-snug transition-colors"
              :class="(!s.usable || !s.affordable)
                ? 'border-void-700 bg-void-900/50 text-ink/30'
                : 'border-bronze-bright/50 bg-void-800 text-ink/85'"
              :disabled="!s.usable || !s.affordable"
              @click="useSkill(s.def.id)"
            >
              <span class="flex items-baseline justify-between gap-1">
                <b>{{ s.def.name }}</b>
                <span class="text-[9px] text-ink/45">
                  <template v-if="s.costText">{{ s.costText }}</template>
                  <template v-else-if="s.left >= 0">余 {{ s.left }} 次</template>
                </span>
              </span>
              <span class="mt-0.5 block text-[9px] opacity-70">{{ s.def.desc }}</span>
            </button>
          </div>
        </template>

        <!-- ============ 静态战报:渡劫/兽关结算(现状) ============ -->
        <template v-else>
          <!-- 关键时刻的定音特效:全卡覆盖、一次性播完、不接事件。
               成:金光自中心一闪而散;败:一团浓墨自中心洇开沉下去。 -->
          <div v-if="ui.breakthrough!.ok" class="bt-burst bt-burst-gold" aria-hidden="true" />
          <div v-else class="bt-burst bt-burst-ink" aria-hidden="true" />
          <!-- 渡劫:雷光在诸行播完前闪两道,卡身随之轻震。雷闪快慢与道数联动(只写一次 style) -->
          <div
            v-if="ui.breakthrough!.tribulation"
            class="bt-burst bt-bolt" aria-hidden="true"
            :style="{ animationDuration: `${Math.max(1, ui.breakthrough!.tribulation!.waves) * 0.16}s` }"
          />

          <div class="relative min-h-0 overflow-y-auto" :class="ui.breakthrough!.tribulation && 'bt-quake'">
            <!-- 成败定音:带一点放大落定,让「成」或「败」是先声夺人的那一下 -->
            <h3
              class="pop-in text-lg"
              :class="ui.breakthrough!.ok ? 'text-bronze-bright' : 'text-red-300'"
            >
              {{ ui.breakthrough!.ok ? (ui.breakthrough!.auto ? '劫云散去,道成' : '功行圆满') : '关口失手' }}
            </h3>
            <p class="stagger-row text-sm text-ink/70" :style="{ animationDelay: '120ms' }">
              {{ ui.breakthrough!.targetName }} · 成率 {{ pct(ui.breakthrough!.rate) }}
            </p>
            <div class="flex justify-center">
              <RealmIcon :realm-id="realmId" :size="56" />
            </div>

            <!-- 破境气象:成功时给这一境一句「天地为之一变」(纯文案,无任何数值) -->
            <div v-if="phenomenon" class="rounded bg-void-800/60 px-2 py-1.5" data-block="bt-phenomenon">
              <div class="font-kai text-xs tracking-[0.2em] text-violet-200">{{ phenomenon.name }}</div>
              <div class="text-[11px] leading-relaxed text-ink/60">{{ phenomenon.line }}</div>
            </div>

            <!-- 本境解锁 / 下一境将开:成则报喜,败则预告;无登记就不留空壳 -->
            <div v-if="unlockBlock" class="rounded bg-void-800 px-2 py-1.5 text-left" data-block="bt-unlocks">
              <div class="text-[10px] tracking-[0.15em] text-bronze-bright/80">{{ unlockBlock.title }}</div>
              <ul class="mt-0.5 space-y-0.5 text-[11px] leading-relaxed text-ink/70">
                <li v-for="u in unlockBlock.unlocks" :key="u.id">
                  <span class="text-bronze-bright/90">{{ u.name }}</span>
                  <span v-if="u.where" class="text-ink/45"> · {{ u.where }}</span>
                </li>
              </ul>
            </div>

            <!-- 本境主课 / 下一境主课:这一境该摸熟什么,一并摆在结果面上 -->
            <div v-if="lessonBlock" class="rounded bg-void-800/60 px-2 py-1.5 text-left" data-block="bt-lesson">
              <div class="text-[10px] tracking-[0.15em] text-violet-200/80">{{ lessonBlock.title }}</div>
              <div class="text-[11px] leading-relaxed text-ink/70">
                <span class="text-ink/85">{{ lessonBlock.name }}</span>
                <span v-if="lessonBlock.detail" class="text-ink/45"> —— {{ lessonBlock.detail }}</span>
              </div>
            </div>

            <!-- 本次获得:成功时把到手的东西先摆出来(钻石 / 渡劫功法 / 顺带解锁的称号),复用有感的浮字 -->
            <div v-if="ui.breakthrough!.ok && ui.breakthrough!.rewards" class="flex flex-wrap justify-center gap-2 text-xs">
              <span v-if="ui.breakthrough!.rewards.diamonds > 0" class="float-up rounded border border-bronze-bright/40 bg-void-800 px-2 py-0.5 text-bronze-bright">
                钻石 +{{ ui.breakthrough!.rewards.diamonds }}
              </span>
              <span v-if="ui.breakthrough!.rewards.gongfa" class="float-up rounded border border-violet-400/40 bg-void-800 px-2 py-0.5 text-violet-200" style="animation-delay: 120ms">
                得《{{ ui.breakthrough!.rewards.gongfa }}》
              </span>
              <template v-if="ui.breakthrough!.rewards.newTitles">
                <span
                  v-for="(t, i) in ui.breakthrough!.rewards.newTitles" :key="t"
                  class="float-up rounded border border-amber-400/40 bg-void-800 px-2 py-0.5 text-amber-200"
                  :style="{ animationDelay: `${240 + i * 120}ms` }"
                >称号 · {{ t }}</span>
              </template>
              <!-- 连渡:连续成功越多读数越亮(败即断连),与连败保底一正一反 -->
              <span v-if="ui.breakthrough!.winStreak && ui.breakthrough!.winStreak > 1" class="float-up rounded border border-emerald-400/40 bg-void-800 px-2 py-0.5 text-emerald-200" style="animation-delay: 180ms">
                连渡 {{ ui.breakthrough!.winStreak }} 次
              </span>
            </div>
            <!-- 失败:代价与去处一次说清 + 连败保底 / 劫痕 —— 别让玩家只剩挫败 -->
            <div v-else-if="!ui.breakthrough!.ok" class="space-y-1 rounded bg-void-800 p-2 text-left text-[11px] leading-relaxed">
              <p v-if="ui.breakthrough!.hint" class="text-ink/60">{{ ui.breakthrough!.hint }}</p>
              <p v-if="!ui.breakthrough!.majorStep && ui.breakthrough!.streak && ui.breakthrough!.streak!.count > 0" class="text-bronze-bright/80">
                已连败 {{ ui.breakthrough!.streak!.count }} 次 —— 下次小关成功率 +{{ pct(ui.breakthrough!.streak!.bonus) }}(有封顶)
                <template v-if="ui.breakthrough!.failure"> · 折损已降至 {{ pct(ui.breakthrough!.failure!.expLossPct) }}</template>
              </p>
              <p v-if="ui.breakthrough!.majorStep && ui.breakthrough!.scar && ui.breakthrough!.scar!.count > 0" class="text-violet-200/80">
                已留 {{ ui.breakthrough!.scar!.count }} 道劫痕 —— 下次渡劫气血池 +{{ pct(ui.breakthrough!.scar!.bonus) }}(渡劫成功即消)
              </p>
            </div>

            <div v-if="ui.breakthrough!.tribulation" class="rounded bg-void-800 p-2 text-left text-xs leading-relaxed text-ink/70">
              <div class="mb-1 text-center text-sm text-bronze-bright">
                {{ ui.breakthrough!.tribulation!.kind }} · {{ ui.breakthrough!.tribulation!.waves }} 道
              </div>
              <div
                v-for="(l, i) in ui.breakthrough!.tribulation!.lines" :key="i"
                class="log-line" :style="lineDelay(i)"
              >{{ l }}</div>
            </div>
          </div>
          <button class="btn btn-primary w-full shrink-0" @click="close">出关</button>
        </template>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
/* 覆盖层公共位:盖满卡片、圆角随卡、不接事件;入场即播,一次完事 */
.bt-burst {
  position: absolute;
  inset: 0;
  border-radius: 0.5rem;
  overflow: hidden;
  pointer-events: none;
}
.bt-burst::before,
.bt-burst::after {
  content: '';
  position: absolute;
  left: 50%;
  top: 42%;
  border-radius: 9999px;
  transform: translate(-50%, -50%) scale(0.2);
  opacity: 0;
  animation: btBurst 0.95s ease-out 0.12s both;
}

/* 成:金光一闪 —— 中心一团暖光散开,外圈一道金环跟着荡出去 */
.bt-burst-gold::before {
  width: 190%;
  height: 150%;
  background: radial-gradient(ellipse 50% 50% at 50% 50%,
    rgb(255 216 160 / 0.5) 0%, rgb(255 216 160 / 0.16) 42%, transparent 70%);
}
.bt-burst-gold::after {
  width: 120px;
  height: 120px;
  border: 2px solid rgb(255 224 170 / 0.65);
  animation-name: btRing;
  animation-duration: 0.85s;
}

/* 败:墨散 —— 一团浓墨从中心洇开,把字面压暗半拍,认输的份量就在这半拍里 */
.bt-burst-ink::before {
  width: 170%;
  height: 140%;
  background: radial-gradient(ellipse 50% 50% at 50% 50%,
    rgb(4 7 14 / 0.72) 0%, rgb(10 14 26 / 0.4) 46%, transparent 72%);
}

/* 渡劫墨雷:两道短促的白青闪光,落在诸行行进的中途 */
.bt-bolt::before {
  width: 100%;
  height: 100%;
  left: 0;
  top: 0;
  border-radius: 0.5rem;
  transform: none;
  background:
    linear-gradient(180deg, rgb(214 232 255 / 0.22), transparent 38%),
    radial-gradient(ellipse 80% 46% at 30% 12%, rgb(214 232 255 / 0.3), transparent 62%);
  animation: btBolt 2s linear both;
}

@keyframes btBurst {
  0% { opacity: 0; transform: translate(-50%, -50%) scale(0.2); }
  16% { opacity: 1; }
  100% { opacity: 0; transform: translate(-50%, -50%) scale(1.55); }
}
@keyframes btRing {
  0% { opacity: 0.9; transform: translate(-50%, -50%) scale(0.3); }
  100% { opacity: 0; transform: translate(-50%, -50%) scale(2.1); }
}
@keyframes btBolt {
  0%, 100% { opacity: 0; }
  /* 两道雷,各一闪即收 —— 长亮就成了频闪灯 */
  24% { opacity: 0; }
  27% { opacity: 1; }
  32% { opacity: 0; }
  37% { opacity: 0.8; }
  40% { opacity: 0; }
}

/* 渡劫震屏:三次短震,错开落在雷光附近。只动 transform,幅度小到不糊字 */
.bt-quake { animation: btQuake 2s ease-out both; }
@keyframes btQuake {
  0%, 100% { transform: none; }
  25% { transform: translate(-3px, 1px); }
  28% { transform: translate(3px, -2px); }
  31% { transform: translate(-2px, 2px); }
  34% { transform: none; }
  45% { transform: translate(2px, -1px); }
  48% { transform: translate(-2px, 1px); }
  51% { transform: none; }
  68% { transform: translate(1px, 2px); }
  71% { transform: translate(-1px, -1px); }
  74% { transform: none; }
}

/* 突破/渡劫弹窗底图:雷劫天穹。原卡是深色纸 + 浅字,这里叠一层同色墨纱压暗底图,
   保证在很暗的雷云图上文字依旧清晰(与全站底图同一套做法:图片 + 半透明墨蒙版)。
   用图片的 url() 相对路径,单文件构建时会被一并内联成 data URI。 */
.dialog-card.card.bt-tribulation {
  background-color: #0b1120;
  background-image:
    linear-gradient(rgb(5 8 15 / 0.84), rgb(5 8 15 / 0.84)),
    url('../assets/ai/bg_tribulation.webp');
  background-size: cover;
  background-position: center;
  background-repeat: no-repeat;
}
/* 兽关战报:同底图换一层偏赤的墨纱 —— 只改遮罩色,不引新素材、不加动效 */
.dialog-card.card.bt-tribulation.bt-tribulation-beast {
  background-image:
    linear-gradient(rgb(26 8 8 / 0.86), rgb(11 4 4 / 0.86)),
    url('../assets/ai/bg_tribulation.webp');
}

@media (prefers-reduced-motion: reduce) {
  .bt-burst { display: none; }
  .bt-quake { animation: none; }
  .bar-fill { transition: none; }
}
:global(.fx-reduced) .bt-burst { display: none; }
:global(.fx-reduced) .bt-quake { animation: none; }
:global(.fx-reduced) .bar-fill { transition: none; }
</style>
