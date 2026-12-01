import { useUi } from '@/stores/ui'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { useSettings } from '@/stores/settings'
import { useAdventure } from '@/stores/adventure'
import { pauseGate, type PauseBlockers } from '@/core/pauseMenu'
import { storyDef } from '@/data/story'
import { eventDef } from '@/data/events'
import { TRIB_SKILLS, tribSkillCost } from '@/data/tribSkills'
import { skillUsable } from '@/core/tribulationRun'
import { SFX_VOL_LABELS } from '@/core/sfx'
import { BGM_VOL_LABELS } from '@/core/bgm'
import { rewardedSupported } from '@/core/ads'
import { GUIDE_ITEMS, GUIDE_LEGENDS, GUIDE_SECTIONS, GUIDE_TIPS } from '@/data/guide'
import { fmtG, fmtDuration, pct } from '@/utils/format'
import { gnValue } from '@/utils/gnum'
import { realmUnlocksOf, nextRealmUnlocks } from '@/core/realmUnlocks'
import { currentLessonOf, nextLessonOf } from '@/core/realmChapter'

/**
 * Phase 5:弹层(模态浮层)的只读视图。
 *
 * 与 screenModel 同一纪律:只读、只聚合,不结算、不产生新的数值出口。
 * Godot 侧拿这一份 JSON 画「此刻该显示哪一层」,点击按钮一律回头走
 * `command(name, argsJson)` 白名单,不在 GDScript 里改任何 store。
 *
 * 为什么要桥来算「该显示什么」而不是 Godot 自己判:
 *  · 模态优先级、能否开暂停菜单、剧情/际遇取哪条,全在 Vue 侧已有定论
 *    (`pauseGate` 的 ORDER、`ui.storyQueue` 队首、`adv.pendingEventId`);
 *  · Godot 只该知道「现在有哪几层、每层显示什么文案、每个按钮发什么命令」。
 *
 * 字段集冻结:改这里 = 改 Godot 的取键逻辑,overlay parity 用例会同时红。
 */

export interface OverlayChoice {
  label: string
  /** 白名单命令 id */
  command: string
  /** 命令参数(JSON 字符串) */
  args: string
  disabled: boolean
}

export interface OverlayItem {
  /**
   * 浮层种类。顺序与 App.vue 的组件挂载顺序一致 —— 后者在上。
   * `pause` 不在这一列:它是 Godot 本地弹层,由 `pause` 字段单独闸门。
   */
  kind: 'offline' | 'breakthrough' | 'death' | 'event' | 'story' | 'settlement' | 'guide'
  title: string
  subtitle: string
  body: string
  /** 逐行正文(渡劫逐道文案、结算清单等) */
  lines: string[]
  choices: OverlayChoice[]
  /** Esc / 点遮罩能否关闭;强制阅读的浮层为 false */
  closable: boolean
}

export interface OverlayModel {
  v: number
  reduceFx: boolean
  pause: { ok: boolean; reason: string; hint: string }
  audio: {
    sfxOn: boolean
    sfxVol: number
    sfxVolLabels: string[]
    bgmOn: boolean
    bgmVol: number
    bgmVolLabels: string[]
  }
  prefs: {
    reduceFx: boolean
    autoSave: boolean
    autoSaveSec: number
    autoConfirmEvent: boolean
  }
  /** 指引四栏:页签与正文都在桥侧生成,Godot 只负责画 */
  guide: {
    tab: GuideTab
    tabs: { key: GuideTab; label: string }[]
    focus: string
  }
  splash: {
    seen: boolean
    durationMs: number
    title: string
    subtitle: string
  }
  overlays: OverlayItem[]
}

export type GuideTab = 'get' | 'tips' | 'item' | 'legend'

/** 指引当前栏。会话态,不落档 —— 与 Vue 的 GuideDialog 内部 tab 同一个生命周期 */
let guideTab: GuideTab = 'get'

