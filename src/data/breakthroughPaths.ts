import { BT_QI_COST_RATIO } from './constants'

// 境中三途(UPGRADE_CONTENT_DESIGN §5.2):小关破境从「点一下」变成「怎么升」。
//
// 纪律:
//   · **只对小关生效**。大关走天劫,已有自己的「接劫姿态」(tribulationDecisions),
//     两套取舍叠在一起会让面板出现两个旋钮 —— 那就不叫取舍了。
//   · 三条路径**共用同一个成功出口**(settleMinorSuccess)与同一个失败出口(failBreakthrough),
//     本表只决定「付多少、掷多准、成后给什么」,不新开结算分支。
//   · 率一律钳在 [BT_RATE_FLOOR, BT_RATE_CEIL],与本表无关 —— 面板说的率就是结算掷的率。
//
// 灵气消耗**按路径不同**(这是三者真正分开的地方):
//   稳进 60%(多攒一程,换 +8% 赢面)、险进 25%(半口气就敢叩,换更差的骰子)、
//   参悟 40%(即原制)+ 道韵,换一次必成。
// 之所以不统一成 40% 再谈「持有量」:那会让「险进」变成「持有 25% 却要付 40%」的自相矛盾。

export type BtPathId = 'steady' | 'risky' | 'insight' | 'borrow'

export interface BtPathDef {
  id: BtPathId
  name: string
  /** 面板上那四五个字,选择时看的就是它 */
  motto: string
  desc: string
  /** 灵气消耗占上限的比例 */
  qiRatio: number
  /** 率调整(仍钳在地板/天花板之内) */
  rateDelta: number
  /** 失败折损倍率 */
  lossMult: number
  /** 必成 */
  sure: boolean
  /** 成后发钻石 */
  diamonds: boolean
  /** 成后计入「连渡」 */
  streak: boolean
  /** 吃「连败保底」这一加成 */
  eatsFailBonus: boolean
  /** 成后额外得道韵(按层序) */
  wudaoGain?: (layer: number) => number
  /** 额外要付的道韵(按层序) */
  wudaoCost?: (layer: number) => number
  /** 借势:额外要付的门派贡献(按层序) */
  contributionCost?: (layer: number) => number
}

/**
 * 层序 = 生涯第几层(realmIndex)。三条路径的代价都按它涨,
 * 这样前 20 层便宜、后 20 层贵,和修为需求的量级同步。
 */
const wudaoCostOf = (layer: number): number => 10 + Math.floor(Math.max(0, layer) / 6) * 3
const wudaoGainOf = (layer: number): number => 8 + Math.floor(Math.max(0, layer) / 8) * 2
/** 借势的贡献价:与层序同步涨,但比道韵便宜得多 —— 贡献本就是日常攒的东西 */
const contributionCostOf = (layer: number): number => 20 + Math.floor(Math.max(0, layer) / 4) * 8

export const BT_PATHS: BtPathDef[] = [
  {
    id: 'steady',
    name: '稳进',
    motto: '一步一印',
    desc: '把灵气压到六成再叩关,赢面多八成之一;代价是要多等一程。',
    qiRatio: 0.6,
    rateDelta: 0.08,
    lossMult: 1,
    sure: false,
    diamonds: true,
    streak: true,
    eatsFailBonus: true
  },
  {
    id: 'risky',
    name: '险进',
    motto: '以命换路',
    desc: '半口气就敢叩关:灵气只要两成半,赢面低一档、失手折损重五成;成了多留一分道韵。',
    qiRatio: 0.25,
    rateDelta: -0.1,
    lossMult: 1.5,
    sure: false,
    diamonds: true,
    // 以命换路没有「越败越稳」这回事:不吃保底,失手也不累积保底
    streak: true,
    eatsFailBonus: false,
    wudaoGain: wudaoGainOf
  },
  {
    id: 'insight',
    name: '参悟',
    motto: '不求快,只求明',
    desc: '以道韵换一次必成。不发钻石,也不算连渡 —— 它不是「渡」,是想明白了。',
    qiRatio: BT_QI_COST_RATIO,
    rateDelta: 0,
    lossMult: 1,
    sure: true,
    diamonds: false,
    streak: false,
    eatsFailBonus: false,
    wudaoCost: wudaoCostOf
  },
  {
    id: 'borrow',
    name: '借势',
    motto: '借山为势',
    desc: '借宗门之势叩关:赢面再高一档;代价是门中贡献,且失手折损更重。',
    qiRatio: 0.45,
    rateDelta: 0.12,
    lossMult: 1.3,
    sure: false,
    diamonds: true,
    streak: true,
    eatsFailBonus: true,
    contributionCost: contributionCostOf
  }
]

const BY_ID = new Map(BT_PATHS.map((p) => [p.id, p]))

export function btPathDef(id: string): BtPathDef | undefined {
  return BY_ID.get(id as BtPathId)
}

/** 坏档 / 旧档一律归到「稳进」——它是三者里最保守的一条,回落不会把人送进赌局 */
export const BT_PATH_FALLBACK: BtPathId = 'steady'

export function sanitizeBtPath(v: unknown): BtPathId {
  return typeof v === 'string' && BY_ID.has(v as BtPathId) ? (v as BtPathId) : BT_PATH_FALLBACK
}
