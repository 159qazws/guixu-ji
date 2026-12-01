import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { useCultivation } from '@/stores/cultivation'
import { useGame } from '@/stores/game'
import { useUi, type BreakthroughView } from '@/stores/ui'
import { createRandom } from '@/utils/random'
import { gnValue } from '@/utils/gnum'
import {
  BT_FAIL_EXP_LOSS, BT_RATE_CEIL, BT_RATE_FLOOR, BT_YIELD_EXP_LOSS, DIAMOND_PER_MAJOR, DIAMOND_PER_MINOR,
  IMMORTAL_BT_YUAN, INJURY_DURATION_SEC, SUB_PER_MAJOR, BT_QI_COST_RATIO
} from '@/data/constants'
import { SUB_NAMES, realmDef, worldOf, MAX_MAJOR } from '@/data/realms'
import { breakthroughBaseRate, breakthroughMinorLossPct, breakthroughQiCostOf, breakthroughScarBonus, breakthroughStreakBonus } from './formulas'
import { impurityBreakthroughPenalty } from './linggenGen'
import { buildTribulationPanel, traceTribulation, tribulationEstimate, tribulationKind, tribWaveForecast, type TribulationPanel } from './tribulation'
import { tribulationAugment, type TribulationAugment } from '@/data/tribulationAugments'
import { tribulationDef } from '@/data/tribulations'
import {
  advanceTribRun, createTribRun, skillUsable, skillsUsed, tribEpitaphOf, type TribRunState
} from './tribulationRun'
import { tribSkillCost, type TribSkillId } from '@/data/tribSkills'
import {
  resolveTribDecision, type ResolvedTribDecision, type TribDecisionId
} from '@/data/tribulationDecisions'
import { grantTribulationGongfa, tribulationGongfaPreview } from './gongfaGain'
import { tribulationRelief } from './linggenAffinity'
import type { TribulationRelief } from '@/data/linggen'
import { peakBeastFor } from '@/data/peakBeasts'
import { breakthroughStages, type BreakthroughStage } from './breakthroughStages'
import { channelDurationSec } from './tribulationChannel'
import { BT_PATHS, btPathDef, type BtPathDef, type BtPathId } from '@/data/breakthroughPaths'
import { useSect } from '@/stores/sect'
import { beginConsolidation, consolidationRatePenalty, readConsolidation } from './btConsolidate'
import { CONSOLIDATE_RATE_PENALTY } from '@/data/btConsolidate'
import { btTrialPoolBonus, btTrialResistBonus, clearBtTrial, readBtTrial } from './btTrial'

/** 当前灵根面对「此行劫型」的解法通道(逐项取最大,多根只增覆盖不叠加深度) */
function reliefFor(major: number): TribulationRelief {
  const player = usePlayer()
  return tribulationRelief(player.linggen.roots, tribulationKind(major).id)
}

// 突破:小关掷概率、大关渡劫 —— 两种判定共用同一个「面板口径」。
// UI 展示的预估与点下按钮后的结算必须逐字一致(原作 singleSource 红线)。

/** 一条路此刻的读数:面板直接照着渲染,不自己再算一遍 */
export interface BtPathOption {
  id: BtPathId
  name: string
  motto: string
  desc: string
  /** 灵气消耗(按这条路定,不是统一价) */
  qiCost: number
  /** 赢面(参悟恒 1) */
  rate: number
  /** 参悟要付的道韵 */
  wudaoCost?: number
  /** 借势要付的门派贡献 */
  contributionCost?: number
  /** 险进成后额外得道韵 */
  wudaoGain?: number
  /** 此刻能不能走(资源够不够) */
  ok: boolean
  /** 不能走的原因(能走为 '') */
  reason: string
}

export interface BreakthroughInfo {
  can: boolean
  reason: string
  majorStep: boolean
  targetName: string
  qiCost: number
  /** 仙人阶大关额外所需仙元力(§13.1;非仙界大关为 0) */
  yuanCost: number
  rate: number
  /** 前置节点清单(纯派生,零新数值):把「卡在哪一步」摊成一条看得见的路 */
  stages: BreakthroughStage[]
  /** 成功可得(预告,读既有常量/表,不另造数值) */
  rewards: { diamonds: number; gongfa?: string }
  /** 失败代价(预告;小关硬失败取连败递减后的折损,弃劫取 BT_YIELD_EXP_LOSS) */
  failure: { expLossPct: number; injurySec: number; yieldExpLossPct: number }
  /** 小关专属:连败读数(成功率加项);大关不适用,为 undefined */
  streak?: { count: number; bonus: number }
  /** 小关专属:境中三途(当前选的那条 + 三条各自的读数);大关走天劫,为 undefined */
  path?: { current: BtPathId; options: BtPathOption[] }
  /** 本世当前连渡(0 = 当下已断连)与生涯最高连渡 —— 面板据此展示「连渡/断连」长线记录 */
  winStreak: { cur: number; best: number }
  /** 大关专属:劫型与静态预估(无噪声均值);decision 为预置接劫姿态的兑现读数 */
  tribulation?: {
    kind: string
    estimate: number
    parts: string[]
    decision: ResolvedTribDecision
    /** 劫种附加层(心魔劫/幻境劫;无附加为 null),展示与预估同源 */
    augment: { id: string; name: string; desc: string } | null
  }
  /** 大关专属:劫痕淬体加成(大关渡劫连败累积,下次渡劫的气血池加项) */
  scar: { count: number; bonus: number }
  /** 大关还有兽关未过 —— 界面据此把「先斩妖兽」摆出来 */
  needBeast?: boolean
  /** 境界巩固:破境成功后「新境未稳」的收尾进度(稳固前下次小关赢面少一档) */
  consolidation: { unstable: boolean; done: number; need: number; penalty: number; rows: { id: string; name: string; desc: string; progress: number; target: number; done: boolean }[] }
  /** 劫前试炼:大关前可先与劫影斗一场,赢下则这一劫的池/减免各厚一档 */
  trial: { available: boolean; cleared: boolean; fails: number; enrage: number; intro: string; poolBonus: number; resistBonus: number }
}

