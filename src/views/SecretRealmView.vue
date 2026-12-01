<script setup lang="ts">
import { computed, ref } from 'vue'
import { useAdventure } from '@/stores/adventure'
import { usePlayer } from '@/stores/player'
import { useUi } from '@/stores/ui'
import { useCompanions } from '@/stores/companions'
import { availableRealms, entryCostText, startSecretRealm, fightSecretLayer, abandonSecretRealm, duoGateReason } from '@/core/secretRealm'
import { buildPlayerSnap } from '@/core/playerSnap'
import { secretRealmDef, SECRET_RULES } from '@/data/secretRealms'
import { qualityByRank } from '@/data/qualities'
import { contentMotif } from '@/data/contentArt'
import { COMPANION_DEPLOY_MAX, FORMATION_PRESET_MAX, daoistDef, warriorPower } from '@/data/companions'
import { petDef, petUnitRatio } from '@/data/pets'
import { statLabel, statValueText } from '@/utils/statFormat'
import { fmtG } from '@/utils/format'
import TabHub from '@/components/TabHub.vue'
import TeamDungeonPanel from '@/components/TeamDungeonPanel.vue'
import GlyphIcon from '@/components/GlyphIcon.vue'
import ContentMotif from '@/components/ContentMotif.vue'
import type { HubTab } from '@/components/tabHub'
import type { FormationPreset } from '@/types'

// 秘境(独立页):有明确结局的战斗副本。
// 原先是「地图历练」页里的一节,现拆成独立页,从战斗页顶部页签进入。
//
// 阵容编排(借鉴参考游戏 MiJingFormationPanel / ZuDuiShouLingPanel 的信息架构):
// 「秘境」与「阵容」两屏并置 —— 前者是打什么,后者是派谁去打。
// 纪律:预设只是**出战名单的存档**,本身不产出任何属性;切预设改的是
// deployed / petId 这两个既有选择,加成仍旧走既有面板出口现算,不新增注入路径。

const adv = useAdventure()
const player = usePlayer()
const ui = useUi()
const comp = useCompanions()

// 嵌套二级页签:不传 sync,免得与战斗页那一层的 ?tab 抢同一个 query。
const tabs: HubTab[] = [
  { key: 'realm', label: '秘境', icon: 'danger' },
  { key: 'squad', label: '阵容', icon: 'formation' },
  { key: 'team', label: '组队', icon: 'companion' }
]

const realms = computed(() => availableRealms(player.major))
const secret = computed(() => (adv.secretRealm && !adv.secretRealm.finished ? adv.secretRealm : null))
const secretDef = computed(() => (secret.value ? secretRealmDef(secret.value.realmId) : null))
const secretRuleTexts = computed(() =>
  (secret.value?.ruleIds ?? []).map((id) => SECRET_RULES.find((r) => r.id === id)?.text ?? id))

function enterSecret(id: string) {
  const r = startSecretRealm(id)
  if (!r.ok) ui.toast(r.reason, 'bad')
}

/** 双人秘境门槛(空串 = 可入);门禁判词与 startSecretRealm 同一处 */
function duoGate(id: string): string {
  const def = secretRealmDef(id)
  return def ? duoGateReason(def) : ''
}
function fightSecret() {
  const r = fightSecretLayer()
  if (!r) return
  if (r.win) ui.toast(r.cleared ? '通关秘境!' : '此层已破,续行下一层', 'good')
  else ui.toast(r.out ? '连败被逐,只得退出' : '此层失利,尚可再战', 'bad')
}

// ---------- 阵容编排 ----------

// 阵容加成的唯一出口:finalStats.breakdown 里既有的「道侣 / 同游 / 灵兽」三行,
// 外加战神出战战力(warriorPowerOf 的同一个数)。本页只做筛选展示,不另算一份。
const FORMATION_SOURCES = ['道侣', '同游', '灵兽']
const formationRows = computed(() =>
  player.finalStats.breakdown
    .filter((r) => FORMATION_SOURCES.includes(r.source))
    .map((r) => ({ ...r, label: statLabel(r.key), text: statValueText(r.key, r.value) })))
const warriorTotal = computed(() => comp.warriorPowerOf())

