<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useSocial, type SocialTab } from '@/stores/social'
import { useUi } from '@/stores/ui'
import { useCloud } from '@/stores/cloud'
import { isFriend } from '@/core/social/friends'
import { CHAT_TEXT_MAX } from '@/core/social/chat'
import { playSfx } from '@/core/sfx'

/**
 * 仙友:世界频道 / 好友 / 私聊 / 赠礼,四处收在一个弹窗里。
 *
 * 三条自由退出的路(与邮件/指引弹窗同一约定):右上「关闭」/ 点遮罩 / 按 ESC。
 * 数据是服务端权威 —— 每次打开都重拉好友簿与当前频道,不拿上次缓存当准。
 * 未开云 / 未登录时整屏只摆一句提示,不摆空列表让人误以为「世界上没人」。
 */
const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ close: [] }>()

const social = useSocial()
const ui = useUi()
const cloud = useCloud()
const router = useRouter()

/** 单机模式下聊天是白名单里仅有的两条出网通道之一:未登录时给一条直达登录页的路 */
function goLogin() {
  emit('close')
  router.push({ name: 'login' })
}

const TABS: Array<{ key: SocialTab; label: string }> = [
  { key: 'world', label: '世界' },
  { key: 'friends', label: '好友' },
  { key: 'dm', label: '私聊' }
]

const draft = ref('')
const q = ref('')
const giftTarget = ref('')
const giftAmount = ref(100)

const blockedReason = computed(() => {
  if (!cloud.session) return '尚未登录:登录后即可与仙友聊天(需联网)'
  return ''
})

/** 展示用:store 里新在前,界面要新在下,故反转 */
const worldList = computed(() => [...social.world].reverse())
const dmList = computed(() => [...social.activeMessages].reverse())
const inDm = computed(() => social.activeChannel !== 'world')
const myId = computed(() => social.myId)

