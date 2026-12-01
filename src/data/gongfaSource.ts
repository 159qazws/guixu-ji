import type { GongfaDef } from '@/types'
import { GONGFA, gongfaAtTier, tierOfMajor } from './gongfa'

// 功法获得途径:这世上没有白来的东西 —— 品级越高,路越窄。
//
// 六种来路(刻意做出**不同的体验**,不是同一件事换六种说法):
//   starter  开局自带     —— 每世起点随机一部,免费
//   market   坊市购得     —— 花灵石,明码标价(低阶功法的常规来路)
//   loot     历练掉落     —— 打赢了才有,越难的敌人掉得越好
//   event    际遇偶得     —— 帮了人、走了运,别人送的(靠机缘而非钱)
//   insight  悟道所得     —— 修为到境界、道韵够了,自己悟出来(不靠外物)
//   trial    试炼流传     —— 秘境/远征/终局才有的道统(唯一来路,有钱也买不到)
//
// 难度阶梯:品级 1-2 主要靠买;3 级要打或要悟;4 级需要机缘或试炼;
// 5 级**只能**从试炼/终局来 —— 「买不到」这一条本身就是内容。

export type GongfaSource = 'starter' | 'market' | 'loot' | 'event' | 'insight' | 'trial'

export interface GongfaSourceDef {
  id: GongfaSource
  name: string
  desc: string
  glyph: string
}

export const SOURCES: GongfaSourceDef[] = [
  { id: 'starter', name: '开局自带', desc: '入道时自择一部,不假外求。', glyph: '初' },
  { id: 'market', name: '坊市购得', desc: '有价之物,灵石换得。', glyph: '市' },
  { id: 'loot', name: '历练所得', desc: '从对手身上或废墟里捡回来的。', glyph: '战' },
  { id: 'event', name: '际遇偶得', desc: '有人赠你,有人遗你 —— 与你花了多少钱无关。', glyph: '缘' },
  { id: 'insight', name: '悟道所得', desc: '看到某一处,忽然就懂了。', glyph: '悟' },
  { id: 'trial', name: '试炼流传', desc: '秘境与天界之外传出来的道统,凡间买不到。', glyph: '秘' }
]

export interface ObtainPath {
  source: GongfaSource
  /** 该途径的具体说明 */
  detail: string
  /** 若为购买:灵石价(按品级指数) */
  stoneCost?: number
  /** 若为掉落/悟道:最低条件 */
  reqMajor?: number
  reqWudao?: number
  /** 若为试炼:哪一种试炼 */
  trialKind?: 'secret' | 'expedition' | 'tribulation'
}