export function setGuideTab(tab: string): void {
  guideTab = tab === 'tips' || tab === 'item' || tab === 'legend' ? tab : 'get'
}

export function resetGuideTab(): void {
  guideTab = 'get'
}

/** 冻结字段集(parity 用例逐键比对) */
export const OVERLAY_KEYS = ['audio', 'guide', 'overlays', 'pause', 'prefs', 'reduceFx', 'splash', 'v'].sort()
export const OVERLAY_ITEM_KEYS = [
  'body', 'choices', 'closable', 'kind', 'lines', 'subtitle', 'title'
].sort()
export const OVERLAY_CHOICE_KEYS = ['args', 'command', 'disabled', 'label'].sort()

/** 独立版本号:overlay 的字段演进不牵动 screen 模型 */
export const OVERLAY_VERSION = 1

/** 与 App.vue 的 SPLASH_KEY 同一格:sessionStorage 里的开屏已看标记 */
const SPLASH_KEY = 'guixu.splashSeen'
export const SPLASH_DURATION_MS = 6400
export const SPLASH_TITLE = '归墟纪'
export const SPLASH_SUBTITLE = '诸水皆归 · 一念开天'

function splashSeen(): boolean {
  try {
    return sessionStorage.getItem(SPLASH_KEY) === '1'
  } catch {
    // 隐私模式/受限 WebView 里 sessionStorage 会直接抛 —— 当作没看过,再放一遍
    return false
  }
}

function arg(o: Record<string, unknown> = {}): string {
  return JSON.stringify(o)
}

function choice(label: string, command: string, args: Record<string, unknown> = {}, disabled = false): OverlayChoice {
  return { label, command, args: arg(args), disabled }
}

function blockers(): PauseBlockers {
  const ui = useUi()
  const player = usePlayer()
  return {
    offline: !!ui.offlineSummary,
    // 劫中出招与破境结算都算「不可打断」:前者一关就回不来
    breakthrough: !!ui.breakthrough || !!player.tribRun,
    story: ui.storyQueue.length > 0,
    death: ui.deathDialog,
    reincarnation: !!ui.reincarnation,
    guide: ui.guideOpen
  }
}

function offlineItem(): OverlayItem | null {
  const s = useUi().offlineSummary
  if (!s) return null
  const lines = [
    `离线 ${fmtDuration(s.seconds)}${s.capped ? `(封顶 ${fmtDuration(s.cappedSeconds)})` : ''}`,
    `修为 +${fmtG(s.exp)}`,
    `灵石 +${fmtG(s.stone)}`,
    `灵气 +${Math.round(s.qi)} · 药草 +${s.herb} · 矿石 +${s.ore}`
  ]
  if (s.wudao) lines.push(`道韵 +${s.wudao}`)
  if (s.yuan) lines.push(`仙元力 +${Math.round(s.yuan)}`)
  if (s.battles) lines.push(`战斗 ${s.battles} 场 · 胜 ${s.wins}`)
  if (s.events) lines.push(`际遇 ${s.events} 次`)
  if (s.studyCompleted) lines.push(`藏经阁通读 ${s.studyCompleted} 门`)
  if (s.ageYears) lines.push(`年岁 +${s.ageYears}`)
  const choices: OverlayChoice[] = []
  // 激励视频只在 TapTap 且配了广告位时露出;非该环境整项不出现(与 Vue 同一判据)
  if (rewardedSupported()) choices.push(choice('看广告 · 收益翻倍', 'offline.bonus'))
  choices.push(choice('收功', 'overlay.close', { kind: 'offline' }))
  return {
    kind: 'offline',
    title: '闭关归来',
    subtitle: '山中无甲子,寒尽不知年',
    body: '',
    lines,
    choices,
    closable: true
  }
}