function nextTargetName(major: number, sub: number): string {
  if (sub < SUB_NAMES.length - 1) return `${realmDef(major).name}·${SUB_NAMES[sub + 1]}`
  if (major >= MAX_MAJOR) return '此界尽头'
  return realmDef(major + 1).name
}

export function breakthroughInfo(): BreakthroughInfo {
  const player = usePlayer()
  const res = useResources()
  const majorStep = player.isMajorStep
  const at = majorStep ? player.major : player.sub
  const mods = player.finalStats.mods as Record<string, number>
  // 连败保底:只对小关生效(大关走天劫不掷率,挂上去就是假功能)。
  const streakBonus = majorStep ? 0 : breakthroughStreakBonus(player.btFailStreak)
  // 率一律钳同一对地板/天花板,与走哪条路无关 —— 面板预估与真实结算共用这一行(single source),
  // 三条路径的加减都在这条钳制**之内**,谁也别想越过 98% 或跌破 15%。
  const clampRate = (v: number) => Math.min(BT_RATE_CEIL, Math.max(BT_RATE_FLOOR, v))
  const baseRate = breakthroughBaseRate(majorStep, at) + (mods.breakthroughRate ?? 0)
    + (mods.luck ?? 0) * 0.05 - impurityBreakthroughPenalty(player.linggen.roots)

  // ── 境中三途(§5.2):只对小关。大关走天劫,已有自己的接劫姿态,不再叠第二个旋钮 ──
  const pathDef = majorStep ? undefined : (btPathDef(useGame().btPath) ?? BT_PATHS[0])
  const layer = player.major * SUB_PER_MAJOR + player.sub
  // 境界巩固:新境未稳 → 小关赢面折一档(稳固后自动归零)。大关不看率,故不参与
  const unstablePenalty = majorStep ? 0 : consolidationRatePenalty()
  /** 某条路此刻的灵气价 */
  const qiCostOf = (p: BtPathDef) => breakthroughQiCostOf(player.qiCapValue, p.qiRatio)
  /** 某条路此刻的赢面(参悟恒 1:它是必成,不该显示一个小数让人去赌) */
  const rateOf = (p: BtPathDef) => p.sure ? 1 : clampRate(
    baseRate + (p.eatsFailBonus ? streakBonus : 0) + p.rateDelta - unstablePenalty
  )
  const rate = pathDef ? rateOf(pathDef) : clampRate(baseRate + streakBonus)
  const qiCost = pathDef ? qiCostOf(pathDef) : breakthroughQiCostOf(player.qiCapValue, BT_QI_COST_RATIO)
  // §13.1「仙人阶突破」:仙界之内的大关另需**仙元力**(灵泉台凝聚,§9.1)。
  // 灵泉台在 major 9 解锁,与这里「仙界内大关」的口径自洽 ——
  // 飞升(8→9)不设此关,否则玩家在拿到第一座灵泉台之前就被卡死。
  const yuanCost = majorStep && !player.atMaxRealm && worldOf(player.major) === 'immortal' ? IMMORTAL_BT_YUAN : 0

  let reason = ''
  if (player.dead) reason = '身死道消,待转世'
  else if (player.atMaxRealm) reason = '已至此界尽头'
  else if (!player.expFull) reason = '修为未盈'
  else if (res.qi < qiCost) reason = '灵气不足'
  // 参悟另付道韵:这一条排在灵气之后 —— 先补能立刻补的(打坐),再谈要攒的(抄经)
  else if (pathDef?.wudaoCost && res.wudao < pathDef.wudaoCost(layer)) reason = '道韵不足'
  else if (pathDef?.contributionCost && useSect().contribution < pathDef.contributionCost(layer)) reason = '门派贡献不足'
  else if (yuanCost > 0 && gnValue(res.currencyOf('xianyuanli')) < yuanCost) reason = '仙元力不足'
  // 大关多一道前置:本境界的巅峰妖兽须先斩。
  // 排在这一串最后 —— 前面几条是「资源不够」,这条是「你还不够格」;
  // 先把能立刻去补的短板说清楚,再提这道硬关。
  else if (majorStep && !player.atMaxRealm && !player.slainBeasts.includes(player.major)) {
    const b = peakBeastFor(player.major)
    reason = b ? `须先斩「${b.name}」` : '须先过兽关'
  }

  const needBeast = majorStep && !player.atMaxRealm && !player.slainBeasts.includes(player.major)
  // 劫痕:大关渡劫连败的累积补偿,折进劫初气血池(预估与结算共用这一份 panel → 同源)
  const scarBonus = breakthroughScarBonus(player.btMajorScar)
  const panel = buildTribulationPanel(
    player.finalStats, reliefFor(player.major), player.major, scarBonus,
    btTrialPoolBonus(), btTrialResistBonus()
  )
  // 接劫姿态:预置读数与结算同一入口 —— 面板说的承劫率就是点下按钮后的承劫率
  const decision = resolveTribDecision(
    useGame().tribDecision as TribDecisionId | '', player.major, res
  )
  const hasTrib = majorStep && !player.atMaxRealm
  // 劫种附加层:心魔劫/幻境劫 —— 与结算同源(预估也吃这一层,否则「说的 ≠ 做的」)
  const aug = hasTrib ? tribulationAugment(player.major) : null
  const beastName = majorStep ? (peakBeastFor(player.major)?.name ?? '兽关') : ''
  // 前置节点清单:快照字段与上面 if-else 逐字对应(顺序即语义)
  const stages = breakthroughStages({
    dead: player.dead,
    atMaxRealm: player.atMaxRealm,
    expFull: player.expFull,
    qi: res.qi,
    qiCost,
    yuanCost,
    yuan: gnValue(res.currencyOf('xianyuanli')),
    majorStep,
    beastSlain: player.slainBeasts.includes(player.major),
    beastName,
    hasTribulation: hasTrib
  })
  const cons = readConsolidation()
  return {
    can: !reason, reason, majorStep, needBeast,
    targetName: nextTargetName(player.major, player.sub),
    qiCost, yuanCost, rate, stages,
    rewards: {
      // 参悟不发钻石(它不叫「渡」)—— 面板与结算读同一处
      diamonds: player.atMaxRealm || pathDef?.diamonds === false ? 0
        : (majorStep ? DIAMOND_PER_MAJOR : DIAMOND_PER_MINOR),
      gongfa: hasTrib ? tribulationGongfaPreview(player.major)?.name : undefined
    },
    failure: {
      // 小关「越败越耐受」:折损随连败递减(下限 BT_MINOR_LOSS_FLOOR);
      // 大关不走此路,仍用 BT_FAIL_EXP_LOSS —— 面板与结算共用这一个字段(single source)
      // 险进:折损按路径倍率放大,且它本就不吃连败保底(不吃保底也不该吃递减)。
      expLossPct: majorStep
        ? BT_FAIL_EXP_LOSS
        : Math.min(1, (pathDef?.eatsFailBonus === false
          ? BT_FAIL_EXP_LOSS
          : breakthroughMinorLossPct(player.btFailStreak)) * (pathDef?.lossMult ?? 1)),
      injurySec: INJURY_DURATION_SEC,
      yieldExpLossPct: BT_YIELD_EXP_LOSS
    },
    streak: majorStep ? undefined : {
      count: player.btFailStreak,
      // 险进不吃保底:面板上那个 +X% 若照旧显示,就等于骗人去赌
      bonus: pathDef?.eatsFailBonus === false ? 0 : streakBonus
    },
    /** 三途读数(大关为 undefined):三条路各付多少、各掷多准、成后各得什么 */
    path: pathDef ? {
      current: pathDef.id,
      options: BT_PATHS.map((p): BtPathOption => {
        const cost = qiCostOf(p)
        const wudaoCost = p.wudaoCost?.(layer)
        const contributionCost = p.contributionCost?.(layer)
        const lack = player.dead ? '身死道消'
          : !player.expFull ? '修为未盈'
            : res.qi < cost ? `灵气不足(需 ${Math.round(p.qiRatio * 100)}%)`
              : wudaoCost !== undefined && res.wudao < wudaoCost ? `道韵不足(需 ${wudaoCost})`
                : contributionCost !== undefined && useSect().contribution < contributionCost
                  ? `门派贡献不足(需 ${contributionCost})`
                  : ''
        return {
          id: p.id, name: p.name, motto: p.motto, desc: p.desc,
          qiCost: cost, rate: rateOf(p), wudaoCost, contributionCost, wudaoGain: p.wudaoGain?.(layer),
          ok: !lack, reason: lack
        }
      })
    } : undefined,
    winStreak: { cur: player.btWinStreak, best: player.btBestWinStreak },
    scar: { count: player.btMajorScar, bonus: scarBonus },
    consolidation: {
      unstable: cons.unstable,
      done: cons.done,
      need: cons.need,
      penalty: CONSOLIDATE_RATE_PENALTY,
      rows: cons.rows.map((r) => ({
        id: r.id, name: r.name, desc: r.desc, progress: r.progress, target: r.target, done: r.done
      }))
    },
    trial: readBtTrial(),
    tribulation: hasTrib ? {
      kind: tribulationKind(player.major).name,
      estimate: tribulationEstimate(panel, player.major, decision, aug),
      parts: panel.parts,
      decision,
      augment: aug ? { id: aug.id, name: aug.name, desc: aug.desc } : null
    } : undefined
  }
}

