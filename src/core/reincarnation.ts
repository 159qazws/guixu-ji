import type { ReincarnationView } from '@/types'
import { createRandom } from '@/utils/random'
import { gn } from '@/utils/gnum'
import { TALENT_DRAW_BASE, MANUAL_REBIRTH_MIN_MAJOR, INSIGHT_PER_TALENT_DRAW, TALENT_DRAW_EXTRA_MAX } from '@/data/constants'
import { TALENTS, talentDef } from '@/data/talents'
import { rollLinggen, APTITUDE_FLOOR_STEP } from './linggenGen'
import { daoFruitGain } from './formulas'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { useInventory } from '@/stores/inventory'
import { useCultivation } from '@/stores/cultivation'
import { useDongfu } from '@/stores/dongfu'
import { useAdventure } from '@/stores/adventure'
import { useMarket } from '@/stores/market'
import { useGame } from '@/stores/game'
import { useUi } from '@/stores/ui'
import { useCompanions } from '@/stores/companions'
import { useSect } from '@/stores/sect'
import { useLore } from '@/stores/lore'
import { useMarrow } from '@/stores/marrow'
import { useEndgame } from '@/stores/endgame'
import { useStorySave } from '@/stores/storySave'
import { useBosses } from '@/stores/bosses'
import { buildLifeSummary } from './lifeSummary'

// 轮回:prepare 只读(可反复打开看),confirm 一次性改状态(不可逆,须弹窗确认)。
// 与原作同一纪律:外物随皮囊散去,只带走认知、道果与天赋。

export function canRebirth(): { ok: boolean; reason: string } {
  const player = usePlayer()
  if (!player.dead && player.major < MANUAL_REBIRTH_MIN_MAJOR) {
    return { ok: false, reason: `兵解需筑基以上(当前${player.realm.name})` }
  }
  return { ok: true, reason: '' }
}

/** 本世见识入账的单一口径(预览与结算共用,免得两处各算一套对不上) */
function insightGainOf(player: { major: number; dead: boolean }): number {
  return player.major + (player.dead ? 2 : 0)
}

/** 见识加购上限的单一口径:以**入账后**的见识池为准 */
function extraDrawMax(insightPoolAfter: number): number {
  return Math.min(TALENT_DRAW_EXTRA_MAX, Math.floor(insightPoolAfter / INSIGHT_PER_TALENT_DRAW))
}

export function prepareReincarnation(): ReincarnationView {
  const player = usePlayer()
  const gain = daoFruitGain(player.major, player.sub)
  const rng = createRandom(Date.now() % 0xffffffff)
  // 抽 3 张互不相同的天赋供择一
  const drawn: typeof TALENTS = []
  const pool = [...TALENTS]
  const draws = Math.min(TALENT_DRAW_BASE + Math.floor(player.major / 4), pool.length)
  for (let i = 0; i < draws; i++) {
    const t = rng.weighted(pool, (x) => x.weight)
    drawn.push(t)
    pool.splice(pool.indexOf(t), 1)
  }
  const insightGain = insightGainOf(player)
  const insight = player.reincarnation.insight
  // 见识加购(ROADMAP §4.3):见识的第二个出口 —— 花见识多抽候选。
  // 账本基数**含本世入账**:prepare 只读、confirm 才落账,若按旧值算,
  // 弹窗里摆着的额外候选在 confirm 时反而付不起 —— 预览与结算必须同账。
  // 额外候选与基础 3 张在同一次抽取里锁定(承「打开弹窗不重抽」纪律),
  // 按玩家实际勾选的张数在 confirm 时扣账 —— 没勾的张不收钱,也不该白看。
  const poolAfter = insight + insightGain
  const extraMax = extraDrawMax(poolAfter)
  const extra: typeof TALENTS = []
  for (let i = 0; i < Math.min(extraMax, pool.length); i++) {
    const t = rng.weighted(pool, (x) => x.weight)
    extra.push(t)
    pool.splice(pool.indexOf(t), 1)
  }
  return {
    daoFruitGain: gain,
    talents: drawn,
    insightGain,
    nextStage: Math.min(4, Math.floor(poolAfter / 5)),
    insight,
    extraTalents: extra,
    extraMax
  }
}

/** 一次性完成转世。talentId 必须是 prepare 给出的候选之一(含见识加购的额外候选)。
 *  extraDraws 为见识加购的张数:每张扣 INSIGHT_PER_TALENT_DRAW 点见识,
 *  上限以**入账后**的见识池为准 —— 付不起就整笔拒绝(不做部分扣款)。 */
