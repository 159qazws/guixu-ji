<script setup lang="ts">
import { onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useCombat } from '@/stores/combat'
import CombatPanel from '@/components/CombatPanel.vue'
import GxVersus from '@/components/GxVersus.vue'

/**
 * 独立战斗页:「战斗一律进独立页播」。
 *
 * 原先 BOSS 二级页 / 门派禁地页各自把 CombatPanel 嵌在自己页里 —— 一场仗打完,
 * 半屏是回放、半屏是别的功能,既看不全也退不掉。现在统一:开战(解算完那一瞬)
 * 把成品挂进 stores/combat,再跳到这里播;战报播完即自动退回「开战那一页」——
 * 胜负一律如此(见 CombatPanel 的 autoReturnOnEnd / ended),不留手动退出这一步。
 *
 * 历练不走这里 —— 历练自带独立页 AdventureBattleView(还要中途选战术、看进度条),
 * 与「打完只看这一场回放」不是一回事。
 */
const combat = useCombat()
const router = useRouter()

/**
 * 退回开战那一页:开战前抓的 route.fullPath(BOSS 页带 ?boss=、门派页带 ?tab=duty),
 * 回来时仍停在当时的二级页签,不用玩家再自己找回去。
 */
function leave() {
  const back = combat.replay?.returnPath
  combat.clearReplay()
  router.replace(back || { name: 'adventure' })
}

// 战报只活在「刚打完 → 跳此页」这一跳里;直接深链 / 刷新进到这里没有战报,退回战斗 tab
onMounted(() => { if (!combat.replay) router.replace({ name: 'adventure' }) })
</script>

<template>
  <div v-if="combat.replay" class="space-y-3" data-view="combat">
    <div class="flex items-center justify-between gap-2">
      <span class="text-[11px] text-ink/45">{{ combat.replay.result.win ? '此战已了' : '败退而走' }}</span>
      <button class="btn btn-xs" data-replay-back="1" @click="leave">← 离开战场</button>
    </div>

    <!-- 双方对比:气血 / 身法 / 先手 —— 与下方场景「左我右敌」同一读法 -->
    <section
      v-if="combat.replay.result.maxHp"
      class="card space-y-1"
      data-block="combat-versus"
    >
      <GxVersus
        left-name="我方"
        :right-name="combat.replay.result.foes?.[0]?.name ?? '敌方'"
        :left-hp="combat.replay.result.maxHp.player"
        :right-hp="combat.replay.result.maxHp.enemy"
        :left-speed="combat.replay.result.firstMove.playerSpeed"
        :right-speed="combat.replay.result.firstMove.enemySpeed"
        :player-hp-pct="combat.replay.result.playerHpPct"
        :player-first="combat.replay.result.firstMove.playerFirst"
        label="双方实力对比"
      />
    </section>

    <CombatPanel
      :key="combat.replay.at"
      :result="combat.replay.result"
      :title="combat.replay.title"
      :region-id="combat.replay.regionId"
      :manual-default="true"
      auto-return-on-end
      @ended="leave"
    />
  </div>
</template>
