<script setup lang="ts">
import { computed } from 'vue'
import { useTower } from '@/stores/tower'
import { usePlayer } from '@/stores/player'
import { useUi } from '@/stores/ui'
import GxLadder from '@/components/GxLadder.vue'
import { towerCheckpoint, towerFloor, TOWER_GUARDIAN_EVERY, TOWER_NAME } from '@/data/tower'
import { beginTowerRun, fightTowerFloor, retreatTowerRun } from '@/core/tower'
import { playSfx } from '@/core/sfx'

// 镇虚塔面板:纯墨色卡 + SVG 剪影,零图片。战斗反馈来自本店 lastFeedback。
const tower = useTower()
const player = usePlayer()
const ui = useUi()

const inTower = computed(() => tower.currentFloor >= 1)
const def = computed(() => inTower.value ? towerFloor(player.major, tower.currentFloor) : null)
const checkpoint = computed(() => towerCheckpoint(tower.topFloor))
/** 0=疾影 1=甲影 2=灰衣;守将层用门阙剪影 */
const archIdx = computed(() => (tower.currentFloor - 1) % 3)

/**
 * 层阶窗口:只摆当前上下各三层 —— 无尽塔不该把几千层一次铺完。
 * 未登塔时把「下一层」当当前位,登塔后当前位即所站之层。
 */
const ladderSteps = computed(() => {
  const top = tower.topFloor
  const cur = inTower.value ? tower.currentFloor : top + 1
  const from = Math.max(1, cur - 3)
  const to = cur + 3
  return Array.from({ length: to - from + 1 }, (_, i) => {
    const f = from + i
    const state: 'done' | 'current' | 'todo' = f === cur ? 'current' : f <= top ? 'done' : 'todo'
    const guardian = f % TOWER_GUARDIAN_EVERY === 0
    return {
      key: f,
      label: `第 ${f} 层`,
      state,
      guardian,
      hint: guardian ? '守将' : !inTower.value && f === cur ? '续登起点' : undefined
    }
  })
})

function enter() {
  playSfx('click')
  const r = beginTowerRun()
  if (!r.ok) ui.toast(r.reason, 'bad')
}

function fight() {
  playSfx('click')
  const fb = fightTowerFloor()
  if (!fb) return
  if (fb.win) playSfx(fb.guardian && fb.firstClear ? 'breakthroughOk' : 'eventPick')
  else playSfx('breakthroughFail')
}

function retreat() {
  playSfx('click')
  retreatTowerRun()
}

function feedbackText(): string {
  const fb = tower.lastFeedback
  if (!fb) return ''
  if (!fb.win) return `第 ${fb.floor} 层未破,退回第 ${fb.retreatedTo ?? 1} 层重整 —— 灵石不折,连胜无恙`
  if (fb.firstClear) {
    const equip = fb.equipGained ? ';守将遗下装备一件' : ''
    return `首通第 ${fb.floor} 层!灵石 +${fb.stone}${equip}`
  }
  return `再破第 ${fb.floor} 层(重复):灵石 +${fb.stone}`
}
</script>

