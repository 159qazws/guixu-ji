import type { StatMods } from '@/types'

// 藏书阁:典籍。与「残页抄经」(core/transcribe,残页转参悟时间)是两件事 ——
// 残页是耗材,典籍是**收藏 + 研读**的长线读物:
//   · 收集:首领身上夺得,或在藏书阁以灵石誊抄一份;
//   · 研读:达境界门槛且前置典已读,方可研读,得一份常驻小词条。
//
// 纪律:
//   · mods 键**必须**出自 StatKey,幅度很小(长线刻度,不是第二条战力曲线);
//   · 卷次决定出处档与誊抄价,越后卷门槛越高;
//   · minMajor 一律 ≤ MAX_MAJOR(11,大罗),门槛够得着才算数(见 metaReachability);
//   · 研读词条并入长线加成**唯一出口** core/metagrowth 的 metaProviderMods,
//     不新开第二条注入路径(本表只声明数据,不自行落地)。

export interface ScriptureDef {
  id: string
  name: string
  /** 卷次(1~5):决定出处档与誊抄价 */
  volume: number
  /** 研读门槛:需达到的大境界(0=炼气 … 11=大罗) */
  minMajor: number
  /** 前置典:须先研读此 id 方能研读(可空) */
  prereq?: string
  /** 来历一句话(藏书阁列表展示) */
  origin: string
  /** 研读所得的常驻词条 */
  mods: StatMods
  /** 研读后的注脚(叙事收束) */
  note: string
}

export const SCRIPTURES: ScriptureDef[] = [
  // —— 卷一(凡俗旧典,炼气~筑基) ——
  {
    id: 'sc_taixuan', name: '太玄真经', volume: 1, minMajor: 0,
    origin: '太玄观旧藏,扉页有虫蛀的批注。',
    mods: { cultivationSpeed: 0.01 }, note: '读罢只觉呼吸都慢了半拍。'
  },
  {
    id: 'sc_wenzi', name: '问字残卷', volume: 1, minMajor: 0,
    origin: '半卷字帖,帖中夹着几句没头没尾的话。',
    mods: { defensePct: 0.01 }, note: '写字的人像是把话藏进了笔画里。'
  },
  {
    id: 'sc_yunji', name: '云中记略', volume: 1, minMajor: 1,
    origin: '游方道人留下的路引,背面涂满了图。',
    mods: { attackPct: 0.01 }, note: '图里的山依次亮起,像有人替你点过灯。'
  },

  // —— 卷二(宗门典籍,金丹~元婴) ——
  {
    id: 'sc_qingxu', name: '清虚剑谱', volume: 2, minMajor: 2,
    origin: '剑匣底部压着的一册,页缘全是磨出的指痕。',
    mods: { critRate: 0.02 }, note: '翻到最后一页,才发现前面都在教你怎么收剑。'
  },
  {
    id: 'sc_danzhu', name: '丹珠小录', volume: 2, minMajor: 2, prereq: 'sc_taixuan',
    origin: '药炉旁的一册,墨里混着药渣。',
    mods: { hpPct: 0.01 }, note: '才知从前炼的药,火候都在跟自己较劲。'
  },
  {
    id: 'sc_gushui', name: '蛊水疏', volume: 2, minMajor: 3,
    origin: '浸在水里的一册,捞起来时字反而更清楚了。',
    mods: { damageReduction: 0.02 }, note: '水退去后,册子干得比谁都快。'
  },

  // —— 卷三(秘境秘典,炼虚~大乘) ——
  {
    id: 'sc_tianji', name: '天机辑要', volume: 3, minMajor: 5,
    origin: '从擂台废案里拾得的一册,缺了前后两章。',
    mods: { luck: 0.01 }, note: '看得越深,越不敢把话说完。'
  },
  {
    id: 'sc_wanzhen', name: '万阵图说', volume: 3, minMajor: 5, prereq: 'sc_wenzi',
    origin: '阵盘背面刻着的图,誊到纸上花了三日。',
    mods: { defensePct: 0.02 }, note: '原来所有阵都是同一句话,只是站的地方不同。'
  },
  {
    id: 'sc_shanhhe', name: '山海异闻', volume: 3, minMajor: 6,
    origin: '游历者口述、旁人笔录的一册,笔迹换了七八种。',
    mods: { dropRate: 0.01 }, note: '读它的人,总会在路上多遇上些什么。'
  },
  {
    id: 'sc_xuanmai', name: '玄脉指归', volume: 3, minMajor: 7, prereq: 'sc_qingxu',
    origin: '脉图上的一行小注,被人反复描粗。',
    mods: { attackPct: 0.02 }, note: '指归二字,写到一半就淡了。'
  },

  // —— 卷四(仙家真解,渡劫~金仙) ——
  {
    id: 'sc_zixu', name: '紫虚真解', volume: 4, minMajor: 8,
    origin: '紫府级残卷,唯首章完整。',
    mods: { cultivationSpeed: 0.02 }, note: '首章讲的是怎么把心静下来,其余便不必讲了。'
  },
  {
    id: 'sc_jiuzhuan', name: '九转还丹诀', volume: 4, minMajor: 9, prereq: 'sc_danzhu',
    origin: '丹道九转的口诀,末一转是后人补的。',
    mods: { hpPct: 0.02, defensePct: 0.01 }, note: '补的那一转,字迹比前面新。'
  },
  {
    id: 'sc_duxu', name: '度墟经', volume: 4, minMajor: 10, prereq: 'sc_xuanmai',
    origin: '归墟边上拾得,纸角焦了一小块。',
    mods: { armorPen: 0.03 }, note: '经上说,废墟不是终点,是第一句。'
  },

  // —— 卷五(归墟遗篇,大罗) ——
  {
    id: 'sc_wuxiang', name: '无相遗篇', volume: 5, minMajor: 11, prereq: 'sc_duxu',
    origin: '无相天中一册无字的书,翻开才显出字来。',
    mods: { attackPct: 0.02, critRate: 0.01 }, note: '合上书,字又淡了回去,只记得读时的分量。'
  },
  {
    id: 'sc_guiyuan', name: '归元总纲', volume: 5, minMajor: 11, prereq: 'sc_zixu',
    origin: '像是把世间所有典籍的末页钉在了一起。',
    mods: { cultivationSpeed: 0.02, luck: 0.01 }, note: '末页之后,才是自己的第一页。'
  }
]

/** 最高卷次 */
export const SCRIPTURE_VOLUME_MAX = SCRIPTURES.reduce((m, s) => Math.max(m, s.volume), 1)

export function scriptureDef(id: string): ScriptureDef | undefined {
  return SCRIPTURES.find((s) => s.id === id)
}

/** 某一卷的典籍 */
export function scripturesAtVolume(volume: number): ScriptureDef[] {
  return SCRIPTURES.filter((s) => s.volume === Math.round(volume))
}

/**
 * 区域阶 → 可达卷次:越是深处越能拾得后卷。
 * 1~2 阶得卷一,3~4 卷二,5~6 卷三,7~8 卷四,9 阶及以上卷五。
 */
export function volumeForTier(tier: number): number {
  const t = Math.max(1, Math.floor(tier))
  return Math.max(1, Math.min(SCRIPTURE_VOLUME_MAX, Math.ceil(t / 2)))
}

/** 该区域阶可掉落的典籍池(出处闸) */
export function scripturesAtTier(tier: number): ScriptureDef[] {
  const v = volumeForTier(tier)
  return SCRIPTURES.filter((s) => s.volume <= v)
}
