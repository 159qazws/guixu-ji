import { beforeEach, describe, expect, it } from 'vitest'
import { freshStores } from '@/utils/test-setup'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { useGame } from '@/stores/game'
import { useUi } from '@/stores/ui'
import { gnValue } from '@/utils/gnum'
import { TRIB_CHANNEL_BASE_SEC, TRIB_CHANNEL_MAX_SEC, TRIB_CHANNEL_PER_MAJOR } from '@/data/constants'
import { abortTribChannel, breakthroughInfo, settleTribChannel, startTribChannel } from './breakthrough'
import { channelDurationSec, channelLeftSec, channelProgress } from './tribulationChannel'

// 引劫读条:仅大关。给「引劫」这一下实感 —— 入定 N 秒方成,可中断、中断全额退回。
// 结算只在客户端发生(服务端 quiet 不结算),这里守「时长公式 / 进度 / 退回 / 到期自动渡劫」。

describe('引劫读条:时长与进度(纯函数)', () => {
  it('时长随境界线性增,封顶 TRIB_CHANNEL_MAX_SEC', () => {
    expect(channelDurationSec(0)).toBeCloseTo(TRIB_CHANNEL_BASE_SEC, 6)
    expect(channelDurationSec(1)).toBeCloseTo(TRIB_CHANNEL_BASE_SEC + TRIB_CHANNEL_PER_MAJOR, 6)
    expect(channelDurationSec(99)).toBe(TRIB_CHANNEL_MAX_SEC)
  })

  it('进度 0→1,剩余随之递减归零', () => {
    const ch = { startedAt: 1_000_000, needSec: 10 }
    expect(channelProgress(ch, 1_000_000)).toBe(0)
    expect(channelProgress(ch, 1_000_000 + 5_000)).toBeCloseTo(0.5, 6)
    expect(channelProgress(ch, 1_000_000 + 10_000)).toBe(1)
    expect(channelLeftSec(ch, 1_000_000 + 4_000)).toBeCloseTo(6, 6)
    expect(channelLeftSec(ch, 1_000_000 + 99_000)).toBe(0)
  })
})

describe('引劫读条:启动 / 中断 / 到期(与突破同源)', () => {
  beforeEach(() => freshStores())

  function readyMajor() {
    const player = usePlayer()
    const res = useResources()
    useGame().startNow(0)
    player.major = 0; player.sub = 9; player.slainBeasts = [0]
    player.gainExp({ m: gnValue(player.expReq) * 2, e: 0 })
    res.setQi(player.qiCapValue)
    return { player, res }
  }

  it('小关不能引劫:startTribChannel 返回 false 且一分不动', () => {
    const { player, res } = readyMajor()
    player.sub = 0
    const qi = res.qi
    expect(breakthroughInfo().majorStep).toBe(false)
    expect(startTribChannel(Date.now())).toBe(false)
    expect(res.qi).toBe(qi)
  })

  it('启动即扣灵气,中断全额退回', () => {
    const { res } = readyMajor()
    const before = res.qi
    expect(startTribChannel(Date.now())).toBe(true)
    expect(res.qi).toBeLessThan(before)
    abortTribChannel()
    expect(res.qi).toBe(before)
    expect(usePlayer().tribulationChannel).toBeNull()
  })

  it('读条未满不结算:通道仍在,分野未分', () => {
    const { player } = readyMajor()
    const now = Date.now()
    startTribChannel(now)
    const realm = player.major
    settleTribChannel(now + 500) // 远未满
    expect(player.tribulationChannel).not.toBeNull()
    expect(player.major).toBe(realm)
  })

  it('读条满:通道清空并开劫(进行态落进 player.tribRun,尚不结算)', () => {
    const { player, res } = readyMajor()
    const ui = useUi()
    ui.breakthrough = null
    const now = Date.now()
    startTribChannel(now)
    const need = player.tribulationChannel!.needSec
    const qiAfterStart = res.qi // 读条期间灵气不再被扣(启动时已扣过)
    const realm = player.major
    settleTribChannel(now + need * 1000 + 1)
    expect(player.tribulationChannel).toBeNull()
    expect(res.qi).toBe(qiAfterStart)
    // 读满即开劫:进行态落地,逐道出招由 UI 驱动;此时尚未结算,故分野未分、ui.breakthrough 不落
    expect(player.tribRun).not.toBeNull()
    expect(player.major).toBe(realm)
    expect(ui.breakthrough).toBeNull()
  })

  it('未在读条时结算:settleTribChannel 不做事(不误触发渡劫)', () => {
    const { player } = readyMajor()
    const realm = player.major
    settleTribChannel(Date.now() + 9_999_999)
    expect(player.major).toBe(realm)
    expect(player.tribulationChannel).toBeNull()
  })
})
