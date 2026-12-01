import { beforeEach, describe, expect, it } from 'vitest'
import { createBridge } from './coreBridge'
import { COMMAND_IDS, runCommand } from './commandModel'
import { buildScreen } from './screenModel'
import { discardPendingWrites, flushSaveWrites } from '@/utils/storage'
import { useMarket } from '@/stores/market'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { useInventory } from '@/stores/inventory'
import { useDongfu } from '@/stores/dongfu'
import { useUi } from '@/stores/ui'
import { usePill } from '@/core/pillService'
import { joinSect, donateStone } from '@/core/sectService'
import { SEEDS, SOIL_ID } from '@/data/herbs'
import { SECTS } from '@/data/sects'
import { PILLS } from '@/data/pills'

/**
 * Phase 4 出口门:写通道的对拍。
 *
 * 只测「桥做了什么」是不够的 —— 真正的风险是**命令路径与 Vue 路径悄悄分了叉**
 * (多扣一次灵石、多记一次贡献、少写一个分片)。所以每个写命令都用
 * 「两座独立世界,一遍走命令、一遍走 Vue 直调,再把落盘分片逐字节比一遍」来守。
 *
 * 世界隔离靠 `createBridge()`:每次调用都是新的一代 pinia + 新的一次 hydrate。
 */

const NOW = Date.UTC(2026, 5, 1, 12, 0, 0)

/** 一座全新的世界:清空存档与待落盘队列,再建一代桥(建桥即 hydrate) */
function world(): void {
  discardPendingWrites()
  localStorage.clear()
  createBridge()
}

/** 立刻落盘,并按 key 取出全部 `guixu.*` 分片原文(字节级对拍用) */
function shardBytes(): Record<string, string> {
  flushSaveWrites()
  const out: Record<string, string> = {}
  for (let i = 0; i < localStorage.length; i += 1) {
    const k = localStorage.key(i)
    if (!k || !k.startsWith('guixu.')) continue
    out[k] = localStorage.getItem(k) ?? ''
  }
  return out
}

/** 两座世界跑同一段准备,再分别以命令 / Vue 直调执行,比较落盘分片 */
function expectSameShards(setup: () => void, viaCommand: () => void, viaVue: () => void) {
  world()
  setup()
  viaCommand()
  const a = shardBytes()

  world()
  setup()
  viaVue()
  const b = shardBytes()

  expect(a).toEqual(b)
}

function giveStone(m: number, e = 3): void {
  useResources().spiritStone = { m, e }
}

beforeEach(() => {
  discardPendingWrites()
  localStorage.clear()
})

describe('写通道 · 协议纪律', () => {
  it('白名单是冻结的一份清单', () => {
    expect(COMMAND_IDS).toEqual([
      'audio.sfx',
      'breakthrough.skill',
      'dongfu.boost',
      'dongfu.buySeed',
      'dongfu.exchangeSoil',
      'dongfu.harvest',
      'dongfu.harvestAll',
      'dongfu.openPlot',
      'dongfu.plant',
      'dongfu.plantAll',
      'event.choose',
      'guide.open',
      'guide.tab',
      'inventory.usePill',
      'market.buy',
      'market.ensure',
      'offline.bonus',
      'overlay.close',
      'sect.abandonPoint',
      'sect.claimPoint',
      'sect.donate',
      'sect.join',
      'sect.leave',
      'sect.redeem',
      'settings.set',
      'splash.seen',
      'story.choose',
      'story.next'
    ])
  })

  it('未知命令一律 unknown_action,绝不反射调用(含原型链名字)', () => {
    world()
    for (const name of ['nope', 'constructor', '__proto__', 'toString', '']) {
      const r = JSON.parse(createBridge().command(name, '{}'))
      expect(r.ok).toBe(false)
      expect(r.reason).toBe('unknown_action')
    }
  })

  it('参数不是 JSON 对象时返回 bad_args,不抛异常穿过桥', () => {
    const bridge = createBridge()
    for (const bad of ['not-json', '[1,2]', 'null', '"x"', '3', 'true']) {
      const r = JSON.parse(bridge.command('market.buy', bad))
      expect(r.ok).toBe(false)
      expect(r.reason).toBe('bad_args')
    }
    // 空串是 GDScript 默认实参的形态,按「无参数」处理而不是报错
    const empty = JSON.parse(bridge.command('market.ensure', ''))
    expect(empty.ok).toBe(true)
  })

  it('回执字段集固定(ok/command/reason/result/toasts)', () => {
    world()
    const r = JSON.parse(createBridge().command('sect.join', '{}'))
    expect(Object.keys(r).sort()).toEqual(['command', 'ok', 'reason', 'result', 'toasts'])
  })
})

