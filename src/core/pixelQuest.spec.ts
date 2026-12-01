import { describe, expect, it } from 'vitest'
import {
  actionFor,
  canStandAt,
  collectedCount,
  createPixelQuestState,
  crystalAt,
  dryOilCount,
  interactPixelQuest,
  isPixelQuestDone,
  isPixelQuestFinalDone,
  itemAt,
  movePixelQuest,
  remainingCrystals,
  remainingItems,
  resetPixelQuestState,
  startSecondAct,
  startSnowPlus,
  tileAt,
  type PixelQuestState
} from './pixelQuest'
import {
  PIXEL_QUEST_ACT2_ITEMS,
  PIXEL_QUEST_ACT2_LAMP,
  PIXEL_QUEST_ACT2_MAP,
  PIXEL_QUEST_ACT2_NPC,
  PIXEL_QUEST_ACT3_ITEMS,
  PIXEL_QUEST_ACT3_MAP,
  PIXEL_QUEST_ACT3,
  PIXEL_QUEST_ACT4_ITEMS,
  PIXEL_QUEST_ACT4,
  PIXEL_QUEST_ACT5_ITEMS,
  PIXEL_QUEST_ACT5,
  PIXEL_QUEST_CRYSTALS,
  PIXEL_QUEST_LAMP,
  PIXEL_QUEST_MAP,
  PIXEL_QUEST_NPC
} from '@/data/pixelQuest'

function go(state: PixelQuestState, dx: number, dy: number): PixelQuestState {
  const r = movePixelQuest(state, dx, dy)
  if (!r.ok) throw new Error(r.reason)
  return r.state
}

function talk(state: PixelQuestState): PixelQuestState {
  const r = interactPixelQuest(state)
  if (!r.ok) throw new Error(r.reason)
  return r.state
}

/** 从起点走到左碎片；这条路径也顺便守住地图连通性。 */
function toLeftCrystal(state: PixelQuestState): PixelQuestState {
  let s = go(state, -1, 0) // 3,1
  s = go(s, 0, 1) // 3,2
  s = go(s, -1, 0) // 2,2
  return s
}

function toLamp(state: PixelQuestState): PixelQuestState {
  let s = go(state, -1, 0) // 5,2
  s = go(s, 0, 1) // 5,3
  s = go(s, 0, 1) // 5,4
  s = go(s, 0, 1) // 5,5
  s = go(s, -1, 0) // 4,5
  return s
}

function withAllCrystals(): PixelQuestState {
  let s = talk(createPixelQuestState())
  s = go(s, -1, 0) // 3,1
  s = go(s, 0, 1) // 3,2
  s = go(s, -1, 0) // 2,2
  s = talk(s) // 左碎片
  s = go(s, 1, 0) // 3,2
  s = go(s, 0, 1) // 3,3
  s = go(s, 0, 1) // 3,4
  s = go(s, 0, 1) // 3,5
  s = go(s, -1, 0) // 2,5
  s = talk(s) // 下碎片
  s = go(s, 1, 0) // 3,5
  s = go(s, 1, 0) // 4,5
  s = go(s, 1, 0) // 5,5
  s = go(s, 0, -1) // 5,4
  s = go(s, 0, -1) // 5,3
  s = go(s, 0, -1) // 5,2
  s = go(s, 1, 0) // 6,2
  s = talk(s) // 右碎片
  return s
}

function afterFirstLamp(): PixelQuestState {
  return interactPixelQuest(toLamp(withAllCrystals())).state
}

function toAct2(): PixelQuestState {
  const r = startSecondAct(afterFirstLamp())
  if (!r.ok) throw new Error(r.reason)
  return r.state
}

function toAct2Lamp(state: PixelQuestState): PixelQuestState {
  let s = go(state, -1, 0) // 5,2
  s = go(s, 0, 1) // 5,3
  s = go(s, 0, 1) // 5,4
  s = go(s, 0, 1) // 5,5
  s = go(s, -1, 0) // 4,5
  return s
}

function toAct2LampFromStart(state: PixelQuestState): PixelQuestState {
  let s = go(state, -1, 0) // 3,1
  s = go(s, 0, 1) // 3,2
  s = go(s, 0, 1) // 3,3
  s = go(s, 0, 1) // 3,4
  s = go(s, 0, 1) // 3,5
  s = go(s, 1, 0) // 4,5
  return s
}