export interface BreakthroughOutcome {
  ok: boolean
  majorStep: boolean
  rate: number
  info: BreakthroughInfo
  tribulation?: {
    kind: string; waves: number; lines: string[]; minPool: number
    yielded?: boolean; decisionFired?: boolean
  }
  /** 这一破顺带解锁的称号名(纯派生差集,供结算弹窗展示「实得」明细) */
  newTitles?: string[]
}

/** 当前已解锁称号 id 快照 —— 只为算「突破前后差集」,不参与任何数值 */
function titleIds(): string[] {
  return usePlayer().unlockedTitleList.map((t) => t.id)
}

/** 突破后新解锁的称号名(before 为突破前的 id 快照) */
function newTitleNames(before: string[]): string[] {
  return usePlayer().unlockedTitleList.filter((t) => !before.includes(t.id)).map((t) => t.name)
}

/** 破境成功的一致落账:本世连渡 +1,并刷新生涯最高连渡纪录(跨世只增不减,供修行簿) */
function bumpWinStreak(player: ReturnType<typeof usePlayer>): void {
  player.btWinStreak += 1
  player.btBestWinStreak = Math.max(player.btBestWinStreak, player.btWinStreak)
}

/** 破境谱:把刚踏入的境界记入册(跨世保留;同一境界重复记为空操作) */
function recordCodexRealm(player: ReturnType<typeof usePlayer>): void {
  if (!player.btCodexRealms.includes(player.major)) {
    player.btCodexRealms = [...player.btCodexRealms, player.major]
  }
}

