import { SOIL_NAME } from '@/data/herbs'
import { useDongfu } from '@/stores/dongfu'
import { useMarket } from '@/stores/market'
import { useUi } from '@/stores/ui'
import { useSettings } from '@/stores/settings'
import { usePlayer } from '@/stores/player'
import {
  abandonPoint, claimPoint, donateStone, joinSect, leaveSect, redeemReward
} from '@/core/sectService'
import { usePill } from '@/core/pillService'
import { chooseStory, dismissStory } from '@/core/mainline'
import { resolveAdventureEvent } from '@/core/exploration'
import { tribRunSkill } from '@/core/breakthrough'
import { sanitizeTribSkillId } from '@/data/tribSkills'
import { playSfx, SFX_DEFS, type SfxId } from '@/core/sfx'
import { sceneForRoute, setBgm, stopBgm } from '@/core/bgm'
import { rewardedSupported, showInterstitial, showRewardedVideo } from '@/core/ads'
import { grantOfflineBonus } from '@/core/offline'
import { resetGuideTab, setGuideTab } from './overlayModel'

/**
 * Phase 4:写通道的命令白名单。
 *
 * 与 `server/actions.mjs` 同构 —— 同一批动作 id、同一份「可写分片」声明。
 * 纪律照旧:
 *  · **只认白名单**,不在表里的一律 `unknown_action`,绝不反射调用任意函数名
 *    (所以注册表必须是 `Object.create(null)`,否则 `constructor` / `__proto__`
 *     会摸到原型链上的函数);
 *  · **不造第二套规则**:每条命令都只调既有 store / core 的公开方法,
 *    价格、判定、结算全在原处,这里只做参数搬运与提示;
 *  · **提示与 Vue 逐字一致**:按钮上的失败 `ui.toast(reason,'bad')`、
 *    成功的那句「购下「x」×n」都在这里复刻一遍,Godot 侧不再各写一份文案。
 *
 * 返回值统一走 `CommandResult`(JSON 安全),Godot 只按 ok/reason 决定表一表。
 */

export interface CommandResult {
  ok: boolean
  /** 命令 id(未知命令时回显收到的名字,便于排查) */
  command: string
  /** ok=false 时的人话原因;`unknown_action` / `bad_args` 是协议层错误 */
  reason: string
  result: unknown
  /** 本次命令实际推给界面的提示(与 Vue 同一份文案) */
  toasts: { text: string; tone: ToastTone }[]
}

type Args = Record<string, unknown>

/** 与 stores/ui 的 toast 色调一致 */
type ToastTone = 'info' | 'good' | 'bad'

interface Spec {
  /** 该命令可能改写的分片(与 server/actions.mjs 的声明一致,供对拍与文档) */
  shards: string[]
  /** 失败提示的轻重;`silent` = Vue 侧本来就不提示(如弃守、空袋服药) */
  failTone?: 'bad' | 'info' | 'silent'
  run(args: Args, now: number): { ok: boolean; reason?: string; result?: unknown }
  /** 成功提示;返回 null 表示由 store / service 自己已经 toast 过 */
  okToast?(args: Args, result: unknown): { text: string; tone: ToastTone } | null
}

function str(v: unknown): string {
  return typeof v === 'string' ? v : ''
}

function int(v: unknown, def = -1): number {
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? Math.floor(n) : def
}

function num(v: unknown, def = 0): number {
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : def
}

const REGISTRY: Record<string, Spec> = Object.create(null)

/** 离线翻倍「本趟只领一次」:按结算对象记,关窗后随对象一起回收 */
const offlineBonusClaimed = new WeakSet<object>()

