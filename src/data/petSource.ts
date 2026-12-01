import type { PetDef } from '@/types'
import { PETS } from './pets'

// 灵兽的取得:从哪来、要什么代价、多难遇上。
//
// 与功法(gongfaSource)同一套思路,但来源不同 —— 兽不是书,不能全靠买:
//   · 野外遇着    —— 历练途中撞上,与「缘分」有关,钱买不到野性
//   · 坊市买    —— 只有驯熟的凡兽在卖,血统高的没人肯出手
//   · 前辈相赠  —— 别人给你的,与你花了多少钱无关
//   · 蛋中孵化  —— 要养。先得蛋,再等它破壳
//   · 战而伏之  —— 从打赢的对手手里夺(最险,也最值)
//   · 秘境内得  —— 试炼与仙界才有,凡间见不着
//
// 难度阶梯:品级越高越难 —— 3 品灵兽一律不许直接买,最低也得「战而伏之」或「秘境内得」。

export type PetSource = 'wild' | 'market' | 'gift' | 'egg' | 'tame' | 'secret'

export interface PetSourceDef {
  id: PetSource
  name: string
  desc: string
  glyph: string
}

export const PET_SOURCES: PetSourceDef[] = [
  { id: 'wild', name: '野外遇着', desc: '历练途中撞见 —— 它自己过来的,不是你去找的。', glyph: '遇' },
  { id: 'market', name: '坊市买', desc: '驯熟的凡兽有价。血统高的,没人肯摆出来卖。', glyph: '市' },
  { id: 'gift', name: '前辈相赠', desc: '有人给你,是因为你是谁 —— 与你花了多少钱无关。', glyph: '赠' },
  { id: 'egg', name: '蛋中孵化', desc: '先得一枚蛋,再守着它破壳。急不得。', glyph: '卵' },
  { id: 'tame', name: '战而伏之', desc: '打赢它,还得让它认你。彼时它并不情愿。', glyph: '伏' },
  { id: 'secret', name: '秘境内得', desc: '天界与秘境之外见不着的种,凡间买不到。', glyph: '秘' }
]

export interface PetPath {
  source: PetSource
  detail: string
  /** 所需最低大境界 */
  reqMajor?: number
  /** 坊市价(灵石);有 market 途径时才有意义 */
  stoneCost?: number
  /** 蛋中孵化:需要几枚蛋 / 秘境内得:哪个试炼 */
  eggCount?: number
  trialKind?: 'secret' | 'expedition'
}

/** 价目:品级越高越贵(1 品约 400,3 品约 5 万) */
export function petPrice(p: PetDef): number {
  return Math.round(220 * 2.8 ** (p.quality - 1))
}

export const PET_PATHS: Record<string, PetPath[]> = {
  // ── 1 品:凡兽,买得到 ──
  pet_fox: [
    { source: 'market', detail: '坊市常见的小狐,机灵但贪嘴' },
    { source: 'wild', detail: '林间遇见,它会跟你走一段看看' }
  ],
  pet_turtle: [
    { source: 'market', detail: '驮碑老鼋,水市里论斤卖的' },
    { source: 'gift', detail: '过河时撑船的老翁谢你,把养了多年的它给你' }
  ],
  pet_serpent: [
    { source: 'wild', detail: '草丛里盘着,你不怕它,它就跟你' },
    { source: 'market', detail: '药铺后头常有,便宜' }
  ],
  pet_owlet: [
    { source: 'wild', detail: '夜行时落在你肩上,不肯下来' }
  ],
  pet_marmot: [
    { source: 'wild', detail: '刨洞刨到你脚下,顺手就带走了' },
    { source: 'market', detail: '山民挑着卖,不值几个钱' }
  ],

  // ── 1~2 品:有点来历,仍可买 ──
  pet_sparrow: [
    { source: 'market', detail: '性烈难驯,肯卖的人不多' },
    { source: 'wild', detail: '烬火余烬里飞出来,落在你肩上' }
  ],
  pet_toad: [
    { source: 'gift', detail: '钱庄掌柜谢你消灾,送你一只能招财的' },
    { source: 'market', detail: '要价不低,但确有灵验' }
  ],
  pet_crane: [
    { source: 'wild', detail: '仙鹤择人而栖,它看了你很久' },
    { source: 'market', detail: '训鹤人手里有,不便宜' }
  ],
  pet_wolf: [
    { source: 'tame', detail: '雪原独狼被你打倒又不肯低头,反复三次才认', reqMajor: 2 },
    { source: 'wild', detail: '它受了伤,你替它拔了刺' }
  ],
  pet_monkey: [
    { source: 'tame', detail: '雷雨夜它来偷你的丹,被你捉住又不服气', reqMajor: 2 },
    { source: 'market', detail: '有人驯好了转手,价高' }
  ],
  pet_boar: [
    { source: 'tame', detail: '撞翻你三次,第四次才被你按住', reqMajor: 2 },
    { source: 'market', detail: '山中猎户偶尔卖幼崽' }
  ],

  // ── 2~3 品:过渡档,要有来路 ──
  pet_deer: [
    { source: 'gift', detail: '渡隙灵鹿是道观的镇观之宝,老道看了你的相,把缰绳递给你', reqMajor: 3 },
    { source: 'secret', detail: '秘境深处的灵鹿,与守关者同寿', reqMajor: 3, trialKind: 'secret' }
  ],

  // ── 3 品:一律买不到 —— 买得到就不叫「仙禽」了 ──
  pet_qingniao: [
    { source: 'egg', detail: '青鸾遗下一枚蛋,守着它三年三夜才裂开', reqMajor: 4, eggCount: 1 }
  ],
  pet_zhenling: [
    { source: 'secret', detail: '白泽残魂困在秘境最里一层,答得出它的问题才肯随行', reqMajor: 5, trialKind: 'secret' }
  ],
  pet_yinglong: [
    { source: 'tame', detail: '应龙遗种不认人 —— 除非你先把它打服', reqMajor: 6 },
    { source: 'secret', detail: '天界远征中相遇,它正被锁在雷池里', reqMajor: 9, trialKind: 'expedition' }
  ],
  pet_kunpeng: [
    { source: 'secret', detail: '鲲鹏幻影只在两界缝隙里显形,过界时或可见', reqMajor: 9, trialKind: 'expedition' },
    { source: 'egg', detail: '得一枚看不出是什么的卵,久了才知是鹏', reqMajor: 7, eggCount: 3 }
  ],
  pet_taotie: [
    { source: 'tame', detail: '饕餮什么都吃,包括你的丹药 —— 打到它吐出来为止', reqMajor: 7 },
    { source: 'egg', detail: '它在蛋里就在吃,蛋壳越来越薄', reqMajor: 6, eggCount: 2 }
  ],
  pet_qilin: [
    { source: 'gift', detail: '麒麟出而天下平 —— 你自己太平了,它才来', reqMajor: 9 },
    { source: 'egg', detail: '瑞兽之卵,得之者众,孵出者寡', reqMajor: 8, eggCount: 3 }
  ],
  pet_jiuwei: [
    { source: 'secret', detail: '九尾狐影在秘境幻境中缠了你九世,第九世它先笑了', reqMajor: 9, trialKind: 'expedition' }
  ],
  pet_gui: [
    { source: 'secret', detail: '负碑玄龟背上的碑文,只有把它赢下来才看得清', reqMajor: 8, trialKind: 'expedition' },
    { source: 'gift', detail: '渡劫失败者把龟留给你:它驮过一个人的道,不想再驮第二个', reqMajor: 8 }
  ]
}