describe('写通道 ⇄ Vue 直调:分片逐字节一致', () => {
  it('market.ensure', () => {
    expectSameShards(
      () => { usePlayer().major = 4 },
      () => runCommand('market.ensure', {}, NOW),
      () => { useMarket().ensure(NOW) }
    )
  })

  it('market.buy', () => {
    const setup = () => {
      usePlayer().major = 4
      giveStone(6)
      useMarket().ensure(NOW)
    }
    let key = ''
    world(); setup(); key = useMarket().rows[0]!.key
    expect(key.length).toBeGreaterThan(0)
    expectSameShards(
      () => { usePlayer().major = 4; giveStone(6); useMarket().ensure(NOW) },
      () => runCommand('market.buy', { key }, NOW),
      () => { useMarket().buy(key) }
    )
  })

  it('market.buy 失败(无此货)两侧都不动分片', () => {
    expectSameShards(
      () => { usePlayer().major = 4; giveStone(6); useMarket().ensure(NOW) },
      () => { runCommand('market.buy', { key: 'no-such-good' }, NOW) },
      () => { useMarket().buy('no-such-good') }
    )
  })

  it('dongfu.openPlot', () => {
    expectSameShards(
      () => { useInventory().addMaterial(SOIL_ID, 1) },
      () => runCommand('dongfu.openPlot', {}, NOW),
      () => { useDongfu().openPlot() }
    )
  })

  it('dongfu.exchangeSoil', () => {
    expectSameShards(
      () => giveStone(5),
      () => runCommand('dongfu.exchangeSoil', { n: 2 }, NOW),
      () => { useDongfu().exchangeSoil(2) }
    )
  })

  it('dongfu.buySeed', () => {
    const id = SEEDS[0]!.id
    expectSameShards(
      () => giveStone(6),
      () => runCommand('dongfu.buySeed', { seedId: id }, NOW),
      () => { useDongfu().buySeed(id) }
    )
  })

  it('dongfu.plant / harvest / boost 走同一份时间戳', () => {
    const id = SEEDS[0]!.id
    const prep = () => {
      useInventory().addMaterial(SOIL_ID, 1)
      useInventory().addMaterial(id, 1)
      useDongfu().openPlot()
    }
    expectSameShards(
      prep,
      () => runCommand('dongfu.plant', { index: 0, seedId: id }, NOW),
      () => { useDongfu().plantSeed(0, id, NOW) }
    )

    // 成熟后收获:准备阶段先把种子种下,再在 NOW 处收
    const ripe = () => {
      prep()
      useDongfu().plantSeed(0, id, 0)
    }
    expectSameShards(
      ripe,
      () => runCommand('dongfu.harvest', { index: 0 }, NOW),
      () => { useDongfu().harvestPlot(0, NOW) }
    )

    const growing = () => {
      prep()
      giveStone(7)
      useDongfu().plantSeed(0, id, NOW)
    }
    expectSameShards(
      growing,
      () => runCommand('dongfu.boost', { index: 0 }, NOW),
      () => { useDongfu().boostPlot(0, NOW) }
    )
  })

  it('sect.join', () => {
    const id = SECTS[0]!.id
    expectSameShards(
      () => { usePlayer().major = SECTS[0]!.minMajor },
      () => runCommand('sect.join', { id }, NOW),
      () => { joinSect(id) }
    )
  })

  it('sect.donate', () => {
    const id = SECTS[0]!.id
    const prep = () => {
      usePlayer().major = SECTS[0]!.minMajor
      giveStone(9)
      joinSect(id)
    }
    expectSameShards(
      prep,
      () => runCommand('sect.donate', { stone: 20 }, NOW),
      () => { donateStone(20, NOW) }
    )
  })

  it('inventory.usePill', () => {
    // 只选「即时经验」这一味:它不读 Date.now(buff 类会按真实时刻记到期时间,
    // 两座世界必然不同,那种差异是对拍该报出来的,不该混进本例)
    const pill = PILLS.find((p) => p.instant?.expSecs && !p.instant.qiPct)!
    expect(pill).toBeTruthy()
    expectSameShards(
      () => { useInventory().addPill(pill.id, 2) },
      () => runCommand('inventory.usePill', { pillId: pill.id }, NOW),
      () => { usePill(pill.id) }
    )
  })
})