/**
 * 小关功成的落账:**唯一出口**。掷率成功、参悟必成、看广告保过共用这一处 ——
 * 三处都以「这一关成了」为前提,故落账只差三个开关:
 *   · `diamonds` —— 参悟不发钻石(它不是「渡」);
 *   · `streak`   —— 参悟不计连渡(同理);
 *   · `wudao`    —— 险进成后额外道韵(正数入账)。
 * 除这三项外,三者逐字一致:不另造第二套成功分支。
 */
function settleMinorSuccess(
  info: BreakthroughInfo, player: ReturnType<typeof usePlayer>,
  res: ReturnType<typeof useResources>, ui: ReturnType<typeof useUi>,
  opt: { diamonds?: boolean; streak?: boolean; wudao?: number } = {}
): BreakthroughOutcome {
  const before = titleIds()
  player.advanceRealm(false)
  player.btFailStreak = 0
  // 破境谱:走过的境界入册(跨世累计,是「走过的路」而非本世进度)
  recordCodexRealm(player)
  // 连击:小关连赢累加(败时由 failBreakthrough 清零),并刷生涯最高连渡
  if (opt.streak !== false) bumpWinStreak(player)
  if (opt.diamonds !== false) res.addCurrency('zuanshi', DIAMOND_PER_MINOR)
  if (opt.wudao) res.wudao += opt.wudao
  const newTitles = newTitleNames(before)
  ui.toast(
    opt.streak === false ? `参悟有成,晋入 ${player.realmName}` : `小关功成,晋入 ${player.realmName}`,
    'good'
  )
  return { ok: true, majorStep: false, rate: info.rate, info, newTitles }
}

