import {
  PIXEL_QUEST_ACT2,
  PIXEL_QUEST_ACTS,
  PIXEL_QUEST_COLS,
  PIXEL_QUEST_ROWS,
  type PixelQuestAct,
  type PixelQuestItem,
  type PixelQuestTile
} from '@/data/pixelQuest'

/** 荒驿灯火 · 纯状态机。UI 只读 state、只传移动/交互意图，不自己算阶段。 */
export type PixelQuestPhase = 'idle' | 'quest' | 'done'

export interface PixelQuestState {
  act: PixelQuestAct
  x: number
  y: number
  phase: PixelQuestPhase
  collected: string[]
  lampLit: boolean
  lampsLit: number
  /** 雨夜专用:被积水打湿的灯油盏数,烘干后归零;其它幕恒为 0 */
  wetOils: number
  /** 雨夜专用:手里没有干油时又踩进积水的次数,只喂氛围,不扣东西 */
  gusts: number
  message: string
}

export type PixelQuestActionKind = 'talk' | 'pick' | 'light' | 'none'

export interface PixelQuestAction {
  kind: PixelQuestActionKind
  label: string
  hint: string
  disabled?: boolean
  reason?: string
}

export interface PixelQuestStepResult {
  ok: boolean
  state: PixelQuestState
  reason?: string
}

export interface PixelQuestMove {
  x: number
  y: number
}

function inside(x: number, y: number): boolean {
  return x >= 0 && x < PIXEL_QUEST_COLS && y >= 0 && y < PIXEL_QUEST_ROWS
}

function configFor(act: PixelQuestAct) {
  return PIXEL_QUEST_ACTS[act]
}

/** 地图外返回 null；调用方必须自己处理 null，不能当成可走。 */
export function tileAt(x: number, y: number, act: PixelQuestAct = 1): PixelQuestTile | null {
  if (!inside(x, y)) return null
  return configFor(act).map[y]?.[x] ?? null
}

/** 水、树、石、NPC、灯台都挡路；天晶碎片/灯油/火炭格本身可站。 */
export function isWalkableTile(tile: PixelQuestTile | null): boolean {
  return tile === 'path' || tile === 'grass' || tile === 'crystal' || tile === 'oil' || tile === 'ember'
}

export function canStandAt(x: number, y: number, act: PixelQuestAct = 1): boolean {
  return isWalkableTile(tileAt(x, y, act))
}

function manhattan(a: PixelQuestMove, b: PixelQuestMove): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y)
}

function adjacentTo(state: PixelQuestState, point: PixelQuestMove): boolean {
  return manhattan(state, point) === 1
}

export function itemAt(x: number, y: number, act: PixelQuestAct = 1): PixelQuestItem | undefined {
  return configFor(act).items.find((item) => item.x === x && item.y === y)
}

/** 兼容第一夜旧测试与旧调用：act1 的碎片。 */
export function crystalAt(x: number, y: number) {
  return itemAt(x, y, 1)
}

export function itemUnderfoot(state: PixelQuestState) {
  return itemAt(state.x, state.y, state.act)
}

export function collectedCount(state: PixelQuestState): number {
  return state.collected.length
}

export function remainingItems(state: PixelQuestState): number {
  return Math.max(0, configFor(state.act).items.length - state.collected.length)
}

/** 手里还能用的干灯油盏数(雨夜被积水打湿的不算);其它幕等于已拾数。 */
export function dryOilCount(state: PixelQuestState): number {
  return Math.max(0, state.collected.length - state.wetOils)
}

/** 兼容第一夜旧测试与旧调用。 */
export function remainingCrystals(state: PixelQuestState): number {
  return remainingItems(state)
}

export function createPixelQuestState(act: PixelQuestAct = 1): PixelQuestState {
  const cfg = PIXEL_QUEST_ACTS[act]
  return {
    act,
    x: cfg.start.x,
    y: cfg.start.y,
    phase: 'idle',
    collected: [],
    lampLit: false,
    lampsLit: 0,
    wetOils: 0,
    gusts: 0,
    message: cfg.text.intro
  }
}

export function resetPixelQuestState(): PixelQuestState {
  return createPixelQuestState()
}