function breakthroughItem(): OverlayItem | null {
  const ui = useUi()
  const player = usePlayer()
  const run = player.tribRun

  // 进行态:逐道出招。窗口不可关(一关就再也回不来)
  if (run) {
    const res = useResources()
    const lines = [
      `劫型:${run.kindId}${run.augmentId ? ` · ${run.augmentId}` : ''}`,
      `道数:第 ${Math.min(run.cursor + 1, run.waves)} / ${run.waves}`,
      `气血:${Math.round(run.pool * 100)}%`,
      `硬扛而下:${run.idleWaves} 道`
    ]
    const choices = TRIB_SKILLS.map((def) => {
      const usable = skillUsable(run, def.id)
      const cost = tribSkillCost(def.id, run.fromMajor)
      let affordable = true
      let costText = ''
      if (cost.stone !== undefined) {
        affordable = gnValue(res.spiritStone) >= gnValue(cost.stone)
        costText = `灵石 ${fmtG(cost.stone)}`
      } else if (cost.wudao !== undefined) {
        affordable = res.wudao >= cost.wudao
        costText = `道韵 ${cost.wudao}`
      }
      const used = run.uses[def.id] ?? 0
      const left = def.maxUses > 0 ? def.maxUses - used : -1
      const suffix = left >= 0 ? ` · 余 ${left}` : ''
      return choice(`${def.name}${costText ? `(${costText})` : ''}${suffix}`, 'breakthrough.skill', { id: def.id }, !usable || !affordable)
    })
    return {
      kind: 'breakthrough',
      title: '劫中出招',
      subtitle: '天威几分,受几分 —— 逐道接劫',
      body: '',
      lines,
      choices,
      closable: false
    }
  }

  const v = ui.breakthrough
  if (!v) return null
  const lines: string[] = [
    `目标:${v.targetName}`,
    `成功率:${pct(v.rate)}`,
    v.ok ? '结果:破境成功' : '结果:破境未成'
  ]
  if (v.rewards) {
    if (v.rewards.diamonds) lines.push(`钻石 +${v.rewards.diamonds}`)
    if (v.rewards.gongfa) lines.push(`得功法:${v.rewards.gongfa}`)
    if (v.rewards.newTitles?.length) lines.push(`解锁称号:${v.rewards.newTitles.join('、')}`)
  }
  if (v.failure) {
    lines.push(`失败折损:修为 ${pct(v.failure.expLossPct)} · 道伤 ${v.failure.injurySec} 息`)
    if (v.failure.yieldExpLossPct) lines.push(`弃劫折损:修为 ${pct(v.failure.yieldExpLossPct)}`)
  }
  if (typeof v.winStreak === 'number' && v.winStreak > 0) lines.push(`连渡:${v.winStreak} 次`)
  if (v.streak) lines.push(`连败:${v.streak.count} 次(下次成功率 +${pct(v.streak.bonus)})`)
  if (v.scar) lines.push(`劫痕:${v.scar.count} 道(下次气血 +${pct(v.scar.bonus)})`)

  // 境界解锁:破境「得到了什么」必须说得出地方。
  // REALMS_SPEC.unlocks 原先只有声明、全项目无人读取 —— 玩家破了一境,面板上
  // 只有数字,看不出这一境开了哪扇门。这里把 core/realmUnlocks 的唯一出口接上来:
  //   · 成功 → 报这一境新开的门(连名字与去处一起念,才叫「真的开了」);
  //   · 失败 → 报下一境将开什么,让挫败里仍看得见前路。
  // 纯文案,不接任何闸门、不改任何功能的开放与否,也不进结算。
  if (v.ok) {
    const opened = realmUnlocksOf(player.major)
    for (const u of opened) lines.push(`解锁:${u.name}(${u.where})`)
  } else {
    const next = nextRealmUnlocks(player.major)
    if (next) {
      for (const u of next.unlocks) lines.push(`下一境将开:${u.name}(${u.where})`)
    }
  }

  // 本境主课:与 BreakthroughDialog 同源同口径(都走 core/realmChapter 唯一出口)。
  // 破境那一刻最该回答「这一境要摸熟什么」,而不只是「成率多少、折损多少」。
  if (v.ok) {
    const cur = currentLessonOf(player.major)
    lines.push(`本境主课:${cur.name}`)
    if (cur.detail) lines.push(cur.detail)
  } else {
    const next = nextLessonOf(player.major)
    if (next) {
      lines.push(`下一境主课:${next.lessonName}`)
      if (next.detail) lines.push(next.detail)
    }
  }

  if (v.hint) lines.push(v.hint)
  if (v.tribulation?.lines?.length) lines.push(...v.tribulation.lines)
  return {
    kind: 'breakthrough',
    title: v.auto ? '破境结算 · 引劫已满' : '破境结算',
    subtitle: '',
    body: '',
    lines,
    choices: [choice('出关', 'overlay.close', { kind: 'breakthrough' })],
    closable: true
  }
}