/** 真突破:门槛不满足时一分不动(原作 breakthroughFlow 红线) */
export function attemptBreakthrough(): BreakthroughOutcome | null {
  const info = breakthroughInfo()
  if (!info.can) return null

  const player = usePlayer()
  const res = useResources()
  const ui = useUi()

  res.spendQi(info.qiCost)
  // §13.1 仙人阶突破:仙元力与灵气同扣(门槛已在 breakthroughInfo 校验过,这里只落账)
  if (info.yuanCost > 0) res.spendCurrency('xianyuanli', info.yuanCost)
  const isMajor = info.majorStep && !player.atMaxRealm

  if (isMajor) {
    // 渡劫所得按「渡这一劫时的境界」判定 —— advanceRealm 会推进 major,故先记下
    const fromMajor = player.major
    // 姿态读数取自 info —— 面板显示的承劫率与实际结算逐字同源(single source 红线)
    const decision = info.tribulation?.decision
    return settleMajorBreakthrough(info, fromMajor, decision)
  }

  // ── 三途分流:只分「付多少、怎么定成败、成后给什么」,出口仍是那两个 ──
  const path = btPathDef(useGame().btPath) ?? BT_PATHS[0]
  // 参悟先扣道韵:门槛已在 breakthroughInfo 校验过,这里只落账
  if (path.wudaoCost) res.wudao = Math.max(0, res.wudao - path.wudaoCost(player.major * SUB_PER_MAJOR + player.sub))
  // 借势先扣门派贡献:同上,门槛已校验,这里只落账
  if (path.contributionCost) useSect().spendContribution(path.contributionCost(player.major * SUB_PER_MAJOR + player.sub))

  // 参悟:必成。它不发钻石、不计连渡 —— 这三条一起构成「不求快,只求明」的代价。
  if (path.sure) {
    return settleMinorSuccess(info, player, res, ui, { diamonds: false, streak: false })
  }

  const rng = createRandom()
  const ok = rng.chance(info.rate)
  if (ok) {
    return settleMinorSuccess(info, player, res, ui, { wudao: path.wudaoGain?.(player.major * SUB_PER_MAJOR + player.sub) })
  }
  // 折损取自 info(含连败递减与路径倍率)—— 面板预告的折损与真结算逐字同源(single source)
  // 险进失手**不累积连败保底**:它本就不吃保底,若失败还攒保底,就成了「用险进刷保底再稳赢」的白嫖路。
  failBreakthrough(useCultivation(), player, info.failure.expLossPct, true, path.eatsFailBonus)
  ui.toast(`关口失手,折损 ${Math.round(info.failure.expLossPct * 100)}% 修为……`, 'bad')
  return { ok: false, majorStep: false, rate: info.rate, info, newTitles: [] }
}

/**
 * 看广告保过(IAA):资粮门槛与常规突破**逐字同一口径**(修为未盈 / 灵气不足 /
 * 仙元力不够 / 兽关未斩一律不可点),差别只在「成 / 败」这一步 ——
 * 小关不再掷率,大关也不再看天劫脸色,一律按「承下」记。
 *
 * 落账走的仍是与 attemptBreakthrough 完全相同的出口(settleMinorSuccess /
 * applyTribOutcome),不另造第二套结算 —— 面板预估与结算同源这条红线不受影响。
 * 调用方须先完整看完激励视频(showRewardedVideo 返回 true)才可调它。
 */
export function attemptGuaranteedBreakthrough(): BreakthroughOutcome | null {
  const info = breakthroughInfo()
  if (!info.can) return null

  const player = usePlayer()
  const res = useResources()
  const ui = useUi()

  res.spendQi(info.qiCost)
  if (info.yuanCost > 0) res.spendCurrency('xianyuanli', info.yuanCost)
  const isMajor = info.majorStep && !player.atMaxRealm

  if (isMajor) {
    // 渡劫所得按「渡这一劫时的境界」判定 —— advanceRealm 会推进 major,故先记下
    const fromMajor = player.major
    return settleMajorBreakthrough(info, fromMajor, info.tribulation?.decision, true)
  }
  // 广告保过:不扣道韵(广告本身已经是这笔账),三途的骰子也不参与 —— 它自己就是那条「必成」。
  // 灵气价仍按当前所选路径付,门槛也一致;想绕开参悟的道韵要求,把路换成稳进/险进即可。
  // 借势的贡献仍照扣 —— 它是「动用了宗门之势」的实账,不是可免的代价。
  const borrow = btPathDef(useGame().btPath) ?? BT_PATHS[0]
  if (borrow.contributionCost) {
    useSect().spendContribution(borrow.contributionCost(player.major * SUB_PER_MAJOR + player.sub))
  }
  return settleMinorSuccess(info, player, res, ui)
}

/**
 * 大关渡劫落账:**唯一结算出口**。交互渡劫(逐道出招)与即时/一次性推演都汇到这里 ——
 * 输入是「这一劫推完后的读数」,输出是战报。成/败/弃劫逐字一致,不另造第二套渡劫函数。
 */
interface TribOutcomeInput {
  info: BreakthroughInfo
  fromMajor: number
  kindName: string
  waves: number
  lines: string[]
  minPool: number
  survived: boolean
  yielded: boolean
  decisionFired: boolean
  /** 劫中出招总次数(道基铭刻的「是否力战」读数;即时/一次性路径为 0 或 1) */
  skillsUsed: number
}

