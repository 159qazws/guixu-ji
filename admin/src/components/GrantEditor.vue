<script setup lang="ts">
// 改档/发奖表单（玩家单人 & 全服发奖共用一份）。
//
// 为什么要抽出来：ops 的白名单形状（灵石/境界/货币/丹药/灵材/宝石）是**同一份**，
// 单人改档与全服发奖只是投递目标不同；各写一遍必然出现「这边能填宝石、那边漏了」。
// 组件自己维护输入行，把拼好的 ops 通过 `v-model:ops` 交给父组件；
// 父组件想清空表单就换 `:key`（见 PlayersView / OpsView），不需要额外命令式 API。
import { computed, ref, watch } from 'vue'
import { CURRENCIES } from '@/api/catalog'
import type { PlayerOps } from '@/api/types'

interface Row {
  id: string
  n: string
}

const props = withDefaults(
  defineProps<{
    /** 显示「灵石（覆盖为）」 */
    showStone?: boolean
    /** 显示「灵石（追加）」 */
    showAddStone?: boolean
    /** 显示「大境界 / 小层」 */
    showRealm?: boolean
  }>(),
  { showStone: false, showAddStone: true, showRealm: false },
)

const ops = defineModel<PlayerOps>('ops', { default: () => ({}) })

const stone = ref('')
const addStone = ref('')
const major = ref('')
const sub = ref('')
const currencyRows = ref<Row[]>([])
const pillRows = ref<Row[]>([])
const materialRows = ref<Row[]>([])
const gemRows = ref<Row[]>([])

/** 追加一个空行。收**数组**而非 ref：模板里 ref 会被自动解包，传进来的是数组。 */
function addRow(rows: Row[]): void {
  rows.push({ id: '', n: '' })
}

/** 行数组 → 非空 id/数量的映射；空行直接跳过。 */
function rowsToMap(rows: Row[]): Record<string, number> | undefined {
  const out: Record<string, number> = {}
  for (const r of rows) {
    const id = r.id.trim()
    if (id) out[id] = Number(r.n) || 0
  }
  return Object.keys(out).length ? out : undefined
}

const assembled = computed<PlayerOps>(() => {
  const o: PlayerOps = {}
  if (props.showStone && stone.value.trim() !== '') o.stone = Number(stone.value)
  if (props.showAddStone && addStone.value.trim() !== '') o.addStone = Number(addStone.value)
  if (props.showRealm && major.value.trim() !== '') o.major = Number(major.value)
  if (props.showRealm && sub.value.trim() !== '') o.sub = Number(sub.value)
  const give: NonNullable<PlayerOps['give']> = {}
  const c = rowsToMap(currencyRows.value)
  const p = rowsToMap(pillRows.value)
  const m = rowsToMap(materialRows.value)
  const g = rowsToMap(gemRows.value)
  if (c) give.currencies = c
  if (p) give.pills = p
  if (m) give.materials = m
  if (g) give.gems = g
  if (Object.keys(give).length) o.give = give
  return o
})

watch(assembled, (v) => { ops.value = v }, { immediate: true })
</script>

<template>
  <div v-if="showStone || showAddStone || showRealm" class="row">
    <div v-if="showStone" class="field">
      <label>灵石（覆盖为）</label>
      <input v-model="stone" class="input sm mono" placeholder="如 1e12" />
    </div>
    <div v-if="showAddStone" class="field">
      <label>灵石（追加）</label>
      <input v-model="addStone" class="input sm mono" placeholder="如 50000" />
    </div>
    <div v-if="showRealm" class="field">
      <label>大境界</label>
      <input v-model="major" class="input sm" type="number" min="0" />
    </div>
    <div v-if="showRealm" class="field">
      <label>小层</label>
      <input v-model="sub" class="input sm" type="number" min="0" />
    </div>
  </div>

  <div class="divline" />

  <div class="grid2">
    <div>
      <div class="hint">发放货币</div>
      <div v-for="(r, i) in currencyRows" :key="`c${i}`" class="row">
        <select v-model="r.id" class="select">
          <option value="">选择货币</option>
          <option v-for="c in CURRENCIES" :key="c.id" :value="c.id">{{ c.name }}（{{ c.id }}）</option>
        </select>
        <input v-model="r.n" class="input sm" placeholder="数量" />
        <button class="btn danger sm" type="button" @click="currencyRows.splice(i, 1)">删</button>
      </div>
      <button class="btn ghost sm" type="button" @click="addRow(currencyRows)">+ 货币</button>
    </div>

    <div>
      <div class="hint">发放丹药（填 id，服务端白名单校验）</div>
      <div v-for="(r, i) in pillRows" :key="`p${i}`" class="row">
        <input v-model="r.id" class="input sm mono" placeholder="如 p_juqi" />
        <input v-model="r.n" class="input sm" placeholder="数量" />
        <button class="btn danger sm" type="button" @click="pillRows.splice(i, 1)">删</button>
      </div>
      <button class="btn ghost sm" type="button" @click="addRow(pillRows)">+ 丹药</button>
    </div>

    <div>
      <div class="hint">发放灵材（填 id）</div>
      <div v-for="(r, i) in materialRows" :key="`m${i}`" class="row">
        <input v-model="r.id" class="input sm mono" placeholder="如 mat_xxx" />
        <input v-model="r.n" class="input sm" placeholder="数量" />
        <button class="btn danger sm" type="button" @click="materialRows.splice(i, 1)">删</button>
      </div>
      <button class="btn ghost sm" type="button" @click="addRow(materialRows)">+ 灵材</button>
    </div>

    <div>
      <div class="hint">发放宝石（<code>gem_名称_lvlN</code>，如 gem_pojun_lvl3）</div>
      <div v-for="(r, i) in gemRows" :key="`g${i}`" class="row">
        <input v-model="r.id" class="input sm mono" placeholder="gem_xxx_lvlN" />
        <input v-model="r.n" class="input sm" placeholder="数量" />
        <button class="btn danger sm" type="button" @click="gemRows.splice(i, 1)">删</button>
      </div>
      <button class="btn ghost sm" type="button" @click="addRow(gemRows)">+ 宝石</button>
    </div>
  </div>
</template>
