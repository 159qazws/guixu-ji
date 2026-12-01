<script setup lang="ts">
/**
 * 道基页签:身份、灵根、三维、属性来处、轮回。
 *
 * 从 CharacterView 抽出(见 ROADMAP §5.1)。纯展示,无自己的状态 ——
 * 三个数字的 value-flash 平滑信号由父组件传入,不在子组件里另起一份
 * (同一份数据两处各算一次,迟早会漂移)。
 */
import { computed, ref } from 'vue'
import { usePlayer } from '@/stores/player'
import { useCloud } from '@/stores/cloud'
import { useUi } from '@/stores/ui'
import RealmIcon from '@/components/RealmIcon.vue'
import GxRadar from '@/components/GxRadar.vue'
import { REALMS_SPEC } from '@/data/tables/realmsSpec'
import { ELEMENTS } from '@/data/linggen'
import { talentDef } from '@/data/talents'
import { checkDaoName } from '@/data/daoName'
import { fortuneLine, impurityLine } from '@/core/linggenAffinity'
import { fmt, pct } from '@/utils/format'
import { statLabel, statValueText } from '@/utils/statFormat'
import type { FinalStats } from '@/core/statsCalc'

const props = defineProps<{
  stats: FinalStats
  sAtk: { changed: { value: boolean } }
  sDef: { changed: { value: boolean } }
  sHp: { changed: { value: boolean } }
}>()

const player = usePlayer()
const cloud = useCloud()
const ui = useUi()
const impurityText = impurityLine(player.linggen.roots)
/** 灵根机缘:同源际遇的抽取权重确实按牌面加权,这句把「看不见的规则」说出来 */
const fortuneText = fortuneLine(player.linggen.roots)
/** 当前境界 id(与 realmsSpec 一一对应),供 RealmIcon 取图 */
const realmId = computed(() => REALMS_SPEC[player.major]?.id ?? '')

/**
 * 道体四维:取本命面板的最终值(与下方明细同源),只搬不改。
 * 气血常比攻防大两三个数量级,故雷达用对数刻度(见 GxRadar),精确读数仍在 chips 里。
 */
const radarAxes = computed(() => {
  const s = props.stats
  return [
    { key: 'attack', label: '攻', value: s.attack.m * 10 ** s.attack.e },
    { key: 'defense', label: '防', value: s.defense.m * 10 ** s.defense.e },
    { key: 'maxHp', label: '血', value: s.maxHp.m * 10 ** s.maxHp.e },
    { key: 'speed', label: '速', value: s.speed }
  ]
})

// 改名:草稿只在提交那一刻落库(未确认前不碰存档)
const renaming = ref(false)
const nameDraft = ref('')
const nameHint = computed(() => (nameDraft.value ? checkDaoName(nameDraft.value) : null))

function openRename() {
  nameDraft.value = player.name
  renaming.value = true
}

function confirmRename() {
  const r = player.rename(nameDraft.value)
  if (!r.ok) return
  renaming.value = false
  ui.toast(`本名已改为「${r.value}」`, 'good')
  // 榜单存的是**上报那一刻**的名字:改完顺手重报一次,免得榜上还挂着旧名。
  // 单机模式不联网(D 挡在上报口),这里只是多一次空调用。
  if (cloud.requireOnline) void cloud.submitScore()
}
</script>