function applyTribOutcome(o: TribOutcomeInput): BreakthroughOutcome {
  const player = usePlayer()
  const res = useResources()
  const cult = useCultivation()
  const game = useGame()
  const ui = useUi()
  let newTitles: string[] = []
  // 道基铭刻:每一劫落账都留一句(纯身份,不挂加成) —— 由池底深度与出招次数派生。
  player.tribEpitaph = tribEpitaphOf(o.minPool, o.skillsUsed, o.survived, o.yielded)
  // 照面即入册(图鉴"渡劫"节):唯一的结算出口登记劫型/劫种,即时与交互两条路都经此
  const kindId = tribulationKind(o.fromMajor).id
  if (!player.seenTribKinds.includes(kindId)) player.seenTribKinds.push(kindId)
  const augId = tribulationAugment(o.fromMajor)?.id ?? ''
  if (augId && !player.seenTribAugments.includes(augId)) player.seenTribAugments.push(augId)
  if (o.survived) {
    const before = titleIds()
    player.advanceRealm(true)
    player.btFailStreak = 0
    // 劫既已过,痕自消:这一世的劫痕随成功清零
    player.btMajorScar = 0
    // 破境谱:新境入册
    recordCodexRealm(player)
    // 新境未稳:大关渡成才入巩固期(小关每层都收尾就成了任务墙,不做)
    beginConsolidation()
    // 这一劫既已过去,劫影也散了 —— 试炼加成只对渡它的那一劫有效
    clearBtTrial()
    // 连击:大关渡成同样算一渡,并刷生涯最高连渡
    bumpWinStreak(player)
    newTitles = newTitleNames(before)
    game.track('realms_advanced')
    // 钻石(§13.1):原「活动、充值」无对应系统 → 挂到渡劫成功这条真实里程碑上
    res.addCurrency('zuanshi', DIAMOND_PER_MAJOR)
    ui.toast(`渡过${o.kindName},晋入 ${player.realmName}!`, 'good')
  } else if (o.yielded) {
    // 弃劫保身:软着陆 —— 折损减半、不挂道伤
    failBreakthrough(cult, player, BT_YIELD_EXP_LOSS, false)
    // 弃劫也算一度败:留一道劫痕,下次渡劫的气血池厚一档(补偿「这一世还没走完的关」)
    player.btMajorScar += 1
    ui.toast(`弃${o.kindName}保身,道基受损……`, 'bad')
  } else {
    failBreakthrough(cult, player)
    // 硬失败:同样留一道劫痕
    player.btMajorScar += 1
    ui.toast(`渡过${o.kindName}失败,气血枯竭……`, 'bad')
  }
  // 劫中得法:雷劫道统只在渡劫时分现身(确定性发放,见 core/gongfaGain —— 境界只升不降,
  // 走概率会让强运者此生都撞不见,那就是永久拿不到)。弃劫者不配这份法。
  if (!o.yielded) {
    const gained = grantTribulationGongfa(o.fromMajor)
    if (gained) ui.toast(`劫云散处拾得一部「${gained}」`, 'good')
  }
  return {
    ok: o.survived, majorStep: true, rate: o.info.rate, info: o.info, newTitles,
    tribulation: {
      kind: o.kindName, waves: o.waves, lines: o.lines, minPool: o.minPool,
      yielded: o.yielded, decisionFired: o.decisionFired
    }
  }
}

/**
 * 看广告保过的大关战报:天劫照推(逐道伤害仍走 tribWaveForecast,与界面上那条逐道
 * 预计线同源),但结果按「承下」记 —— 池一将见底,由护道之力接住(池不枯),故不照抄
 * trace 的枯竭行。纯表现层合成,不新增任何渡劫数学口径。
 */
function guaranteedTribReport(
  panel: TribulationPanel, major: number, aug: TribulationAugment | null
): { kindName: string; waves: number; lines: string[]; minPool: number } {
  const kind = tribulationKind(major)
  const fcast = tribWaveForecast(panel, major, aug)
  // 与 trace 同一回复口径:无生机之劫不回血
  const regen = kind.noHeal ? 0 : panel.regenFrac * (kind.healMult ?? 1)
  let pool = panel.pool
  let minPool = pool
  const lines: string[] = [`护道之力入劫:这一劫${kind.name}保过`]
  for (let i = 0; i < fcast.length; i++) {
    pool -= fcast[i]
    let rescued = false
    if (pool <= 0) { pool = 0.12; rescued = true }
    pool += regen
    minPool = Math.min(minPool, pool)
    lines.push(`第 ${i + 1} 道${kind.name}:受 ${Math.round(fcast[i] * 100)}%,余 ${(pool * 100).toFixed(0)}%${rescued ? '(护道之力接住)' : ''}`)
  }
  lines.push(`${fcast.length} 道天劫尽数承下,劫云散!`)
  return { kindName: kind.name, waves: fcast.length, lines, minPool }
}

/**
 * 大关渡劫结算(即时尝试/一次性推演):即时尝试与引劫读条完成共用这一处(成/败/弃劫逐字一致)。
 * 与 attemptBreakthrough 同一口径 —— 不另造第二套渡劫函数。渡劫所得按「渡这一劫时的境界」判定。
 * forceSurvive=true 为**看广告保过**:跳过天劫掷定,按「承下」记(走同一个 applyTribOutcome 出口)。
 */