/** 第一盏灯亮后进入第二夜；只在 act1 done 时可调用。 */
export function startSecondAct(state: PixelQuestState): PixelQuestStepResult {
  if (state.act !== 1) return { ok: false, state, reason: '已经在第二夜了。' }
  if (state.phase !== 'done' || !state.lampLit) {
    return { ok: false, state, reason: '第一盏灯还没亮。' }
  }
  const act = PIXEL_QUEST_ACT2
  return {
    ok: true,
    state: {
      ...state,
      act: 2,
      x: act.start.x,
      y: act.start.y,
      phase: 'idle',
      collected: [],
      lampLit: false,
      lampsLit: Math.max(1, state.lampsLit),
      wetOils: 0,
      gusts: 0,
      message: act.text.intro
    }
  }
}

/** 雪灯亮后进入风雪加大变体；只在 act3 done 时可调用。 */
export function startSnowPlus(state: PixelQuestState): PixelQuestStepResult {
  if (state.act !== 3) return { ok: false, state, reason: '只有雪灯夜能加大风雪。' }
  if (state.phase !== 'done' || !state.lampLit) {
    return { ok: false, state, reason: '雪灯还没亮。' }
  }
  return {
    ok: true,
    state: createPixelQuestState(4)
  }
}

function withMessage(state: PixelQuestState, message: string): PixelQuestState {
  return { ...state, message }
}

/** 一步一格；不自动拾取，必须按「拾取」才算。 */
export function movePixelQuest(state: PixelQuestState, dx: number, dy: number): PixelQuestStepResult {
  const cfg = configFor(state.act)
  if (state.phase === 'done') {
    return {
      ok: false,
      state,
      reason: state.act === 1 ? '第一盏灯已亮，可以续第二盏。' : state.act === 2 ? '双灯已亮，梦该醒了。' : state.act === 3 ? '雪灯已亮，这一夜过去了。' : state.act === 4 ? '风雪灯已亮，风再大也吹不灭。' : '雨灯已亮，雨声还在。'
    }
  }
  const nx = state.x + dx
  const ny = state.y + dy
  if (!inside(nx, ny)) return { ok: false, state, reason: '已到荒驿边界。' }
  if (!canStandAt(nx, ny, state.act)) return { ok: false, state, reason: '这一格走不过去。' }

  const next: PixelQuestState = { ...state, x: nx, y: ny }
  // 雨夜:积水打湿一盏干灯油;干处一站就烘回来。先于拾取提示,否则灶边/檐下会被「脚边有油」吞掉。
  const drySpot = cfg.drySpots?.find((s) => s.x === nx && s.y === ny)
  if (drySpot && next.wetOils > 0) {
    return { ok: true, state: withMessage({ ...next, wetOils: 0 }, cfg.text.dried ?? '灯油又干了。') }
  }
  const wetSpot = cfg.wetSpots?.find((s) => s.x === nx && s.y === ny)
  if (wetSpot && next.phase === 'quest') {
    if (dryOilCount(next) > 0) {
      return { ok: true, state: withMessage({ ...next, wetOils: next.wetOils + 1 }, cfg.text.splash ?? '灯油被打湿了一盏。') }
    }
    // 手里已经没有干油,再踩水不扣东西:只让雨紧一阵,提醒这一夜还在下。
    return { ok: true, state: withMessage({ ...next, gusts: next.gusts + 1 }, cfg.text.gust ?? '雨又紧了一阵。') }
  }
  const item = itemAt(nx, ny, state.act)
  if (item && next.phase === 'quest' && !next.collected.includes(item.id)) {
    return { ok: true, state: withMessage(next, cfg.text.itemUnderfootHint) }
  }
  if (next.phase === 'idle' && adjacentTo(next, cfg.npc)) {
    return { ok: true, state: withMessage(next, `${cfg.npcName}抬起头。`) }
  }
  if (next.phase === 'quest' && adjacentTo(next, cfg.lamp)) {
    return { ok: true, state: withMessage(next, cfg.text.lampHint) }
  }
  return { ok: true, state: withMessage(next, '夜风穿过荒驿。') }
}

