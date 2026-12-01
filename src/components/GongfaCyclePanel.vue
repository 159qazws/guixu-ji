<script setup lang="ts">
import { computed, ref } from 'vue'
import type { GongfaDef } from '@/types'
import { usePlayer } from '@/stores/player'
import { useCultivation } from '@/stores/cultivation'
import { useUi } from '@/stores/ui'
import { gongfaDef } from '@/data/gongfa'
import { cycleCapacity, elementLabel, elementOfGongfa, type WuxingElement } from '@/data/gongfaCycles'
import { cycleCandidates, describeCycle, resolveCycle } from '@/core/gongfaCycle'

// F-01 周天盘:玩家在这里排「这一场战斗按什么五行顺序运转」。
// 盘面存的是功法 id;元素、层数与增益全部由 core/gongfaCycle 现算 —— 预览即实战。
//
// 为什么用功法而不是技能名:
//   当前战斗招式只来自主修(起手式/秘术),辅修不贡献招式;若按技能名排,
//   盘面最多只有两格,「3~5 格」的设计根本凑不出来。按功法排,主修+辅修正好 3~4 格,
//   相生链末端若落在主修,该功法的招式才吃末端加成 —— 位置本身成为取舍。

const player = usePlayer()
const cult = useCultivation()
const ui = useUi()

const capacity = computed(() => cycleCapacity(player.major))
const equipped = computed<GongfaDef[]>(() =>
  [cult.mainGongfa, ...cult.subGongfa]
    .map((id) => (id ? gongfaDef(id) : undefined))
    .filter((d): d is GongfaDef => !!d)
)
const candidates = computed(() => cycleCandidates(equipped.value))
const cycle = computed(() => resolveCycle(player.cycleOrder, capacity.value, candidates.value.map((c) => c.id)))
const order = computed(() => cycle.value.order)
const available = computed(() => candidates.value.filter((c) => !order.value.includes(c.id)))
const stale = computed(() => player.cycleOrder.length - order.value.length)

const pick = ref('')

function nameOf(id: string): string {
  return equipped.value.find((d) => d.id === id)?.name ?? id
}

function elementClass(e: WuxingElement | undefined): string {
  if (e === 'metal') return 'text-amber-200'
  if (e === 'wood') return 'text-emerald-300'
  if (e === 'water') return 'text-sky-300'
  if (e === 'fire') return 'text-sunset-soft'
  if (e === 'earth') return 'text-yellow-200'
  return 'text-mute'
}

function slotElement(i: number): WuxingElement | undefined {
  const id = order.value[i]
  return id ? elementOfGongfa(id) : undefined
}

function addPick(): void {
  const id = pick.value
  pick.value = ''
  if (!id) return
  if (order.value.length >= capacity.value) {
    ui.toast(`当前境界最多 ${capacity.value} 格,先挪出一格`, 'info')
    return
  }
  if (order.value.includes(id)) return
  player.setCycleOrder([...order.value, id])
}

function move(index: number, delta: number): void {
  const target = index + delta
  if (target < 0 || target >= order.value.length) return
  const next = [...order.value]
  const [item] = next.splice(index, 1)
  next.splice(target, 0, item)
  player.setCycleOrder(next)
}

function remove(index: number): void {
  player.setCycleOrder(order.value.filter((_, i) => i !== index))
}

function clear(): void {
  player.setCycleOrder([])
  ui.toast('周天盘已清空', 'info')
}

function linkText(i: number): string {
  const l = cycle.value.links[i]
  if (!l) return ''
  if (l.kind === 'sheng') return '相生'
  if (l.kind === 'ke') return '相克'
  return '无链'
}
</script>

<template>
  <section class="card text-sm" data-block="gongfa-cycle">
    <div class="flex items-center justify-between gap-2">
      <h3 class="card-title">周天盘 / CYCLE</h3>
      <span class="font-mono text-[10px] text-mute">{{ order.length }}/{{ capacity }} 格</span>
    </div>
    <p class="gx-note">
      把已修功法按五行顺序排入盘中。相邻两格「相生」积一层周天,链末端若落在主修,该功法招式增伤;
      「相克」积一层逆周天,全体增伤但开战反噬。盘面只在开战时结算一次,战斗中不会重算。
    </p>

    <div v-if="candidates.length === 0" class="gx-note">
      当前没有可入盘的五行功法。先修一部功法,再回来排盘。
    </div>

    <template v-else>
      <div class="space-y-1">
        <div
          v-for="i in capacity" :key="i"
          class="gx-inset flex items-center gap-2"
          :class="{ 'opacity-60': i > order.length }"
        >
          <span class="w-4 shrink-0 font-mono text-[10px] text-mute">{{ i }}</span>
          <template v-if="order[i - 1]">
            <span class="shrink-0 text-[11px]" :class="elementClass(slotElement(i - 1))">
              {{ elementLabel(slotElement(i - 1)) }}
            </span>
            <span class="min-w-0 flex-1 truncate text-ink">{{ nameOf(order[i - 1]) }}</span>
            <span class="shrink-0 text-[10px]" :class="cycle.links[i - 1]?.kind === 'sheng' ? 'text-emerald-300' : cycle.links[i - 1]?.kind === 'ke' ? 'text-sunset-soft' : 'text-mute'">
              {{ i > 1 ? linkText(i - 2) : '' }}
            </span>
            <button class="btn btn-xs" :disabled="i === 1" @click="move(i - 1, -1)">上</button>
            <button class="btn btn-xs" :disabled="i === order.length" @click="move(i - 1, 1)">下</button>
            <button class="btn btn-xs" @click="remove(i - 1)">卸</button>
          </template>
          <span v-else class="text-[11px] text-mute">空位</span>
        </div>
      </div>

      <div v-if="available.length" class="flex gap-2">
        <select v-model="pick" class="field min-w-0 flex-1 py-1 text-xs" @change="addPick">
          <option value="">— 选一部功法入盘 —</option>
          <option v-for="c in available" :key="c.id" :value="c.id">
            {{ c.name }}({{ elementLabel(c.element) }})
          </option>
        </select>
      </div>

      <div class="gx-inset space-y-1" data-cycle-preview>
        <div class="text-[11px] leading-snug" :class="cycle.sheng || cycle.ni ? 'text-ink' : 'text-mute'">
          {{ describeCycle(cycle, nameOf) }}
        </div>
        <div v-if="cycle.links.length" class="flex flex-wrap gap-1">
          <span
            v-for="(l, i) in cycle.links" :key="`${l.from}_${l.to}_${i}`"
            class="rounded border border-line-soft px-1.5 py-0.5 font-mono text-[10px]"
            :class="l.kind === 'sheng' ? 'text-emerald-300' : l.kind === 'ke' ? 'text-sunset-soft' : 'text-mute'"
          >{{ nameOf(l.from) }} → {{ nameOf(l.to) }} · {{ l.kind === 'sheng' ? '生' : l.kind === 'ke' ? '克' : '无' }}</span>
        </div>
        <p v-if="stale > 0" class="text-[10px] text-amber-300">
          盘面里有 {{ stale }} 部已不在当前所修功法的旧记录,已自动忽略;移动任意一格即可顺手清掉。
        </p>
      </div>

      <div class="flex gap-2">
        <button class="btn btn-xs" :disabled="order.length === 0" @click="clear">清空盘面</button>
        <span class="gx-note !mt-0">相生:木→火→土→金→水→木;相克:木→土→水→火→金→木。</span>
      </div>
    </template>
  </section>
</template>