export function confirmReincarnation(talentId: string, extraDraws = 0): boolean {
  const player = usePlayer()
  const res = useResources()
  const inv = useInventory()
  const cult = useCultivation()
  const dong = useDongfu()
  const adv = useAdventure()
  const game = useGame()
  const ui = useUi()

  if (!talentDef(talentId)) return false

  // 见识换抽(§4.3):先验账再落账 —— 付不起就整笔拒绝,不做部分扣款,
  // 免得「扣了一半见识、转世照旧」这种半吊子状态。上限口径与 prepare 一致(入账后)。
  const n = Math.max(0, Math.floor(extraDraws))
  const insightGain = insightGainOf(player)
  const cost = n * INSIGHT_PER_TALENT_DRAW
  if (n > 0 && (cost > player.reincarnation.insight + insightGain || n > extraDrawMax(player.reincarnation.insight + insightGain))) return false

  // ① 先出一世总结:清场之前,这一世的真值都还在 —— 清场之后就没地方抄了。
  //    总结入档(至多留 5 世)并收录结局进图鉴。
  game.pushSummary(buildLifeSummary(Date.now()))

  const gain = daoFruitGain(player.major, player.sub)
  player.recordLife(Math.floor(player.ageYears))
  player.reincarnation.daoFruit += gain
  // 见识:入账本世所得,再扣换抽的花费(同一本账,先收后付)
  player.reincarnation.insight += insightGain - cost
  if (cost > 0) ui.toast(`以见识换得 ${n} 份额外天赋候选,扣见识 ${cost}`, 'info')
  player.reincarnation.talentIds.push(talentId)
  game.track('reincarnations')

  // ② 本世账本翻篇:基线拨到当下,成就/名场面候选清空(总结已经抄完,才许清)
  game.beginLifeAt(Date.now())

  // 封器入道:必须在灵石清零**之前**结算 —— 封印件此刻按阶一次性收费,
  // 钱不够的件不带走(外物散去原纪律不变,只多开这一道窄门)。
  const sealReport = inv.resetForRebirth(player.reincarnation.count)
  if (sealReport.admitted.length > 0) {
    ui.toast(`封器入道:${sealReport.admitted.length} 件器件随魂转世`, 'good')
  }
  if (sealReport.dropped.length > 0) {
    const byReason = (r: string) => sealReport.dropped.filter((d) => d.reason === r).length
    const lack = byReason('灵石不足')
    const full = sealReport.dropped.length - lack
    const notes: string[] = []
    if (lack) notes.push(`${lack} 件灵石不足`)
    if (full) notes.push(`${full} 件传世位满`)
    ui.toast(`封器未成:${notes.join('、')},器件随皮囊散去`, 'bad')
  }

  // 外物散去(原作纪律)
  res.spiritStone = gn(0)
  res.setQi(0)
  res.herb = 0
  res.ore = 0
  res.wudao = 0
  res.dust = 0
  cult.resetForRebirth()
  dong.resetForRebirth()
  adv.resetForRebirth()
  // 坊市:这一世买空的本时辰货架重新开张(货随时间走,不随世走)
  useMarket().resetForRebirth()
  // 同游者:人还在名册(缘不断),但随行/道侣是「这一世」的身份,随世结束而解。
  // 此前漏接:resetForRebirth 写好也测了,confirm 却没调,于是道侣与随行状态
  // 被原样带进下一世(新一世一开门就有人随行、道侣名分还在)。
  useCompanions().resetForRebirth()
  // 宗门:道统(归属/已兑换)跨世保留,这一世的贡献账与资源点占据清零。
  useSect().resetForRebirth()
  // 认知跨世不灭,只翻「本世已钻研」这一页
  useLore().resetForRebirth()
  // 道体是凡身:三槽洗髓成果与待决候选随世清空(灵根在下方重铸,与此无关)
  useMarrow().resetForRebirth()
  // 剧情存储:galgame 存档位与章节排序是「这一世」的,随世清空(与事件余波同口径)
  useStorySave().resetForRebirth()
  // 天机之争:段位与连胜是本世修出来的,随世清零;生涯最高段位跨世保留
  useBosses().resetForRebirth()
  // 道途「一生一诺」:这一世的道途随世结束(下一世入真仙可重择);
  // 在途远征状态(worldRun)一并清空。onRebirth 早已写好,这里才真正调用。
  useEndgame().onRebirth()

  // 转世重铸灵根:重抽一副牌面;但前世的「见识」抬高资质下限 —— 越投越不亏
  const rng = createRandom(Date.now() % 0xffffffff)
  const aptitudeFloor = Math.min(30, player.reincarnation.count * APTITUDE_FLOOR_STEP)
  const profile = rollLinggen(rng, aptitudeFloor)

  player.rebirth(profile)

  // ③ 弹层**不在这里关**:总结页由 DeathDialog 呈现,玩家读完这一世,亲手入下一世
  ui.reincarnation = null
  ui.toast(`第 ${player.reincarnation.count + 1} 世开幕,灵根重铸`, 'info')
  return true
}