/** 当前能做什么：对话 / 拾取 / 点灯 / 无事。禁用时给一句人话原因。 */
export function actionFor(state: PixelQuestState): PixelQuestAction {
  const cfg = configFor(state.act)
  if (state.phase === 'done') {
    if (state.act === 1) return { kind: 'none', label: '第一盏灯已亮', hint: '可以续第二盏，也可以离开。' }
    if (state.act === 2) return { kind: 'none', label: '双灯已亮', hint: '这一夜已经过去了。' }
    if (state.act === 4) return { kind: 'none', label: '风雪灯已亮', hint: '风再大，灯下也站得住。' }
    if (state.act === 5) return { kind: 'none', label: '雨灯已亮', hint: '雨还在下，檐下这一小块是干的。' }
    return { kind: 'none', label: '雪灯已亮', hint: '雪夜到这里就够了。' }
  }
  if (state.phase === 'idle') {
    if (adjacentTo(state, cfg.npc)) {
      return { kind: 'talk', label: '对话', hint: `${cfg.npcName}守着${cfg.lampName}。` }
    }
    return { kind: 'none', label: `走近${cfg.npcName}`, hint: `${cfg.npcName}在灯下。` }
  }

  const item = itemUnderfoot(state)
  if (item && !state.collected.includes(item.id)) {
    return { kind: 'pick', label: '拾取', hint: `${item.label}的${cfg.itemName}。` }
  }

  if (adjacentTo(state, cfg.lamp)) {
    const left = remainingItems(state)
    if (state.act === 5) {
      const dry = dryOilCount(state)
      const missing = cfg.items.length - dry
      if (missing > 0) {
        const tail = state.wetOils > 0 ? cfg.text.wetTail?.(state.wetOils) ?? '' : ''
        return {
          kind: 'light',
          label: '点灯',
          hint: `${cfg.items.length}${cfg.itemUnit}${cfg.itemName}齐了才能点灯。`,
          disabled: true,
          reason: `${cfg.text.lampShort(missing)}${tail}`
        }
      }
    }
    if (left > 0) {
      return {
        kind: 'light',
        label: '点灯',
        hint: `${cfg.items.length}${cfg.itemUnit}${cfg.itemName}齐了才能点灯。`,
        disabled: true,
        reason: cfg.text.lampShort(left)
      }
    }
    return { kind: 'light', label: '点灯', hint: cfg.text.lampHint }
  }

  if (adjacentTo(state, cfg.npc)) {
    return { kind: 'talk', label: '问灯', hint: `${cfg.npcName}知道${cfg.itemName}在哪。` }
  }
  return { kind: 'none', label: '继续走', hint: cfg.text.walkHint }
}

/** 交互：只推进阶段 / 计数 / 点灯，不发任何资源、不写任何存档。 */
export function interactPixelQuest(state: PixelQuestState): PixelQuestStepResult {
  const cfg = configFor(state.act)
  const action = actionFor(state)
  if (action.kind === 'none') return { ok: false, state, reason: action.hint }
  if (action.disabled) return { ok: false, state, reason: action.reason ?? action.hint }

  if (action.kind === 'talk') {
    if (state.phase === 'idle') {
      return { ok: true, state: { ...state, phase: 'quest', message: cfg.text.quest } }
    }
    return { ok: true, state: withMessage(state, cfg.text.questRepeat) }
  }

  if (action.kind === 'pick') {
    const item = itemUnderfoot(state)
    if (!item || state.collected.includes(item.id)) {
      return { ok: false, state, reason: `这里已经没有${cfg.itemName}了。` }
    }
    const collected = [...state.collected, item.id]
    const all = collected.length >= cfg.items.length
    return {
      ok: true,
      state: {
        ...state,
        collected,
        message: all ? cfg.text.pickAll : cfg.text.pick
      }
    }
  }

  if (action.kind === 'light') {
    const left = remainingItems(state)
    if (left > 0) {
      return { ok: false, state, reason: cfg.text.lampShort(left) }
    }
    if (state.act === 5 && dryOilCount(state) < cfg.items.length) {
      const missing = cfg.items.length - dryOilCount(state)
      const tail = state.wetOils > 0 ? cfg.text.wetTail?.(state.wetOils) ?? '' : ''
      return { ok: false, state, reason: `${cfg.text.lampShort(missing)}${tail}` }
    }
    return {
      ok: true,
      state: {
        ...state,
        phase: 'done',
        lampLit: true,
        lampsLit: state.act === 1 ? 1 : state.act === 2 ? 2 : 1,
        message: cfg.text.light
      }
    }
  }

  return { ok: false, state, reason: '此刻无事可做。' }
}

/** 当前这一盏灯是否已亮；第一夜结束时即为 true。 */
export function isPixelQuestDone(state: PixelQuestState): boolean {
  return state.phase === 'done' && state.lampLit
}

/** 双灯 2/2 或独立雪灯/风雪灯 1/1，才算这一局结束。 */
export function isPixelQuestFinalDone(state: PixelQuestState): boolean {
  if (!isPixelQuestDone(state)) return false
  if (state.act === 2) return state.lampsLit >= 2
  if (state.act === 3 || state.act === 4 || state.act === 5) return state.lampsLit >= 1
  return false
}
