<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { useCloud } from '@/stores/cloud'
import { useGame } from '@/stores/game'
import { useUi } from '@/stores/ui'
import { engine } from '@/core/engine'

// 云端存档待确认层 —— 「服务端胜」覆盖本机进度前的一道闸。
//
// 权威链路(adoptAuthority)判定要采纳服务端档时,原先**无声覆盖**本机:
// 服务端那份因为时钟偏差 / 多设备 / 运营改档而更「新」时,玩家这一局的进度
// 就这样凭空消失了 —— 这正是「莫名其妙回档」的现场。现在本机有真进度时
// 改落 pendingAdopt,由本层把两份进度摆给玩家,确认后才覆盖,或选择保留本机。
//
// 只在 pendingAdopt 非空时露出;单机玩家(enabled=false)永不触发,「零请求」红线不受影响。

const cloud = useCloud()
const game = useGame()
const ui = useUi()
const router = useRouter()

const p = computed(() => cloud.pendingAdopt)
const busy = computed(() => cloud.busy)

function fmtTime(ts: number): string {
  return ts > 0 ? new Date(ts).toLocaleString('zh-CN') : '未知'
}

/** 采纳云端档:软重载(adoptBundle 内部已 resync),引擎重起,game.started 可能翻转需换落点 */
function adoptCloud() {
  if (busy.value) return
  const before = game.started
  const r = cloud.confirmAdopt()
  if (!r.ok) {
    ui.toast(r.reason, 'bad')
    return
  }
  engine.stop()
  engine.start()
  ui.toast('已载入云端存档', 'good')
  if (game.started !== before) void router.replace({ name: game.started ? 'home' : 'welcome' })
}

/** 保留本机档:清待确认,并把本机进度推上云(免得每次启动都被同一份档拦一次) */
async function keepLocal() {
  if (busy.value) return
  const r = await cloud.discardAdopt()
  ui.toast(r.ok ? '已保留本机存档' : r.reason, r.ok ? 'good' : 'bad')
}
</script>

<template>
  <Teleport to="body">
    <div v-if="p" class="net-gate" role="alertdialog" aria-modal="true" aria-label="云端存档较新">
      <div class="card w-full max-w-sm">
        <h3 class="text-center text-sunset-soft">云端存档较新</h3>
        <p class="text-center text-xs leading-relaxed text-ink/60">
          服务端有一份更近的存档,是否用它覆盖本机进度?<br>
          覆盖后本机当前进度将不可恢复。
        </p>
        <div class="grid grid-cols-2 gap-2 text-xs">
          <div class="rounded border border-sunset/25 bg-canvas-card/40 p-2">
            <div class="text-ink/45">本机</div>
            <div class="text-sunset-soft">{{ p.local.realm }}</div>
            <div class="text-ink/60">转世 {{ p.local.rebirths }} · 道果 {{ p.local.daoFruit }}</div>
          </div>
          <div class="rounded border border-sunset/40 bg-sunset/5 p-2">
            <div class="text-ink/45">云端</div>
            <div class="text-sunset-soft">{{ p.remote.realm }}</div>
            <div class="text-ink/60">转世 {{ p.remote.rebirths }} · 道果 {{ p.remote.daoFruit }}</div>
            <div class="text-[10px] text-ink/35">{{ fmtTime(p.savedAt) }}</div>
          </div>
        </div>
        <button class="btn btn-primary w-full" :disabled="busy" @click="adoptCloud">载入云端存档</button>
        <button class="btn w-full" :disabled="busy" @click="keepLocal">保留本机存档</button>
      </div>
    </div>
  </Teleport>
</template>