// 出战名单预览:直接用 buildPlayerSnap 的 squad —— 与实战取的是同一份快照,不另做折算。
const squadUnits = computed(() => buildPlayerSnap().squad ?? [])

/** 当前名单命中的预设名(不一致时为空串,界面显示「未存为预设」) */
const currentPresetName = computed(() => {
  const id = comp.currentFormationId
  return id ? (comp.formationPresets.find((p) => p.id === id)?.name ?? '') : ''
})

/** 候选道侣:仅已激活者可上阵,按战神战力排序(与 store 的战力求和同一口径) */
const daoistRows = computed(() =>
  comp.activeDaoists
    .map((st) => {
      const def = daoistDef(st.id)
      return def
        ? { id: st.id, name: def.name, quality: def.quality, mode: st.mode, level: st.level, power: warriorPower(def, st) }
        : null
    })
    .filter((x): x is NonNullable<typeof x> => !!x)
    .sort((a, b) => b.power - a.power || a.id.localeCompare(b.id)))

/** 候选灵兽:按出战折算比例排序(与 petUnitStats 同一把尺) */
const petRows = computed(() =>
  player.ownedPetIds
    .map((id) => petDef(id))
    .filter((p): p is NonNullable<typeof p> => !!p)
    .sort((a, b) => petUnitRatio(b) - petUnitRatio(a) || b.quality - a.quality || a.id.localeCompare(b.id)))

function toggleDeploy(id: string) {
  const r = comp.deployCompanion(id, !comp.isDeployed(id))
  if (!r.ok) ui.toast(r.reason, 'bad')
}
function pickPet(id: string) {
  if (!player.setPet(id)) ui.toast('此兽尚未收服', 'bad')
}
function releasePet() {
  player.setPet('')
}

// 预设:存档 / 改名 / 切换 / 删除 —— 切换即把出战名单恢复成存档时的样子
const presetName = ref('')
function saveCurrent() {
  const r = comp.saveFormationPreset(presetName.value)
  if (!r.ok) { ui.toast(r.reason, 'bad'); return }
  presetName.value = ''
  ui.toast('已存为阵容预设', 'good')
}

const sheetOpen = ref(false)
const renameId = ref('')
const renameText = ref('')
function openSheet() {
  sheetOpen.value = true
  renameId.value = ''
}
function applyPreset(id: string) {
  const r = comp.applyFormationPreset(id)
  if (!r.ok) { ui.toast(r.reason, 'bad'); return }
  sheetOpen.value = false
  ui.toast('已切换阵容', 'good')
}
function dropPreset(id: string) {
  if (comp.removeFormationPreset(id)) ui.toast('已删此阵容', 'info')
}
function startRename(p: FormationPreset) {
  renameId.value = p.id
  renameText.value = p.name
}
function confirmRename() {
  const r = comp.renameFormationPreset(renameId.value, renameText.value)
  if (!r.ok) { ui.toast(r.reason, 'bad'); return }
  renameId.value = ''
}
/** 预设一览:上阵名单 + 随行灵兽(纯读,不改任何账) */
function memberSummary(p: FormationPreset): string {
  const names = p.daoistIds.map((id) => daoistDef(id)?.name ?? id)
  const pet = p.petId ? (petDef(p.petId)?.name ?? p.petId) : '无兽'
  return `${names.length ? names.join('、') : '空阵'} · ${pet}`
}
</script>