function withAllOils(): PixelQuestState {
  let s = talk(toAct2())
  s = toLeftCrystal(s) // 2,2 灯油
  s = talk(s)
  s = go(s, 1, 0) // 3,2
  s = go(s, 0, 1) // 3,3
  s = go(s, 0, 1) // 3,4
  s = go(s, 0, 1) // 3,5
  s = go(s, 1, 0) // 4,5
  s = go(s, 1, 0) // 5,5
  s = go(s, 1, 0) // 6,5 灯油
  s = talk(s)
  s = go(s, -1, 0) // 5,5
  s = go(s, 0, -1) // 5,4
  s = go(s, 0, -1) // 5,3
  s = go(s, 0, -1) // 5,2
  s = go(s, 1, 0) // 6,2 灯油
  s = talk(s)
  return s
}

function toAct3LeftEmber(state: PixelQuestState): PixelQuestState {
  let s = go(state, -1, 0) // 3,1
  s = go(s, 0, 1) // 3,2
  s = go(s, 0, 1) // 3,3
  s = go(s, 0, 1) // 3,4
  s = go(s, -1, 0) // 2,4
  return s
}

function toAct3LampFromRight(state: PixelQuestState): PixelQuestState {
  let s = go(state, -1, 0) // 5,4
  s = go(s, -1, 0) // 4,4
  s = go(s, 0, 1) // 4,5
  return s
}

function toAct3LampFromStart(state: PixelQuestState): PixelQuestState {
  let s = go(state, 1, 0) // 5,1
  s = go(s, 0, 1) // 5,2
  s = go(s, 0, 1) // 5,3
  s = go(s, 0, 1) // 5,4
  s = go(s, 0, 1) // 5,5
  s = go(s, -1, 0) // 4,5
  return s
}

function toAct4LampFromStart(state: PixelQuestState): PixelQuestState {
  let s = go(state, -1, 0) // 3,1
  s = go(s, 0, 1) // 3,2
  s = go(s, 0, 1) // 3,3
  s = go(s, 0, 1) // 3,4
  s = go(s, 0, 1) // 3,5（灯前雪窝，路过不拾）
  s = go(s, 1, 0) // 4,5
  return s
}

function withAllEmbers(): PixelQuestState {
  let s = talk(createPixelQuestState(3))
  s = toAct3LeftEmber(s)
  s = talk(s)
  s = go(s, 1, 0) // 3,4
  s = go(s, 1, 0) // 4,4
  s = go(s, 1, 0) // 5,4
  s = go(s, 1, 0) // 6,4 火炭
  s = talk(s)
  s = toAct3LampFromRight(s)
  return s
}

function withAllPlusEmbers(): PixelQuestState {
  let s = talk(createPixelQuestState(4))
  s = toAct3LeftEmber(s) // 2,4 火炭
  s = talk(s)
  s = go(s, 1, 0) // 3,4
  s = go(s, 1, 0) // 4,4
  s = go(s, 1, 0) // 5,4
  s = go(s, 1, 0) // 6,4 火炭
  s = talk(s)
  s = go(s, -1, 0) // 5,4
  s = go(s, -1, 0) // 4,4
  s = go(s, 0, 1) // 4,5
  s = go(s, -1, 0) // 3,5 灯前雪窝
  s = talk(s)
  s = go(s, 1, 0) // 4,5，灯旁
  return s
}

