<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useUi } from '@/stores/ui'
import { useSettings } from '@/stores/settings'
import { buildExportPayload, validateImportPayload, applyImportPayload, wipeAll } from '@/utils/save'
import { resyncStoresFromStorage, resetStoresToDefaults } from '@/utils/persistPlugin'
import { engine } from '@/core/engine'
import { saveStatus } from '@/utils/storage'
import { adEnvironment } from '@/core/ads'
import { tapMiniLoginEnvironment } from '@/core/tapLogin'
import { SFX_VOL_LABELS, playSfx } from '@/core/sfx'
import { BGM_VOL_LABELS, sceneForRoute, setBgm, stopBgm } from '@/core/bgm'
import { FOG_OPACITY_TIERS, FOG_REFRESH_OPTIONS } from '@/data/fog'
import { PIXEL_QUEST_ENABLED } from '@/data/pixelQuest'
import { APP_VERSION, AI_ART_DISCLOSURE, ART_PIPELINE_NOTE } from '@/data/about'
import { useCloud } from '@/stores/cloud'
import { useGame } from '@/stores/game'
import { usePlayer } from '@/stores/player'
import CombatPolicyPanel from '@/components/CombatPolicyPanel.vue'
import { checkupSaveBundle, type SaveCheckupReport } from '@/core/saveCheckup'
import {
  listSnapshots, readSnapshot, writeSnapshot, snapshotReasonText, type SaveSnapshot
} from '@/utils/saveSnapshots'

const ui = useUi()
const settings = useSettings()
const cloud = useCloud()
const player = usePlayer()
const router = useRouter()
const route = useRoute()
const fileRef = ref<HTMLInputElement | null>(null)

const lastSavedText = computed(() =>
  saveStatus.value.lastSavedAt ? new Date(saveStatus.value.lastSavedAt).toLocaleTimeString('zh-CN') : '尚未保存'
)

/**
 * 在线模式(强制在线:开云 + 已登录)时,存档的唯一真源在服务端 ——
 * 本地导入会让手改的档在服务端下一次对齐时被覆盖掉,本地毁档则更糟(服务端那份还在,
 * 原地打回默认值只会让两份档分家),所以这两项直接停用。
 * 单机模式下 requireOnline 恒 false:本机才是唯一权威,导入 / 毁档照常可用。
 * 导出是只读的,两种模式都留着(出问题时要能给客服一份档)。
 */
const localSaveLocked = computed(() => cloud.requireOnline)

// ---------- 账号与云存档 ----------
// 单机模式:进度存本机,登录只为「上传云存档 / 仙友聊天」;按钮内会按需联网(cloud.ensureNetwork)。
// 在线模式:登录是游玩前提,云功能由登录页打开,手动关掉后下列按钮不触发网络(store 内早退)。
const lastSyncText = computed(() =>
  cloud.lastSyncAt ? new Date(cloud.lastSyncAt).toLocaleTimeString('zh-CN') : '尚未同步'
)
const kindLabel = computed(() => (cloud.session?.kind === 'tap' ? 'TapTap' : '游客'))

