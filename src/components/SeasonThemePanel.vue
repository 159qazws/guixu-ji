<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useUi } from '@/stores/ui'
import { useCombat } from '@/stores/combat'
import {
  exchangeThemeBossItem, fightThemeBoss, readThemeBossView, type ThemeBossView, type ThemeShopRow
} from '@/core/seasonBoss'
import GlyphIcon from '@/components/GlyphIcon.vue'
/**
 * 赛季主题讨伐 + 兑换铺(赛季面板第三页)。
 *
 * 两件事各只有一个入口:
 *   · 讨伐走 core/seasonBoss.fightThemeBoss(造敌/解算/扣次数/投递战利品一次做完);
 *   · 兑换走 core/seasonBoss.exchangeThemeBossItem(扣款 → 投递 → 记账)。
 * 面板只读 readThemeBossView 的成形结果,不自算次数、不自行改账。
 *
 * 与通行证/战令任务不同,这一页是**纯本地玩法**,离线照常可玩:
 * 战报搬去独立战斗页,回来时停在原页签。
 */
const route = useRoute()
const router = useRouter()
const ui = useUi()
const combat = useCombat()

const view = ref<ThemeBossView | null>(readThemeBossView())
const busy = ref(false)

function refresh() {
  view.value = readThemeBossView()
}

const gate = computed(() => view.value?.gate ?? { ok: false, reason: '眼下非赛季' })
const leftText = computed(() => {
  const v = view.value
  return v ? `${v.left} / ${v.daily}` : '—'
})

/** 开战:门禁不过只提示;过了则把战报搬到独立战斗页(与天机/禁地同一写法) */
function doFight() {
  if (!gate.value.ok) { ui.toast(gate.value.reason, 'bad'); return }
  if (busy.value) return
  busy.value = true
  try {
    const r = fightThemeBoss()
    if (!r.ok) { ui.toast(r.reason, 'bad'); return }
    const fb = r.feedback
    if (!fb) return
    combat.setReplay({
      at: fb.at,
      result: fb.result,
      title: `${fb.foeName} · ${fb.lootText}`,
      returnPath: route.fullPath
    })
    router.push({ name: 'combat' })
  } finally {
    busy.value = false
    refresh()
  }
}

function doExchange(row: ThemeShopRow) {
  if (busy.value) return
  if (row.soldOut) { ui.toast('本赛季已兑换尽', 'bad'); return }
  if (!row.affordable) { ui.toast('余额不足', 'bad'); return }
  busy.value = true
  try {
    const r = exchangeThemeBossItem(row.def.id)
    if (!r.ok) { ui.toast(r.reason, 'bad'); return }
    ui.toast(`已易得 ${row.def.label},请至邮箱领取`, 'good')
    refresh()
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="space-y-3" data-season-theme-panel>
    <section v-if="!view" class="card text-xs text-ink/50" data-season-theme-empty="1">
      眼下非赛季,主题讨伐暂闭。
    </section>

    <template v-else>
      <!-- 主题 BOSS:名号 / 副题 / 难处 / 今日次数 / 本赛季战绩 -->
      <section class="card border-sunset/45" data-season-theme-head="1">
        <div class="flex items-start gap-2">
          <span class="text-lg leading-none">{{ view.boss.icon }}</span>
          <div class="min-w-0 flex-1">
            <div class="text-sm text-sunset-soft">{{ view.boss.name }}</div>
            <div class="mt-0.5 truncate text-[11px] text-ink/55">{{ view.boss.title }}</div>
          </div>
          <span
            v-if="view.firstClear"
            class="shrink-0 rounded bg-sunset/15 px-1.5 py-0.5 text-[10px] text-sunset-soft"
          >首通已得</span>
        </div>
        <p class="mt-2 text-[11px] leading-relaxed text-ink/55">{{ view.boss.threat }}</p>
        <div class="mt-2 flex items-center justify-between text-[10px] text-ink/45">
          <span class="tnum">今日可讨伐 {{ leftText }}</span>
          <span class="tnum">本赛季已斩 {{ view.wins }}</span>
        </div>
      </section>

      <!-- 讨伐:门禁不过置灰并写明理由;奖励走邮件 -->
      <section class="card" data-season-theme-fight="1">
        <div class="flex items-center justify-between gap-2">
          <div class="min-w-0">
            <div class="text-[11px] text-ink/70">讨伐所得</div>
            <div class="mt-0.5 text-[10px] text-ink/45">胜则投递进邮箱,请至邮箱点领取入袋。</div>
          </div>
          <button class="btn btn-primary btn-sm shrink-0" :disabled="busy || !gate.ok" @click="doFight">
            讨伐
          </button>
        </div>
        <div v-if="!gate.ok" class="mt-1 text-[10px] text-ink/40">{{ gate.reason }}</div>
      </section>

      <!-- 兑换铺:本赛季限购,只收侠义 -->
      <section class="card" data-season-theme-shop="1">
        <div class="flex items-center justify-between gap-2">
          <div class="flex items-center gap-1.5">
            <GlyphIcon name="coin" :size="13" />
            <span class="card-title">赛季兑换</span>
          </div>
          <span class="tnum text-[10px] text-ink/45">侠义 {{ view.purse }}</span>
        </div>
        <div
          v-for="row in view.shop"
          :key="row.def.id"
          class="mt-1 flex items-center gap-2 border-t border-hairline/40 py-1.5 first:border-t-0 first:pt-0"
        >
          <div class="min-w-0 flex-1">
            <div class="text-[11px]" :class="row.soldOut ? 'text-ink/40' : 'text-ink/75'">
              {{ row.def.label }}
            </div>
            <div class="truncate text-[10px] text-ink/45">{{ row.def.desc }}</div>
          </div>
          <span class="tnum shrink-0 text-[10px]" :class="row.affordable ? 'text-sunset-soft' : 'text-ink/40'">
            {{ row.def.cost.n }}
          </span>
          <span class="tnum shrink-0 text-[10px] text-ink/35">{{ row.bought }}/{{ row.def.limit }}</span>
          <button
            class="btn btn-xs shrink-0"
            :disabled="busy || row.soldOut || !row.affordable"
            @click="doExchange(row)"
          >{{ row.soldOut ? '已尽' : '兑换' }}</button>
        </div>
      </section>
    </template>
  </div>
</template>