describe('荒驿灯火 · 纯状态机', () => {
  it('地图为 9×7，起点可站，提灯人/灯台在固定坐标', () => {
    expect(PIXEL_QUEST_MAP).toHaveLength(7)
    expect(PIXEL_QUEST_MAP[0]).toHaveLength(9)
    expect(tileAt(4, 1)).toBe('path')
    expect(tileAt(PIXEL_QUEST_NPC.x, PIXEL_QUEST_NPC.y)).toBe('npc')
    expect(tileAt(PIXEL_QUEST_LAMP.x, PIXEL_QUEST_LAMP.y)).toBe('lamp')
    expect(PIXEL_QUEST_CRYSTALS).toHaveLength(3)
  })

  it('起点就在提灯人旁边，开局可对话', () => {
    const s = createPixelQuestState()
    expect(actionFor(s)).toMatchObject({ kind: 'talk', label: '对话' })
  })

  it('地图外返回 null，不能站', () => {
    expect(tileAt(-1, 0)).toBeNull()
    expect(tileAt(0, -1)).toBeNull()
    expect(tileAt(9, 0)).toBeNull()
    expect(tileAt(0, 7)).toBeNull()
    expect(canStandAt(99, 99)).toBe(false)
  })

  it('水、树、石不可走；草与驿道可走', () => {
    expect(tileAt(1, 3)).toBe('water')
    expect(canStandAt(1, 3)).toBe(false)
    expect(canStandAt(0, 0)).toBe(false)
    expect(canStandAt(0, 4)).toBe(false)
    expect(canStandAt(1, 1)).toBe(true)
    expect(canStandAt(3, 1)).toBe(true)
  })

  it('越界移动被拒绝，状态不变', () => {
    const s = { ...createPixelQuestState(), x: 0, y: 1 }
    const r = movePixelQuest(s, -1, 0)
    expect(r.ok).toBe(false)
    expect(r.state).toBe(s)
    expect(r.reason).toContain('边界')
  })

  it('走进树/石/提灯人/灯台被拒绝，状态不变', () => {
    const s = createPixelQuestState()
    expect(movePixelQuest(s, 0, 1).ok).toBe(false) // 4,2 提灯人
    expect(movePixelQuest({ ...s, x: 1, y: 1 }, -1, 0).ok).toBe(false) // 0,1 树
    expect(movePixelQuest({ ...s, x: 1, y: 4 }, -1, 0).ok).toBe(false) // 0,4 石
    expect(movePixelQuest({ ...s, x: 4, y: 5 }, 0, 1).ok).toBe(false) // 4,6 灯台
  })

  it('接任务后回提灯人身边是「问灯」，只复述提示不重置进度', () => {
    let s = talk(createPixelQuestState())
    s = go(s, 1, 0) // 5,1
    s = go(s, 0, 1) // 5,2
    s = go(s, 0, -1) // 5,1
    s = go(s, -1, 0) // 4,1
    expect(actionFor(s)).toMatchObject({ kind: 'talk', label: '问灯' })
    const r = interactPixelQuest(s)
    expect(r.ok).toBe(true)
    expect(r.state.phase).toBe('quest')
    expect(r.state.message).toContain('一枚在林')
    expect(collectedCount(r.state)).toBe(0)
  })

  it('对话后进入接任务阶段，重复对话不重复推进', () => {
    const s = talk(createPixelQuestState())
    expect(s.phase).toBe('quest')
    expect(s.message).toContain('三枚天晶碎片')
    const again = talk(s)
    expect(again.phase).toBe('quest')
    expect(again.message).toContain('一枚在林')
  })

  it('接任务前踩到碎片也不能拾取', () => {
    let s = createPixelQuestState()
    s = go(s, -1, 0)
    s = go(s, 0, 1)
    s = go(s, -1, 0)
    expect(crystalAt(s.x, s.y)?.id).toBe('c_left')
    expect(s.phase).toBe('idle')
    expect(actionFor(s).kind).toBe('none')
    expect(interactPixelQuest(s).ok).toBe(false)
    expect(collectedCount(s)).toBe(0)
  })

  it('接任务后走到碎片格只提示，不自动拾取', () => {
    let s = talk(createPixelQuestState())
    s = toLeftCrystal(s)
    expect(s.message).toContain('发亮')
    expect(collectedCount(s)).toBe(0)
    expect(actionFor(s)).toMatchObject({ kind: 'pick', label: '拾取' })
  })

  it('拾取一枚后计数 +1，重复拾取被拒绝', () => {
    let s = talk(createPixelQuestState())
    s = toLeftCrystal(s)
    s = talk(s)
    expect(collectedCount(s)).toBe(1)
    expect(s.collected).toEqual(['c_left'])
    expect(s.message).toBe('拾得一枚天晶碎片。')
    expect(interactPixelQuest(s).ok).toBe(false)
    expect(collectedCount(s)).toBe(1)
  })

  it('三枚碎片齐后提示回去点灯', () => {
    const s = withAllCrystals()
    expect(collectedCount(s)).toBe(3)
    expect(s.message).toContain('三枚齐了')
    expect(actionFor(toLamp(s))).toMatchObject({ kind: 'light', label: '点灯' })
  })

  it('碎片未齐时点灯禁用，并报还差几枚', () => {
    let s = talk(createPixelQuestState())
    s = go(s, -1, 0) // 3,1
    s = go(s, 0, 1) // 3,2
    s = go(s, 0, 1) // 3,3
    s = go(s, 0, 1) // 3,4
    s = go(s, 0, 1) // 3,5
    s = go(s, 1, 0) // 4,5
    const a = actionFor(s)
    expect(a).toMatchObject({ kind: 'light', label: '点灯', disabled: true })
    expect(a.reason).toContain('还差 3 枚')
    expect(interactPixelQuest(s).ok).toBe(false)
  })

  it('离灯台远时没有点灯动作', () => {
    const s = createPixelQuestState()
    expect(actionFor(s).kind).toBe('talk')
    expect(actionFor({ ...s, x: 1, y: 1 }).kind).toBe('none')
  })

  it('三枚齐后点灯，进入完成态并亮灯', () => {
    const s = toLamp(withAllCrystals())
    const r = interactPixelQuest(s)
    expect(r.ok).toBe(true)
    expect(r.state.phase).toBe('done')
    expect(r.state.lampLit).toBe(true)
    expect(r.state.message).toContain('灯亮了')
    expect(isPixelQuestDone(r.state)).toBe(true)
  })

  it('完成后不能再走，也不能再交互', () => {
    const s = interactPixelQuest(toLamp(withAllCrystals())).state
    expect(movePixelQuest(s, 1, 0).ok).toBe(false)
    expect(interactPixelQuest(s).ok).toBe(false)
    expect(actionFor(s).kind).toBe('none')
  })

  it('完成后重置，回到未接任务状态', () => {
    const done = interactPixelQuest(toLamp(withAllCrystals())).state
    const reset = resetPixelQuestState()
    expect(done.phase).toBe('done')
    expect(reset.phase).toBe('idle')
    expect(reset.collected).toEqual([])
    expect(reset.lampLit).toBe(false)
  })

  it('三枚碎片格都可站，地图不会把碎片放在墙里', () => {
    for (const c of PIXEL_QUEST_CRYSTALS) {
      expect(canStandAt(c.x, c.y)).toBe(true)
    }
  })

  it('重置回到起点、未接任务、零碎片、灯未亮', () => {
    const s = resetPixelQuestState()
    expect(s).toEqual(createPixelQuestState())
    expect(s.x).toBe(4)
    expect(s.y).toBe(1)
    expect(s.phase).toBe('idle')
    expect(s.collected).toEqual([])
    expect(s.lampLit).toBe(false)
  })

  it('剩余碎片数随拾取递减', () => {
    const s = createPixelQuestState()
    expect(remainingCrystals(s)).toBe(3)
    const one = talk(toLeftCrystal(talk(s)))
    expect(remainingCrystals(one)).toBe(2)
  })

  it('三枚碎片坐标与地图一致', () => {
    for (const c of PIXEL_QUEST_CRYSTALS) {
      expect(tileAt(c.x, c.y)).toBe('crystal')
      expect(crystalAt(c.x, c.y)?.id).toBe(c.id)
    }
  })
})

