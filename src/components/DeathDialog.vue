<script setup lang="ts">
import { computed, ref } from 'vue'
import { useUi } from '@/stores/ui'
import { usePlayer } from '@/stores/player'
import { useGame } from '@/stores/game'
import { canRebirth, prepareReincarnation, confirmReincarnation } from '@/core/reincarnation'
import { INSIGHT_PER_TALENT_DRAW } from '@/data/constants'
import { ELEMENTS } from '@/data/linggen'
import type { ReincarnationView } from '@/types'
import RebirthSummary from './RebirthSummary.vue'

const ui = useUi()
const player = usePlayer()
const game = useGame()

// prepareReincarnation 含抽取随机,必须一次锁定后再展示 —— 「打开弹窗不重抽」。
const view = ref<ReincarnationView | null>(null)
if (canRebirth().ok) view.value = prepareReincarnation()

const chosen = ref('')
/** 弹层两幕:择天赋 → 一世总结。confirmReincarnation 不再替弹层关门 ——
 *  总结页要在原地呈现,玩家读完这一世,亲手「入世」。 */
const stage = ref<'pick' | 'summary'>('pick')

function pick(id: string) { chosen.value = id }

// ---------- 见识换抽(ROADMAP §4.3)----------
// 额外候选在 prepare 里已一次锁定;换取前不揭名 —— 付的是「多看一签」的钱。
const claimed = ref<number[]>([])

function isClaimed(i: number): boolean { return claimed.value.includes(i) }
function toggleClaim(i: number) {
  if (isClaimed(i)) {
    claimed.value = claimed.value.filter((x) => x !== i)
    // 退掉的签不能再被择 —— 已择中就清空选择,免得提交一个没付钱的签
    const id = view.value?.extraTalents[i]?.id
    if (id && chosen.value === id) chosen.value = ''
  } else {
    claimed.value = [...claimed.value, i]
  }
}
const claimCost = computed(() => claimed.value.length * INSIGHT_PER_TALENT_DRAW)

/**
 * 天赋逐条翻开。
 *
 * 抽签逻辑不动(prepareReincarnation 已一次锁定),这里只控制呈现节奏 ——
 * 三条天赋依次落定,比一次性列出更像「命数在眼前铺开」,也是转世该有的分量。
 */
function talentDelay(i: number) { return { animationDelay: `${260 + i * 140}ms` } }

function confirm() {
  if (!chosen.value) { ui.toast('先择一份前世天赋', 'bad'); return }
  if (confirmReincarnation(chosen.value, claimed.value.length)) stage.value = 'summary'
}
</script>

<template>
  <Transition name="dialog">
    <div class="fixed inset-0 z-40 flex items-center justify-center bg-canvas/85 p-4">
      <div class="dialog-card card w-full max-w-sm">
        <template v-if="stage === 'pick'">
          <h3 class="pop-in text-center text-lg text-ink">{{ player.dead ? '寿元已尽 · 身入轮回' : '兵解转世' }}</h3>
          <p v-if="view" class="stagger-row text-center text-xs text-mute" :style="{ animationDelay: '120ms' }">
            第 {{ player.reincarnation.count + 1 }} 世止于 {{ player.realm.name }} ·
            来世可携道果 {{ view.daoFruitGain }}、见识 {{ view.insightGain }}
          </p>
          <p v-else class="text-center text-xs text-sunset">{{ canRebirth().reason }}</p>

          <div v-if="view" class="space-y-1">
            <div class="card-title">择一份前世天赋(定来世根骨)</div>
            <button
              v-for="(t, i) in view.talents" :key="t.id"
              class="stagger-row gx-item w-full text-left text-xs"
              :class="chosen === t.id ? 'is-on' : ''"
              :style="talentDelay(i)"
              @click="pick(t.id)"
            >
              <b class="text-ink">{{ t.name }}</b> <span class="text-mute">{{ t.desc }}</span>
            </button>

            <!-- 见识换抽:花见识多揭一签。换取前不揭名,付的是「多看一眼命数」的钱 -->
            <div v-if="view.extraTalents.length" class="space-y-1 pt-1.5" data-block="insight-draw">
              <div class="gx-rule" />
              <div class="font-mono text-[10px] text-mute">
                以见识换抽 · 现有见识 {{ view.insight }}<span class="text-mute/70">(+本世 {{ view.insightGain }})</span>
              </div>
              <div
                v-for="(t, i) in view.extraTalents" :key="t.id"
                class="gx-item w-full text-left text-xs"
                :class="[
                  isClaimed(i) ? 'is-on' : 'is-empty',
                  isClaimed(i) && chosen === t.id ? 'ring-1 ring-ink' : ''
                ]"
              >
                <div v-if="isClaimed(i)" class="cursor-pointer" @click="pick(t.id)">
                  <b class="text-ink">{{ t.name }}</b> <span class="text-mute">{{ t.desc }}</span>
                </div>
                <div v-else class="flex items-center justify-between">
                  <span class="text-mute">命数未揭 —— 一签 {{ INSIGHT_PER_TALENT_DRAW }} 见识</span>
                  <button class="btn btn-xs" data-action="claim-draw" @click="toggleClaim(i)">换取</button>
                </div>
                <button v-if="isClaimed(i)" class="mt-1 text-[10px] text-mute underline underline-offset-2" @click="toggleClaim(i)">退回</button>
              </div>
              <p v-if="claimCost" class="gx-note" data-claim-cost>{{ claimCost }} 见识将随转世扣除,来世阶位与「见过天地」进度相应回落。</p>
            </div>

            <div class="text-xs text-mute">当前灵根:{{ player.linggen.gradeName }}({{ player.linggen.roots.map(r => ELEMENTS[r.element].char).join('·') }})→ 来世重铸</div>
          </div>

          <button class="btn btn-primary btn-block" :disabled="!view" @click="confirm">入轮回</button>
          <button class="btn btn-ghost btn-block btn-sm" @click="ui.deathDialog = false">再候一世</button>
        </template>

        <!-- 第二幕:一世总结。今生已收束,只差一句「入世」。 -->
        <template v-else>
          <h3 class="pop-in text-center text-lg text-ink">此生已矣</h3>
          <RebirthSummary v-if="game.lastSummary" :summary="game.lastSummary" />
          <button class="btn btn-primary btn-block" data-action="rebirth-enter" @click="ui.deathDialog = false">入世</button>
        </template>
      </div>
    </div>
  </Transition>
</template>