export function petPathsOf(id: string): PetPath[] {
  return PET_PATHS[id] ?? []
}

/** 兽卵材料 id(蛋中孵化耗材;须与 data/materials 登记一致) */
export const PET_EGG_MATERIAL_ID = 'm_beast_egg'

/**
 * 某条来路、在给定大境界下够得着的灵兽池。
 *
 * 用于「要掷一次」的那几条来路(战而伏之 / 秘境内得):调用方再按已收服与否筛一遍,
 * 让同一条来路不会重复给已经在册的兽。trialKind 只在 secret 来路下参与过滤
 * (秘境 'secret' / 天界远征 'expedition');未给则不过滤。
 */
export function petsBySource(source: PetSource, major: number, trialKind?: 'secret' | 'expedition'): PetDef[] {
  return PETS.filter((p) =>
    petPathsOf(p.id).some((path) =>
      path.source === source &&
      (path.reqMajor ?? 0) <= major &&
      (trialKind === undefined || !path.trialKind || path.trialKind === trialKind)
    )
  )
}

/** 该兽的蛋中孵化途径(没有则 undefined):给出所需卵数与门槛 */
export function eggPathOf(id: string): PetPath | undefined {
  return petPathsOf(id).find((p) => p.source === 'egg')
}

export function petSourceDef(id: PetSource): PetSourceDef {
  return PET_SOURCES.find((s) => s.id === id) ?? PET_SOURCES[0]
}

export function petHasSource(id: string, source: PetSource): boolean {
  return petPathsOf(id).some((p) => p.source === source)
}

/** 难度读数:0~6,越高越难得 */
export function petObtainDifficulty(p: PetDef): number {
  const paths = petPathsOf(p.id)
  const weight: Record<PetSource, number> = {
    market: 1, gift: 2, wild: 2, egg: 3, tame: 4, secret: 5
  }
  if (!paths.length) return 6
  const avg = paths.reduce((a, x) => a + weight[x.source], 0) / paths.length
  // 途径越多越容易(多一条路少一分难)
  const breadth = Math.max(0, 1 - (paths.length - 1) * 0.2)
  return Math.min(6, avg * breadth)
}

/** 坊市现售的灵兽:价 = petPrice,门槛 = reqMajor */
export function marketPets(): { def: PetDef; price: number; path: PetPath }[] {
  return PETS.flatMap((def) => {
    const path = petPathsOf(def.id).find((x) => x.source === 'market')
    return path ? [{ def, price: petPrice(def), path }] : []
  })
}

/**
 * 校验:每只灵兽都要有来路,且高品级不许「随便买得到」。
 * 会在 spec 里跑 —— 这次也让它替我盯着,漏一只就构建失败。
 */
export function auditPetPaths(): string[] {
  const problems: string[] = []
  for (const p of PETS) {
    const paths = petPathsOf(p.id)
    if (!paths.length) { problems.push(`${p.name} 没有获得途径`); continue }
    // 3 品及以上不许在坊市买到 —— 否则「仙禽」就成了标价商品
    if (p.quality >= 3 && paths.some((x) => x.source === 'market')) {
      problems.push(`${p.name} 是 ${p.quality} 品,不该在坊市出售`)
    }
    // 2 品以上必须至少有一条非市场途径
    if (p.quality >= 2 && !paths.some((x) => x.source !== 'market')) {
      problems.push(`${p.name} 是 ${p.quality} 品,却只有市场一条路`)
    }
  }
  return problems
}

/** 开局可选:只有 1 品凡兽能作为「入道时就带着」的伙伴 */
export function starterPetIds(): string[] {
  return PETS.filter((p) => p.quality === 1 && petHasSource(p.id, 'wild')).map((p) => p.id)
}