describe('荒驿灯火 · 第二夜双灯', () => {
  it('第一盏灯未亮时不能续第二盏；亮后进入第二夜并保留 1/2', () => {
    expect(startSecondAct(createPixelQuestState()).ok).toBe(false)
    const before = afterFirstLamp()
    expect(before.act).toBe(1)
    expect(before.lampsLit).toBe(1)
    const r = startSecondAct(before)
    expect(r.ok).toBe(true)
    expect(r.state.act).toBe(2)
    expect(r.state.phase).toBe('idle')
    expect(r.state.x).toBe(4)
    expect(r.state.y).toBe(1)
    expect(r.state.collected).toEqual([])
    expect(r.state.lampLit).toBe(false)
    expect(r.state.lampsLit).toBe(1)
  })

  it('第二夜地图为 9×7；守渡人/渡口灯/三盏灯油坐标一致且可站', () => {
    expect(PIXEL_QUEST_ACT2_MAP).toHaveLength(7)
    expect(PIXEL_QUEST_ACT2_MAP[0]).toHaveLength(9)
    expect(tileAt(PIXEL_QUEST_ACT2_NPC.x, PIXEL_QUEST_ACT2_NPC.y, 2)).toBe('npc')
    expect(tileAt(PIXEL_QUEST_ACT2_LAMP.x, PIXEL_QUEST_ACT2_LAMP.y, 2)).toBe('lamp')
    expect(PIXEL_QUEST_ACT2_ITEMS).toHaveLength(3)
    for (const o of PIXEL_QUEST_ACT2_ITEMS) {
      expect(tileAt(o.x, o.y, 2)).toBe('oil')
      expect(canStandAt(o.x, o.y, 2)).toBe(true)
      expect(itemAt(o.x, o.y, 2)?.id).toBe(o.id)
    }
  })

  it('第二夜开场在守渡人旁边，对话后接找灯油任务', () => {
    const s = toAct2()
    expect(actionFor(s)).toMatchObject({ kind: 'talk', label: '对话' })
    const q = talk(s)
    expect(q.phase).toBe('quest')
    expect(q.message).toContain('三盏灯油')
    expect(remainingItems(q)).toBe(3)
  })

  it('第二夜踩到灯油只提示，不自动拾取；接任务前不可拾', () => {
    const idle = toLeftCrystal(toAct2())
    expect(itemAt(idle.x, idle.y, 2)?.id).toBe('o_left')
    expect(idle.collected).toEqual([])
    expect(actionFor(idle).kind).toBe('none')
    expect(interactPixelQuest(idle).ok).toBe(false)

    const picked = talk(toLeftCrystal(talk(toAct2())))
    expect(picked.collected).toEqual(['o_left'])
    expect(picked.message).toContain('拾得一盏灯油')
    expect(interactPixelQuest(picked).ok).toBe(false)
    expect(collectedCount(picked)).toBe(1)
  })

  it('三盏灯油齐后，走到渡口灯旁才可点灯；未齐时禁用', () => {
    const s = talk(toAct2())
    const near = toAct2LampFromStart(s)
    const a = actionFor(near)
    expect(a).toMatchObject({ kind: 'light', disabled: true })
    expect(a.reason).toContain('还差 3 盏灯油')

    const all = withAllOils()
    expect(collectedCount(all)).toBe(3)
    expect(remainingItems(all)).toBe(0)
    expect(actionFor(toAct2Lamp(all))).toMatchObject({ kind: 'light', label: '点灯' })
  })

  it('点亮渡口灯后双灯 2/2，进入终局且锁定', () => {
    const s = interactPixelQuest(toAct2Lamp(withAllOils())).state
    expect(s.phase).toBe('done')
    expect(s.lampLit).toBe(true)
    expect(s.lampsLit).toBe(2)
    expect(isPixelQuestFinalDone(s)).toBe(true)
    expect(s.message).toContain('两盏灯')
    expect(movePixelQuest(s, 1, 0).ok).toBe(false)
    expect(interactPixelQuest(s).ok).toBe(false)
    expect(actionFor(s).kind).toBe('none')
  })

  it('终局后再入梦回到第一夜初态，双灯归零', () => {
    const s = interactPixelQuest(toAct2Lamp(withAllOils())).state
    const reset = resetPixelQuestState()
    expect(s.lampsLit).toBe(2)
    expect(reset.act).toBe(1)
    expect(reset.phase).toBe('idle')
    expect(reset.collected).toEqual([])
    expect(reset.lampLit).toBe(false)
    expect(reset.lampsLit).toBe(0)
  })
})