function deathItem(): OverlayItem | null {
  const ui = useUi()
  if (!ui.deathDialog) return null
  const player = usePlayer()
  const lines = [
    `第 ${player.reincarnation.count + 1} 世止于 ${player.realmName}`,
    '寿元已尽,道途到此为止。'
  ]
  // 转世抽取涉及随机与锁定,留给后续阶段;这里只如实说明,不假造按钮
  return {
    kind: 'death',
    title: '身死',
    subtitle: '一枕黄粱,再候来世',
    body: '转世流程尚未迁到 Godot 版,请回 Vue 版完成「入轮回」。',
    lines,
    choices: [],
    closable: false
  }
}

function eventItem(): OverlayItem | null {
  const adv = useAdventure()
  if (!adv.pendingEventId) return null
  const ev = eventDef(adv.pendingEventId)
  if (!ev) return null
  const res = useResources()
  const choices = ev.choices.map((c, i) => {
    const need = c.cost?.stone ?? 0
    const affordable = gnValue(res.spiritStone) >= need
    const label = `${c.label}${need ? `(灵石 ${need})` : ''}`
    return choice(label, 'event.choose', { index: i }, !affordable)
  })
  return {
    kind: 'event',
    title: ev.title,
    subtitle: '',
    body: ev.text,
    lines: [],
    choices,
    // 际遇必须做选择(或等自动确认),不允许 Esc 掠过
    closable: false
  }
}

function storyItem(): OverlayItem | null {
  const ui = useUi()
  const id = ui.storyQueue[0]
  if (!id) return null
  const b = storyDef(id)
  if (!b) return null
  const choices = b.choices?.length
    ? b.choices.map((c) => choice(c.label, 'story.choose', { beatId: b.id, choiceId: c.id }))
    : [choice('继续', 'story.next')]
  return {
    kind: 'story',
    title: b.title,
    subtitle: `第 ${b.chapter} 章`,
    body: '',
    lines: b.lines,
    choices,
    // Vue 的 Esc / 右上 × 一律走「继续」(dismissStory),有分支时也不替玩家选
    closable: true
  }
}

function settlementItem(): OverlayItem | null {
  const t = useUi().settlement
  if (!t) return null
  const lines = [
    `遭遇战斗 ${t.battles} 场 · 胜 ${t.wins}`,
    `灵石 +${fmtG(t.stone)}`,
    `修为 +${fmtG(t.exp)}`
  ]
  if (t.equipmentCount) lines.push(`装备 +${t.equipmentCount}`)
  if (t.pillCount) lines.push(`丹药 +${t.pillCount}`)
  if (t.herb || t.ore) lines.push(`灵草 +${t.herb} · 矿石 +${t.ore}`)
  if (t.cards) lines.push(`人物卡 +${t.cards}`)
  if (t.companions) lines.push(`途中遇见 ${t.companions} 人`)
  if (t.events) lines.push(`际遇 ${t.events} 次`)
  return {
    kind: 'settlement',
    title: '历练结算',
    subtitle: fmtDuration(t.seconds),
    body: '',
    lines,
    choices: [choice('收下', 'overlay.close', { kind: 'settlement' })],
    closable: true
  }
}

