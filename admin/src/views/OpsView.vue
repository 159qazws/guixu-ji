<script setup lang="ts">
// 运营投放：新玩家补偿模版 / 发邮件（全服/单人）/ 全服发奖 / 邮箱巡查与撤回。
import { computed, onMounted, ref } from 'vue'
import {
  adminGetMailTemplate, adminGrantAll, adminPlayerMailbox, adminRevokeMail, adminSaveMailTemplate,
  adminSendMail,
} from '@/api/endpoints'
import type { MailAttachment, MailboxResponse, MailRow, PlayerOps } from '@/api/types'
import { ATTACH_TYPES, CURRENCIES } from '@/api/catalog'
import GrantEditor from '@/components/GrantEditor.vue'
import { errText, fmtNum, fmtTime, parseLocalDateTime } from '@/utils/format'

interface AttachRow { type: string; id: string; n: string }

/** 把附件行里「空 id / 数量非法」的先挡掉（服务端也会严格校验）。 */
function buildAttachments(rows: AttachRow[]): MailAttachment[] {
  return rows
    .filter((a) => a.id.trim() && Number(a.n) > 0)
    .map((a) => ({ type: a.type as MailAttachment['type'], id: a.id.trim(), n: Number(a.n) }))
}

// ───────────────────────── 新玩家补偿模版 ─────────────────────────
// 每位**新注册**玩家注册时由服务端按此模版自动投递一封（各自独立一封）；此处编辑保存后即刻生效。

const tplTitle = ref('')
const tplBody = ref('')
const tplAttach = ref<AttachRow[]>([])
const tplMsg = ref('')
const tplOk = ref(false)
const tplBusy = ref(false)
const tplIsDefault = ref(true)

const builtTplAttachments = computed(() => buildAttachments(tplAttach.value))

async function loadTemplate(): Promise<void> {
  tplMsg.value = ''
  try {
    const res = await adminGetMailTemplate()
    tplTitle.value = res.template.title
    tplBody.value = res.template.body
    tplAttach.value = res.template.attachments.map((a) => ({ type: a.type, id: a.id, n: String(a.n) }))
    tplIsDefault.value = res.isDefault === true
  } catch (err) {
    tplMsg.value = errText(err)
  }
}

function tplAddAttach(): void {
  tplAttach.value.push({ type: 'currency', id: '', n: '' })
}

async function saveTemplate(): Promise<void> {
  tplMsg.value = ''
  tplOk.value = false
  if (!tplTitle.value.trim()) {
    tplMsg.value = '标题不能为空'
    return
  }
  tplBusy.value = true
  try {
    const res = await adminSaveMailTemplate({
      title: tplTitle.value.trim(),
      body: tplBody.value,
      attachments: builtTplAttachments.value,
    })
    tplOk.value = true
    tplMsg.value = '已保存，此后新注册玩家按此模版收信'
    tplIsDefault.value = res.isDefault === true
  } catch (err) {
    tplMsg.value = errText(err)
  } finally {
    tplBusy.value = false
  }
}

onMounted(loadTemplate)

// ───────────────────────── 发邮件 ─────────────────────────

type MailMode = 'all' | 'one'
const mode = ref<MailMode>('all')
const targetUserId = ref('')
const title = ref('')
const body = ref('')
const expiresAt = ref('')

const attachments = ref<AttachRow[]>([])

const mailMsg = ref('')
const mailOk = ref(false)
const mailBusy = ref(false)

function addAttach(): void {
  attachments.value.push({ type: 'currency', id: '', n: '' })
}

/** 附件：空 id / 数量非法的一律不发（服务端也会校验，这里先挡一道，提示更直白）。 */
const builtAttachments = computed(() => buildAttachments(attachments.value))

async function sendMail(): Promise<void> {
  mailMsg.value = ''
  mailOk.value = false
  if (!title.value.trim()) {
    mailMsg.value = '标题不能为空'
    return
  }
  if (mode.value === 'one' && !targetUserId.value.trim()) {
    mailMsg.value = '请填写目标玩家 userId'
    return
  }
  mailBusy.value = true
  try {
    const res = await adminSendMail({
      all: mode.value === 'all' ? true : undefined,
      userId: mode.value === 'one' ? targetUserId.value.trim() : undefined,
      title: title.value.trim(),
      body: body.value,
      attachments: builtAttachments.value.length ? builtAttachments.value : undefined,
      expiresAt: parseLocalDateTime(expiresAt.value) ?? undefined,
    })
    mailOk.value = true
    mailMsg.value = `已投递 ${res.sent} 封`
    title.value = ''
    body.value = ''
    attachments.value = []
  } catch (err) {
    mailMsg.value = errText(err)
  } finally {
    mailBusy.value = false
  }
}

// ───────────────────────── 全服发奖 ─────────────────────────

