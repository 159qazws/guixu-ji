<script setup lang="ts">
// 社交巡查：好友簿查看 + 频道消息查看 / 删除违规消息。
import { ref } from 'vue'
import { adminChat, adminDeleteMessage, adminFriends } from '@/api/endpoints'
import type { ChannelResponse, FriendBookResponse } from '@/api/types'
import { errText, fmtNum, fmtTime } from '@/utils/format'

// ───────────────────────── 好友簿 ─────────────────────────

const userId = ref('')
const book = ref<FriendBookResponse | null>(null)
const bookMsg = ref('')
const bookBusy = ref(false)

async function loadFriends(): Promise<void> {
  const id = userId.value.trim()
  if (!id) return
  bookBusy.value = true
  bookMsg.value = ''
  book.value = null
  try {
    book.value = await adminFriends(id)
  } catch (err) {
    bookMsg.value = errText(err)
  } finally {
    bookBusy.value = false
  }
}

// ───────────────────────── 频道消息 ─────────────────────────

const channel = ref('world')
const chat = ref<ChannelResponse | null>(null)
const chatMsg = ref('')
const chatBusy = ref(false)

async function loadChat(): Promise<void> {
  chatBusy.value = true
  chatMsg.value = ''
  try {
    chat.value = await adminChat(channel.value.trim() || 'world')
  } catch (err) {
    chatMsg.value = errText(err)
  } finally {
    chatBusy.value = false
  }
}

async function remove(messageId: string): Promise<void> {
  if (!window.confirm('确认删除这条消息？')) return
  chatMsg.value = ''
  try {
    const res = await adminDeleteMessage({ channel: channel.value.trim() || 'world', messageId })
    chatMsg.value = `已删除 ${res.removed} 条`
    await loadChat()
  } catch (err) {
    chatMsg.value = errText(err)
  }
}
</script>

<template>
  <div class="panel">
    <div class="panel-hd"><h3>好友簿巡查</h3></div>
    <form class="row" @submit.prevent="loadFriends">
      <div class="field grow">
        <label>玩家 userId</label>
        <input v-model="userId" class="input mono" placeholder="guest-xxx" />
      </div>
      <button class="btn" type="submit" :disabled="bookBusy">{{ bookBusy ? '查询中…' : '查看好友簿' }}</button>
    </form>
    <div class="msg err">{{ bookMsg }}</div>

    <template v-if="book">
      <div class="hint" style="margin-top: 10px">
        玩家 {{ book.name || book.userId }} · 今日赠礼 {{ fmtNum(book.book.giftCount) }} 次（日编号 {{ book.book.giftDay }}）
      </div>
      <div class="grid2" style="margin-top: 10px">
        <div>
          <div class="hint">好友（{{ book.book.friends.length }}）</div>
          <table class="table">
            <thead><tr><th>昵称</th><th>userId</th><th>结为好友</th></tr></thead>
            <tbody>
              <tr v-for="f in book.book.friends" :key="f.userId">
                <td>{{ f.name || '（无名）' }}</td><td class="mono">{{ f.userId }}</td><td>{{ fmtTime(f.at) }}</td>
              </tr>
              <tr v-if="!book.book.friends.length"><td colspan="3" class="empty">无好友</td></tr>
            </tbody>
          </table>
        </div>
        <div>
          <div class="hint">待处理申请（{{ book.book.incoming.length }}）</div>
          <table class="table">
            <thead><tr><th>昵称</th><th>userId</th><th>时间</th></tr></thead>
            <tbody>
              <tr v-for="f in book.book.incoming" :key="f.userId">
                <td>{{ f.name || '（无名）' }}</td><td class="mono">{{ f.userId }}</td><td>{{ fmtTime(f.at) }}</td>
              </tr>
              <tr v-if="!book.book.incoming.length"><td colspan="3" class="empty">无</td></tr>
            </tbody>
          </table>
        </div>
        <div>
          <div class="hint">已发出申请（{{ book.book.outgoing.length }}）</div>
          <table class="table">
            <thead><tr><th>昵称</th><th>userId</th><th>时间</th></tr></thead>
            <tbody>
              <tr v-for="f in book.book.outgoing" :key="f.userId">
                <td>{{ f.name || '（无名）' }}</td><td class="mono">{{ f.userId }}</td><td>{{ fmtTime(f.at) }}</td>
              </tr>
              <tr v-if="!book.book.outgoing.length"><td colspan="3" class="empty">无</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    </template>
  </div>

  <div class="panel">
    <div class="panel-hd"><h3>频道消息巡检</h3></div>
    <form class="row" @submit.prevent="loadChat">
      <div class="field grow">
        <label>频道（<code>world</code> 或 <code>dm:甲|乙</code>，按 userId 排序拼接）</label>
        <input v-model="channel" class="input mono" placeholder="world" />
      </div>
      <button class="btn" type="submit" :disabled="chatBusy">{{ chatBusy ? '加载中…' : '加载消息' }}</button>
    </form>
    <div class="msg err">{{ chatMsg }}</div>

    <div v-if="chat" class="table-wrap" style="margin-top: 10px">
      <div class="hint">频道 <code>{{ chat.channel }}</code> · 保留最近 {{ fmtNum(chat.messages.length) }} 条</div>
      <table class="table">
        <thead><tr><th>时间</th><th>昵称</th><th>userId</th><th>内容</th><th>操作</th></tr></thead>
        <tbody>
          <tr v-for="m in chat.messages" :key="m.id">
            <td>{{ fmtTime(m.at) }}</td>
            <td>{{ m.name || '（无名）' }}</td>
            <td class="mono">{{ m.from }}</td>
            <td class="wrap">{{ m.text }}</td>
            <td><button class="btn danger sm" type="button" @click="remove(m.id)">删除</button></td>
          </tr>
          <tr v-if="!chat.messages.length"><td colspan="5" class="empty">频道内暂无消息</td></tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