describe('荒驿灯火 · 独立雪灯夜', () => {
  it('第三夜地图 9×7；扫雪人/雪灯/两块火炭坐标一致且可站', () => {
    expect(PIXEL_QUEST_ACT3_MAP).toHaveLength(7)
    expect(PIXEL_QUEST_ACT3_MAP[0]).toHaveLength(9)
    expect(tileAt(PIXEL_QUEST_ACT3.npc.x, PIXEL_QUEST_ACT3.npc.y, 3)).toBe('npc')
    expect(tileAt(PIXEL_QUEST_ACT3.lamp.x, PIXEL_QUEST_ACT3.lamp.y, 3)).toBe('lamp')
    expect(PIXEL_QUEST_ACT3_ITEMS).toHaveLength(2)
    for (const e of PIXEL_QUEST_ACT3_ITEMS) {
      expect(tileAt(e.x, e.y, 3)).toBe('ember')
      expect(canStandAt(e.x, e.y, 3)).toBe(true)
      expect(itemAt(e.x, e.y, 3)?.id).toBe(e.id)
    }
  })

  it('从入口直接开雪灯夜：起点、零火炭、雪灯 0/1', () => {
    const s = createPixelQuestState(3)
    expect(s.act).toBe(3)
    expect(s.x).toBe(4)
    expect(s.y).toBe(1)
    expect(s.phase).toBe('idle')
    expect(s.collected).toEqual([])
    expect(s.lampLit).toBe(false)
    expect(s.lampsLit).toBe(0)
    expect(actionFor(s)).toMatchObject({ kind: 'talk', label: '对话' })
    expect(remainingItems(s)).toBe(2)
  })

  it('接任务前踩到火炭不能拾；接任务后只提示，按拾取才计数', () => {
    const idle = toAct3LeftEmber(createPixelQuestState(3))
    expect(itemAt(idle.x, idle.y, 3)?.id).toBe('e_left')
    expect(idle.phase).toBe('idle')
    expect(actionFor(idle).kind).toBe('none')
    expect(interactPixelQuest(idle).ok).toBe(false)

    let s = talk(createPixelQuestState(3))
    s = toAct3LeftEmber(s)
    expect(s.message).toContain('火炭')
    expect(s.collected).toEqual([])
    const picked = talk(s)
    expect(picked.collected).toEqual(['e_left'])
    expect(picked.message).toContain('拾得一块火炭')
  })

  it('两块火炭齐后走到雪灯旁点灯，雪灯 1/1 并锁定', () => {
    const s = withAllEmbers()
    expect(collectedCount(s)).toBe(2)
    expect(remainingItems(s)).toBe(0)
    expect(actionFor(s)).toMatchObject({ kind: 'light', label: '点灯' })
    const lit = interactPixelQuest(s).state
    expect(lit.phase).toBe('done')
    expect(lit.lampLit).toBe(true)
    expect(lit.lampsLit).toBe(1)
    expect(isPixelQuestDone(lit)).toBe(true)
    expect(isPixelQuestFinalDone(lit)).toBe(true)
    expect(movePixelQuest(lit, 1, 0).ok).toBe(false)
    expect(actionFor(lit).kind).toBe('none')
  })

  it('火炭未齐时点灯禁用；再入梦回雪灯起点而不是第一夜', () => {
    const q = talk(createPixelQuestState(3))
    const near = toAct3LampFromStart(q)
    const a = actionFor(near)
    expect(a).toMatchObject({ kind: 'light', disabled: true })
    expect(a.reason).toContain('还差 2 块火炭')

    const replay = createPixelQuestState(3)
    expect(replay.act).toBe(3)
    expect(replay.x).toBe(4)
    expect(replay.y).toBe(1)
    expect(replay.lampsLit).toBe(0)
  })

  it('雪灯夜不能续第二盏；它不是双灯第二夜', () => {
    expect(startSecondAct(createPixelQuestState(3)).ok).toBe(false)
    const lit = interactPixelQuest(withAllEmbers()).state
    expect(lit.act).toBe(3)
    expect(startSecondAct(lit).ok).toBe(false)
    expect(isPixelQuestFinalDone(lit)).toBe(true)
    expect(isPixelQuestFinalDone({ ...lit, act: 1 })).toBe(false)
  })
})