const grantOps = ref<PlayerOps>({})
const grantKey = ref(0)
const grantMsg = ref('')
const grantOk = ref(false)
const grantBusy = ref(false)

async function submitGrant(): Promise<void> {
  grantMsg.value = ''
  grantOk.value = false
  if (!Object.keys(grantOps.value).length) {
    grantMsg.value = '没有要发放的内容'
    return
  }
  grantBusy.value = true
  try {
    const res = await adminGrantAll(grantOps.value)
    grantOk.value = true
    grantMsg.value = `已发放 ${res.granted} 人，跳过 ${res.skipped} 人（无云存档的会被跳过）`
    grantKey.value += 1
  } catch (err) {
    grantMsg.value = errText(err)
  } finally {
    grantBusy.value = false
  }
}

// ───────────────────────── 邮箱巡查 ─────────────────────────

const inspectId = ref('')
const mailbox = ref<MailboxResponse | null>(null)
const mailListMsg = ref('')
const mailListBusy = ref(false)

async function inspect(): Promise<void> {
  const id = inspectId.value.trim()
  if (!id) return
  mailListBusy.value = true
  mailListMsg.value = ''
  mailbox.value = null
  try {
    mailbox.value = await adminPlayerMailbox(id)
  } catch (err) {
    mailListMsg.value = errText(err)
  } finally {
    mailListBusy.value = false
  }
}

async function revoke(mailId: string): Promise<void> {
  const id = inspectId.value.trim()
  if (!id) return
  mailListMsg.value = ''
  try {
    const res = await adminRevokeMail({ userId: id, mailId })
    mailListMsg.value = `已撤回 ${res.removed} 封`
    await inspect()
  } catch (err) {
    mailListMsg.value = errText(err)
  }
}

function attachText(m: MailRow): string {
  if (!m.attachments.length) return '无'
  return m.attachments.map((a) => `${a.type}:${a.id}×${a.n}`).join('，')
}
</script>