<template>
  <section class="card text-sm">
    <!-- 本名:可随时改(纯展示名,不挂加成);榜单上报的就是这个名字 -->
    <div v-if="!renaming" class="flex justify-between">
      <span class="text-ink/60">本名</span>
      <span class="flex items-center gap-2">
        <span>{{ player.name }}</span>
        <button class="btn btn-xs" @click="openRename">改名</button>
      </span>
    </div>
    <div v-else class="space-y-1">
      <div class="flex items-center justify-between">
        <span class="text-ink/60">本名</span>
        <span class="flex gap-1">
          <button class="btn btn-xs" @click="renaming = false">取消</button>
          <button class="btn btn-primary btn-xs" :disabled="!nameHint?.ok" @click="confirmRename">确定</button>
        </span>
      </div>
      <input
        v-model="nameDraft" maxlength="12"
        class="w-full rounded border border-hairline-strong bg-canvas px-2 py-1 text-xs outline-none focus:border-sunset"
        @keyup.enter="nameHint?.ok && confirmRename()"
      />
      <p v-if="nameHint && !nameHint.ok" class="text-[10px] text-sunset-soft">{{ nameHint.reason }}</p>
      <p v-else-if="nameHint?.ok" class="text-[10px] text-ink/45">可用:{{ nameHint.value }}</p>
    </div>
    <!-- 自题道号:与「本名」并列展示,飞升后才有 -->
    <div v-if="player.daoName" class="flex justify-between">
      <span class="text-ink/60">道号</span>
      <span class="text-sunset-soft">{{ player.daoName }}</span>
    </div>
    <div class="flex justify-between"><span class="text-ink/60">灵根</span>
      <span class="text-right">{{ player.linggen.gradeName }}
        <span class="ml-1" :style="{ color: ELEMENTS[player.linggen.roots[0]?.element]?.color }">
          {{ player.linggen.roots.map(r => ELEMENTS[r.element].char).join('·') }}
        </span>
      </span>
    </div>
    <div class="rounded bg-canvas-card/60 p-2 text-[11px] leading-relaxed text-ink/50">
      <div class="text-ink/60">{{ impurityText }}</div>
      <div v-for="(l, i) in player.affinityLines" :key="i">{{ l }}</div>
      <div class="text-sunset/60" data-linggen-fortune>{{ fortuneText }}</div>
    </div>
    <div class="flex items-center justify-between">
      <span class="text-ink/60">境界</span>
      <span class="flex items-center gap-1.5">
        <RealmIcon :realm-id="realmId" :size="22" />
        <span>{{ player.realmName }}</span>
      </span>
    </div>
    <!-- 三维加闪:换装/强化后属性瞬间改变,不给反馈就看不出「换了个啥」 -->
    <div class="flex justify-between"><span class="text-ink/60">攻击</span><span class="tnum" :class="sAtk.changed.value && 'value-flash'">{{ fmt(stats.attack.m * 10 ** stats.attack.e) }}</span></div>
    <div class="flex justify-between"><span class="text-ink/60">防御</span><span class="tnum" :class="sDef.changed.value && 'value-flash'">{{ fmt(stats.defense.m * 10 ** stats.defense.e) }}</span></div>
    <div class="flex justify-between"><span class="text-ink/60">气血</span><span class="tnum" :class="sHp.changed.value && 'value-flash'">{{ fmt(stats.maxHp.m * 10 ** stats.maxHp.e) }}</span></div>
    <div class="flex justify-between"><span class="text-ink/60">身法</span><span>{{ stats.speed }}</span></div>
    <div class="flex justify-between"><span class="text-ink/60">修行倍率</span><span>×{{ (stats.mods.cultivationSpeed ?? 0) >= 0 ? '+' : '' }}{{ pct(stats.mods.cultivationSpeed ?? 0, 0) }}</span></div>
  </section>

  <section class="card text-xs" data-block="stat-radar">
    <div class="flex items-baseline justify-between">
      <h3 class="card-title">道体四维</h3>
      <span class="text-[10px] text-mute">对数刻度 · 读长短板</span>
    </div>
    <div class="grid gap-2 sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] sm:items-center">
      <GxRadar :axes="radarAxes" label="道体四维" :format="fmt" :width="260" />
      <div class="space-y-1 text-[10px] leading-relaxed text-mute">
        <p>攻 / 防 / 血 / 速 取本命面板的最终值,与下方「属性来处」同源。</p>
        <p>气血常比攻防大几个数量级,图按对数归一 —— 形状看长短,精确数在下方 chips。</p>
      </div>
    </div>
  </section>

  <section class="card text-xs">
    <h3 class="card-title">属性来处</h3>
    <div v-for="(row, i) in stats.breakdown" :key="i" class="flex items-baseline justify-between gap-2 text-ink/70">
      <span class="text-ink/60">{{ row.source }}<span class="text-ink/40"> · {{ statLabel(row.key) }}</span></span>
      <span :class="row.value >= 0 ? 'text-sunset-soft' : 'text-sunset-soft'">{{ statValueText(row.key, row.value) }}</span>
    </div>
  </section>

  <section class="card text-sm">
    <h3 class="card-title">轮回</h3>
    <div class="flex justify-between"><span class="text-ink/60">世数</span><span>{{ player.reincarnation.count + 1 }}</span></div>
    <div class="flex justify-between"><span class="text-ink/60">道果</span><span>{{ player.reincarnation.daoFruit }}</span></div>
    <div class="flex justify-between"><span class="text-ink/60">见识</span><span>{{ player.reincarnation.insight }}</span></div>
    <div v-for="tid in player.reincarnation.talentIds" :key="tid" class="text-ink/60">
      天赋「{{ talentDef(tid)?.name ?? tid }}」: {{ talentDef(tid)?.desc }}
    </div>
  </section>
</template>