<template>
  <TabHub :tabs="tabs">
    <template #default="{ active }">
      <!-- ================= 秘境:打什么 ================= -->
      <div v-if="active === 'realm'" class="space-y-2">
        <section class="card border-sunset/40">
          <div class="text-xs text-ink/50">秘境(有明确结局的战斗副本)</div>
        </section>

        <!-- 在途中:显示本趟规则 / 层数 / 携带血量,并提供「打本层」 -->
        <div v-if="secret" class="card border-sunset/50">
          <div class="flex items-center justify-between">
            <!-- key 绑层数:进一层就重建节点,pop-in 才会重播(否则只播首帧) -->
            <span class="flex items-center gap-1.5">
              <span
                v-if="secretDef && contentMotif('secret', secretDef.id)"
                class="grid h-6 w-6 shrink-0 place-items-center rounded border border-hairline-strong bg-canvas-card/60"
                :style="{ color: qualityByRank(secretDef.foeTier).color }"
              >
                <ContentMotif :name="contentMotif('secret', secretDef.id)!" :size="16" />
              </span>
              <span :key="secret.layer" class="pop-in text-sm text-sunset-soft">{{ secretDef?.name }} · 第 {{ secret.layer }}/{{ secretDef?.layers }} 层</span>
            </span>
            <span class="tnum text-xs text-ink/50">{{ secret.wins }} 胜 {{ secret.losses }} 失</span>
          </div>
          <!-- 承伤余量是每层都在掉的东西,条形 + 缓动比一个跳动的百分数好读 -->
          <div class="space-y-0.5">
            <div class="flex justify-between text-[11px] text-ink/60">
              <span>承伤余量(本趟携带)</span>
              <span class="tnum">{{ Math.round(secret.carriedHpPct * 100) }}%</span>
            </div>
            <div class="h-1.5 overflow-hidden rounded bg-hairline">
              <div
                class="bar-fill h-full"
                :class="secret.carriedHpPct > 0.5 ? 'bg-breeze/70' : secret.carriedHpPct > 0.25 ? 'bg-sunset/80' : 'bg-sunset/80'"
                :style="{ width: Math.max(0, secret.carriedHpPct) * 100 + '%' }"
              />
            </div>
          </div>
          <div class="text-[11px] text-sunset-soft/70">本趟规则:{{ secretRuleTexts.join(';') }}</div>
          <div v-if="secret.spoils.length" class="log-line text-[11px] text-ink/50">{{ secret.spoils[secret.spoils.length - 1] }}</div>
          <div class="flex gap-2">
            <button class="btn btn-primary flex-1 !text-xs" @click="fightSecret">打本层</button>
            <button class="btn !text-xs" @click="abandonSecretRealm()">放弃</button>
          </div>
        </div>

        <!-- 未在途中:列出可进秘境 -->
        <template v-else>
          <div v-for="r in realms" :key="r.id" class="card flex items-center justify-between">
            <div class="min-w-0">
              <div class="flex items-center gap-1.5">
                <span
                  v-if="contentMotif('secret', r.id)"
                  class="grid h-6 w-6 shrink-0 place-items-center rounded border border-hairline-strong bg-canvas-card/60"
                  :style="{ color: qualityByRank(r.foeTier).color }"
                >
                  <ContentMotif :name="contentMotif('secret', r.id)!" :size="16" />
                </span>
                <div class="text-sm">{{ r.name }}</div>
              </div>
              <div class="text-xs text-ink/50">{{ r.desc }}</div>
              <div class="text-xs text-ink/40">{{ r.layers }} 层 · 连败 {{ r.maxLosses }} 阵被逐 · 入场 {{ entryCostText(r) }}</div>
              <div v-if="r.duo" class="mt-0.5 text-[10px] text-sunset-soft/80" data-duo-tag>
                <template v-if="duoGate(r.id)">{{ duoGate(r.id) }}</template>
                <template v-else>双人 · 两位同心道侣已并肩</template>
              </div>
            </div>
            <button class="btn btn-sm" :disabled="!!duoGate(r.id)" @click="enterSecret(r.id)">入秘境</button>
          </div>
          <p v-if="!realms.length" class="card text-xs text-ink/40">境界尚浅,未探得秘境。</p>
        </template>
      </div>

      <!-- ================= 阵容:派谁去打 ================= -->
      <div v-else-if="active === 'squad'" class="space-y-2">
        <section class="card border-sunset/40">
          <div class="flex items-center gap-1.5 text-xs text-ink/50">
            <GlyphIcon name="formation" :size="14" />
            <span>阵容编排</span>
          </div>
          <p class="text-[11px] text-ink/50">出战名单 = 上阵道侣 + 随行灵兽。切换预设即恢复成存档时的排布。</p>
        </section>

        <!-- 当前出战名单:与实战同一份快照 -->
        <div class="card">
          <div class="flex items-baseline justify-between">
            <span class="card-title">当前出战名单 <small class="text-ink/40">{{ comp.deployed.length }}/{{ COMPANION_DEPLOY_MAX }}</small></span>
            <span class="text-[10px] text-ink/40">
              {{ currentPresetName || '未存为预设' }}
            </span>
          </div>
          <div class="text-xs text-ink/50">主角 · {{ player.name }}</div>
          <div v-for="(u, i) in squadUnits" :key="u.name + i" class="flex items-center justify-between text-xs">
            <span class="flex items-center gap-1.5">
              <span class="grid h-5 w-5 place-items-center rounded border border-hairline-strong bg-canvas-card/60 text-[10px] text-sunset-soft">{{ u.icon ?? u.name.slice(0, 1) }}</span>
              <span>{{ u.name }}</span>
            </span>
            <span class="tnum text-[10px] text-ink/40">攻 {{ fmtG(u.attack) }} · 防 {{ fmtG(u.defense) }} · 血 {{ fmtG(u.maxHp) }}</span>
          </div>
          <p v-if="!squadUnits.length" class="text-[11px] text-ink/40">阵中无人 —— 上阵战神道侣或随行灵兽才会成格。</p>
        </div>

        <!-- 阵容加成:全部读自既有面板出口 -->
        <div class="card">
          <div class="card-title">阵容加成</div>
          <div class="flex items-center justify-between text-xs">
            <span class="text-ink/60">战神出战战力(计入主体)</span>
            <span class="tnum text-sunset-soft">{{ warriorTotal.toLocaleString() }}</span>
          </div>
          <div v-for="(r, i) in formationRows" :key="r.source + r.key + i" class="flex items-center justify-between text-xs">
            <span class="text-ink/60">{{ r.source }} · {{ r.label }}</span>
            <span class="tnum" :class="r.value >= 0 ? 'text-breeze/80' : 'text-sunset-soft/80'">{{ r.text }}</span>
          </div>
          <p v-if="!formationRows.length && !warriorTotal" class="text-[11px] text-ink/40">当前阵容未带来任何加成 —— 上阵或随行即可。</p>
        </div>

        <!-- 预设:存 / 切 / 改名 / 删 -->
        <div class="card">
          <div class="flex items-baseline justify-between">
            <span class="card-title">阵容预设 <small class="text-ink/40">{{ comp.formationPresets.length }}/{{ FORMATION_PRESET_MAX }}</small></span>
            <button class="btn btn-xs" data-formation-manage="1" @click="openSheet">管理 ▾</button>
          </div>
          <div class="flex gap-2">
            <input
              v-model="presetName"
              class="min-w-0 flex-1 rounded border border-hairline-strong bg-canvas/60 px-2 py-1 text-xs text-ink outline-none focus:border-sunset/60"
              maxlength="8"
              placeholder="预设名(可空,自动取名)"
              data-formation-name
            >
            <button class="btn btn-sm" data-formation-save="1" @click="saveCurrent">存当前</button>
          </div>
          <div v-if="comp.formationPresets.length" class="flex flex-wrap gap-1.5">
            <button
              v-for="p in comp.formationPresets"
              :key="p.id"
              class="chip-ink text-[11px]"
              :class="p.id === comp.currentFormationId ? '!border-sunset !bg-sunset/25' : ''"
              :data-formation-chip="p.id"
              @click="applyPreset(p.id)"
            >
              {{ p.name }}
            </button>
          </div>
          <p v-else class="text-[11px] text-ink/40">尚无预设 —— 先把名单调到满意,再「存当前」。</p>
        </div>

        <!-- 候选道侣:按战力排 -->
        <div class="card">
          <div class="card-title">候选道侣 · 按战力 <small class="text-ink/40">可选 {{ daoistRows.length }}</small></div>
          <div v-for="d in daoistRows" :key="d.id" class="flex items-center justify-between gap-2">
            <div class="min-w-0">
              <div class="flex items-center gap-1.5 text-xs">
                <span class="truncate">{{ d.name }}</span>
                <span class="text-[10px] text-ink/40">{{ d.quality }} · {{ d.mode === 'warrior' ? '战神' : '女神' }} · 神通 {{ d.level }} 阶</span>
              </div>
              <div class="tnum text-[10px] text-ink/40">战力 {{ d.power.toLocaleString() }}</div>
            </div>
            <button
              class="btn btn-xs shrink-0"
              :class="comp.isDeployed(d.id) ? 'btn-primary' : ''"
              :data-formation-deploy="d.id"
              @click="toggleDeploy(d.id)"
            >
              {{ comp.isDeployed(d.id) ? '下阵' : '上阵' }}
            </button>
          </div>
          <p v-if="!daoistRows.length" class="text-[11px] text-ink/40">尚无激活的道侣。</p>
        </div>

        <!-- 随行灵兽:按出战折算排 -->
        <div class="card">
          <div class="card-title">随行灵兽 <small class="text-ink/40">已收服 {{ petRows.length }}</small></div>
          <div v-for="p in petRows" :key="p.id" class="flex items-center justify-between gap-2">
            <div class="min-w-0">
              <div class="truncate text-xs">{{ p.name }}</div>
              <div class="text-[10px] text-ink/40">{{ p.quality }} 品 · 出战折算 {{ Math.round(petUnitRatio(p) * 100) }}%</div>
            </div>
            <button
              class="btn btn-xs shrink-0"
              :class="player.petId === p.id ? 'btn-primary' : ''"
              :data-formation-pet="p.id"
              @click="player.petId === p.id ? releasePet() : pickPet(p.id)"
            >
              {{ player.petId === p.id ? '遣返' : '随行' }}
            </button>
          </div>
          <p v-if="!petRows.length" class="text-[11px] text-ink/40">尚无收服的灵兽。</p>
        </div>
      </div>

      <!-- ================= 组队:必须结伴的副本 ================= -->
      <div v-else class="space-y-2">
        <TeamDungeonPanel />
      </div>

      <!-- 预设选单:自底部升起(与功法/招式选择同一套 sheet 过渡) -->
      <Transition name="sheet">
        <div
          v-if="sheetOpen"
          class="fixed inset-0 z-40 flex items-end justify-center bg-black/70"
          data-formation-sheet="1"
          @click.self="sheetOpen = false"
        >
          <div class="sheet-card w-full rounded-t-xl border-t border-sunset/40 bg-canvas pb-[env(safe-area-inset-bottom)]">
            <div class="flex items-center justify-between border-b border-hairline px-3.5 py-2.5">
              <span class="text-xs text-sunset-soft">
                阵容预设 <small class="ml-1 text-ink/40">{{ comp.formationPresets.length }}/{{ FORMATION_PRESET_MAX }}</small>
              </span>
              <button class="btn btn-xs" @click="sheetOpen = false">收起 ▾</button>
            </div>
            <div class="max-h-[60dvh] space-y-1.5 overflow-y-auto overscroll-contain p-2.5">
              <p v-if="!comp.formationPresets.length" class="py-4 text-center text-[11px] text-ink/35">尚未存档 —— 先在上方「存当前」</p>
              <div
                v-for="p in comp.formationPresets"
                :key="p.id"
                class="rounded border border-hairline bg-canvas-card/60 p-2.5"
                :data-formation-row="p.id"
              >
                <div class="flex items-center justify-between gap-2">
                  <input
                    v-if="renameId === p.id"
                    v-model="renameText"
                    class="min-w-0 flex-1 rounded border border-sunset/50 bg-canvas px-2 py-0.5 text-xs text-ink outline-none"
                    maxlength="8"
                    @keyup.enter="confirmRename"
                  >
                  <span v-else class="truncate text-sm">
                    {{ p.name }}
                    <small v-if="p.id === comp.currentFormationId" class="ml-1 text-[10px] text-sunset-soft">当前</small>
                  </span>
                  <span class="flex shrink-0 gap-1">
                    <button v-if="renameId === p.id" class="btn btn-xs btn-primary" @click="confirmRename">确定</button>
                    <button v-else class="btn btn-xs" @click="startRename(p)">改名</button>
                    <button class="btn btn-xs" @click="dropPreset(p.id)">删</button>
                  </span>
                </div>
                <div class="text-[11px] text-ink/50">{{ memberSummary(p) }}</div>
                <button
                  class="btn btn-sm mt-1.5 w-full"
                  :disabled="p.id === comp.currentFormationId"
                  :data-formation-apply="p.id"
                  @click="applyPreset(p.id)"
                >
                  {{ p.id === comp.currentFormationId ? '当前阵容' : '切换到此阵容' }}
                </button>
              </div>
            </div>
          </div>
        </div>
      </Transition>
    </template>
  </TabHub>
</template>
