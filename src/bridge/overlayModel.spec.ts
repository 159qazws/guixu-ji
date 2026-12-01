import { beforeEach, describe, expect, it } from 'vitest'
import {
  buildOverlayModel, resetGuideTab, setGuideTab,
  OVERLAY_KEYS, OVERLAY_ITEM_KEYS, OVERLAY_CHOICE_KEYS, OVERLAY_VERSION, SPLASH_DURATION_MS
} from './overlayModel'
import { useUi } from '@/stores/ui'
import { usePlayer } from '@/stores/player'
import { useSettings } from '@/stores/settings'
import { useAdventure } from '@/stores/adventure'
import { EVENTS } from '@/data/events'
import { STORY } from '@/data/story'
import { gn } from '@/utils/gnum'
import { freshStores } from '@/utils/test-setup'
import type { TribRunState } from '@/core/tribulationRun'
import { currentLessonOf, nextLessonOf } from '@/core/realmChapter'

/**
 * Phase 5:弹层只读视图的契约。
 *
 * 守三件事:
 *  · **字段集冻结** —— Godot 侧按固定键取,少一个键就是静默空白;
 *  · **优先级如实** —— 弹层顺序与 App.vue 的挂载顺序一致,栈顶才是该画的;
 *  · **不结算** —— 构建视图本身不改任何 store(命令才改)。
 */

// node 环境没有 sessionStorage(开屏「已看」标记走的就是它),补一份内存实现
const g = globalThis as Record<string, unknown>
if (!g.sessionStorage) {
  const m = new Map<string, string>()
  Object.defineProperty(g, 'sessionStorage', {
    value: {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => m.set(k, String(v)),
      removeItem: (k: string) => m.delete(k),
      clear: () => m.clear()
    },
    configurable: true,
    writable: true
  })
}

function itemOf(kind: string) {
  return buildOverlayModel().overlays.find((x) => x.kind === kind)
}

beforeEach(() => {
  freshStores()
  ;(globalThis as unknown as { sessionStorage?: { clear: () => void } }).sessionStorage?.clear?.()
  resetGuideTab()
})

