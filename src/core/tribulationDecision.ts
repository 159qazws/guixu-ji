// 劫前决策层:把「这一劫要怎么接」拆成四个可读维度,供 UI 在玩家按下决意之前摊开。
//
// 一切读数都取自 TribulationPanel —— 与结算用的同一份数据,不在这里另算一套。
// 这四个维度不是四个可以各自堆满的加成,而是「同一池子在不同劫型下的厚薄」:
//   护持 = 劫初气血池;恢复 = 每波回血;抗性 = 每波折减;爆发 = 你能在几道之内打完。

import {
  TRIB_RESIST_CAP, TRIB_WAVE_BASE_FRACTION, TRIB_WAVE_INDEX_STEP, TRIB_WAVE_MAJOR_STEP
} from '@/data/constants'
import type { TribulationDef } from '@/data/tribulations'
import type { TribPrepId } from '@/data/tribPreps'
import { tribulationKind } from './tribulation'
import type { TribulationPanel } from './tribulation'
import { tribulationWaves } from './formulas'

export type PrepKey = 'guard' | 'sustain' | 'resist' | 'burst'

export const PREP_NAMES: Record<PrepKey, string> = {
  guard: '护持',
  sustain: '恢复',
  resist: '抗性',
  burst: '爆发'
}

/** 0..3 星;0 星在界面上置灰,表示这一维系一物可依 */
export type PrepStars = 0 | 1 | 2 | 3

/** 星槽读法:门槛写在数据里,界面不自己判段 */
const STEPS = [0.08, 0.2, 0.34]

function starOf(v: number): PrepStars {
  if (v <= 0) return 0
  if (v < STEPS[0]) return 1
  if (v < STEPS[1]) return 2
  return 3
}

export const PREP_STAR_TEXT: Record<PrepStars, string> = {
  0: '·',
  1: '✧',
  2: '✧✧',
  3: '✧✧✧'
}

/** 备劫清单的一档:0 星=一无所依,1 星=薄,≥2 星=可依 */
export type PrepState = 'ready' | 'weak' | 'missing'

export interface PrepItem {
  key: PrepKey
  state: PrepState
  /** 缺在哪 / 已备下什么 */
  how: string
  /** 可去补的东西(物品 id);'' = 无处可补 */
  to: string
  /** 若可直购备劫物,给出其 id 供界面出按钮(见 data/tribPreps) */
  prepId?: TribPrepId
}

function stateOf(star: PrepStars): PrepState {
  return star === 0 ? 'missing' : star === 1 ? 'weak' : 'ready'
}

/**
 * 备劫清单:把「四维缺口」翻成「能去哪补」。
 * 一律指向真实可得的出处(渡劫丹/护山丹可炼,布阵符/温养符可直购),
 * 不编造不存在的补法 —— 界面只照读,不自己拼文案。
 */
function buildChecklist(
  kind: TribulationDef, prep: Record<PrepKey, PrepStars>
): PrepItem[] {
  const guard = stateOf(prep.guard)
  const sustain = stateOf(prep.sustain)
  const resist = stateOf(prep.resist)
  return [
    {
      key: 'guard', state: guard,
      how: guard === 'ready' ? '护持已足'
        : guard === 'weak' ? '护持偏薄,再厚一分更稳' : '劫初气血池与常人无异,没有容错',
      to: guard === 'ready' ? '' : 'p_dujie',
      prepId: guard === 'ready' ? undefined : 'ward'
    },
    {
      key: 'sustain', state: sustain,
      how: kind.noHeal ? '此劫禁绝生机,补了也不进账'
        : sustain === 'ready' ? '生机绵续'
          : sustain === 'weak' ? '回元微薄,勉强吊命' : '每波全无回复,池只出不进',
      to: sustain === 'ready' || kind.noHeal ? '' : 'p_dujie',
      prepId: sustain === 'ready' || kind.noHeal ? undefined : 'temper'
    },
    {
      key: 'resist', state: resist,
      how: resist === 'ready' ? '减免可依'
        : resist === 'weak' ? '减免尚薄,可再削一分' : '毫无减免,天劫一分不少地落在身上',
      to: resist === 'ready' ? '' : 'p_shan'
    },
    {
      // 爆发这一维系劫型固有,仓促不可改 —— 只作提示,不给补法
      key: 'burst', state: 'ready',
      how: kind.frontLoaded ? '吐势起手最重,爆发定前三道生死' : '此劫逐道加重,急不来',
      to: ''
    }
  ]
}