Object.assign(REGISTRY, {
  // ---------------------------------------------------------------- 洞府·灵圃
  'dongfu.openPlot': {
    shards: ['dongfu', 'inventory'],
    run: () => {
      const r = useDongfu().openPlot()
      return r.ok ? { ok: true, result: true } : { ok: false, reason: r.reason }
    }
  },
  'dongfu.exchangeSoil': {
    shards: ['resources', 'inventory'],
    run: (a) => {
      const n = Math.max(1, Math.min(99, int(a.n, 1)))
      const r = useDongfu().exchangeSoil(n)
      return r.ok ? { ok: true, result: { n } } : { ok: false, reason: r.reason }
    },
    okToast: (a) => {
      const n = Math.max(1, Math.min(99, int(a.n, 1)))
      // 与 Vue 的 doExchangeSoil 逐字一致;多份那句只是同一句话的复数形式
      return { text: n === 1 ? '奇遇·鼠年大吉,换得灵土一份' : `奇遇·鼠年大吉,换得${SOIL_NAME} ×${n}`, tone: 'good' }
    }
  },
  'dongfu.buySeed': {
    shards: ['resources', 'inventory'],
    run: (a) => {
      const id = str(a.seedId)
      const r = useDongfu().buySeed(id)
      return r.ok ? { ok: true, result: { seedId: id } } : { ok: false, reason: r.reason }
    }
  },
  'dongfu.plant': {
    shards: ['dongfu', 'inventory'],
    run: (a, now) => {
      const r = useDongfu().plantSeed(int(a.index), str(a.seedId), now)
      return r.ok ? { ok: true, result: true } : { ok: false, reason: r.reason }
    }
  },
  'dongfu.harvest': {
    shards: ['dongfu', 'inventory'],
    run: (a, now) => {
      const r = useDongfu().harvestPlot(int(a.index), now)
      return r.ok ? { ok: true, result: true } : { ok: false, reason: r.reason }
    },
    okToast: () => ({ text: '药草入行囊', tone: 'good' })
  },
  'dongfu.boost': {
    shards: ['dongfu', 'resources'],
    run: (a, now) => {
      const r = useDongfu().boostPlot(int(a.index), now)
      return r.ok ? { ok: true, result: { cost: r.cost } } : { ok: false, reason: r.reason }
    }
  },
  'dongfu.harvestAll': {
    shards: ['dongfu', 'inventory'],
    failTone: 'info',
    run: (_a, now) => {
      const r = useDongfu().harvestAll(now)
      return r.ok ? { ok: true, result: { count: r.count } } : { ok: false, reason: r.reason }
    },
    okToast: (_a, result) => {
      const c = (result as { count?: number } | null)?.count ?? 0
      return { text: `收得灵草 ×${c}`, tone: 'good' }
    }
  },
  'dongfu.plantAll': {
    shards: ['dongfu', 'inventory'],
    run: (a, now) => {
      const r = useDongfu().plantAll(str(a.seedId), now)
      return r.ok ? { ok: true, result: { count: r.count } } : { ok: false, reason: r.reason }
    },
    okToast: (_a, result) => {
      const c = (result as { count?: number } | null)?.count ?? 0
      return { text: `补种 ×${c}`, tone: 'good' }
    }
  },

  // ---------------------------------------------------------------- 坊市
  'market.ensure': {
    shards: ['market'],
    run: (_a, now) => ({ ok: true, result: useMarket().ensure(now) })
  },
  'market.buy': {
    shards: ['market', 'resources', 'inventory', 'companions', 'game'],
    run: (a) => {
      const key = str(a.key)
      const good = useMarket().rows.find((g) => g.key === key)
      const r = useMarket().buy(key)
      if (!r.ok) return { ok: false, reason: r.reason }
      return { ok: true, result: { key, name: good?.name ?? key, qty: good?.qty ?? 0 } }
    },
    okToast: (_a, result) => {
      const r = result as { name?: string; qty?: number } | null
      return { text: `购下「${r?.name ?? ''}」×${r?.qty ?? 0}`, tone: 'good' }
    }
  },

  // ---------------------------------------------------------------- 门派
  'sect.join': {
    shards: ['sect', 'game'],
    run: (a) => {
      const r = joinSect(str(a.id))
      return r.ok ? { ok: true, result: true } : { ok: false, reason: r.reason }
    }
  },
  'sect.leave': {
    shards: ['sect'],
    run: () => {
      const r = leaveSect()
      return r.ok ? { ok: true, result: true } : { ok: false, reason: r.reason }
    }
  },
  'sect.donate': {
    shards: ['sect', 'resources', 'game'],
    run: (a, now) => {
      const r = donateStone(num(a.stone), now)
      return r.ok ? { ok: true, result: true } : { ok: false, reason: r.reason }
    }
  },
  'sect.redeem': {
    shards: ['sect', 'cultivation', 'inventory', 'companions', 'game'],
    run: (a) => {
      const r = redeemReward(str(a.rewardId))
      return r.ok ? { ok: true, result: true } : { ok: false, reason: r.reason }
    }
  },
  'sect.claimPoint': {
    shards: ['sect', 'game'],
    run: (a) => {
      const r = claimPoint(str(a.regionId))
      return r.ok ? { ok: true, result: true } : { ok: false, reason: r.reason }
    }
  },
  'sect.abandonPoint': {
    shards: ['sect'],
    // Vue 的弃守按钮本就不提示失败(点了没反应即代表本来就不在你手里)
    failTone: 'silent',
    run: (a) => {
      const r = abandonPoint(str(a.regionId))
      return r.ok ? { ok: true, result: true } : { ok: false, reason: r.reason }
    }
  },

  // ---------------------------------------------------------------- 丹药
  'inventory.usePill': {
    shards: ['inventory', 'game', 'cultivation', 'player', 'resources'],
    // Vue 的快捷服丹按钮对失败本就不提示(usePill 自己会在成功时 toast)
    failTone: 'silent',
    run: (a) => {
      const id = str(a.pillId)
      return usePill(id) ? { ok: true, result: true } : { ok: false, reason: 'cannot_use' }
    }
  },

  // ---------------------------------------------------------------- 弹层(Phase 5)
  'overlay.close': {
    shards: [],
    // Vue 的强制浮层对 Esc/遮罩本就无反应,不弹提示
    failTone: 'silent',
    run: (a) => {
      const kind = str(a.kind)
      const ui = useUi()
      if (kind === 'breakthrough') {
        // 与 BreakthroughDialog.close 一致:劫中不可收窗
        if (usePlayer().tribRun) return { ok: false, reason: '劫中不可收窗,只能逐道走完' }
        if (!ui.breakthrough) return { ok: false, reason: '当下无破境结算' }
        ui.breakthrough = null
        return { ok: true, result: true }
      }
      if (kind === 'settlement') {
        if (!ui.settlement) return { ok: false, reason: '当下无历练结算' }
        ui.settlement = null
        // 与 ExploreSettle.close 同一处插屏时机(自带限频,非广告环境静默)
        showInterstitial()
        return { ok: true, result: true }
      }
      if (kind === 'offline') {
        if (!ui.offlineSummary) return { ok: false, reason: '当下无离线结算' }
        ui.offlineSummary = null
        return { ok: true, result: true }
      }
      if (kind === 'guide') {
        ui.closeGuide()
        resetGuideTab()
        return { ok: true, result: true }
      }
      if (kind === 'story') {
        // Vue 的 Esc / 右上 × 一律走「继续」,不替玩家选分支
        if (!ui.storyQueue.length) return { ok: false, reason: '当前没有待播剧情' }
        playSfx('click')
        dismissStory()
        return { ok: true, result: true }
      }
      return { ok: false, reason: '该浮层不可关闭' }
    }
  },
  'guide.open': {
    shards: [],
    run: (a) => {
      const focus = str(a.focus)
      useUi().openGuide(focus)
      // 与 Vue 的 GuideDialog 一致:带 focus 就落「图例」栏,否则回「获取教程」
      setGuideTab(focus ? 'legend' : 'get')
      return { ok: true, result: true }
    }
  },
  'guide.tab': {
    shards: [],
    failTone: 'silent',
    run: (a) => {
      if (!useUi().guideOpen) return { ok: false, reason: '指引未开' }
      setGuideTab(str(a.tab))
      return { ok: true, result: { tab: str(a.tab) } }
    }
  },
  'offline.bonus': {
    shards: ['player', 'resources', 'inventory'],
    failTone: 'silent',
    run: () => {
      const ui = useUi()
      const s = ui.offlineSummary
      if (!s) return { ok: false, reason: '当前无离线结算' }
      if (offlineBonusClaimed.has(s)) return { ok: false, reason: '已翻倍补发' }
      if (!rewardedSupported()) return { ok: false, reason: '当前环境不支持激励视频' }
      // 广告是异步的:先回执「已开播」,看完由回调补发(与 Vue 的 claimBonus 同一路径)
      void showRewardedVideo().then((ok) => {
        if (!ok) {
          ui.toast('需看完广告才可翻倍', 'info')
          return
        }
        if (offlineBonusClaimed.has(s)) return
        offlineBonusClaimed.add(s)
        grantOfflineBonus(s)
        ui.toast('离线收益已翻倍补发', 'good')
      })
      return { ok: true, result: { pending: true } }
    }
  },
  'story.next': {
    shards: [],
    failTone: 'silent',
    run: () => {
      if (!useUi().storyQueue.length) return { ok: false, reason: '当前没有待播剧情' }
      // 与 StoryModal 的 next() 同序:先点按音,再出队落档
      playSfx('click')
      dismissStory()
      return { ok: true, result: true }
    }
  },
  'story.choose': {
    shards: [],
    failTone: 'silent',
    run: (a) => {
      if (!useUi().storyQueue.length) return { ok: false, reason: '当前没有待播剧情' }
      playSfx('click')
      const ok = chooseStory(str(a.beatId), str(a.choiceId))
      return ok ? { ok: true, result: true } : { ok: false, reason: '该分支不存在' }
    }
  },
  'event.choose': {
    shards: ['adventure', 'resources', 'inventory', 'player', 'game'],
    run: (a) => {
      // 与 EventModal 的 choose() 同序:先出声,再结算
      playSfx('eventPick')
      const text = resolveAdventureEvent(int(a.index))
      // 未成之选给「缘悭一面」;成则如实报余波 —— 两句都与 Vue 逐字一致
      return text === null
        ? { ok: false, reason: '缘悭一面,此事难谐' }
        : { ok: true, result: text }
    },
    okToast: (_a, result) => ({ text: String(result ?? ''), tone: 'info' })
  },
  'breakthrough.skill': {
    shards: ['player', 'resources'],
    failTone: 'silent',
    run: (a) => {
      if (!usePlayer().tribRun) return { ok: false, reason: '未在渡劫' }
      const id = sanitizeTribSkillId(str(a.id))
      // 与 BreakthroughDialog.useSkill 同序:先点按音,再出招;跑完补定音
      playSfx('click')
      tribRunSkill(id)
      const view = useUi().breakthrough
      if (!usePlayer().tribRun && view?.tribulation) {
        playSfx('tribulation')
        playSfx(view.ok ? 'breakthroughOk' : 'breakthroughFail')
      }
      return { ok: true, result: { id } }
    }
  },
  'audio.sfx': {
    shards: [],
    failTone: 'silent',
    run: (a) => {
      const id = str(a.id)
      if (!(id in SFX_DEFS)) return { ok: false, reason: 'unknown_sfx' }
      playSfx(id as SfxId)
      return { ok: true, result: true }
    }
  },
  'settings.set': {
    shards: ['settings'],
    run: (a) => {
      const key = str(a.key)
      const s = useSettings()
      const player = usePlayer()
      switch (key) {
        case 'reduceFx': s.reduceFx = !!a.v; break
        case 'sfxOn':
          s.sfxOn = !!a.v
          // 打开时试听一声(与设置页同一手势路径)
          if (s.sfxOn) playSfx('click')
          break
        case 'sfxVol': s.sfxVol = Math.max(0, Math.min(2, int(a.v, s.sfxVol))); break
        case 'bgmOn':
          s.bgmOn = !!a.v
          if (s.bgmOn) setBgm(sceneForRoute('home', player.major))
          else stopBgm()
          break
        case 'bgmVol': s.bgmVol = Math.max(0, Math.min(2, int(a.v, s.bgmVol))); break
        case 'autoSave': s.autoSave = !!a.v; break
        case 'autoSaveSec': {
          const n = int(a.v, 15)
          if (![10, 15, 30, 60].includes(n)) return { ok: false, reason: 'bad_args' }
          s.autoSaveSec = n
          break
        }
        case 'autoConfirmEvent': s.autoConfirmEvent = !!a.v; break
        default:
          return { ok: false, reason: 'bad_args' }
      }
      return { ok: true, result: { key } }
    }
  },
  'splash.seen': {
    shards: [],
    run: () => {
      // 与 App.vue 的 SPLASH_KEY 同一格;受限环境存不下也无妨(顶多下次再放一遍)
      try { sessionStorage.setItem('guixu.splashSeen', '1') } catch { /* 存不下就算了 */ }
      return { ok: true, result: true }
    }
  }
} as Record<string, Spec>)

