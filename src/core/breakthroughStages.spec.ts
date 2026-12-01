import { beforeEach, describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { useGame } from '@/stores/game'
import { MAX_MAJOR } from '@/data/realms'
import { breakthroughInfo } from './breakthrough'
import { breakthroughStages, type StageSnapshot } from './breakthroughStages'

// 破境进度节点:把「卡在哪一步」摊成一条看得见的路。
// 判定顺序必须**逐字复刻** core/breakthrough 的 if-else(否则 peakBeast.spec 的
// 「资源提示优先于兽关」守卫会翻),故这里同时守顺序与「can ⇔ 无 current」这条强不变量。

function snap(over: Partial<StageSnapshot> = {}): StageSnapshot {
  return {
    dead: false, atMaxRealm: false, expFull: true, qi: 100, qiCost: 40, yuanCost: 0, yuan: 0,
    majorStep: false, beastSlain: true, beastName: '妖兽', hasTribulation: false, ...over
  }
}

describe('破境进度节点:纯函数判定', () => {
  it('小关只列到灵气:不含仙元力与兽关', () => {
    const keys = breakthroughStages(snap()).map((s) => s.key)
    expect(keys).toEqual(['alive', 'realm', 'exp', 'qi'])
  })

  it('仙界大关必含仙元力节点;大关含兽关节点', () => {
    const keys = breakthroughStages(snap({ majorStep: true, yuanCost: 50 })).map((s) => s.key)
    expect(keys).toEqual(['alive', 'realm', 'exp', 'qi', 'yuan', 'beast'])
  })

  it('顺序逐字复刻 if-else:身死 → 界尽头 → 修为 → 灵气 → 仙元力 → 兽关', () => {
    const s = breakthroughStages(snap({ majorStep: true, yuanCost: 50, atMaxRealm: true }))
    // atMaxRealm 时兽关不适用(与突破体的 `majorStep && !atMaxRealm` 一致)
    expect(s.map((x) => x.key)).toEqual(['alive', 'realm', 'exp', 'qi', 'yuan'])
  })

  it('恰有一个 current(未达成的最前一环),其后一律 pending', () => {
    const s = breakthroughStages(snap({ qi: 0 }))
    const currents = s.filter((x) => x.state === 'current')
    expect(currents).toHaveLength(1)
    expect(currents[0].key).toBe('qi')
    expect(s.find((x) => x.key === 'exp')!.state).toBe('done')
  })

  it('全部达成时没有 current —— 这就是「可突破」的判定口径', () => {
    const s = breakthroughStages(snap())
    expect(s.some((x) => x.state === 'current')).toBe(false)
  })

  it('接劫姿态是 optional,永不参与「可突破」判定', () => {
    const s = breakthroughStages(snap({ majorStep: true, hasTribulation: true }))
    const dec = s.find((x) => x.key === 'decision')!
    expect(dec.state).toBe('optional')
    expect(s.filter((x) => x.state === 'current')).toHaveLength(0)
  })

  it('未达成节点带 gap 与去处提示;已达成节点不带', () => {
    const s = breakthroughStages(snap({ expFull: false }))
    const exp = s.find((x) => x.key === 'exp')!
    expect(exp.gap).toBeTruthy()
    expect(exp.to).toBeTruthy()
    expect(s.find((x) => x.key === 'qi')!.gap).toBe('')
  })
})

describe('破境进度节点:与真实 breakthroughInfo 同源', () => {
  beforeEach(() => freshStores())

  it('强不变量:can ⇔ 无 current(逐场景)', () => {
    const player = usePlayer()
    const res = useResources()
    useGame().startNow(0)

    const scenarios: Array<[string, () => void]> = [
      ['初始(修为未盈)', () => { player.major = 0; player.sub = 0; res.setQi(0) }],
      ['修为盈而灵气空', () => { player.major = 0; player.sub = 0; player.gainExp(player.expReq); res.setQi(0) }],
      ['修为盈且灵气足(小关可)', () => { player.major = 0; player.sub = 0; player.gainExp(player.expReq); res.setQi(player.qiCapValue) }],
      ['界尽头', () => { player.major = MAX_MAJOR; player.sub = 9; player.gainExp(player.expReq); res.setQi(player.qiCapValue) }],
      ['身死', () => { player.major = 0; player.sub = 0; player.dead = true; player.gainExp(player.expReq); res.setQi(player.qiCapValue) }],
      ['大关兽未斩', () => { player.major = 0; player.sub = 9; player.slainBeasts = []; player.gainExp(player.expReq); res.setQi(player.qiCapValue) }],
      ['大关兽已斩(可引劫)', () => { player.major = 0; player.sub = 9; player.slainBeasts = [0]; player.gainExp(player.expReq); res.setQi(player.qiCapValue) }]
    ]

    for (const [name, setup] of scenarios) {
      freshStores()
      const p = usePlayer()
      const r = useResources()
      useGame().startNow(0)
      ;(setup as () => void)()
      const info = breakthroughInfo()
      const noCurrent = info.stages.every((s) => s.state !== 'current')
      expect(info.can, `${name}:can 与 current 判定不一致`).toBe(noCurrent)
      // reason 非空 ⇔ 不可突破
      expect(!!info.reason, `${name}:reason 与 can 不一致`).toBe(!info.can)
      void p; void r
    }
  })
})