export interface TribPlan {
  kind: TribulationDef
  waves: number
  prep: Record<PrepKey, PrepStars>
  /** 四项原始读数(不是星级),供需要精确数字时展开 */
  raw: Record<PrepKey, number>
  /** 逐道加重 / 起手最重 */
  waveShape: 'rising' | 'frontLoaded'
  /** 劫初池深与每波均值下的余量:负值表示理论上撑不完 */
  margin: number
  verdict: 'danger' | 'hard' | 'ok' | 'easy'
  /** 主要风险,按维度缺口排 */
  risks: string[]
  advice: string
  /** 备劫清单:每维系一档 + 可去哪补(读 prep,不另算) */
  checklist: PrepItem[]
}

/**
 * 四个维度的读数。
 * 护持/恢复直接读 panel;抗性读减免(封顶);爆发读「劫势本身打得多重」——
 * 空有减免而无攻伐是无意义的,所以爆发这一维记的是「你能否在天劫打完前结束它」,
 * 也就是 waveFrac 总和的倒数关系。这里只做展示,不参与结算。
 */
function rawDimensions(panel: TribulationPanel, major: number): Record<PrepKey, number> {
  const waves = tribulationWaves(major)
  // 爆发:以「全劫总伤害 vs 单波最大伤害」为尺度 —— 劫越短促、越靠前,爆发越有用
  const kind = tribulationKind(major)
  const burst = kind.frontLoaded ? 0.34 : Math.min(0.3, 0.3 / Math.max(1, waves / 6))
  return {
    guard: Math.max(0, panel.pool - 1),
    sustain: panel.regenFrac,
    resist: Math.min(TRIB_RESIST_CAP, panel.resist),
    burst
  }
}

/** 劫势评估:给玩家一个「该不该现在上」的判断,风险逐条列出 */
export function tribulationPlan(panel: TribulationPanel, major: number): TribPlan {
  const kind = tribulationKind(major)
  const waves = tribulationWaves(major)
  const raw = rawDimensions(panel, major)
  const prep: Record<PrepKey, PrepStars> = {
    guard: starOf(raw.guard),
    sustain: starOf(raw.sustain),
    resist: starOf(raw.resist),
    burst: starOf(raw.burst)
  }

  // 与 tribulationEstimate 同源:无噪声均值下的余量(单波取中位道数,不是首道)
  const perWave = TRIB_WAVE_BASE_FRACTION + TRIB_WAVE_MAJOR_STEP * Math.min(major, 9)
    + TRIB_WAVE_INDEX_STEP * ((waves - 1) / 2)
  const total = perWave * waves * kind.dmgMult * (1 - raw.resist)
  const regenTotal = kind.noHeal ? 0 : raw.sustain * waves
  const margin = panel.pool + regenTotal - total

  const verdict: TribPlan['verdict'] =
    margin < 0 ? 'danger' : margin < 0.25 ? 'hard' : margin < 0.8 ? 'ok' : 'easy'

  // 风险按「缺得最狠的那一维」说起:一个也没缺就别硬凑风险
  const risks: string[] = []
  if (kind.noHeal && prep.sustain === 0) risks.push('此劫禁绝生机,丹药与回血一概无效')
  else if (prep.sustain === 0) risks.push('每波全无回复,池只出不进')
  if (prep.resist === 0) risks.push('毫无减免,天劫一分不少地落在你身上')
  if (kind.shieldMult < 1 && raw.guard > 0.4) risks.push('护体灵光在此劫前折损大半,堆盾不如堆减伤')
  if (prep.guard === 0) risks.push('劫初气血池与常人无异,没有容错的余地')
  if (kind.frontLoaded) risks.push('此劫起手最重,前三道即定生死')
  if (!risks.length) risks.push('四维均有所依,此劫无甚破绽')

  const advice =
    verdict === 'danger' ? '以此状态引劫,多半道消 —— 先补减免与护持,或另择时机。'
    : verdict === 'hard' ? '能过,但会伤得不轻,且要赌一点天威的浮动。'
    : verdict === 'ok' ? '劫势在可控之内,备好丹药即可。'
    : '此劫于你已无甚威胁,可从容引动。'

  return {
    kind, waves, prep, raw,
    waveShape: kind.frontLoaded ? 'frontLoaded' : 'rising',
    margin, verdict, risks, advice,
    checklist: buildChecklist(kind, prep)
  }
}

export function verdictLabel(v: TribPlan['verdict']): string {
  return v === 'danger' ? '凶' : v === 'hard' ? '险' : v === 'ok' ? '平' : '易'
}