describe('写通道 · 失败提示与 Vue 同文', () => {
  it('境界不足时,命令回执带的就是 Vue 那句原话', () => {
    world()
    usePlayer().major = 0
    const r = runCommand('sect.join', { id: SECTS.find((s) => s.minMajor > 0)!.id }, NOW)
    expect(r.ok).toBe(false)
    const direct = joinSect(SECTS.find((s) => s.minMajor > 0)!.id)
    expect(r.reason).toBe(direct.reason)
  })

  it('成功时提示只发一次(不重复播 store 自己那句)', () => {
    world()
    usePlayer().major = SECTS[0]!.minMajor
    const ui = useUi()
    const r = runCommand('sect.join', { id: SECTS[0]!.id }, NOW)
    expect(r.ok).toBe(true)
    expect(ui.toasts.filter((t) => t.text === r.toasts[0]?.text)).toHaveLength(1)
  })

  it('没有成熟灵田时一键收获给的是 info 而非 bad', () => {
    world()
    const r = runCommand('dongfu.harvestAll', {}, NOW)
    expect(r.ok).toBe(false)
    expect(r.toasts.at(-1)?.tone).toBe('info')
  })
})

describe('写通道 · 可操作行', () => {
  it('坊市已售出的行不再挂命令(按钮都画不出来)', () => {
    world()
    usePlayer().major = 4
    giveStone(6)
    useMarket().ensure(NOW)
    const first = useMarket().rows[0]!
    useMarket().buy(first.key)
    const m = buildScreen(['market', 'treasure'], NOW)
    const soldRow = m.rows.find((r) => r.id === `good-${first.key}`)!
    expect(soldRow.act).toBe('')
    expect(soldRow.arg).toBe('{}')
  })

  it('灵圃页的行都带可解析的 JSON 参数', () => {
    world()
    useInventory().addMaterial(SOIL_ID, 1)
    useDongfu().openPlot()
    const m = buildScreen(['dongfu', 'field'], NOW)
    const withAct = m.rows.filter((r) => r.act.length > 0)
    expect(withAct.length).toBeGreaterThan(0)
    for (const r of withAct) {
      expect(() => JSON.parse(r.arg)).not.toThrow()
    }
    // 空地那一行的命令必须带 index 与 seedId —— 播种靠的就是这两个参数
    const plot = m.rows.find((r) => r.id === 'plot-0')!
    const arg = JSON.parse(plot.arg) as { index?: number; seedId?: string }
    expect(plot.act).toBe('dongfu.plant')
    expect(arg.index).toBe(0)
    expect(typeof arg.seedId).toBe('string')
  })

  it('宗门页未入门时,门槛不够的门不挂命令', () => {
    world()
    usePlayer().major = 0
    const m = buildScreen(['sect', 'sect'], NOW)
    expect(m.rows.length).toBeGreaterThan(0)
    for (const r of m.rows) expect(r.act).toBe('')
  })
})