<template>
  <section class="card border-sunset/30">
    <div class="flex items-center justify-between">
      <h3 class="card-title">镇虚塔 · 无尽之梯</h3>
      <span class="tnum text-[10px] text-ink/40">历史最高 · {{ tower.topFloor }} 层</span>
    </div>
    <div class="gx-rule" />

    <!-- 层阶:走过的实心、所站带环、未至空心;每十层的守将改方点 -->
    <div class="mb-2">
      <GxLadder
        :steps="ladderSteps"
        :label="`${TOWER_NAME}层阶`"
        :max-height="196"
      />
      <div class="mt-1 text-[10px] text-ink/35">每 {{ TOWER_GUARDIAN_EVERY }} 层一守将 · 方点为守将层</div>
    </div>

    <!-- 未登塔:入口卡 -->
    <template v-if="!inTower">
      <p class="text-[11px] leading-relaxed text-ink/55">
        塔影入云,层层无尽。首通每层有灵石,每十层守将首通遗下装备;
        重复登攀所收日薄,败下阵来亦不折分毫。
      </p>
      <div class="flex items-center justify-between">
        <span class="text-[10px] text-ink/40">
          <template v-if="checkpoint >= TOWER_GUARDIAN_EVERY">自第 {{ checkpoint }} 层续登(跳层不补首通)</template>
          <template v-else>自第 1 层起爬</template>
          · 今日重复 {{ tower.repeatCount }} 场
        </span>
        <button class="btn btn-primary btn-sm" @click="enter">登塔</button>
      </div>
    </template>

    <!-- 在塔中:层信息 + 敌影 + 开战 -->
    <template v-else-if="def">
      <div :key="tower.currentFloor" class="pop-in flex items-center gap-3">
        <!-- 纯 SVG 墨影:三种身段 + 守将门阙,无图片 -->
        <div class="tower-shade" :class="def.guardian ? 'text-sunset-soft/70' : 'text-ink/55'">
          <svg viewBox="0 0 72 72" width="46" height="46" aria-hidden="true">
            <!-- 守将:镇虚门阙 -->
            <template v-if="def.guardian">
              <polygon points="12,30 36,12 60,30 56,34 16,34" fill="currentColor" />
              <rect x="20" y="34" width="32" height="26" fill="currentColor" opacity="0.85" />
              <rect x="31" y="42" width="10" height="18" fill="rgba(10,10,14,0.65)" />
              <polygon points="16,60 56,60 62,66 10,66" fill="currentColor" opacity="0.7" />
            </template>
            <!-- 疾影:瘦长 -->
            <template v-else-if="archIdx === 0">
              <circle cx="36" cy="19" r="6.5" fill="currentColor" />
              <path d="M36 26 L29 62 L43 62 Z" fill="currentColor" opacity="0.9" />
            </template>
            <!-- 甲影:宽厚重甲 -->
            <template v-else-if="archIdx === 1">
              <circle cx="36" cy="19" r="8" fill="currentColor" />
              <path d="M36 27 L17 62 L55 62 Z" fill="currentColor" opacity="0.9" />
              <rect x="24" y="36" width="24" height="5" fill="currentColor" opacity="0.55" />
            </template>
            <!-- 灰衣:中庸 -->
            <template v-else>
              <circle cx="36" cy="19" r="7" fill="currentColor" />
              <path d="M36 26 L23 62 L49 62 Z" fill="currentColor" opacity="0.9" />
            </template>
          </svg>
        </div>
        <div class="min-w-0 flex-1">
          <div class="flex items-center gap-2">
            <span class="text-sm text-sunset-soft">第 {{ def.floor }} 层</span>
            <span
              class="rounded px-1.5 py-0.5 text-[10px]"
              :class="def.guardian ? 'bg-sunset-soft/15 text-sunset-soft' : 'bg-hairline text-ink/50'"
            >{{ def.guardian ? '守将' : `锚定阶 ${def.tier}` }}</span>
          </div>
          <div class="mt-0.5 truncate text-[11px] text-ink/55">{{ def.shape.name }}</div>
          <div class="mt-0.5 text-[10px] text-ink/35">
            {{ def.guardian ? `每 ${TOWER_GUARDIAN_EVERY} 层一守将,首通遗装备` : '首通有赏,复刷利薄' }}
          </div>
        </div>
      </div>

      <p
        v-if="tower.lastFeedback"
        :key="tower.lastFeedback.at"
        class="log-line rounded border px-2 py-1 text-[11px]"
        :class="tower.lastFeedback.win
          ? 'border-breeze/30 bg-midnight/20 text-breeze/90'
          : 'border-sunset/30 bg-sunset/10 text-sunset-soft/80'"
      >{{ feedbackText() }}</p>

      <div class="flex gap-2">
        <button class="btn btn-primary flex-1 !text-xs" @click="fight">开战</button>
        <button class="btn !text-xs" @click="retreat">收塔</button>
      </div>
    </template>
  </section>
</template>

<style scoped>
.tower-shade {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 46px;
  height: 46px;
  flex: none;
  border-radius: 6px;
  background: rgba(20, 20, 26, 0.35);
  box-shadow: inset 0 0 12px rgba(0, 0, 0, 0.45);
}
</style>
