<script setup lang="ts">
import { computed } from 'vue'
import { useAdventure } from '@/stores/adventure'
import { usePlayer } from '@/stores/player'
import { useUi } from '@/stores/ui'
import { availableTeamDungeons, teamDungeonDef } from '@/data/teamDungeons'
import {
  abandonTeamDungeon, fightTeamLayer,
  startTeamDungeon, teamEntryCostText, teamGateReason
} from '@/core/teamDungeon'
import { buildPlayerSnap } from '@/core/playerSnap'

/**
 * 组队副本面板(2026-11-05)。
 *
 * 这一屏只做两件事:进阵前把「为什么进不去」写清楚;在阵中把「打哪一层、还剩多少」写清楚。
 * 判定与结算全在 core/teamDungeon —— 面板不自己算门槛,也不自己发奖。
 *
 * 为什么强调「同行人数」:组队副本的难处来自人少,不来自规则。
 * 因此这里不摆规则条,只摆同行名单与人数门槛。
 */

const adv = useAdventure()
const player = usePlayer()
const ui = useUi()

const list = computed(() => availableTeamDungeons(player.major))
const run = computed(() => (adv.teamDungeon && !adv.teamDungeon.finished ? adv.teamDungeon : null))
const runDef = computed(() => (run.value ? teamDungeonDef(run.value.dungeonId) : null))

/** 同行名单:一次取快照,门槛判词复用同一份人数,不在每张卡上重算 */
const snap = computed(() => buildPlayerSnap())
const squad = computed(() => snap.value.squad ?? [])
const squadNames = computed(() => squad.value.map((u) => u.name))

function gateOf(id: string): string {
  const def = teamDungeonDef(id)
  return def ? teamGateReason(def, squad.value.length) : '无此副本'
}

function enter(id: string) {
  const r = startTeamDungeon(id)
  if (!r.ok) { ui.toast(r.reason, 'bad'); return }
  const def = teamDungeonDef(id)
  ui.toast(`已入${def?.name ?? '阵'}`, 'good')
}

function fight() {
  const r = fightTeamLayer()
  if (!r) return
  if (r.win) ui.toast(r.cleared ? '通关组队副本!' : '此层已破,续行下一层', 'good')
  else ui.toast(r.out ? '连败被逐,只得撤阵' : '此层失利,尚可再战', 'bad')
}

function quit() {
  abandonTeamDungeon()
}
</script>

<template>
  <div class="space-y-2">
    <section class="card border-sunset/40">
      <div class="text-xs text-ink/50">组队副本(需道侣/灵兽同行,逐层推进)</div>
      <p class="text-[11px] text-ink/50">
        与秘境同一套层阶与收益,但不叠随机规则 —— 门槛落在「同行人数」上:
        凑不齐人,阵门不开。队友的血会逐层接力,破层后按比例回复。
      </p>
    </section>

    <!-- 在阵中:层数 / 余血 / 本趟战利 -->
    <div v-if="run && runDef" class="card border-sunset/50" data-team-run="1">
      <div class="flex items-center justify-between">
        <span :key="run.layer" class="pop-in text-sm text-sunset-soft">
          {{ runDef.name }} · 第 {{ run.layer }}/{{ runDef.layers }} 层
        </span>
        <span class="tnum text-xs text-ink/50">{{ run.wins }} 胜 {{ run.losses }} 失</span>
      </div>

      <div class="space-y-0.5">
        <div class="flex justify-between text-[11px] text-ink/60">
          <span>主角余血(本趟携带)</span>
          <span class="tnum">{{ Math.round(run.carriedHpPct * 100) }}%</span>
        </div>
        <div class="h-1.5 overflow-hidden rounded bg-hairline">
          <div
            class="bar-fill h-full"
            :class="run.carriedHpPct > 0.5 ? 'bg-breeze/70' : 'bg-sunset/80'"
            :style="{ width: Math.max(0, run.carriedHpPct) * 100 + '%' }"
          />
        </div>
      </div>

      <div v-if="squad.length" class="space-y-1">
        <div class="text-[11px] text-ink/50">同行余血</div>
        <div v-for="(name, i) in squadNames" :key="name + i" class="flex items-center gap-2 text-[11px]">
          <span class="w-16 shrink-0 truncate text-ink/60">{{ name }}</span>
          <div class="h-1 flex-1 overflow-hidden rounded bg-hairline">
            <div
              class="bar-fill h-full"
              :class="(run.carriedSquadHpPct[i] ?? 1) > 0.5 ? 'bg-breeze/70' : 'bg-sunset/80'"
              :style="{ width: Math.max(0, run.carriedSquadHpPct[i] ?? 1) * 100 + '%' }"
            />
          </div>
          <span class="tnum w-9 text-right text-ink/40">{{ Math.round((run.carriedSquadHpPct[i] ?? 1) * 100) }}%</span>
        </div>
      </div>

      <div v-if="run.spoils.length" class="log-line text-[11px] text-ink/50">{{ run.spoils[run.spoils.length - 1] }}</div>

      <div class="flex gap-2">
        <button class="btn btn-primary flex-1 !text-xs" @click="fight">战此层</button>
        <button class="btn !text-xs" @click="quit">撤阵</button>
      </div>
    </div>

    <!-- 未入阵:列可入副本 -->
    <template v-else>
      <div v-for="d in list" :key="d.id" class="card flex items-center justify-between" :data-team-dungeon="d.id">
        <div class="min-w-0">
          <div class="text-sm">{{ d.name }}</div>
          <div class="text-xs text-ink/50">{{ d.desc }}</div>
          <div class="text-xs text-ink/40">
            {{ d.layers }} 层 · 同行 ≥ {{ d.minSquad }} 位 · 连败 {{ d.maxLosses }} 阵闭门 · 入场 {{ teamEntryCostText(d) }}
          </div>
          <div v-if="gateOf(d.id)" class="mt-0.5 text-[10px] text-sunset-soft/80">{{ gateOf(d.id) }}</div>
          <div v-else class="mt-0.5 text-[10px] text-breeze/70">同行 {{ squad.length }} 位 · 可入阵</div>
        </div>
        <button class="btn btn-sm" :disabled="!!gateOf(d.id)" @click="enter(d.id)">入阵</button>
      </div>
      <p v-if="!list.length" class="card text-xs text-ink/40">境界尚浅,未探得可结伴的副本。</p>
    </template>
  </div>
</template>
