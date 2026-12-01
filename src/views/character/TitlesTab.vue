<script setup lang="ts">
/**
 * 称号页签:当前佩戴、自题道号(不可逆)、称号图鉴。
 *
 * 从 CharacterView 抽出(见 ROADMAP §5.1)。道号草稿 `daoNameDraft` 与确认态
 * `confirming` 都是**本页私有**的输入状态,故留在本组件内 —— 它们不该被别的页签看见,
 * 也不该因为切页签而丢失。
 */
import { computed, ref } from 'vue'
import GuideLink from '@/components/GuideLink.vue'
import InkEmpty from '@/components/InkEmpty.vue'
import { usePlayer } from '@/stores/player'
import { useUi } from '@/stores/ui'
import { useEndgame } from '@/stores/endgame'
import { TITLES, isTitleUnlocked, titleReqText } from '@/data/titles'
import { DAO_NAME_PRESETS, canTitleNow, checkDaoName, daoNameModText, setDaoName } from '@/core/daoName'
import { statLabel, statValueText } from '@/utils/statFormat'

const player = usePlayer()
const ui = useUi()
// 道途呼应(§4.3):道号含所择道途印记字时多给一维;视图直接读 endgame(视图层允许)
const endgame = useEndgame()

/** 自题道号:输入框的草稿(未提交前不落库) */
const daoNameDraft = ref('')
/** 确认步:题名不可逆,落笔前必须让人看清代价 */
const confirming = ref(false)
/** 飞升且尚未题过名,才给输入区 */
const canTitle = computed(() => canTitleNow().ok)
/** 实时校验提示:边打边告诉玩家行不行,而不是点了才说 */
const daoNameHint = computed(() => (daoNameDraft.value ? checkDaoName(daoNameDraft.value) : null))

/** 第一次点「题名」只进入确认;真正的写入在确认之后 */
function askConfirm() {
  if (!daoNameHint.value?.ok) return
  confirming.value = true
}

function submitDaoName() {
  if (setDaoName(daoNameDraft.value)) {
    daoNameDraft.value = ''
    confirming.value = false
  }
}

function usePreset(name: string) {
  daoNameDraft.value = name
  confirming.value = false   // 换了名字,之前的确认作废
}

const titleRows = computed(() => {
  const ctx = player.titleCtx
  return TITLES.map((t) => ({ def: t, unlocked: isTitleUnlocked(t, ctx), req: titleReqText(t, ctx) }))
})

// ---------- 称号图鉴:进度 + 本页检索 ----------
//
// 称号只增不减,越到后期越长;沿用图鉴那条「按名找 + 只看未获」的路,
// 只过滤呈现,不动解锁判定与佩戴逻辑。
const q = ref('')
const onlyLocked = ref(false)
const filterActive = computed(() => q.value.trim() !== '' || onlyLocked.value)
const unlockedCount = computed(() => titleRows.value.filter((r) => r.unlocked).length)
const unlockedPct = computed(() =>
  titleRows.value.length ? Math.round((unlockedCount.value / titleRows.value.length) * 100) : 0
)
const titleView = computed(() => {
  const needle = q.value.trim().toLowerCase()
  return titleRows.value.filter((r) => {
    if (onlyLocked.value && r.unlocked) return false
    return !needle || r.def.name.toLowerCase().includes(needle) || r.def.desc.toLowerCase().includes(needle)
  })
})

function wear(id: string) {
  if (player.setTitle(id)) ui.toast(`已佩戴称号「${TITLES.find((t) => t.id === id)?.name}」`, 'good')
  else ui.toast('此称号尚未解锁', 'bad')
}
function takeOff() {
  player.setTitle('')
  ui.toast('已卸下称号', 'info')
}
</script>