export function settleMajorBreakthrough(
  info: BreakthroughInfo, fromMajor: number, decision: ResolvedTribDecision | undefined,
  forceSurvive = false
): BreakthroughOutcome {
  const player = usePlayer()
  const res = useResources()
  const ui = useUi()
  // 面板与 breakthroughInfo 逐字同源(含劫痕加成):面板说的池深就是这一把结算的池深
  const panel = buildTribulationPanel(
    player.finalStats, reliefFor(player.major), player.major, breakthroughScarBonus(player.btMajorScar),
    btTrialPoolBonus(), btTrialResistBonus()
  )
  const aug = tribulationAugment(player.major)
  if (forceSurvive) {
    // 保过:天劫照推一遍取战报,但结果钉死在「承下」—— 姿态不再兑现,故不扣焚符/封韵资粮
    const rep = guaranteedTribReport(panel, player.major, aug)
    return applyTribOutcome({
      info, fromMajor, kindName: rep.kindName, waves: rep.waves, lines: rep.lines,
      minPool: rep.minPool, survived: true, yielded: false, decisionFired: false, skillsUsed: 0
    })
  }
  const rng = createRandom()
  const trace = traceTribulation(panel, player.major, rng, decision, aug)
  // 兑现即落账:焚符扣灵石、封韵扣道韵(预检已保证够付;扣不动则兜底,不崩溃)
  if (trace.decisionFired && decision) {
    if (decision.id === 'burn_charm' && decision.stoneCost) {
      if (!res.spendStone(decision.stoneCost)) ui.toast('灵石不够,符没烧起来', 'bad')
    } else if (decision.id === 'seal_wudao' && decision.wudaoCost) {
      if (res.wudao >= decision.wudaoCost) res.wudao -= decision.wudaoCost
      else ui.toast('道韵不够,韵没封住', 'bad')
    }
  }
  return applyTribOutcome({
    info, fromMajor, kindName: trace.kind.name, waves: trace.waves, lines: trace.lines,
    minPool: trace.minPool, survived: trace.survived, yielded: trace.yielded,
    decisionFired: trace.decisionFired, skillsUsed: trace.decisionFired ? 1 : 0
  })
}

/** 交互渡劫落账:逐道状态机跑完后调它 —— 与 settleMajorBreakthrough 共用一个出口 */
export function finalizeTribRun(run: TribRunState): BreakthroughOutcome {
  const info = breakthroughInfo()
  const kind = tribulationDef(run.kindId)
  // 焚符/封韵在出招时已扣费,这里只把「是否烧过」如实报进战报
  const decisionFired = !!run.uses.burn_charm || !!run.uses.seal_wudao
  return applyTribOutcome({
    info, fromMajor: run.fromMajor, kindName: kind.name, waves: run.waves, lines: run.lines,
    minPool: run.minPool, survived: run.survived, yielded: run.yielded, decisionFired,
    skillsUsed: skillsUsed(run)
  })
}

// ---------- 引劫读条(仅大关;时长/进度见 core/tribulationChannel) ----------

/** 入定引劫:启动即扣灵气/仙元力(中断全额退回)。仅大关可启 */
export function startTribChannel(now: number): boolean {
  const info = breakthroughInfo()
  if (!info.can || !info.majorStep) return false
  const player = usePlayer()
  const res = useResources()
  if (!res.spendQi(info.qiCost)) return false
  if (info.yuanCost > 0 && !res.spendCurrency('xianyuanli', info.yuanCost)) {
    res.addQi(info.qiCost) // 仙元力不够则回滚灵气,不留半截账
    return false
  }
  player.tribulationChannel = {
    fromMajor: player.major,
    startedAt: now,
    needSec: channelDurationSec(player.major),
    qiPaid: info.qiCost,
    yuanPaid: info.yuanCost
  }
  return true
}

/** 中断引劫:全额退回,不收罚(不做挫败设计) */
export function abortTribChannel(): void {
  const player = usePlayer()
  const res = useResources()
  const ch = player.tribulationChannel
  if (!ch) return
  res.addQi(ch.qiPaid)
  if (ch.yuanPaid > 0) res.addCurrency('xianyuanli', ch.yuanPaid)
  player.tribulationChannel = null
}

/** 读条到期:开劫,进入逐道出招进行态 —— **仅客户端** tick 调用,服务端不碰(避双发;与 settleEggHatch 同范式)。
 *  读满**不再直接结算**:改为落地 player.tribRun,由玩家逐道出招,跑完走 finalizeTribRun。 */
export function settleTribChannel(now: number): void {
  const player = usePlayer()
  const ch = player.tribulationChannel
  if (!ch) return
  if (now - ch.startedAt < ch.needSec * 1000) return // 未满,不动
  player.tribulationChannel = null
  startTribRun(ch.fromMajor, { qiPaid: ch.qiPaid, yuanPaid: ch.yuanPaid })
}