function cloudToggle() {
  cloud.setEnabled(!cloud.enabled)
}
async function cloudTapLogin() {
  const r = await cloud.startTapLogin()
  ui.toast(r.ok ? '请扫码或复制设备码完成授权' : r.reason, r.ok ? 'good' : 'bad')
}
/** 容器内一键登录:进 TapTap 容器才有的快捷通道,失败也只是一条 toast,不影响其他登录方式 */
async function cloudTapMiniLogin() {
  const r = await cloud.autoTapMiniLogin()
  ui.toast(r.ok ? '已用 TapTap 账号登录' : r.reason, r.ok ? 'good' : 'bad')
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
async function cloudUpload() {
  engine.saveNow() // 先落盘,免得 5s 节流窗口内最新进度漏掉
  writeSnapshot(buildExportPayload(), 'pre-upload') // 上传前留一份本机快照,失败不影响上传
  const r = await cloud.uploadNow()
  if (r.ok) useGame().track('backups') // 「备份文件」日常:云端备份同样算一次
  ui.toast(r.ok ? '已上传云端' : r.reason, r.ok ? 'good' : 'bad')
}
async function cloudDownload() {
  const r = await cloud.downloadNow()
  ui.toast(r.ok ? '已取回云端存档,请确认载入' : r.reason, r.ok ? 'good' : 'bad')
}
async function cloudSync() {
  const r = await cloud.syncNow()
  ui.toast(r.action === 'pull' ? '云端更新,是否载入?' : r.reason || '已同步', r.action === 'pull' ? 'info' : 'good')
}
/** 退出登录:账号是游玩前提,退掉就得回登录闸门,不能留在局内 */
function cloudLogout() {
  cloud.logout()
  router.replace({ name: 'login' })
}
/** 玩家确认载入云端档:软重载各 store(与导入存档同一手法),不整页刷新 */
function cloudApply() {
  const r = cloud.confirmLoadCloud()
  if (!r.ok) { ui.toast(r.reason, 'bad'); return }
  engine.stop()
  resyncStoresFromStorage()
  engine.start()
  ui.toast('云端存档已载入', 'good')
  router.replace({ name: 'home' })
}

function manualSave() {
  const ok = engine.saveNow()
  ui.toast(ok ? '已立即存档' : '存档失败:存储空间不足或处于隐私模式', ok ? 'good' : 'bad')
}

function exportSave() {
  engine.saveNow() // 先落盘,免得 5s 节流窗口内的最新进度被导出漏掉
  const blob = new Blob([JSON.stringify(buildExportPayload(), null, 1)], { type: 'application/json' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `guixu-${new Date().toISOString().slice(0, 10)}.json`
  a.click()
  URL.revokeObjectURL(a.href)
  useGame().track('backups') // 「备份文件」日常:导出存档即一次备份
}

// ---------- F-31 存档体检 ----------
// 先落盘再打包,体检的必须是「此刻真正的档」,不是 5 秒前的队列。
// 报告只读展示;修复入口仍然是导入(走 migrateSaveToV1),不在这里原地改档。
const checkup = ref<SaveCheckupReport | null>(null)
const checkupText = computed(() =>
  checkup.value
    ? `体检于 ${new Date(checkup.value.checkedAt).toLocaleTimeString('zh-CN')}`
    : ''
)

function runCheckup() {
  engine.saveNow()
  const report = checkupSaveBundle(buildExportPayload())
  checkup.value = report
  if (report.ok) {
    ui.toast(report.issues.length ? `体检通过,${report.issues.length} 条提示` : '体检通过,未发现问题', 'good')
  } else {
    ui.toast(`发现 ${report.issues.filter((i) => i.level === 'error').length} 个问题`, 'bad')
  }
}

function issueClass(level: string): string {
  if (level === 'error') return 'text-sunset-soft'
  if (level === 'warn') return 'text-amber-300'
  return 'text-mute'
}

function copyChecksum() {
  const code = checkup.value?.checksum
  if (!code) return
  try {
    void navigator.clipboard?.writeText(code)
    ui.toast('校验码已复制', 'good')
  } catch {
    ui.toast('复制失败,请手动选择', 'bad')
  }
}

// ---------- F-31 本地三重快照 ----------
// 列表只读自 localStorage;写入/轮换规则全在 utils/saveSnapshots。
const snapshots = ref<SaveSnapshot[]>([])

function refreshSnapshots() {
  snapshots.value = listSnapshots()
}
onMounted(refreshSnapshots)

function snapshotTime(s: SaveSnapshot): string {
  return new Date(s.at).toLocaleString('zh-CN', {
    month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
  })
}
function snapshotSize(s: SaveSnapshot): string {
  return `${Math.max(1, Math.round(s.bytes / 1024))} KB`
}

function manualSnapshot() {
  engine.saveNow()
  const snap = writeSnapshot(buildExportPayload(), 'manual')
  refreshSnapshots()
  if (snap) ui.toast('已留一份本地快照', 'good')
  else ui.toast('快照失败:当前无进度、或存储空间不足', 'bad')
}

function restoreSnapshot(slot: number) {
  if (localSaveLocked.value) {
    ui.toast('在线模式下进度由服务端保管,不能回滚本地快照', 'bad')
    return
  }
  const snap = readSnapshot(slot)
  if (!snap) {
    refreshSnapshots()
    ui.toast('这份快照已不可读', 'bad')
    return
  }
  if (!confirm(`回滚到 ${snapshotTime(snap)} 的「${snapshotReasonText(snap.reason)}」快照?\n当前进度会先自动留一份「回滚前」快照,仍可再换回来。`)) return

  const validated = validateImportPayload(snap.bundle)
  if (typeof validated === 'string') {
    ui.toast(`快照不可用:${validated}`, 'bad')
    return
  }
  const r = applyImportPayload(validated) // 内部会先写 pre-import 快照
  if (!r.ok) {
    ui.toast(r.reason, 'bad')
    return
  }
  engine.stop()
  resyncStoresFromStorage()
  engine.start()
  refreshSnapshots()
  ui.toast('已回滚到本地快照', 'good')
  router.replace({ name: 'home' })
}

function pickFile() {
  if (localSaveLocked.value) {
    ui.toast('在线模式下存档由服务端保管,不能导入本地存档', 'bad')
    return
  }
  // 先把 value 清空:否则「选同一个文件第二次」不会触发 change 事件,
  // 玩家会以为导入按钮坏了(这是最容易被当成 bug 的一处)。
  const el = fileRef.value
  if (el) el.value = ''
  el?.click()
}

function importSave(e: Event) {
  if (localSaveLocked.value) return
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  if (file.size === 0) {
    ui.toast('这个文件是空的', 'bad')
    input.value = ''
    return
  }
  file.text().then((raw) => {
    // JSON.parse 单独包一层:解析失败要说清是「文件不是 JSON」而不是含糊的读档失败
    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch {
      ui.toast('读档失败:文件不是合法 JSON', 'bad')
      input.value = ''
      return
    }
    const result = validateImportPayload(parsed)
    if (typeof result === 'string') {
      ui.toast(result, 'bad')
      input.value = ''
      return
    }
    const r = applyImportPayload(result)
    if (r.ok) {
      // 软重载:停引擎 → 按新分片重灌各 store → 重启引擎 → 软跳回主页。
      // 不再 location.reload() 整页刷新(丢会话又慢),状态就地换成导入的档。
      engine.stop()
      resyncStoresFromStorage()
      engine.start()
      ui.toast('存档已载入', 'good')
      router.replace({ name: 'home' })
    } else {
      ui.toast(r.reason, 'bad')
      input.value = ''
    }
  }).catch(() => {
    ui.toast('读档失败:文件读不出来', 'bad')
    input.value = ''
  })
}

function wipe() {
  if (localSaveLocked.value) {
    ui.toast('在线模式下存档由服务端保管,不能本地毁档', 'bad')
    return
  }
  if (!confirm('确定毁去此档?此步不可回天。')) return
  engine.stop()
  wipeAll()
  // 软重置:把各 store 就地打回建店默认值(game.started 归 false),再软跳回门面。
  // 不再 location.href/ reload() 整页刷新 —— 引擎停表后内存与盘一并清空。
  resetStoresToDefaults()
  router.replace({ name: 'welcome' })
  ui.toast('此档已毁,灵根重铸', 'info')
}

// 音效开关:打开的那一刻本身就是手势,顺手响一记木鱼当作试音
function toggleSfx() {
  settings.sfxOn = !settings.sfxOn
  if (settings.sfxOn) playSfx('click')
}

/**
 * BGM 开关:打开那一下是手势,顺手起播当前场景的曲子当试听(不必再等切页)。
 * 关掉时立刻 stop —— 长音不能靠「下一拍」自己停,那样要拖到小节尾。
 */
function toggleBgm() {
  settings.bgmOn = !settings.bgmOn
  if (!settings.bgmOn) {
    stopBgm()
    return
  }
  setBgm(sceneForRoute(route.name as string, player.major))
}

// 广告环境自检。设置页每次进入都重新算 —— 广告能力不会在运行途中冒出来,
// 写在这里只为「一进设置页就能看见结论」。
const ad = adEnvironment()
const adOk = ad.forms.length > 0
const adDetail = (() => {
  if (adOk) return `可用形态:${ad.forms.join(' · ')}`
  if (ad.inTapTap && !ad.hostHasAdApi) {
    return '已进入 TapTap 容器,但内核没给广告接口(内核版本或广告能力未开)'
  }
  if (ad.inTapTap) {
    return '已进入 TapTap 容器,但广告位没生效:请核对推广位 ID、审核状态与后台开关'
  }
  const seen = ad.globalNames.length
    ? `(检测到:${ad.globalNames.join('/')})`
    : '(未检测到任何小游戏运行时的全局对象)'
  return `当前环境没有 tap 广告能力,需从 TapTap 内启动${seen}`
})()

// 说明只列「实际开着」的形态:插屏/横幅的广告位 ID 留空即关闭,
// 写进说明只会让真机上的人白找一样不会出现的东西。
const AD_FORM_USAGE: Record<string, string> = {
  激励视频: '闭关归来可看激励视频,让本趟离线收益翻倍',
  插屏: '插屏在历练结算后的间隙出现',
  横幅: '横幅常驻于底部标签栏上方'
}
const adUsage = ad.forms.map((f) => AD_FORM_USAGE[f]).filter(Boolean).join(';')

// 一键登录环境自检:与广告同一手法,每次进设置页重算。
// hasLogin 决定是否显示「TapTap 一键登录」;inTapTap && !hasLogin 时给出可读原因,
// 便于真机上分清「没进容器」与「进了容器但内核没给登录能力」。
const tapMiniEnv = tapMiniLoginEnvironment()
</script>

<template>
  <div class="space-y-3">
    <section class="card text-sm">
      <div class="flex items-center justify-between">
        <h3 class="card-title">存档 / SAVE</h3>
        <span class="font-mono text-[10px]" :class="saveStatus.failed ? 'text-sunset-soft' : 'text-mute'">
          上次保存 {{ lastSavedText }}{{ saveStatus.pending ? ` · ${saveStatus.pending} 项待写入` : '' }}
        </span>
      </div>

      <button class="btn btn-primary btn-block" @click="manualSave">立即存档</button>

      <p v-if="saveStatus.recovered" class="gx-note text-sunset-soft" data-save-recovered>
        本次启动有 {{ saveStatus.recovered }} 个分片主档损坏,已从本地备份恢复 —— 建议立即存档并导出一份留底。
      </p>

      <div class="gx-row justify-between">
        <span class="text-mute">自动存档</span>
        <button
          class="chip-ink" :aria-pressed="settings.autoSave" @click="settings.autoSave = !settings.autoSave"
        >{{ settings.autoSave ? '已开启' : '已关闭' }}</button>
      </div>
      <div v-if="settings.autoSave" class="gx-row justify-between">
        <span class="text-mute">落盘节奏</span>
        <select v-model.number="settings.autoSaveSec" class="field w-auto">
          <option :value="10">每 10 息</option>
          <option :value="15">每 15 息</option>
          <option :value="30">每 30 息</option>
          <option :value="60">每 60 息</option>
        </select>
      </div>
      <p class="gx-note">
        变更后会即时排队、约 5 息落盘;切后台/关页也会强制存盘。关闭自动存档后,仍需手动「立即存档」或依赖离开页面时的兜底落盘。
      </p>

      <div class="flex gap-2">
        <button class="btn flex-1" @click="exportSave">导出存档</button>
        <button class="btn flex-1" :disabled="localSaveLocked" @click="pickFile">导入(覆盖)</button>
        <!--
          这里**不能**用 class="hidden"(display:none)。
          点击一个 display:none 的 file input,在 iOS Safari / 部分 WebView 里
          会被静默忽略 —— 选择器根本不弹出,玩家看到的就是「载入存档没反应」。
          改用「视觉隐藏但仍可点」:定位到屏幕外 + 尺寸归零,但保持 display 正常。
        -->
        <input
          ref="fileRef"
          type="file"
          accept=".json,application/json"
          class="pointer-events-none absolute h-0 w-0 opacity-0"
          style="left: -9999px"
          @change="importSave"
        />
      </div>

      <button class="btn btn-block" @click="runCheckup">存档体检</button>
      <div v-if="checkup" class="gx-inset space-y-1" data-save-checkup>
        <div class="flex items-center justify-between gap-2">
          <span class="font-mono text-[11px]" :class="checkup.ok ? 'text-emerald-300' : 'text-sunset-soft'">
            {{ checkup.ok ? '结构可载入' : '存在阻断问题' }} · {{ checkup.shardCount }} 分片 ·
            {{ Math.max(1, Math.round(checkup.totalBytes / 1024)) }} KB
          </span>
          <span class="font-mono text-[10px] text-mute">{{ checkupText }}</span>
        </div>
        <p class="font-mono text-[10px] break-all text-mute" data-save-checksum>
          校验码 {{ checkup.checksum }}
          <span v-if="checkup.checksumOk === null">(旧档无校验和)</span>
          <span v-else-if="checkup.checksumOk" class="text-emerald-300">✓ 一致</span>
          <span v-else class="text-sunset-soft">✗ 不一致</span>
          <button class="ml-1 underline underline-offset-2" @click="copyChecksum">复制</button>
        </p>
        <ul v-if="checkup.issues.length" class="space-y-0.5">
          <li
            v-for="(issue, i) in checkup.issues.slice(0, 10)" :key="`${issue.code}_${issue.shard}_${i}`"
            class="text-[11px] leading-snug" :class="issueClass(issue.level)"
          >
            <span class="font-mono">[{{ issue.level }}]</span>
            {{ issue.shard ? `${issue.shard}: ` : '' }}{{ issue.message }}
          </li>
        </ul>
        <p v-else class="text-[11px] text-mute">未发现问题。建议同时导出一份留底。</p>
        <p v-if="checkup.issues.length > 10" class="text-[10px] text-mute">
          还有 {{ checkup.issues.length - 10 }} 条未显示。
        </p>
      </div>

      <div class="gx-row justify-between !mt-3">
        <span class="text-mute">本地快照 {{ snapshots.length }}/3</span>
        <button class="btn btn-xs" @click="manualSnapshot">立即留一份</button>
      </div>
      <div v-if="snapshots.length" class="space-y-1" data-save-snapshots>
        <div
          v-for="s in snapshots" :key="s.slot"
          class="gx-inset flex items-center justify-between gap-2"
        >
          <div class="min-w-0">
            <div class="text-[11px] text-ink">
              {{ snapshotReasonText(s.reason) }} · {{ snapshotTime(s) }}
            </div>
            <div class="truncate font-mono text-[10px] text-mute">
              {{ s.shardCount }} 片 · {{ snapshotSize(s) }} · {{ s.checksum }}
            </div>
          </div>
          <button
            class="btn btn-xs shrink-0" :disabled="localSaveLocked"
            @click="restoreSnapshot(s.slot)"
          >回滚</button>
        </div>
      </div>
      <p v-else class="gx-note" data-save-snapshots-empty>
        尚无本地快照。启动、版本更新、导入/上传前会自动留档;也可以现在手动留一份。
      </p>

      <p v-if="localSaveLocked" class="gx-note">
        在线模式下存档由服务端保管:本地导入与毁档已停用 —— 手改的档会被服务端下一次对齐直接盖回去。
        需要重新开局请联系客服。
      </p>
      <button class="btn btn-danger btn-block" :disabled="localSaveLocked" @click="wipe">毁档</button>
    </section>

    <section class="card text-sm">
      <div class="flex items-center justify-between">
        <h3 class="card-title">{{ cloud.singlePlayer ? '云存档备份 / CLOUD' : '账号与云存档 / CLOUD' }}</h3>
        <span class="font-mono text-[10px] text-mute">上次{{ cloud.singlePlayer ? '上传' : '同步' }} {{ lastSyncText }}</span>
      </div>

      <!-- 单机模式:没有「云同步」这个开关 —— 联网是按需的,只有上传云存档与仙友聊天两条通道 -->
      <div v-if="cloud.singlePlayer" class="gx-row justify-between">
        <span class="text-mute">联网</span>
        <span class="text-ink">按需 · 上传云存档 / 仙友聊天</span>
      </div>
      <div v-else class="gx-row justify-between">
        <span class="text-mute">云同步</span>
        <button
          class="chip-ink" :aria-pressed="cloud.enabled" @click="cloudToggle"
        >{{ cloud.enabled ? '已开启' : '已关闭' }}</button>
      </div>
      <p v-if="cloud.singlePlayer" class="gx-note">
        单机模式:进度只存本机,云端仅作备份。日常游玩不联网,只有手动「上传云存档」
        与打开「仙友」聊天时才出网;云端不会回写本机,断网也不影响游玩。
      </p>
      <p v-else class="gx-note">
        登录即开启。此时存档以服务端那份为准(换设备登录、运营发奖都会自动对齐到本地),
        断网会直接封锁游戏,恢复后自动重连。关闭后不联网、行为与纯单机一致(账号仍保持登录),
        本地导出/导入/毁档也随之解禁;重新回到登录页会自动打开。
      </p>

      <template v-if="cloud.enabled || cloud.singlePlayer">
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
          <p v-if="cloud.singlePlayer" class="text-xs text-body">登录后可上传云存档、与仙友聊天(登录本身需要联网)</p>
          <!-- 容器内一键登录:只在 TapTap 容器且内核给了 tap.login 时出现 -->
          <button v-if="tapMiniEnv.hasLogin" class="btn btn-primary btn-block" :disabled="cloud.busy" @click="cloudTapMiniLogin">
            TapTap 一键登录
          </button>
          <div class="flex gap-2">
            <button class="btn flex-1" :disabled="cloud.busy" @click="cloudTapLogin">TapTap 扫码登录</button>
          </div>
          <p v-if="tapMiniEnv.inTapTap && !tapMiniEnv.hasLogin" class="gx-note">
            已进入 TapTap 容器,但内核没提供 tap.login(内核版本过低),请用 TapTap 扫码登录。
          </p>
        </div>

        <div v-else class="gx-row justify-between">
          <span class="truncate text-body">{{ kindLabel }} · {{ cloud.displayName }}</span>
          <button class="btn btn-xs" @click="cloudLogout">退出</button>
        </div>

        <template v-if="cloud.loggedIn">
          <button class="btn btn-primary btn-block" :disabled="cloud.busy" @click="cloudUpload">
            {{ cloud.busy ? '上传中…' : '上传云存档' }}
          </button>
          <p v-if="cloud.singlePlayer" class="gx-note">
            只把本机这份档覆盖到云端作备份,不会回滚本机进度。
          </p>

          <!-- 在线模式保留原有的下载 / 一键同步;单机模式只开上传这一条通道 -->
          <template v-if="!cloud.singlePlayer">
            <div class="flex gap-2">
              <button class="btn flex-1" :disabled="cloud.busy" @click="cloudDownload">下载云端</button>
              <button class="btn flex-1 btn-primary" :disabled="cloud.busy" @click="cloudSync">一键同步</button>
            </div>
          </template>
        </template>

        <!-- 手动「下载云端」取回的档要玩家点一下才载入。
             权威对齐(启动/登录/一键同步)那条路是服务端胜,本机有进度时走全局
             CloudAdoptDialog 弹窗确认,不落在这里(见 store 的 adoptAuthority / pendingAdopt)。
             单机模式没有下载 / 同步,自然也不会有待载入的档。 -->
        <div v-if="!cloud.singlePlayer && cloud.pendingPull" class="gx-inset space-y-1">
          <p class="text-xs text-sunset-soft">
            云端存档更新({{ new Date(cloud.pendingPull.savedAt).toLocaleString('zh-CN') }})
          </p>
          <div class="flex gap-2">
            <button class="btn flex-1 btn-sm" @click="cloudApply">载入云端</button>
            <button class="btn flex-1 btn-sm" @click="cloud.discardPendingPull">暂不</button>
          </div>
        </div>
        <p v-else-if="!cloud.singlePlayer && cloud.conflict" class="gx-note text-sunset-soft">
          云端有更新的存档({{ new Date(cloud.conflict.serverSavedAt).toLocaleString('zh-CN') }}),
          本地未被覆盖 —— 可点「下载云端」查看后再决定。
        </p>
      </template>
    </section>

    <section class="card text-sm">
      <h3 class="card-title">历练 / RUN</h3>
      <div class="gx-row justify-between">
        <span class="text-mute">际遇自动确认</span>
        <button
          class="chip-ink" :aria-pressed="settings.autoConfirmEvent"
          @click="settings.autoConfirmEvent = !settings.autoConfirmEvent"
        >{{ settings.autoConfirmEvent ? '已开启' : '已关闭' }}</button>
      </div>
      <p class="gx-note">
        开启后,历练途中遇际不再弹窗打断,一律按「默认选项」自动处置;需要自己拿主意时再关掉。
      </p>
    </section>

    <section v-if="PIXEL_QUEST_ENABLED" class="card text-sm" data-block="pixel-quest">
      <div class="flex items-center justify-between">
        <h3 class="card-title">荒驿灯火 / PIXEL</h3>
        <span class="font-mono text-[10px] text-mute">纯口味 · 无奖励</span>
      </div>
      <div class="gx-row justify-between">
        <span class="text-mute">荒驿问土后的「夜宿荒驿」入口</span>
        <button
          class="chip-ink" :aria-pressed="settings.pixelQuestOn"
          @click="settings.pixelQuestOn = !settings.pixelQuestOn"
          data-toggle="pixelQuestOn"
        >{{ settings.pixelQuestOn ? '已开启' : '已关闭' }}</button>
      </div>
      <p class="gx-note">
        关闭只隐藏荒驿里的像素小样入口,土贡照常可问、主线与奖励完全不受影响。
        小样本身不发灵石/土贡/道韵/修为,也不写玩法进度;重开一次即从头开始。
      </p>
    </section>

    <section class="card text-sm">
      <h3 class="card-title">战斗策略 / POLICY</h3>
      <CombatPolicyPanel />
    </section>

    <section class="card text-sm">
      <h3 class="card-title">观感 / LOOK</h3>
      <div class="gx-row justify-between">
        <span class="text-mute">减少动效</span>
        <button
          class="chip-ink" :aria-pressed="settings.reduceFx"
          @click="settings.reduceFx = !settings.reduceFx"
          data-toggle="reduceFx"
        >{{ settings.reduceFx ? '已开启' : '已关闭' }}</button>
      </div>
      <p class="gx-note">
        开启后关掉弹窗进出、数字滚动、进度条缓动、伤害浮字等效果,只保留必要的状态变化。
        数值与判定完全不受影响 —— 这只是表现层。
      </p>
      <div class="gx-row justify-between">
        <span class="text-mute">战斗回放倍速</span>
        <div class="hub-tabs">
          <button
            v-for="s in [1, 2, 4]" :key="s"
            class="hub-tab" :aria-selected="settings.battleSpeed === s" @click="settings.battleSpeed = s"
          >{{ s }}×</button>
        </div>
      </div>

      <div class="gx-row justify-between">
        <span class="text-mute">音效</span>
        <button
          class="chip-ink" :aria-pressed="settings.sfxOn"
          @click="toggleSfx"
          data-toggle="sfxOn"
        >{{ settings.sfxOn ? '已开启' : '已关闭' }}</button>
      </div>
      <div v-if="settings.sfxOn" class="gx-row justify-between">
        <span class="text-mute">音量</span>
        <div class="hub-tabs">
          <button
            v-for="(lbl, i) in SFX_VOL_LABELS" :key="i"
            class="hub-tab" :aria-selected="settings.sfxVol === i" @click="settings.sfxVol = i"
          >{{ lbl }}</button>
        </div>
      </div>
      <p class="gx-note">
        洞府自制的合成音(无音频文件)。只在你亲手按下的时刻响一声:点按、突破、际遇抉择、坊市成交、收队。
        默认关闭。与数值判定无关,只是听着有意思。
      </p>

      <!-- 音乐:与音效分开关(有人要音效但不要长音底噪)。曲目随场景自动切,这里只给开关与音量 -->
      <div class="gx-row justify-between">
        <span class="text-mute">音乐</span>
        <button
          class="chip-ink" :aria-pressed="settings.bgmOn"
          @click="toggleBgm"
          data-toggle="bgmOn"
        >{{ settings.bgmOn ? '已开启' : '已关闭' }}</button>
      </div>
      <div v-if="settings.bgmOn" class="gx-row justify-between">
        <span class="text-mute">乐音</span>
        <div class="hub-tabs">
          <button
            v-for="(lbl, i) in BGM_VOL_LABELS" :key="i"
            class="hub-tab" :aria-selected="settings.bgmVol === i" @click="settings.bgmVol = i"
          >{{ lbl }}</button>
        </div>
      </div>
      <p class="gx-note">
        四首现场合成的底噪,随场景自动换:人间(五声·木鱼)、仙界(泛音·铃)、归墟(低鸣·水声)、斗法(鼓点)。
        没有旋律,是为了挂机几小时也不腻。无音频文件,包体几乎不增。默认关闭。
      </p>
    </section>

    <section class="card text-sm">
      <h3 class="card-title">战争迷雾 / FOG</h3>
      <div class="gx-row justify-between">
        <span class="text-mute">诸域走格子启用迷雾</span>
        <button
          class="chip-ink" :aria-pressed="settings.fogOn"
          @click="settings.fogOn = !settings.fogOn"
          data-toggle="fogOn"
        >{{ settings.fogOn ? '已开启' : '已关闭' }}</button>
      </div>
      <div v-if="settings.fogOn" class="gx-row justify-between">
        <span class="text-mute">迷雾浓度</span>
        <div class="hub-tabs">
          <button
            v-for="(t, i) in FOG_OPACITY_TIERS" :key="t.label"
            class="hub-tab" :aria-selected="settings.fogOpacity === i" @click="settings.fogOpacity = i"
          >{{ t.label }}</button>
        </div>
      </div>
      <div v-if="settings.fogOn" class="gx-row justify-between">
        <span class="text-mute">刷新间隔</span>
        <div class="hub-tabs">
          <button
            v-for="(m, i) in FOG_REFRESH_OPTIONS" :key="m"
            class="hub-tab" :aria-selected="settings.fogRefreshMs === m" @click="settings.fogRefreshMs = FOG_REFRESH_OPTIONS[i]"
          >{{ m }}ms</button>
        </div>
      </div>
      <p class="gx-note">
        仅覆盖诸域走格子地图的表现:每一格都盖着迷雾(走过的格也盖,只隐约透出轮廓),
        未走过的更浓、内容全隐;当前位置亮边、可走的邻格虚线,靠边框辨位。
        纯表现层,不影响移动、战斗与掉落判定;观感不适可随时关掉。
      </p>
    </section>

    <section class="card text-sm">
      <h3 class="card-title">广告 / AD</h3>
      <div class="gx-row justify-between">
        <span class="text-mute">广告通道</span>
        <span :class="adOk ? 'text-ink' : 'text-mute'">{{ adOk ? '已接入' : '不可用' }}</span>
      </div>
      <p class="gx-note">{{ adDetail }}</p>
      <p v-if="adUsage" class="gx-note">{{ adUsage }}。</p>
    </section>

    <section class="card text-sm" data-block="about">
      <h3 class="card-title">关于 / ABOUT</h3>
      <div class="gx-row justify-between">
        <span class="text-mute">版本</span>
        <span class="gx-row-value">{{ APP_VERSION }}</span>
      </div>
      <div class="gx-row justify-between">
        <span class="text-mute">美术素材</span>
        <span class="gx-row-value">部分由 AI 生成</span>
      </div>
      <p class="gx-note">{{ AI_ART_DISCLOSURE }}</p>
      <p class="gx-note opacity-70">{{ ART_PIPELINE_NOTE }}</p>
    </section>
  </div>
</template>