<template>
  <section class="card text-xs text-ink/50">
    当前佩戴:
    <b v-if="player.activeTitle" class="text-sunset-soft">{{ player.activeTitle.name }}</b>
    <span v-else class="text-ink/40">无</span>
    <button v-if="player.activeTitle" class="btn ml-2 btn-xs" @click="takeOff">卸下</button>
    <div class="mt-1 text-ink/40">称号给常驻加成,转世后凭资历重算;可同时解锁多个,但只能佩戴其一。</div>
  </section>

  <!-- 自题道号:飞升后解锁;题名一次,终身不改。加成见 data/daoName.ts -->
  <section class="card" :class="!canTitleNow().ok && !player.daoNameSet ? 'opacity-70' : ''" data-block="daoname">
    <div class="flex items-center justify-between">
      <span class="text-sm text-sunset-soft">自题道号</span>
      <span v-if="player.daoNameSet" class="rounded bg-sunset/15 px-1.5 py-0.5 text-[10px] text-sunset-soft">已题定</span>
      <span v-else-if="!canTitle" class="text-[10px] text-ink/40">飞升真仙后解锁</span>
    </div>

    <!-- 已题定:只读,并明确说明为何不能再改 -->
    <template v-if="player.daoNameSet">
      <div class="flex items-center justify-between rounded border border-sunset/40 bg-sunset/5 px-2 py-2">
        <span class="text-ink/45 text-xs">道号</span>
        <span class="text-base tracking-widest text-sunset-soft">{{ player.daoName }}</span>
      </div>
      <div class="rounded bg-canvas-card/60 px-2 py-1 text-[10px] text-sunset/85">
        <span class="text-ink/45">常驻加成:</span>{{ daoNameModText(player.daoName, endgame.daoPath) }}
      </div>
      <GuideLink legend="t_daoname" />
    </template>

    <!-- 未题定:可题名。因不可逆,先确认再落笔 -->
    <template v-else>
      <GuideLink legend="t_daoname" />

      <div v-if="canTitle" class="space-y-2">
        <div class="flex gap-1.5">
          <input
            v-model="daoNameDraft"
            class="min-w-0 grow rounded border border-hairline-strong bg-canvas/60 px-2 py-1 text-xs text-ink outline-none focus:border-sunset/60"
            placeholder="二字至八字,自取一名"
            maxlength="16"
            data-input="daoname"
            @keydown.enter="askConfirm"
          />
          <button class="btn btn-sm" :disabled="!daoNameHint?.ok" @click="askConfirm">题名</button>
        </div>
        <p v-if="daoNameHint && !daoNameHint.ok" class="text-[10px] text-sunset-soft">{{ daoNameHint.reason }}</p>
        <p v-else-if="daoNameHint?.ok" class="text-[10px] text-breeze">
          可用:{{ daoNameHint.value }} · {{ daoNameModText(daoNameHint.value, endgame.daoPath) }}
        </p>
        <div class="flex flex-wrap gap-1">
          <button
            v-for="p in DAO_NAME_PRESETS" :key="p"
            class="rounded border border-hairline-strong px-1.5 py-0.5 text-[10px] text-ink/50 active:opacity-60"
            @click="usePreset(p)"
          >{{ p }}</button>
        </div>

        <!-- 确认步:不可逆操作必须先让人看清代价 -->
        <div v-if="confirming" class="space-y-2 rounded border border-sunset/50 bg-sunset/10 px-2 py-2" data-confirm="daoname">
          <p class="text-[11px] leading-relaxed text-sunset-soft/90">
            以「<b>{{ daoNameHint?.value }}</b>」为道号?<br />
            此名将<b>终身不改、不可抹去</b>,并立刻获得常驻加成。
          </p>
          <div class="flex gap-1.5">
            <button class="btn btn-primary flex-1 btn-sm" @click="submitDaoName">确认,就此定名</button>
            <button class="btn btn-sm" @click="confirming = false">再想想</button>
          </div>
        </div>
      </div>

      <p v-else class="text-[10px] text-ink/40">尚未飞升 —— 踏入仙界之后,方可自题道号。</p>
    </template>
  </section>

  <!-- 称号图鉴:进度前置 + 本页检索(只影响呈现) -->
  <section class="card space-y-1.5" data-title-filter>
    <div class="flex items-baseline justify-between text-xs">
      <span class="text-ink/55">
        称号图鉴 · <span class="tnum text-sunset-soft">{{ unlockedCount }}/{{ titleRows.length }}</span>
      </span>
      <span v-if="filterActive" class="tnum text-[10px] text-ink/40">筛出 {{ titleView.length }} 条</span>
    </div>
    <div class="h-1 overflow-hidden rounded bg-hairline">
      <div class="bar-fill h-full bg-sunset/70" :style="{ width: unlockedPct + '%' }" />
    </div>
    <div class="flex flex-wrap items-center gap-1.5">
      <input
        v-model="q"
        type="search"
        class="min-w-0 flex-1 rounded border border-hairline-strong bg-canvas/60 px-2 py-1 text-xs text-ink outline-none placeholder:text-ink/30 focus:border-sunset/60"
        placeholder="按名检索称号"
        aria-label="按名检索称号"
      />
      <button
        class="btn btn-sm shrink-0"
        :class="onlyLocked && 'btn-primary'"
        :aria-pressed="onlyLocked"
        @click="onlyLocked = !onlyLocked"
      >只看未获</button>
    </div>
  </section>

  <div
    v-for="row in titleView" :key="row.def.id"
    class="card"
    :class="!row.unlocked ? 'opacity-60' : ''"
    :data-title="row.def.id"
  >
    <div class="flex items-center justify-between">
      <span class="text-sm" :class="row.unlocked ? 'text-sunset-soft' : 'text-ink/60'">
        {{ row.def.name }}
        <span v-if="player.activeTitle?.id === row.def.id" class="ml-1 text-[10px] text-ink/50">· 佩戴中</span>
      </span>
      <button
        v-if="row.unlocked" class="btn btn-xs"
        :disabled="player.activeTitle?.id === row.def.id" @click="wear(row.def.id)"
      >{{ player.activeTitle?.id === row.def.id ? '已戴' : '佩戴' }}</button>
      <span v-else class="text-[10px] text-ink/40">{{ row.req }}</span>
    </div>
    <div class="text-xs text-ink/50">{{ row.def.desc }}</div>
    <div class="flex flex-wrap gap-x-2 text-[10px] text-sunset/80">
      <span v-for="(v, k) in row.def.mods" :key="k">{{ statLabel(String(k)) }} {{ statValueText(String(k), v as number) }}</span>
    </div>
  </div>

  <InkEmpty
    v-if="filterActive && !titleView.length"
    text="没有匹配的称号 —— 换个词,或关掉「只看未获」。"
    class="card"
  />
</template>