describe('荒驿灯火 · 雪灯变体「风雪加大」', () => {
  it('第四幕沿用 9×7 雪夜图，三块火炭都在可站的火炭格', () => {
    expect(PIXEL_QUEST_ACT4.map).toHaveLength(7)
    expect(PIXEL_QUEST_ACT4.map[0]).toHaveLength(9)
    expect(PIXEL_QUEST_ACT4.npc).toMatchObject({ x: 4, y: 2 })
    expect(PIXEL_QUEST_ACT4.lamp).toMatchObject({ x: 4, y: 6 })
    expect(PIXEL_QUEST_ACT4_ITEMS).toHaveLength(3)
    for (const e of PIXEL_QUEST_ACT4_ITEMS) {
      expect(tileAt(e.x, e.y, 4)).toBe('ember')
      expect(canStandAt(e.x, e.y, 4)).toBe(true)
      expect(itemAt(e.x, e.y, 4)?.id).toBe(e.id)
    }
  })

  it('只有雪灯亮后才能加大风雪；其他幕与未完成态都拒绝', () => {
    expect(startSnowPlus(createPixelQuestState(3)).ok).toBe(false)
    expect(startSnowPlus(createPixelQuestState(1)).ok).toBe(false)
    const snowDone = interactPixelQuest(withAllEmbers()).state
    const r = startSnowPlus(snowDone)
    expect(r.ok).toBe(true)
    expect(r.state.act).toBe(4)
    expect(r.state.phase).toBe('idle')
    expect(r.state.x).toBe(4)
    expect(r.state.y).toBe(1)
    expect(r.state.collected).toEqual([])
    expect(r.state.lampsLit).toBe(0)
  })

  it('风雪加大要三块火炭；未齐时点灯禁用，齐后 1/1 收束', () => {
    const q = talk(createPixelQuestState(4))
    const near = toAct4LampFromStart(q)
    const a = actionFor(near)
    expect(a).toMatchObject({ kind: 'light', disabled: true })
    expect(a.reason).toContain('还差 3 块火炭')

    const all = withAllPlusEmbers()
    expect(collectedCount(all)).toBe(3)
    expect(remainingItems(all)).toBe(0)
    expect(actionFor(all)).toMatchObject({ kind: 'light', label: '点灯' })
    const lit = interactPixelQuest(all).state
    expect(lit.phase).toBe('done')
    expect(lit.lampsLit).toBe(1)
    expect(lit.lampLit).toBe(true)
    expect(lit.message).toContain('风还在刮')
    expect(isPixelQuestFinalDone(lit)).toBe(true)
    expect(actionFor(lit).kind).toBe('none')
  })

  it('风雪终局再入梦回 act4 起点，不串回小雪', () => {
    const lit = interactPixelQuest(withAllPlusEmbers()).state
    expect(movePixelQuest(lit, 1, 0).ok).toBe(false)
    const replay = createPixelQuestState(4)
    expect(replay.act).toBe(4)
    expect(replay.x).toBe(4)
    expect(replay.y).toBe(1)
    expect(replay.lampsLit).toBe(0)
    expect(replay.collected).toEqual([])
  })
})