<template>
  <div class="panel">
    <div class="panel-hd">
      <h3>新玩家补偿模版</h3>
      <span class="spacer" />
      <span class="hint">{{ tplIsDefault ? '当前为默认模版（尚未自定义）' : '已自定义' }}</span>
    </div>
    <p class="hint">
      每位**新注册**玩家注册时，服务端按此模版自动投递一封补偿邮件到其邮箱（各自独立一封）。
      保存后即刻对后续新注册生效，已注册玩家不受影响。
    </p>
    <div class="row">
      <div class="field grow">
        <label>标题（最多 40 字）</label>
        <input v-model="tplTitle" class="input" maxlength="40" />
      </div>
    </div>
    <div class="row">
      <div class="field grow">
        <label>正文（最多 600 字）</label>
        <textarea v-model="tplBody" class="textarea" maxlength="600" />
      </div>
    </div>

    <div class="divline" />
    <div class="hint">附件（最多 12 种；同类型同 id 只留一条）</div>
    <div v-for="(a, i) in tplAttach" :key="`ta${i}`" class="row">
      <select v-model="a.type" class="select">
        <option v-for="t in ATTACH_TYPES" :key="t.value" :value="t.value">{{ t.label }}</option>
      </select>
      <select v-if="a.type === 'currency'" v-model="a.id" class="select">
        <option value="">选择货币</option>
        <option v-for="c in CURRENCIES" :key="c.id" :value="c.id">{{ c.name }}</option>
      </select>
      <input v-else v-model="a.id" class="input sm mono" placeholder="物品 id" />
      <input v-model="a.n" class="input sm" placeholder="数量" />
      <button class="btn danger sm" type="button" @click="tplAttach.splice(i, 1)">删</button>
    </div>
    <button class="btn ghost sm" type="button" @click="tplAddAttach">+ 附件</button>

    <div class="row" style="margin-top: 12px">
      <button class="btn jade" type="button" :disabled="tplBusy" @click="saveTemplate">
        {{ tplBusy ? '保存中…' : '保存模版' }}
      </button>
    </div>
    <div class="msg" :class="tplOk ? 'ok' : 'err'">{{ tplMsg }}</div>
  </div>

  <div class="panel">
    <div class="panel-hd"><h3>发邮件</h3></div>
    <p class="hint">
      邮件走**独立邮箱**：不碰玩家存档，因此不会引起存档冲突弹窗；奖励由玩家手动领取。
      发放补偿 / 奖励优先用邮件，「全服发奖」留给必须直接改档的场景。
    </p>

    <div class="tabs">
      <button class="tab" :class="{ active: mode === 'all' }" type="button" @click="mode = 'all'">全服</button>
      <button class="tab" :class="{ active: mode === 'one' }" type="button" @click="mode = 'one'">单人</button>
    </div>

    <div v-if="mode === 'one'" class="row">
      <div class="field grow">
        <label>目标玩家 userId</label>
        <input v-model="targetUserId" class="input mono" placeholder="guest-xxx" />
      </div>
    </div>
    <div class="row">
      <div class="field grow">
        <label>标题（最多 40 字）</label>
        <input v-model="title" class="input" maxlength="40" />
      </div>
      <div class="field">
        <label>过期时间（留空=永不过期）</label>
        <input v-model="expiresAt" class="input" type="datetime-local" />
      </div>
    </div>
    <div class="row">
      <div class="field grow">
        <label>正文（最多 600 字）</label>
        <textarea v-model="body" class="textarea" maxlength="600" />
      </div>
    </div>

    <div class="divline" />
    <div class="hint">附件（最多 12 种；同类型同 id 只留一条）</div>
    <div v-for="(a, i) in attachments" :key="`a${i}`" class="row">
      <select v-model="a.type" class="select">
        <option v-for="t in ATTACH_TYPES" :key="t.value" :value="t.value">{{ t.label }}</option>
      </select>
      <select v-if="a.type === 'currency'" v-model="a.id" class="select">
        <option value="">选择货币</option>
        <option v-for="c in CURRENCIES" :key="c.id" :value="c.id">{{ c.name }}</option>
      </select>
      <input v-else v-model="a.id" class="input sm mono" placeholder="物品 id" />
      <input v-model="a.n" class="input sm" placeholder="数量" />
      <button class="btn danger sm" type="button" @click="attachments.splice(i, 1)">删</button>
    </div>
    <button class="btn ghost sm" type="button" @click="addAttach">+ 附件</button>

    <div class="row" style="margin-top: 12px">
      <button class="btn" type="button" :disabled="mailBusy" @click="sendMail">
        {{ mailBusy ? '发送中…' : (mode === 'all' ? '全服发送' : '发送给该玩家') }}
      </button>
    </div>
    <div class="msg" :class="mailOk ? 'ok' : 'err'">{{ mailMsg }}</div>
    <details class="shard">
      <summary>预览将提交的邮件（JSON）</summary>
      <pre class="pre">{{ JSON.stringify({ mode, userId: targetUserId, title, body, expiresAt, attachments: builtAttachments }, null, 2) }}</pre>
    </details>
  </div>

  <div class="panel">
    <div class="panel-hd">
      <h3>全服发奖（直接改云存档）</h3>
      <span class="spacer" />
      <span class="hint">⚠️ 遍历全表，云库上开销随玩家规模线性增长</span>
    </div>
    <p class="hint">
      与发邮件的区别：发奖**直接改每个玩家的云存档**，玩家下次同步会看到「云端更新，是否载入」；
      无云存档的玩家会被跳过。
    </p>
    <GrantEditor :key="grantKey" v-model:ops="grantOps" show-add-stone />
    <div class="row" style="margin-top: 12px">
      <button class="btn jade" type="button" :disabled="grantBusy" @click="submitGrant">
        {{ grantBusy ? '发放中…' : '全服发放' }}
      </button>
    </div>
    <div class="msg" :class="grantOk ? 'ok' : 'err'">{{ grantMsg }}</div>
  </div>

  <div class="panel">
    <div class="panel-hd"><h3>邮箱巡查 / 撤回</h3></div>
    <form class="row" @submit.prevent="inspect">
      <div class="field grow">
        <label>玩家 userId</label>
        <input v-model="inspectId" class="input mono" placeholder="guest-xxx" />
      </div>
      <button class="btn" type="submit" :disabled="mailListBusy">{{ mailListBusy ? '查询中…' : '查看邮箱' }}</button>
    </form>
    <div class="msg err">{{ mailListMsg }}</div>

    <div v-if="mailbox" class="table-wrap" style="margin-top: 10px">
      <div class="hint">玩家 {{ mailbox.name || mailbox.userId }} 的邮箱，共 {{ fmtNum(mailbox.entries.length) }} 封</div>
      <table class="table">
        <thead>
          <tr><th>标题</th><th>时间</th><th>附件</th><th>领取</th><th>过期</th><th>操作</th></tr>
        </thead>
        <tbody>
          <tr v-for="m in mailbox.entries" :key="m.id">
            <td class="wrap">{{ m.title }}</td>
            <td>{{ fmtTime(m.createdAt) }}</td>
            <td class="wrap mono">{{ attachText(m) }}</td>
            <td><span class="tag" :class="m.claimed ? 'ok' : ''">{{ m.claimed ? '已领' : '未领' }}</span></td>
            <td>{{ m.expiresAt ? fmtTime(m.expiresAt) : '永久' }}</td>
            <td><button class="btn danger sm" type="button" @click="revoke(m.id)">撤回</button></td>
          </tr>
          <tr v-if="!mailbox.entries.length"><td colspan="6" class="empty">邮箱为空</td></tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