describe('弹层视图', () => {
  it('顶层字段与版本号冻结', () => {
    const m = buildOverlayModel()
    expect(m.v).toBe(OVERLAY_VERSION)
    expect(Object.keys(m).sort()).toEqual(OVERLAY_KEYS)
    expect(m.reduceFx).toBe(false)
    expect(m.overlays).toEqual([])
    expect(m.pause).toEqual({ ok: true, reason: '', hint: '' })
  })

  it('每层字段集定值,选项也定值', () => {
    useUi().pushStory([STORY[0].id])
    const m = buildOverlayModel()
    const item = m.overlays[m.overlays.length - 1]
    expect(Object.keys(item).sort()).toEqual(OVERLAY_ITEM_KEYS)
    for (const c of item.choices) {
      expect(Object.keys(c).sort()).toEqual(OVERLAY_CHOICE_KEYS)
      expect(typeof c.args).toBe('string')
      expect(() => JSON.parse(c.args) as unknown).not.toThrow()
    }
  })

  it('栈序与 App.vue 挂载顺序一致:剧情压过结算', () => {
    useUi().settlement = {
      startedAt: 0, seconds: 600, capSeconds: 7200, battles: 3, wins: 2,
      events: 0, stone: gn(10), exp: gn(100), equipmentCount: 0, pillCount: 0,
      herb: 0, ore: 0
    }
    useUi().pushStory([STORY[0].id])
    const m = buildOverlayModel()
    expect(m.overlays.map((x) => x.kind)).toEqual(['story', 'settlement'])
    // 强制浮层期间暂停菜单必须被闸住
    expect(m.pause.ok).toBe(false)
  })

  it('开局无强制浮层时暂停菜单可开', () => {
    expect(buildOverlayModel().pause).toEqual({ ok: true, reason: '', hint: '' })
  })

  it('际遇选项按灵石余额置灰', () => {
    // 挑一条花费高于初始灵石(20)的际遇,选项才会真的置灰
    const ev = EVENTS.find((e) => (e.choices ?? []).some((c) => (c.cost?.stone ?? 0) > 100))
    expect(ev, '数据里应至少有一条带灵石消耗的际遇').toBeTruthy()
    useAdventure().pendingEventId = ev!.id
    const item = itemOf('event')!
    expect(item.closable).toBe(false)
    const i = ev!.choices.findIndex((c) => (c.cost?.stone ?? 0) > 100)
    expect(item.choices[i].disabled).toBe(true)
    expect(item.choices[i].args).toBe(JSON.stringify({ index: i }))
  })

  it('剧情用 data 表逐字,且 Esc 可走「继续」', () => {
    const beat = STORY[0]
    useUi().pushStory([beat.id])
    const item = itemOf('story')!
    expect(item.title).toBe(beat.title)
    expect(item.lines).toEqual(beat.lines)
    expect(item.closable).toBe(true)
    expect(item.choices.map((c) => c.command)).toContain(
      beat.choices?.length ? 'story.choose' : 'story.next'
    )
  })

  it('劫中不可收窗:进行态 closable=false,结算态=true', () => {
    const player = usePlayer()
    player.tribRun = {
      fromMajor: 1, kindId: 'k1', augmentId: '', waves: 3,
      poolInit: 1, resist: 0, regenFrac: 0, noise: [0, 0, 0],
      cursor: 0, pool: 0.8, minPool: 0.8, idleWaves: 1,
      lines: [], trace: [], uses: {}, done: false, survived: false, yielded: false,
      qiPaid: 0, yuanPaid: 0
    } as TribRunState
    let item = itemOf('breakthrough')!
    expect(item.closable).toBe(false)
    expect(item.choices.length).toBeGreaterThan(0)

    player.tribRun = null
    useUi().breakthrough = { majorStep: true, ok: true, rate: 0.6, targetName: '筑基' }
    item = itemOf('breakthrough')!
    expect(item.closable).toBe(true)
    expect(item.choices[0].command).toBe('overlay.close')
  })

  it('破境成功念出本境解锁,失败念下一境将开 —— 让「开了哪扇门」看得见', () => {
    const player = usePlayer()
    player.major = 2 // 金丹:本境解锁 cave_furnace + tianji
    player.tribRun = null

    // 成功:报这一境新开的门(名字 + 去处),文案取自 data/realmUnlocks 单一出口
    useUi().breakthrough = { majorStep: true, ok: true, rate: 0.8, targetName: '金丹' }
    const okItem = itemOf('breakthrough')!
    const okLines = okItem.lines.filter((l) => l.startsWith('解锁:'))
    expect(okLines, '成功时必须念出本境解锁').toEqual(['解锁:炼丹炉(洞府)', '解锁:天机阁(坊市 · 天机阁)'])

    // 失败:不装作已经拿到,改报「下一境将开」;major 未晋级,推的是 major+1
    useUi().breakthrough = { majorStep: true, ok: false, rate: 0.3, targetName: '金丹' }
    const badItem = itemOf('breakthrough')!
    expect(badItem.lines.some((l) => l.startsWith('解锁:'))).toBe(false)
    expect(badItem.lines.filter((l) => l.startsWith('下一境将开:'))).toEqual(['下一境将开:宗门(宗门)'])
  })

  it('破境成功报本境主课,失败报下一境主课 —— 与 BreakthroughDialog 同源', () => {
    const player = usePlayer()
    player.major = 2 // 金丹
    player.tribRun = null

    useUi().breakthrough = { majorStep: true, ok: true, rate: 0.8, targetName: '金丹' }
    const okLines = itemOf('breakthrough')!.lines
    const curLesson = currentLessonOf(2)
    expect(okLines, '成功时必须报本境主课').toContain(`本境主课:${curLesson.name}`)

    useUi().breakthrough = { majorStep: true, ok: false, rate: 0.3, targetName: '金丹' }
    const badLines = itemOf('breakthrough')!.lines
    expect(badLines.some((l) => l.startsWith('本境主课:'))).toBe(false)
    const nextLesson = nextLessonOf(2)!
    expect(badLines, '失败时改报下一境主课').toContain(`下一境主课:${nextLesson.lessonName}`)
  })

  it('已至大罗:没有下一境,失败时不硬凑预告', () => {
    const player = usePlayer()
    player.major = 11 // MAX_MAJOR
    player.tribRun = null
    useUi().breakthrough = { majorStep: true, ok: false, rate: 0.2, targetName: '大罗' }
    const item = itemOf('breakthrough')!
    expect(item.lines.some((l) => l.startsWith('下一境将开:'))).toBe(false)
  })

  it('设置视图与 store 同源,减动效写进顶层', () => {
    const s = useSettings()
    s.reduceFx = true
    const m = buildOverlayModel()
    expect(m.reduceFx).toBe(true)
    expect(m.prefs.reduceFx).toBe(true)
    expect(m.audio.sfxVol).toBe(s.sfxVol)
    expect(m.audio.sfxVolLabels.length).toBeGreaterThan(0)
  })

  it('开屏未看时 seen=false,看过一眼就翻成 true', () => {
    expect(buildOverlayModel().splash.seen).toBe(false)
    sessionStorage.setItem('guixu.splashSeen', '1')
    const sp = buildOverlayModel().splash
    expect(sp.seen).toBe(true)
    expect(sp.durationMs).toBe(SPLASH_DURATION_MS)
    expect(sp.title.length).toBeGreaterThan(0)
  })

  it('指引四栏:正文由 data/guide 直出,切换不改任何存档', () => {
    useUi().openGuide('')
    const before = localStorage.getItem('guixu.settings')
    const a = buildOverlayModel().guide
    expect(a.tab).toBe('get')
    expect(a.tabs.map((t) => t.key)).toEqual(['get', 'tips', 'item', 'legend'])
    setGuideTab('legend')
    const b = itemOf('guide')!
    expect(b.lines.length).toBeGreaterThan(0)
    expect(localStorage.getItem('guixu.settings')).toBe(before)
  })
})