/** 开劫:冻结面板快照(含劫痕)、预掷整段噪声,落地 player.tribRun。资粮沿用引劫时已扣的那笔 */
export function startTribRun(fromMajor: number, paid: { qiPaid: number; yuanPaid: number }): void {
  const player = usePlayer()
  const panel = buildTribulationPanel(
    player.finalStats, reliefFor(fromMajor), fromMajor, breakthroughScarBonus(player.btMajorScar),
    btTrialPoolBonus(), btTrialResistBonus()
  )
  const aug = tribulationAugment(fromMajor)
  const run = createTribRun({
    fromMajor, pool: panel.pool, resist: panel.resist, regenFrac: panel.regenFrac,
    augId: aug?.id ?? '', rng: createRandom(), qiPaid: paid.qiPaid, yuanPaid: paid.yuanPaid
  })
  // 照面即入册(图鉴"渡劫"节)在结算出口 applyTribOutcome 统一登记 —— 即时与交互两条路都经它
  player.tribRun = run
}

/**
 * 劫中出招:点下一个招式接这一道。代价当场扣(焚符耗灵石、封韵耗道韵;不退款),
 * 付不起或次数用尽则不可点。跑完最后一道即调 finalizeTribRun 落账,弹战报。
 * **只由 UI 点击驱动** —— tick/离线绝不推进(避双发、不引入新信任面)。
 */
export function tribRunSkill(skill: TribSkillId): boolean {
  const player = usePlayer()
  const res = useResources()
  const ui = useUi()
  const run = player.tribRun
  if (!run || run.done) return false
  if (!skillUsable(run, skill)) return false
  const cost = tribSkillCost(skill, run.fromMajor)
  if (cost.stone !== undefined && !res.spendStone(cost.stone)) {
    ui.toast('灵石不够,符没备下', 'bad')
    return false
  }
  if (cost.wudao !== undefined) {
    if (res.wudao < cost.wudao) { ui.toast('道韵不够,韵没封住', 'bad'); return false }
    res.wudao -= cost.wudao
  }
  advanceTribRun(run, skill)
  if (run.done) {
    const out = finalizeTribRun(run)
    player.tribRun = null
    ui.breakthrough = breakthroughViewOf(out, true)
  }
  return true
}

/**
 * 把结算结果整理成界面弹窗视图 —— **唯一入口**:修炼页手动突破与引劫读条自动结算共用。
 * 失败时给一句去处提示,免得玩家「知道败了、不知道下一步」。
 */
export function breakthroughViewOf(out: BreakthroughOutcome, auto = false): BreakthroughView {
  const f = out.info.failure
  // 结算已落账,故此时读到的连败数即「下一次小关将用的那一档」
  const player = usePlayer()
  const streak = player.btFailStreak
  // 劫痕同理:败已落账,读到的正是「下次大关将吃到的那一档」
  const scar = player.btMajorScar
  const yielded = out.tribulation?.yielded
  const hint = out.ok ? undefined
    : yielded
      ? `弃劫保身:修为折损 ${Math.round(f.yieldExpLossPct * 100)}%,未挂道伤 · 补足后可再引劫`
      : `修为折损 ${Math.round(f.expLossPct * 100)}% · 道伤 ${f.injurySec} 秒(修炼页可以灵气疗伤)· 补足后可再来`
  return {
    majorStep: out.majorStep, ok: out.ok, rate: out.rate, targetName: out.info.targetName,
    rewards: { ...out.info.rewards, newTitles: out.newTitles?.length ? out.newTitles : undefined },
    failure: out.info.failure, hint,
    streak: { count: streak, bonus: breakthroughStreakBonus(streak) },
    scar: { count: scar, bonus: breakthroughScarBonus(scar) },
    // 连击读数:只有成功才显示(败由 failBreakthrough 清零,显示 0 反而扫兴)
    winStreak: out.ok ? player.btWinStreak : undefined,
    auto, tribulation: out.tribulation
  }
}

/**
 * 失败落账:硬失败折损 BT_FAIL_EXP_LOSS 并挂道伤;弃劫保身走软着陆(折损减半、不挂道伤)。
 * 参数默认值即硬失败口径 —— 不另造第二套失败函数。
 * 任何失败(含弃劫)都累加连败计数(供下次小关吃保底率),并清零连击(败即断连);
 * 同时刷新生涯最长连败纪录(跨世只增不减,供修行簿展示)。
 */
function failBreakthrough(
  cult: ReturnType<typeof useCultivation>, player: ReturnType<typeof usePlayer>,
  lossPct = BT_FAIL_EXP_LOSS, injury = true, accrue = true
) {
  // accrue=false:险进失手不计入连败(它本就不吃保底,双向一致才不会被拿来刷保底)
  if (accrue) {
    player.btFailStreak += 1
    player.btBestFailStreak = Math.max(player.btBestFailStreak, player.btFailStreak)
  }
  player.btWinStreak = 0
  player.loseExpPct(lossPct)
  if (!injury) return
  // 伤时长由 buffs 表单一定义,此处只引用 id —— 「界面说的话 = 数据做的事」
  cult.addBuff('injury', Date.now())
}