/** 各部功法的获得途径(可多条,但高阶多半只有一条) */
export const OBTAIN_PATHS: Record<string, ObtainPath[]> = {
  // ── 入门层:买得到,也捡得到 ──
  gf_duanchao: [
    { source: 'starter', detail: '开局可选之一' },
    { source: 'market', detail: '坊市最寻常的剑典,随处可买', stoneCost: 200 }
  ],
  gf_shixing: [
    { source: 'market', detail: '山民所传,坊市有售', stoneCost: 220 }
  ],
  gf_jinliu: [
    { source: 'market', detail: '余烬宗流出的入门法', stoneCost: 260 }
  ],
  gf_cangshi: [
    { source: 'event', detail: '医者赠你,只为换你一句承诺' },
    { source: 'market', detail: '亦可在坊市买到', stoneCost: 240 }
  ],
  gf_zhuiying: [
    { source: 'loot', detail: '追影门的逃人身上常带一部' },
    { source: 'market', detail: '坊市有抄本', stoneCost: 300 }
  ],
  gf_naxi: [
    { source: 'starter', detail: '开局可选之一' },
    { source: 'market', detail: '几乎不值钱的养气法', stoneCost: 120 }
  ],
  gf_shibi: [{ source: 'market', detail: '坊市常见的护心法', stoneCost: 180 }],
  gf_xijin: [{ source: 'loot', detail: '横练武人身上搜得', reqMajor: 1 }],
  gf_shixu: [{ source: 'event', detail: '拾荒老人传你一眼识货的本事' }],

  // ── 中乘:要么打,要么悟 ──
  gf_ranhai: [
    { source: 'loot', detail: '焚天巨魔身上有残卷', reqMajor: 2 },
    { source: 'market', detail: '黑市偶尔流出,价钱不菲', stoneCost: 2400 }
  ],
  gf_lingchao: [
    { source: 'market', detail: '寒潮宗明码标价', stoneCost: 2200 },
    { source: 'loot', detail: '寒潮宗弟子散落在外,身上多半带一部', reqMajor: 3 }
  ],
  gf_kuangshi: [
    { source: 'loot', detail: '狂石一脉的传人多死在路上', reqMajor: 2 }
  ],
  gf_poluo: [
    { source: 'insight', detail: '在剑冢中静立三日,自悟其偏锋', reqMajor: 3, reqWudao: 40 }
  ],
  gf_wangyou: [
    { source: 'event', detail: '饮露散人所赠,只赠不卖' }
  ],
  gf_wanshi: [{ source: 'loot', detail: '顽石宗遗迹中掘出', reqMajor: 2 }],
  gf_kurong: [{ source: 'insight', detail: '观草木枯荣而得', reqMajor: 2, reqWudao: 30 }],
  gf_taxi: [
    { source: 'market', detail: '身法之书向来紧俏', stoneCost: 2600 },
    { source: 'insight', detail: '在溪涧踏石过河三年,身法自成', reqMajor: 3, reqWudao: 50 }
  ],
  gf_jinqi: [{ source: 'loot', detail: '金气一脉的残谱', reqMajor: 3 }],
  gf_lianhuan: [{ source: 'event', detail: '连胜之后,有人在台下递给你一卷' }],

  // ── 上乘:稀有,且各有各的门 ──
  gf_yinting: [
    { source: 'trial', detail: '雷劫之中悟得 —— 渡劫失败未死,反而有所得', trialKind: 'tribulation' }
  ],
  gf_hansha: [
    { source: 'loot', detail: '寒砂谷深处守墓之物', reqMajor: 4 }
  ],
  gf_xuanji: [
    { source: 'insight', detail: '玄枢一脉的印诀,只有自己推演才灵', reqMajor: 5, reqWudao: 120 }
  ],
  gf_jinmie: [
    { source: 'event', detail: '烬灭一脉只余一人,他不愿此道断绝' }
  ],
  gf_fuyou: [
    { source: 'trial', detail: '秘境幻境中走一遭,出来便懂了', trialKind: 'secret' }
  ],
  gf_kouguan: [
    { source: 'insight', detail: '每次叩关失败之后,都会更懂它一点', reqMajor: 5, reqWudao: 100 }
  ],
  gf_nishui: [{ source: 'loot', detail: '逆水行舟者的遗物', reqMajor: 4 }],
  gf_shicha: [{ source: 'event', detail: '得识察之术者,多半死于看得太清' }],
  gf_zhenmai: [{ source: 'trial', detail: '镇脉之法是历代守关者的遗产', trialKind: 'expedition' }],

  // ── 大乘:买不到 —— 这一条本身就是内容 ──
  gf_xuan: [
    { source: 'trial', detail: '天界四界之一通关后流传出来的道统', trialKind: 'expedition' }
  ],
  gf_zhenhuang: [
    { source: 'trial', detail: '试炼七阵全破,镇荒之经自现', trialKind: 'expedition' }
  ],
  gf_guixu: [
    { source: 'insight', detail: '走到归墟之眼,看见什么便悟什么', reqMajor: 10, reqWudao: 400 }
  ],
  gf_wuduan: [
    { source: 'loot', detail: '无断剑经只有一册,在某个不还手的人身上', reqMajor: 9 }
  ],
  gf_wangdu: [{ source: 'event', detail: '忘渡残卷会在你濒死时出现' }],
  gf_zhenhun: [{ source: 'trial', detail: '镇魂秘要出自天界刑狱', trialKind: 'expedition' }],
  gf_tongyou: [{ source: 'insight', detail: '见人所不见者,方可通幽', reqMajor: 9, reqWudao: 300 }],
  gf_zhuini: [{ source: 'trial', detail: '逆天时者,唯天道熔炉中可见', trialKind: 'expedition' }],
  gf_zhuixing: [
    { source: 'trial', detail: '雷云压顶时剑意自显 —— 渡劫者偶有所得', trialKind: 'tribulation' }
  ],
  gf_fanzhen: [
    { source: 'insight', detail: '敲遍天下钟而不响,那一日忽然就懂了', reqMajor: 10, reqWudao: 400 }
  ],
  gf_zhanlv: [
    { source: 'trial', detail: '天界刑狱的旧律,只余半卷敕书流出', trialKind: 'expedition' }
  ],
  gf_niying: [
    { source: 'insight', detail: '能把自己藏进光里的人,才读得懂它', reqMajor: 9, reqWudao: 300 }
  ]
}