/** 指引四栏的正文:一律直读 data/guide,不在桥里改文案 */
const GUIDE_TABS: { key: GuideTab; label: string }[] = [
  { key: 'get', label: '获取教程' },
  { key: 'tips', label: '攻略' },
  { key: 'item', label: '物品' },
  { key: 'legend', label: '图例' }
]

function guideLines(tab: GuideTab): string[] {
  if (tab === 'tips') {
    return GUIDE_TIPS.flatMap((t) => [t.title, `　${t.text}`])
  }
  if (tab === 'item') {
    const out: string[] = []
    let group = ''
    for (const it of GUIDE_ITEMS) {
      if (it.group !== group) {
        group = it.group
        out.push(group)
      }
      out.push(`${it.name}:${it.from}`)
    }
    return out
  }
  if (tab === 'legend') {
    const out: string[] = []
    let page = ''
    for (const l of GUIDE_LEGENDS) {
      if (l.page !== page) {
        page = l.page
        out.push(page)
      }
      out.push(`${l.title}:${l.text}`)
    }
    return out
  }
  return GUIDE_SECTIONS.flatMap((s) => [
    s.title,
    ...s.systems.flatMap((sys) => [
      sys.name,
      `　在:${sys.where}`,
      `　开:${sys.unlock}`,
      `　得:${sys.gain}`
    ])
  ])
}

function guideItem(): OverlayItem | null {
  const ui = useUi()
  if (!ui.guideOpen) return null
  const choices: OverlayChoice[] = GUIDE_TABS.map((t) =>
    choice(t.label, 'guide.tab', { tab: t.key })
  )
  choices.push(choice('关闭', 'overlay.close', { kind: 'guide' }))
  return {
    kind: 'guide',
    title: '指引',
    subtitle: ui.guideFocus ? `要点:${ui.guideFocus}` : '',
    body: '',
    lines: guideLines(guideTab),
    choices,
    closable: true
  }
}

/**
 * 当前弹层栈。顺序即 App.vue 的挂载顺序:越靠后越在上。
 * 返回数组而不是「取一层」—— Godot 侧可以只画末层,也可以叠层;
 * 栈的形状保留,省得以后加「浮层上再开浮层」时改协议。
 */
export function buildOverlayModel(): OverlayModel {
  const settings = useSettings()
  const items = [
    offlineItem(),
    breakthroughItem(),
    deathItem(),
    eventItem(),
    storyItem(),
    settlementItem(),
    guideItem()
  ].filter((x): x is OverlayItem => !!x)
  return {
    v: OVERLAY_VERSION,
    reduceFx: !!settings.reduceFx,
    pause: pauseGate(blockers()),
    audio: {
      sfxOn: !!settings.sfxOn,
      sfxVol: settings.sfxVol,
      sfxVolLabels: [...SFX_VOL_LABELS],
      bgmOn: !!settings.bgmOn,
      bgmVol: settings.bgmVol,
      bgmVolLabels: [...BGM_VOL_LABELS]
    },
    prefs: {
      reduceFx: !!settings.reduceFx,
      autoSave: !!settings.autoSave,
      autoSaveSec: settings.autoSaveSec,
      autoConfirmEvent: !!settings.autoConfirmEvent
    },
    guide: {
      tab: guideTab,
      tabs: GUIDE_TABS.map((t) => ({ key: t.key, label: t.label })),
      focus: useUi().guideFocus
    },
    splash: {
      seen: splashSeen(),
      durationMs: SPLASH_DURATION_MS,
      title: SPLASH_TITLE,
      subtitle: SPLASH_SUBTITLE
    },
    overlays: items
  }
}
