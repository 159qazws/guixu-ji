<script setup lang="ts">
import { computed, onBeforeUnmount, watch } from 'vue'
import { useMail } from '@/stores/mail'
import { useUi } from '@/stores/ui'
import { useCloud } from '@/stores/cloud'
import { isExpired, type MailItem } from '@/core/mail/mailbox'
import { attachmentLabel } from '@/core/mail/attachments'
import { playSfx } from '@/core/sfx'
import { isSinglePlayer } from '@/core/netPolicy'

/**
 * 邮件:运营发放奖励的投递箱。
 *
 * 三条自由退出的路(与指引/套装弹窗同一约定):右上「关闭」/ 点遮罩 / 按 ESC。
 * 奖励**手动领取**:点「领取」才入袋,服务端同时落「已领取」标记(幂等)。
 * 清单里已领取的信仍保留展示(可回看内容),只是不再发奖。
 */
const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ close: [] }>()

const mail = useMail()
const ui = useUi()
const cloud = useCloud()

/** 展示顺序已由 mergeMailboxes 排成「新在前」,这里不再排第二遍 */
const list = computed(() => mail.box)

/**
 * 未登录 / 单机模式下给一句明确提示,不摆空列表让人误以为「没有奖励」(有本地信时不显示)。
 *
 * 单机模式:云端邮件整条链路停用(白名单只有上传存档与仙友聊天),只展示本机信
 * (开服补偿等);在线模式才提示要登录 / 开云。
 */
const blockedReason = computed(() => {
  if (isSinglePlayer()) return '单机模式不收取云端邮件,仅显示本机邮件'
  if (!cloud.enabled) return '云功能未开启,无法收发云端邮件'
  if (!cloud.session) return '尚未登录,无法收发云端邮件'
  return ''
})

function shortTime(ts: number): string {
  const d = new Date(ts)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

function isClaimed(m: MailItem): boolean {
  return m.claimed || isExpired(m, Date.now())
}

function isClaiming(id: string): boolean {
  return mail.claiming.includes(id)
}

async function onClaim(m: MailItem) {
  if (isClaimed(m) || isClaiming(m.id)) return
  const r = await mail.claim(m.id)
  if (!r.ok) {
    ui.toast(r.reason, 'bad')
    return
  }
  ui.toast(r.granted.length ? `已领取:${r.granted.join('、')}` : '已领取', 'good')
}

async function onRefresh() {
  playSfx('click')
  const r = await mail.refresh()
  if (!r.ok) ui.toast(r.reason, 'bad')
}

// ESC 退出:只在开着时挂监听,关掉即摘,不给全局留钩子。
function onEsc(e: KeyboardEvent) {
  if (e.key === 'Escape') emit('close')
}
watch(() => props.open, (on) => {
  if (on) {
    window.addEventListener('keydown', onEsc)
    // 每次打开都拉一次(仅在线模式):邮箱是服务端权威,不该拿上次的缓存当准。
    // 单机模式不联网,邮件只展示本机信 —— store 内也会早退(双保险)。
    if (!isSinglePlayer() && cloud.requireOnline) void mail.refresh()
  } else {
    window.removeEventListener('keydown', onEsc)
  }
})
onBeforeUnmount(() => window.removeEventListener('keydown', onEsc))
</script>

<template>
  <Transition name="dialog">
    <div
      v-if="open"
      class="fixed inset-0 z-40 flex items-center justify-center bg-canvas/85 p-4"
      data-mail-dialog="1"
      @click.self="emit('close')"
    >
      <div class="dialog-card card flex max-h-[82vh] w-full max-w-sm flex-col gap-2">
        <div class="flex items-center justify-between">
          <h3 class="card-title">邮件 / MAIL</h3>
          <div class="flex items-center gap-1">
            <button class="btn btn-xs" data-mail-refresh="1" @click="onRefresh">刷新</button>
            <button class="btn btn-xs" data-close-mail="1" @click="emit('close')">关闭</button>
          </div>
        </div>

        <div class="min-h-0 flex-1 space-y-2 overflow-y-auto pr-0.5">
          <p v-if="blockedReason && !list.length" class="gx-inset text-[11px] text-mute">
            {{ blockedReason }}
          </p>
          <p v-else-if="mail.loading && !list.length" class="p-3 text-center text-[11px] text-mute">正在取信…</p>
          <p v-else-if="!list.length" class="gx-empty">暂无邮件</p>

          <article
            v-for="m in list" :key="m.id"
            class="gx-item space-y-1.5"
            :class="isClaimed(m) ? 'is-empty opacity-70' : 'is-on'"
            :data-mail-id="m.id"
          >
            <div class="flex items-start justify-between gap-2">
              <span class="text-xs text-ink">{{ m.title }}</span>
              <span class="shrink-0 font-mono text-[9px] text-mute">{{ shortTime(m.createdAt) }}</span>
            </div>
            <p v-if="m.body" class="whitespace-pre-wrap text-[11px] leading-relaxed text-body">{{ m.body }}</p>

            <div v-if="m.attachments.length" class="space-y-0.5">
              <span
                v-for="(a, i) in m.attachments" :key="i"
                class="mr-1 inline-block rounded-pill border border-hairline-strong px-1.5 py-0.5 font-mono text-[10px] text-sunset-soft"
              >{{ attachmentLabel(a) }}</span>
            </div>

            <div class="flex justify-end">
              <span v-if="isClaimed(m)" class="text-[10px] text-mute">已领取</span>
              <button
                v-else class="btn btn-primary btn-xs"
                :disabled="isClaiming(m.id)"
                :data-mail-claim="m.id"
                @click="onClaim(m)"
              >{{ isClaiming(m.id) ? '领取中…' : (m.attachments.length ? '领取附件' : '知道了') }}</button>
            </div>
          </article>
        </div>

        <p class="font-mono text-[9px] text-mute">奖励需手动领取 · 关掉遮罩或按 ESC 同样可关</p>
      </div>
    </div>
  </Transition>
</template>