export function pathsOf(id: string): ObtainPath[] {
  return OBTAIN_PATHS[id] ?? []
}

export function hasSource(id: string, source: GongfaSource): boolean {
  return pathsOf(id).some((p) => p.source === source)
}

/** 该途径的具体说明(取第一条) */
export function primaryPathOf(id: string): ObtainPath | undefined {
  return pathsOf(id)[0]
}

export function sourceDef(id: GongfaSource): GongfaSourceDef {
  return SOURCES.find((s) => s.id === id) ?? SOURCES[0]
}

/** 难度读数:可获得的途径越少、越靠后,越难 */
export function obtainDifficulty(def: GongfaDef): number {
  const paths = pathsOf(def.id)
  const weight: Record<GongfaSource, number> = {
    starter: 0, market: 1, loot: 2, event: 3, insight: 4, trial: 5
  }
  if (!paths.length) return 6
  const avg = paths.reduce((a, p) => a + weight[p.source], 0) / paths.length
  // 途径越多越容易(多一条路少一分难)
  const breadth = Math.max(0, 1 - (paths.length - 1) * 0.2)
  return Math.min(6, avg * breadth)
}

/** 该功法现在能不能通过「悟道」得到 */
export function canObtainByInsight(def: GongfaDef, major: number, wudao: number): boolean {
  const p = pathsOf(def.id).find((x) => x.source === 'insight')
  if (!p) return false
  return major >= (p.reqMajor ?? 0) && wudao >= (p.reqWudao ?? 0)
}

/** 校验:每部功法都要有来路,且高品级不许「随便买得到」 */
export function auditPaths(): string[] {
  const problems: string[] = []
  for (const g of GONGFA) {
    const paths = pathsOf(g.id)
    if (!paths.length) { problems.push(`${g.name} 没有获得途径`); continue }
    // 5 品不许在坊市买到 —— 否则「大乘」就成了标价商品
    if (g.quality >= 5 && paths.some((p) => p.source === 'market')) {
      problems.push(`${g.name} 是 5 品,不该在坊市出售`)
    }
    // 3 品以上必须至少有一条非市场途径
    if (g.quality >= 3 && !paths.some((p) => p.source !== 'market')) {
      problems.push(`${g.name} 是 ${g.quality} 品,却只有市场一条路`)
    }
  }
  return problems
}

/** 开局可选的那些(供建号页) */
export function starterIds(): string[] {
  return GONGFA.filter((g) => hasSource(g.id, 'starter')).map((g) => g.id)
}

/** 悟道可得(按当前境界) */
export function insightObtainable(major: number, wudao: number): GongfaDef[] {
  return GONGFA.filter((g) => canObtainByInsight(g, major, wudao))
}

/**
 * 历练掉落可得:门槛取来路表里的 reqMajor,已学的排除。
 *
 * 这条通道原先只写在数据里 —— 战利品结构里根本没有功法字段,
 * 于是打着「历练所得」旗号的功法一部也掉不出来。现在由 loot 出口消费本函数。
 */
export function lootObtainable(major: number, owned: readonly string[] = []): GongfaDef[] {
  return GONGFA.filter((g) => {
    if (owned.includes(g.id)) return false
    const p = pathsOf(g.id).find((x) => x.source === 'loot')
    return !!p && major >= (p.reqMajor ?? 0)
  })
}

/**
 * 试炼流传可得:按 trialKind 分道(秘境 / 远征 / 渡劫),门槛取功法自身的 minMajor。
 * 御三家各自消费一处:secretRealm / expedition / breakthrough。
 */
export function trialObtainable(
  kind: NonNullable<ObtainPath['trialKind']>,
  major: number,
  owned: readonly string[] = []
): GongfaDef[] {
  return GONGFA.filter((g) => {
    if (owned.includes(g.id)) return false
    if (major < g.minMajor) return false
    return pathsOf(g.id).some((p) => p.source === 'trial' && p.trialKind === kind)
  })
}

/** 现价:品级越高越贵(2 品 200 → 5 品 6 万) */
export function priceOf(def: GongfaDef): number {
  return Math.round(180 * 2.6 ** (def.quality - 1) * 1.9 ** tierOfMajor(def.minMajor))
}
void gongfaAtTier