describe('荒驿灯火 · 第四梦「雨夜听漏」', () => {
  it('第五幕 9×7 雨夜图，三盏灯油都在可站的灯油格', () => {
    expect(PIXEL_QUEST_ACT5.map).toHaveLength(7)
    expect(PIXEL_QUEST_ACT5.map[0]).toHaveLength(9)
    expect(PIXEL_QUEST_ACT5.npc).toMatchObject({ x: 4, y: 2 })
    expect(PIXEL_QUEST_ACT5.lamp).toMatchObject({ x: 4, y: 6 })
    expect(PIXEL_QUEST_ACT5_ITEMS).toHaveLength(3)
    for (const o of PIXEL_QUEST_ACT5_ITEMS) {
      expect(tileAt(o.x, o.y, 5)).toBe('oil')
      expect(canStandAt(o.x, o.y, 5)).toBe(true)
      expect(itemAt(o.x, o.y, 5)?.id).toBe(o.id)
    }
  })

  it('三盏干灯油未齐时点灯禁用；齐后 1/1 收束为「雨灯已亮」', () => {
    const q = talk(createPixelQuestState(5))
    const near = { ...q, x: 4, y: 5 }
    const a = actionFor(near)
    expect(a).toMatchObject({ kind: 'light', disabled: true })
    expect(a.reason).toContain('还差 3 盏干灯油')

    const all: PixelQuestState = {
      ...q,
      x: 4,
      y: 5,
      collected: ['r_eaves', 'r_stove', 'r_boat']
    }
    expect(collectedCount(all)).toBe(3)
    expect(remainingItems(all)).toBe(0)
    expect(actionFor(all)).toMatchObject({ kind: 'light', label: '点灯' })
    const lit = interactPixelQuest(all).state
    expect(lit.phase).toBe('done')
    expect(lit.lampLit).toBe(true)
    expect(lit.lampsLit).toBe(1)
    expect(lit.message).toContain('灯罩下没有溅到一滴')
    expect(isPixelQuestFinalDone(lit)).toBe(true)
    expect(actionFor(lit)).toMatchObject({ kind: 'none', label: '雨灯已亮' })
  })

  it('雨夜踩积水打湿一盏灯油，干处一站就烘回；打湿时点灯被拒', () => {
    let s = talk(createPixelQuestState(5))
    s = go(s, -1, 0)
    s = go(s, -1, 0)
    s = go(s, 0, 1) // (2,2) 檐下
    s = interactPixelQuest(s).state
    expect(dryOilCount(s)).toBe(1)
    // 没接任务、或身上没有干油时,踩积水不触发
    const idle = { ...createPixelQuestState(5), x: 3, y: 3 }
    const e = go(idle, 0, 1)
    expect(e.wetOils).toBe(0)
    const noOil = { ...talk(createPixelQuestState(5)), x: 3, y: 3 }
    expect(go(noOil, 0, 1).wetOils).toBe(0)

    s = go(s, 0, 1) // (2,3)
    s = go(s, 1, 0) // (3,3)
    s = go(s, 0, 1) // (3,4) 积水
    expect(s.wetOils).toBe(1)
    expect(s.message).toContain('一脚踩进积水')
    expect(dryOilCount(s)).toBe(0)

    // 手上只剩湿油,再踩一处不会湿上加湿
    s = go(s, 1, 0)
    s = go(s, 1, 0)
    expect(s.wetOils).toBe(1)

    // 回灶边烘干
    s = go(s, 0, -1) // (5,3)
    s = go(s, 0, -1) // (5,2)
    s = go(s, 1, 0) // (6,2) 灶边
    expect(s.wetOils).toBe(0)
    expect(s.message).toContain('烘了烘')

    // 三盏齐但湿一盏:点灯禁用,理由带提示
    const wetNearLamp: PixelQuestState = {
      ...talk(createPixelQuestState(5)),
      x: 4,
      y: 5,
      collected: ['r_eaves', 'r_stove', 'r_boat'],
      wetOils: 1
    }
    const a = actionFor(wetNearLamp)
    expect(a).toMatchObject({ kind: 'light', disabled: true })
    expect(a.reason).toContain('还差 1 盏干灯油')
    expect(a.reason).toContain('被雨打湿')
    expect(interactPixelQuest(wetNearLamp).ok).toBe(false)
    expect(dryOilCount({ ...wetNearLamp, wetOils: 0 })).toBe(3)
  })

  it('雨夜手里没有干油再踩水：雨紧一阵，只记次数、不扣油', () => {
    const wetAll: PixelQuestState = {
      ...talk(createPixelQuestState(5)),
      x: 3,
      y: 3,
      collected: ['r_eaves', 'r_stove', 'r_boat'],
      wetOils: 3
    }
    expect(dryOilCount(wetAll)).toBe(0)
    const g1 = go(wetAll, 0, 1) // (3,4) 积水
    expect(g1.gusts).toBe(1)
    expect(g1.wetOils).toBe(3)
    expect(g1.message).toContain('雨又紧了一阵')
    expect(dryOilCount(g1)).toBe(0)

    const g2 = go({ ...g1, x: 3, y: 3 }, 0, 1)
    expect(g2.gusts).toBe(2)

    // 非雨夜幕不记第二阵
    const snow = { ...createPixelQuestState(3), x: 2, y: 3 }
    expect(go(snow, 1, 0).gusts).toBe(0)
  })

  it('雨灯终局再入梦回 act5 起点，不串回雪夜', () => {
    const lit: PixelQuestState = {
      ...talk(createPixelQuestState(5)),
      x: 4,
      y: 5,
      collected: ['r_eaves', 'r_stove', 'r_boat']
    }
    const done = interactPixelQuest(lit).state
    expect(movePixelQuest(done, 1, 0).ok).toBe(false)
    expect(movePixelQuest(done, 1, 0).reason).toContain('雨灯已亮')
    const replay = createPixelQuestState(5)
    expect(replay.act).toBe(5)
    expect(replay.x).toBe(4)
    expect(replay.y).toBe(1)
    expect(replay.collected).toEqual([])
  })
})
