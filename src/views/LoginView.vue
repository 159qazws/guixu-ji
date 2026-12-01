<script setup lang="ts">
import { onMounted, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useGame } from '@/stores/game'
import { useUi } from '@/stores/ui'
import { useCloud } from '@/stores/cloud'
import { tapMiniLoginEnvironment } from '@/core/tapLogin'
import { isSinglePlayer } from '@/core/netPolicy'

// 登录闸门页 —— 首次打开游戏的入口。
//
// 登录不是游玩前提:默认「单机游玩」,进度存本机、不联网。登录只为两条白名单动作
// 服务 —— 上传云存档、仙友聊天(见 core/netPolicy)。单机进度永远不会被云端覆盖。
//
// 两条登录通道(容器内一键 / 扫码),均绑定 TapTap 账号。
// 会话由 core/cloud/session 独立持久化,登录一次后重开免登录。
const router = useRouter()
const game = useGame()
const ui = useUi()
const cloud = useCloud()

const tapMiniEnv = tapMiniLoginEnvironment()

/** 单机游玩:不登录、不开云,直接按进度进入欢迎页或主页 */
function playOffline() {
  router.replace({ name: game.started ? 'home' : 'welcome' })
}

/** 登录成功后的唯一落点:按进度送到欢迎页(未建号)或主页(已建号) */
async function afterLogin() {
  // 单机模式:登录只为「上传云存档 / 仙友聊天」而联网 —— 不拉运营配置、
  // 不问版本闸、更不做服务端权威对齐(本机存档才是唯一权威)。
  if (!isSinglePlayer()) {
    await cloud.loadRemoteConfig()
    void cloud.checkVersion()
    await cloud.adoptAuthority()
  }
  router.replace({ name: game.started ? 'home' : 'welcome' })
}

// 登录态一变就进游戏 —— 扫码是异步轮询,不能用按钮的返回值当完成信号。
let entered = false
watch(() => cloud.loggedIn, (ok) => {
  if (ok && !entered) {
    entered = true
    void afterLogin()
  }
})

async function tapMiniLogin() {
  cloud.setEnabled(true)
  const r = await cloud.autoTapMiniLogin()
  if (!r.ok) ui.toast(r.reason, 'bad')
}

async function tapLogin() {
  cloud.setEnabled(true)
  const r = await cloud.startTapLogin()
  if (!r.ok) ui.toast(r.reason, 'bad')
}

function copyDeviceCode() {
  const code = cloud.tap?.deviceCode
  if (!code) return
  try {
    void navigator.clipboard?.writeText(code)
    ui.toast('设备码已复制', 'good')
  } catch {
    ui.toast('复制失败,请手动选择', 'bad')
  }
}

// 进页不再强制开云:单机入口随时可用;只有玩家选择 TapTap 登录时才开云。
onMounted(() => {
  if (tapMiniEnv.hasLogin && cloud.session) void cloud.autoTapMiniLogin()
})
</script>

<template>
  <div class="flex min-h-full flex-col items-center justify-center gap-8 px-6 py-10 text-center">
    <div class="space-y-2">
      <h1 class="text-4xl font-semibold tracking-brand text-ink">归墟纪</h1>
      <p class="text-[11px] uppercase tracking-eyebrow text-mute">GUIXU CHRONICLE</p>
      <p class="text-sm text-body">一念归墟 · 一念开天 —— 文字修仙放置</p>
    </div>

    <section class="card w-full max-w-sm space-y-2 text-left">
      <h3 class="card-title">初入归墟</h3>
      <p class="gx-note">
        可直接单机游玩,进度存于本机、不联网;登录 TapTap 后仅「上传云存档」与「仙友聊天」会联网。
      </p>

      <!-- 单机入口:不开云、不联网,直接进入 -->
      <button class="btn btn-primary btn-block" @click="playOffline">单机游玩</button>

      <!-- TapTap 设备码流程:展示链接与可复制的 code,轮询直到授权 -->
      <div v-if="cloud.tap" class="gx-inset space-y-1">
        <p class="text-xs text-body">TapTap 授权中({{ cloud.tap.status }})</p>
        <a class="break-all text-xs text-sunset-soft underline underline-offset-2" :href="cloud.tap.qrcodeUrl" target="_blank" rel="noreferrer">{{ cloud.tap.qrcodeUrl }}</a>
        <div class="flex items-center gap-2">
          <span class="shrink-0 text-xs text-mute">设备码</span>
          <code class="min-w-0 flex-1 truncate rounded-sm bg-canvas px-2 py-1 font-mono text-xs text-ink">{{ cloud.tap.deviceCode }}</code>
          <button class="btn btn-xs" @click="copyDeviceCode">复制</button>
        </div>
        <button class="btn btn-sm btn-block" @click="cloud.cancelTap">取消</button>
      </div>

      <div v-else-if="!cloud.loggedIn" class="space-y-2">
        <div class="gx-rule" />
        <p class="text-center text-[11px] text-mute">登录后可上传云存档 · 与仙友聊天</p>
        <!-- 容器内一键登录:只在 TapTap 容器且内核给了 tap.login 时出现 -->
        <button v-if="tapMiniEnv.hasLogin" class="btn btn-block" :disabled="cloud.busy" @click="tapMiniLogin">
          TapTap 一键登录
        </button>
        <button class="btn btn-block" :disabled="cloud.busy" @click="tapLogin">TapTap 扫码登录</button>
        <p v-if="tapMiniEnv.inTapTap && !tapMiniEnv.hasLogin" class="gx-note">
          已进入 TapTap 容器,但内核没提供 tap.login(内核版本过低),请用 TapTap 扫码登录。
        </p>
      </div>

      <p v-else class="text-center text-xs text-breeze">登录成功,正在进入……</p>
    </section>
  </div>
</template>