function shortTime(ts: number): string {
  const d = new Date(ts)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getHours())}:${p(d.getMinutes())}`
}

function isMine(from: string): boolean {
  return from === myId.value
}

function pickTab(t: SocialTab) {
  playSfx('click')
  social.tab = t
  if (t === 'world') void social.loadChannel('world')
}

async function onSend() {
  const text = draft.value
  if (!text.trim() || social.sending) return
  const r = await social.send(text)
  if (!r.ok) {
    ui.toast(r.reason, 'bad')
    return
  }
  draft.value = ''
}

async function onSearch() {
  const r = await social.search(q.value)
  if (!r.ok) ui.toast(r.reason, 'bad')
}

async function onAdd(userId: string, name: string) {
  const r = await social.requestFriend(userId)
  if (!r.ok) {
    ui.toast(r.reason, 'bad')
    return
  }
  social.dropSearchResult(userId)
  ui.toast(`已向「${name}」发出好友请求`, 'good')
}

async function onAccept(userId: string, name: string) {
  const r = await social.acceptFriend(userId)
  ui.toast(r.ok ? `已与「${name}」结为仙友` : r.reason, r.ok ? 'good' : 'bad')
}

async function onReject(userId: string) {
  const r = await social.rejectFriend(userId)
  if (!r.ok) ui.toast(r.reason, 'bad')
}

async function onRemove(userId: string, name: string) {
  const r = await social.removeFriend(userId)
  ui.toast(r.ok ? `已解除与「${name}」的好友关系` : r.reason, r.ok ? 'good' : 'bad')
}

async function onDm(userId: string, name: string) {
  playSfx('click')
  const r = await social.openDm(userId, name)
  if (!r.ok) ui.toast(r.reason, 'bad')
}

function openGift(userId: string) {
  playSfx('click')
  giftTarget.value = userId
  giftAmount.value = 100
}

async function confirmGift(userId: string, name: string) {
  const n = Math.floor(Number(giftAmount.value))
  const r = await social.gift(userId, n)
  if (!r.ok) {
    ui.toast(r.reason, 'bad')
    return
  }
  giftTarget.value = ''
  ui.toast(`已赠「${name}」灵石 ×${n}`, 'good')
}

/** 检索命中项的状态:已是好友 / 已发请求 / 可加 */
function hitState(userId: string): 'friend' | 'outgoing' | 'none' {
  if (isFriend(social.book, userId)) return 'friend'
  if (social.outgoing.some((r) => r.userId === userId)) return 'outgoing'
  return 'none'
}

function onEsc(e: KeyboardEvent) {
  if (e.key === 'Escape') emit('close')
}

watch(() => props.open, (on) => {
  if (on) {
    window.addEventListener('keydown', onEsc)
    q.value = ''
    giftTarget.value = ''
    // 每次打开都拉一次:好友簿与频道都是服务端权威,不拿上次缓存当准
    if (social.usable) {
      void social.refreshFriends()
      void social.loadChannel(social.activeChannel)
      if (social.incoming.length > 0) social.tab = 'friends'
    }
  } else {
    window.removeEventListener('keydown', onEsc)
    draft.value = ''
    giftTarget.value = ''
  }
})
onBeforeUnmount(() => window.removeEventListener('keydown', onEsc))
</script>

<template>
  <Transition name="dialog">
    <div
      v-if="open"
      class="fixed inset-0 z-40 flex items-center justify-center bg-black/80 p-4"
      data-social-dialog="1"
      @click.self="emit('close')"
    >
      <div class="dialog-card card flex max-h-[82vh] w-full max-w-sm flex-col gap-2">
        <div class="flex items-center justify-between">
          <h3 class="card-title">仙友</h3>
          <button class="btn btn-xs" data-close-social="1" @click="emit('close')">关闭</button>
        </div>

        <p v-if="blockedReason" class="rounded border border-hairline bg-canvas-card/40 p-3 text-[11px] text-ink/60">
          {{ blockedReason }}
        </p>
        <button v-if="blockedReason" class="btn btn-primary btn-block btn-sm" @click="goLogin">去登录</button>

        <template v-else>
          <div class="hub-tabs" role="tablist">
            <button
              v-for="t in TABS" :key="t.key"
              class="hub-tab" role="tab" :aria-current="social.tab === t.key"
              :data-social-tab="t.key"
              @click="pickTab(t.key)"
            >
              {{ t.label }}<i v-if="t.key === 'friends' && social.badge > 0" class="ink-count ml-1">{{ social.badge }}</i>
            </button>
          </div>

          <div class="min-h-0 flex-1 space-y-2 overflow-y-auto pr-0.5">
            <!-- ═══ 世界频道 ═══ -->
            <template v-if="social.tab === 'world'">
              <p v-if="!worldList.length" class="p-3 text-center text-[11px] text-ink/45">世界频道暂无消息,说句什么吧</p>
              <article
                v-for="m in worldList" :key="m.id"
                class="space-y-0.5 rounded border px-2 py-1.5"
                :class="isMine(m.from) ? 'border-sunset/40 bg-canvas-card/50' : 'border-hairline bg-canvas-card/25'"
                :data-chat-id="m.id"
              >
                <div class="flex items-center justify-between gap-2">
                  <span class="text-[10px]" :class="isMine(m.from) ? 'text-sunset-soft' : 'text-ink/60'">
                    {{ isMine(m.from) ? '我' : (m.name || '无名散修') }}
                  </span>
                  <span class="shrink-0 text-[9px] text-ink/35">{{ shortTime(m.at) }}</span>
                </div>
                <p class="whitespace-pre-wrap break-words text-[12px] leading-relaxed text-ink/85">{{ m.text }}</p>
              </article>
            </template>

            <!-- ═══ 好友 ═══ -->
            <template v-else-if="social.tab === 'friends'">
              <div class="flex items-center gap-1">
                <input
                  v-model="q" class="min-w-0 grow rounded border border-hairline-strong bg-canvas/60 px-2 py-1 text-xs text-ink outline-none focus:border-sunset/60" type="text" placeholder="按昵称或账号找人"
                  data-social-search @keyup.enter="onSearch"
                >
                <button class="btn btn-xs" :disabled="social.searching" data-social-search-btn @click="onSearch">
                  {{ social.searching ? '找…' : '查找' }}
                </button>
              </div>

              <section v-if="social.searchResults.length" class="space-y-1">
                <p class="card-title">搜到的道友</p>
                <div
                  v-for="p in social.searchResults" :key="p.userId"
                  class="flex items-center justify-between gap-2 rounded border border-hairline bg-canvas-card/30 px-2 py-1"
                >
                  <span class="truncate text-[11px] text-ink/85">{{ p.name || p.userId }}</span>
                  <span v-if="hitState(p.userId) === 'friend'" class="text-[10px] text-ink/40">已是好友</span>
                  <span v-else-if="hitState(p.userId) === 'outgoing'" class="text-[10px] text-ink/40">已发请求</span>
                  <button v-else class="btn btn-primary btn-xs" :data-social-add="p.userId" @click="onAdd(p.userId, p.name)">
                    加好友
                  </button>
                </div>
              </section>

              <section v-if="social.incoming.length" class="space-y-1">
                <p class="card-title">待处理请求</p>
                <div
                  v-for="r in social.incoming" :key="r.userId"
                  class="flex items-center justify-between gap-2 rounded border border-sunset/40 bg-canvas-card/30 px-2 py-1"
                >
                  <span class="truncate text-[11px] text-ink/85">{{ r.name || r.userId }}</span>
                  <div class="flex shrink-0 gap-1">
                    <button class="btn btn-primary btn-xs" :data-social-accept="r.userId" @click="onAccept(r.userId, r.name)">接受</button>
                    <button class="btn btn-xs" :data-social-reject="r.userId" @click="onReject(r.userId)">拒绝</button>
                  </div>
                </div>
              </section>

              <section class="space-y-1">
                <p class="card-title">我的仙友({{ social.friends.length }})</p>
                <p v-if="!social.friends.length" class="rounded border border-hairline bg-canvas-card/30 p-2 text-center text-[11px] text-ink/45">
                  还没有好友,上面搜一位道友吧
                </p>
                <div
                  v-for="f in social.friends" :key="f.userId"
                  class="space-y-1 rounded border border-hairline bg-canvas-card/30 px-2 py-1.5"
                >
                  <div class="flex items-center justify-between gap-2">
                    <span class="truncate text-[11px] text-ink/85">{{ f.name || f.userId }}</span>
                    <div class="flex shrink-0 gap-1">
                      <button class="btn btn-xs" :data-social-dm="f.userId" @click="onDm(f.userId, f.name)">私聊</button>
                      <button class="btn btn-xs" data-social-gift @click="openGift(f.userId)">赠礼</button>
                      <button class="btn btn-xs" :data-social-remove="f.userId" @click="onRemove(f.userId, f.name)">解除</button>
                    </div>
                  </div>
                  <div v-if="giftTarget === f.userId" class="flex items-center gap-1">
                    <input v-model.number="giftAmount" class="w-20 rounded border border-hairline-strong bg-canvas/60 px-2 py-1 text-xs text-ink outline-none focus:border-sunset/60" type="number" min="1" step="1" data-social-gift-amount>
                    <span class="text-[10px] text-ink/50">灵石</span>
                    <button class="btn btn-primary btn-xs" data-social-gift-ok @click="confirmGift(f.userId, f.name)">送出</button>
                    <button class="btn btn-xs" @click="giftTarget = ''">取消</button>
                  </div>
                </div>
              </section>

              <section v-if="social.outgoing.length" class="space-y-1">
                <p class="card-title">已发出的请求</p>
                <div
                  v-for="r in social.outgoing" :key="r.userId"
                  class="flex items-center justify-between gap-2 rounded border border-hairline bg-canvas-card/25 px-2 py-1 opacity-70"
                >
                  <span class="truncate text-[11px] text-ink/70">{{ r.name || r.userId }}</span>
                  <span class="shrink-0 text-[10px] text-ink/40">等待回应</span>
                </div>
              </section>
            </template>

            <!-- ═══ 私聊 ═══ -->
            <template v-else>
              <p v-if="!inDm" class="p-3 text-center text-[11px] text-ink/45">选一位好友,点「私聊」开始</p>
              <template v-else>
                <p class="card-title">与「{{ social.dmPeerName || '道友' }}」的私聊</p>
                <p v-if="!dmList.length" class="p-3 text-center text-[11px] text-ink/45">还没有聊过,打个招呼吧</p>
                <article
                  v-for="m in dmList" :key="m.id"
                  class="space-y-0.5 rounded border px-2 py-1.5"
                  :class="isMine(m.from) ? 'border-sunset/40 bg-canvas-card/50' : 'border-hairline bg-canvas-card/25'"
                  :data-chat-id="m.id"
                >
                  <div class="flex items-center justify-between gap-2">
                    <span class="text-[10px]" :class="isMine(m.from) ? 'text-sunset-soft' : 'text-ink/60'">
                      {{ isMine(m.from) ? '我' : (m.name || '道友') }}
                    </span>
                    <span class="shrink-0 text-[9px] text-ink/35">{{ shortTime(m.at) }}</span>
                  </div>
                  <p class="whitespace-pre-wrap break-words text-[12px] leading-relaxed text-ink/85">{{ m.text }}</p>
                </article>
              </template>
            </template>
          </div>

          <!-- 输入行:世界频道与私聊共用;私聊未选人时不显示 -->
          <div v-if="social.tab === 'world' || inDm" class="flex items-end gap-1">
            <textarea
              v-model="draft" class="input-ink min-h-[38px] flex-1 resize-none" rows="2"
              :maxlength="CHAT_TEXT_MAX" :placeholder="social.tab === 'world' ? '对全服道友说…' : '对好友说…'"
              data-social-input @keydown.enter.exact.prevent="onSend"
            />
            <button
              class="btn btn-primary btn-xs shrink-0" :disabled="social.sending || !draft.trim()"
              data-social-send @click="onSend"
            >{{ social.sending ? '…' : '发送' }}</button>
          </div>
        </template>

        <p class="text-[9px] text-ink/35">世界频道 3 秒一条 · 私聊仅好友可见 · 关掉遮罩或按 ESC 同样可关</p>
      </div>
    </div>
  </Transition>
</template>
