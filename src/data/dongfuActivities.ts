// 洞府日课(规格书 §9.1「功能清单」) —— 饮灵泉 / 吟诗作赋 / 抚琴 / 入梦。
//
// 规格书这张表只给了「功能 + 收益形态」两列,**没给数值**(多行收益栏直接是「—」)。
// 因此本表只登记功能与形态,具体折算一律挂到既有真实标量上(见 core/dongfuService):
//   · 修为类 → cultPerSec × 秒数(与挂机/离线同一把尺,不新造经验公式);
//   · 阅历类 → 固定小额(与坊市客栈抽碎片同量级);
//   · 入梦   → 直接调用在线推进 advanceProduction(离线 = 同函数更大 dt 的老纪律)。
//
// 未收录的两项:开天书(§9.1 收益栏为「—」,无形态可依)、参悟天机
// (由 §12 天机榜承担,见 stores/bosses)。宁缺毋造。

export type DongfuActivityId = 'drink_spring' | 'chant' | 'qin' | 'dream'

export interface DongfuActivityDef {
  id: DongfuActivityId
  name: string
  desc: string
  /** 每日可做次数(§9.1 皆按日课处置) */
  dailyLimit: number
  /** 收益形态说明(口径同 §9.1「收益形态」列,界面直接展示) */
  effectText: string
  /** 规格书出处 */
  spec: string
}

export const DONGFU_ACTIVITIES: DongfuActivityDef[] = [
  {
    id: 'drink_spring', name: '饮灵泉',
    desc: '掬一捧灵泉,静坐半时辰,气自归元。',
    dailyLimit: 1, effectText: '修为', spec: '§9.1'
  },
  {
    id: 'chant', name: '吟诗作赋',
    desc: '以道入诗,胸中气象自开 —— 挂机之余的一桩雅事。',
    dailyLimit: 1, effectText: '修为 · 阅历', spec: '§9.1'
  },
  {
    id: 'qin', name: '抚琴',
    desc: '一曲终了,尘心尽洗。',
    dailyLimit: 1, effectText: '阅历', spec: '§9.1'
  },
  {
    id: 'dream', name: '入梦',
    desc: '梦里不知身是客,一晌贪欢 —— 醒来时功课照做。',
    dailyLimit: 1, effectText: '挂机加速两个时辰(首次免费)', spec: '§9.1'
  }
]

export function dongfuActivityById(id: string): DongfuActivityDef | undefined {
  return DONGFU_ACTIVITIES.find((a) => a.id === id)
}