/** 白名单命令 id(冻结顺序,供文档与接线守卫比对) */
export const COMMAND_IDS: string[] = Object.keys(REGISTRY).sort()

/**
 * 执行一条白名单命令。
 *
 * `now` 由调用方给(桥用 Date.now,测试钉死),让「成熟/日限/周限」这类
 * 时间判定在两条路径下读到同一个数。
 */
export function runCommand(name: string, args: Args, now: number): CommandResult {
  const spec = REGISTRY[name]
  if (!spec) {
    return { ok: false, command: String(name ?? ''), reason: 'unknown_action', result: null, toasts: [] }
  }
  const ui = useUi()
  // 用 id 而不是下标:toasts 超过上限会从头部裁掉,下标会错位
  const lastId = ui.toasts.reduce((a, t) => Math.max(a, t.id), 0)
  let out: { ok: boolean; reason?: string; result?: unknown }
  try {
    out = spec.run(args ?? {}, now)
  } catch (e) {
    out = { ok: false, reason: e instanceof Error && e.message ? e.message : 'action_failed' }
  }
  if (out.ok && spec.okToast) {
    const t = spec.okToast(args ?? {}, out.result ?? null)
    if (t) ui.toast(t.text, t.tone)
  }
  if (!out.ok && spec.failTone !== 'silent' && out.reason) {
    ui.toast(out.reason, spec.failTone ?? 'bad')
  }
  const toasts = ui.toasts.filter((t) => t.id > lastId).map((t) => ({ text: t.text, tone: t.tone }))
  return {
    ok: !!out.ok,
    command: name,
    reason: out.reason ?? '',
    result: out.result ?? null,
    toasts
  }
}
