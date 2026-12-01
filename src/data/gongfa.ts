import type { GongfaDef, StatMods } from '@/types'

// 功法库:按**境界分层**(四层),每层主修数部、辅修数部。
//
// 为什么分层:
//   ① 开局只从「最低层」随机一部 —— 每局起点不同,而不是人人同一部;
//   ② 每进一大境界,功法库随之打开一层,「换功法」成为长线目标;
//   ③ 同层之内各有取向(速攻/守御/消耗/爆发),同一层也走得出不同路子。
//
// 层与境界的对应见 TIER_MAJOR。练至圆满可「悟道」择支(见 GONGFA_BRANCHES)。

export const GONGFA_TIERS = [
  { id: 0, name: '入门', desc: '人间初入道者所习,胜在易得。' },
  { id: 1, name: '中乘', desc: '结丹之后方能驾驭,已见章法。' },
  { id: 2, name: '上乘', desc: '化神之境始窥门径,一式可越千里。' },
  { id: 3, name: '大乘', desc: '人间绝顶与仙界流传,万法归此。' }
] as const

/** 每一层功法所需的最低大境界 */
export const TIER_MAJOR = [0, 2, 4, 6]

export function tierOfMajor(major: number): number {
  let t = 0
  for (let i = 0; i < TIER_MAJOR.length; i++) if (major >= TIER_MAJOR[i]) t = i
  return t
}

/** 开局可抽的功法:最低层的主修 —— 每局从这几部里随机一部 */
export function starterGongfa(): GongfaDef[] {
  return GONGFA.filter((x) => x.tier === 0 && x.type === 'main')
}

const g = (
  id: string, name: string, type: GongfaDef['type'], tier: number, quality: number, minMajor: number,
  desc: string, baseMods: StatMods, perLevelMods: StatMods, maxLevel: number,
  skill?: GongfaDef['skill'], element?: GongfaDef['element'],
  mystic?: GongfaDef['mystic']
): GongfaDef => ({ id, name, type, tier, quality, minMajor, desc, baseMods, perLevelMods, maxLevel, skill, element, mystic })

/**
 * 秘术:功法的第二技能,练到第 6 层自行领悟。
 *
 * 为什么是 6 层:满层 9,6 层约在「入门已过、圆满未至」—— 够得着(不是只有圆满才有),
 * 又确实要练(不是一学就有)。4 部秘术类功法满层只有 3,故它们另设 unlockLevel=2。
 *
 * 每条秘术都要有**明确取向而非单纯加强**:或低倍率高频、或高倍率低频、或带控但伤害低。
 * 与 tactics.ts 的「不是纯增益」同一条纪律 —— 若秘术只是起手式的放大版,
 * 它就不是新选择,只是数值膨胀。
 */
const my = (
  name: string, unlockLevel: number, desc: string, skill: NonNullable<GongfaDef['mystic']>['skill']
): NonNullable<GongfaDef['mystic']> => ({ name, unlockLevel, desc, skill })

export const GONGFA: GongfaDef[] = [
  // === 入门层(炼气~筑基)===
  // 秘术取向:起手式是「主攻手段」,秘术补的是它缺的那一面(连击/守势/续航/控制)。
  g('gf_duanchao', '断潮剑典', 'main', 0, 2, 0, '人间最寻常的入流剑典,胜在平稳。',
    { attackPct: 0.08 }, { attackPct: 0.02 }, 9, { name: '断潮一击', mult: 1.7, rate: 0.35 },
    undefined, my('叠浪三叠', 6, '潮水不退,一剑化三 —— 单次轻,合起来重。',
      { name: '叠浪三叠', mult: 0.85, rate: 0.3, hits: 3 })),
  g('gf_shixing', '石行拳谱', 'main', 0, 2, 0, '山民所传的外门拳法,出手沉而不快。',
    { attackPct: 0.06, defensePct: 0.05 }, { attackPct: 0.015, defensePct: 0.015 }, 9,
    { name: '落石崩', mult: 1.5, rate: 0.4 },
    undefined, my('抱山式', 6, '不攻,只守 —— 借对方的力立自己的桩。',
      { name: '抱山式', mult: 0.8, rate: 0.3, shield: 0.5 })),
  g('gf_jinliu', '烬流吐纳法', 'main', 0, 2, 0, '以余烬温养经脉,慢热却稳。',
    { attackPct: 0.05, damageBonus: 0.04 }, { attackPct: 0.02 }, 9,
    { name: '烬流反扑', mult: 1.6, rate: 0.35 }, 'fire',
    my('余烬温养', 6, '火不灭,人不倒 —— 烧着的时候血也在回来。',
      { name: '余烬温养', mult: 0.9, rate: 0.25, heal: 0.22 })),
  g('gf_cangshi', '藏石养元诀', 'main', 0, 2, 0, '不争一时之胜,先活下来再说。',
    { hpPct: 0.08, defensePct: 0.05 }, { hpPct: 0.02, defensePct: 0.012 }, 9,
    { name: '石壁遮身', mult: 1.2, rate: 0.4, shield: 0.25 },
    undefined, my('崩石还手', 6, '藏久了总要还一手 —— 护得越厚,还手越重。',
      { name: '崩石还手', mult: 1.9, rate: 0.28, shield: 0.2 })),
  g('gf_zhuiying', '追影步法', 'main', 0, 2, 0, '打不过就跑,也是一种本事。',
    { speed: 2, dodgeRate: 0.04 }, { speed: 0.6, dodgeRate: 0.01 }, 9,
    { name: '影掠', mult: 1.5, rate: 0.4, hits: 2 },
    undefined, my('曳影回旋', 6, '你追的是影子 —— 真身已在你背后。',
      { name: '曳影回旋', mult: 1.75, rate: 0.3, stun: 0.18 })),

  g('gf_naxi', '纳息小术', 'sub', 0, 1, 0, '最朴素的养气法门。', { cultivationSpeed: 0.05 }, { cultivationSpeed: 0.01 }, 9,
    undefined, undefined, my('纳息归元', 6, '一呼一吸皆入丹田 —— 打着也能养。',
      { name: '纳息归元', mult: 0.7, rate: 0.2, heal: 0.12 })),
  g('gf_shibi', '石壁护心篇', 'sub', 0, 2, 1, '胸前一口真气,护住要害。', { defensePct: 0.06, damageReduction: 0.02 }, { defensePct: 0.015 }, 9,
    undefined, undefined, my('壁立千仞', 6, '守到极处,反震伤人。',
      { name: '壁立千仞', mult: 1.1, rate: 0.25, shield: 0.45 })),
  g('gf_xijin', '息金锻骨法', 'sub', 0, 2, 2, '以金气淬骨,皮肉渐如铁石。', { hpPct: 0.06, attackPct: 0.03 }, { hpPct: 0.015, attackPct: 0.01 }, 9,
    undefined, undefined, my('铁骨冲撞', 6, '骨头硬了,撞也是本事。',
      { name: '铁骨冲撞', mult: 2.0, rate: 0.25 })),
  g('gf_shixu', '拾须录', 'sub', 0, 2, 3, '记身边一切可拾可用之物,福缘自厚。', { luck: 0.04, dropRate: 0.05 }, { luck: 0.01, dropRate: 0.012 }, 9,
    undefined, undefined, my('随手一掷', 6, '捡来的东西,丢出去也是兵器。',
      { name: '随手一掷', mult: 1.3, rate: 0.35 })),

  // === 中乘(金丹~元婴)===
  g('gf_ranhai', '烬海燃灯录', 'main', 1, 3, 2, '以烬火入道,攻势如焚原。',
    { attackPct: 0.12, damageBonus: 0.05 }, { attackPct: 0.025 }, 9, { name: '燃灯焚海', mult: 2.0, rate: 0.3 }, 'fire',
    my('焚身引', 6, '烧的是自己的护体真气 —— 换来一次不讲道理的爆发。',
      { name: '焚身引', mult: 2.9, rate: 0.2 })),
  g('gf_lingchao', '寒潮锁元经', 'main', 1, 3, 3, '寒潮锁敌,攻中有守。',
    { defensePct: 0.08, hpPct: 0.08 }, { defensePct: 0.02, hpPct: 0.02 }, 9, { name: '潮封', mult: 1.4, rate: 0.35, stun: 0.2 }, 'water',
    my('寒潮叠涌', 6, '潮一浪接一浪,慢,但停不下来。',
      { name: '寒潮叠涌', mult: 0.9, rate: 0.32, hits: 3 })),
  g('gf_kuangshi', '狂石崩山诀', 'main', 1, 3, 3, '一力降十会,不管对方是谁。',
    { attackPct: 0.14 }, { attackPct: 0.03 }, 9, { name: '崩山', mult: 2.2, rate: 0.28 }, 'earth',
    my('裂地', 6, '不求打中你 —— 求把地打裂。',
      { name: '裂地', mult: 2.6, rate: 0.22, stun: 0.25 })),
  g('gf_poluo', '破落剑意', 'main', 1, 3, 4, '剑走偏锋,专找人破绽。',
    { critRate: 0.06, critDamage: 0.15 }, { critRate: 0.012, critDamage: 0.03 }, 9,
    { name: '落隙', mult: 1.9, rate: 0.32 },
    undefined, my('连环落隙', 6, '找到一处破绽,就顺着它连下去。',
      { name: '连环落隙', mult: 1.05, rate: 0.3, hits: 2 })),
  g('gf_wangyou', '忘忧饮露篇', 'main', 1, 3, 4, '不求杀伤,只求磨死对手。',
    { lifesteal: 0.05, regenPerRound: 0.02 }, { lifesteal: 0.008, regenPerRound: 0.004 }, 9,
    { name: '饮露', mult: 1.3, rate: 0.4, heal: 0.15 },
    undefined, my('忘忧一啜', 6, '不打你,只把你耗干。',
      { name: '忘忧一啜', mult: 0.9, rate: 0.3, heal: 0.2 })),

  g('gf_wanshi', '顽石横练法', 'sub', 1, 3, 2, '横练功夫,皮膜如石。', { defensePct: 0.1, damageReduction: 0.03 }, { defensePct: 0.02, damageReduction: 0.006 }, 9,
    undefined, undefined, my('石破', 6, '练到极处,硬也是杀人的。',
      { name: '石破', mult: 1.8, rate: 0.26 })),
  g('gf_kurong', '枯荣自养篇', 'sub', 1, 3, 3, '木气养体,战后自愈。', { regenPerRound: 0.03 }, { regenPerRound: 0.008 }, 9,
    undefined, undefined, my('枯木回春', 6, '看起来枯了 —— 那只是还没到春天。',
      { name: '枯木回春', mult: 0.7, rate: 0.22, heal: 0.25 })),
  g('gf_taxi', '踏隙身法', 'sub', 1, 3, 4, '身法的极致是先手。', { speed: 3, dodgeRate: 0.03 }, { speed: 1, dodgeRate: 0.008 }, 9,
    undefined, undefined, my('踏隙裂空', 6, '一步跨过空隙 —— 也跨过对手的防备。',
      { name: '踏隙裂空', mult: 2.1, rate: 0.24 })),
  g('gf_jinqi', '金气贯锋篇', 'sub', 1, 3, 3, '金气灌锋,破甲如纸。', { armorPen: 0.08, attackPct: 0.04 }, { armorPen: 0.02, attackPct: 0.012 }, 9,
    undefined, undefined, my('贯锋连刺', 6, '甲破了,就不必再费一次力。',
      { name: '贯锋连刺', mult: 1.2, rate: 0.3, hits: 2 })),
  g('gf_lianhuan', '连环手札', 'sub', 1, 3, 4, '一招收不住,就再来一招。', { comboRate: 0.06 }, { comboRate: 0.015 }, 9,
    undefined, undefined, my('环环相扣', 6, '连环的要义不在快,在于没有尽头。',
      { name: '环环相扣', mult: 0.8, rate: 0.35, hits: 4 })),

  // === 上乘(化神~炼虚)===
  g('gf_yinting', '引霆淬体诀', 'main', 2, 4, 5, '引天霆淬体,出手即雷。',
    { speed: 2, critRate: 0.05 }, { critRate: 0.012, speed: 0.5 }, 9, { name: '引霆贯顶', mult: 2.4, rate: 0.28 }, 'thunder',
    my('霆落连击', 6, '雷不是一道 —— 是一串。',
      { name: '霆落连击', mult: 1.0, rate: 0.32, hits: 3 })),
  g('gf_hansha', '寒砂蚀骨功', 'main', 2, 4, 5, '寒砂入骨,伤在三年后。',
    { damageBonus: 0.08, armorPen: 0.06 }, { damageBonus: 0.02, armorPen: 0.015 }, 9,
    { name: '蚀骨', mult: 1.8, rate: 0.35 }, 'water',
    my('砂尽骨现', 6, '砂磨到最后,骨头就露出来了。',
      { name: '砂尽骨现', mult: 2.5, rate: 0.24, stun: 0.2 })),
  g('gf_xuanji', '玄枢定命印', 'main', 2, 4, 6, '定住一线生机,再谈胜负。',
    { defensePct: 0.12, hpPct: 0.12, damageReduction: 0.04 }, { defensePct: 0.025, hpPct: 0.025 }, 9,
    { name: '定命', mult: 1.5, rate: 0.4, shield: 0.35 },
    undefined, my('枢机反转', 6, '定住的不只是命,还有你出手的次序。',
      { name: '枢机反转', mult: 1.9, rate: 0.3, stun: 0.22 })),
  g('gf_jinmie', '烬灭一击', 'main', 2, 5, 6, '毕其功于一击,成则生,不成则死。',
    { attackPct: 0.2, critDamage: 0.3 }, { attackPct: 0.035, critDamage: 0.05 }, 9,
    { name: '烬灭', mult: 3.0, rate: 0.22 }, 'fire',
    my('余烬未冷', 6, '那一击之后你几乎脱力 —— 但还没死。',
      { name: '余烬未冷', mult: 0.6, rate: 0.24, heal: 0.3 })),
  g('gf_fuyou', '浮游观照篇', 'main', 2, 4, 7, '身如浮游,观而后动。',
    { dodgeRate: 0.08, speed: 4 }, { dodgeRate: 0.018, speed: 1 }, 9,
    { name: '观照', mult: 1.6, rate: 0.4, hits: 2 },
    undefined, my('观照洞明', 6, '看得越久,下手越准。',
      { name: '观照洞明', mult: 2.3, rate: 0.28 })),

  g('gf_kouguan', '叩关息诀', 'sub', 2, 4, 6, '叩关者的心脏功法。', { tribulationResist: 0.04, qiRegenPct: 0.1 }, { tribulationResist: 0.01, qiRegenPct: 0.02 }, 9,
    undefined, undefined, my('叩关震', 6, '叩的是关,震的是全场。',
      { name: '叩关震', mult: 1.6, rate: 0.26, stun: 0.2 })),
  g('gf_nishui', '逆水行功', 'sub', 2, 4, 5, '逆水而上,越难越强。', { attackPct: 0.09, damageReduction: 0.03 }, { attackPct: 0.02, damageReduction: 0.006 }, 9,
    undefined, undefined, my('逆流直上', 6, '水越急,越要往上走 —— 那一口气最伤人。',
      { name: '逆流直上', mult: 2.4, rate: 0.24 })),
  g('gf_shicha', '识察录', 'sub', 2, 4, 6, '看得见破绽,才谈得上抓得住。', { accuracy: 0.08, critRate: 0.04 }, { accuracy: 0.02, critRate: 0.01 }, 9,
    undefined, undefined, my('察而后动', 6, '不出手则已 —— 出手就是那个最好的时机。',
      { name: '察而后动', mult: 1.1, rate: 0.34, hits: 2 })),
  g('gf_zhenmai', '镇脉护体经', 'sub', 2, 4, 7, '经脉稳固,外邪难侵。', { stunResist: 0.12, damageReduction: 0.05 }, { stunResist: 0.03, damageReduction: 0.01 }, 9,
    undefined, undefined, my('镇脉反冲', 6, '把侵入的劲道原样送回去。',
      { name: '镇脉反冲', mult: 1.7, rate: 0.28, shield: 0.35 })),

  // === 大乘(合体以上~仙界)===
  g('gf_xuan', '墟岸道统', 'main', 3, 5, 9, '仙界流传的道统,万法归一。',
    { attackPct: 0.1, defensePct: 0.08, hpPct: 0.08 }, { attackPct: 0.015, defensePct: 0.015, hpPct: 0.015 }, 9,
    { name: '墟岸印', mult: 2.2, rate: 0.35, shield: 0.3 },
    undefined, my('万法归墟', 6, '收一切法,还一记 —— 慢,但重。',
      { name: '万法归墟', mult: 3.2, rate: 0.18 })),
  g('gf_zhenhuang', '镇荒古经', 'main', 3, 5, 9, '镇得住荒,才镇得住己。',
    { hpPct: 0.16, defensePct: 0.14 }, { hpPct: 0.03, defensePct: 0.025 }, 9,
    { name: '镇荒', mult: 1.7, rate: 0.4, shield: 0.4 },
    undefined, my('荒古不移', 6, '站住了,谁都推不动 —— 推不动就换你来。',
      { name: '荒古不移', mult: 2.4, rate: 0.24, shield: 0.5 })),
  g('gf_guixu', '归墟噬道诀', 'main', 3, 5, 10, '吞一切道,化为己有。',
    { lifesteal: 0.1, attackPct: 0.12 }, { lifesteal: 0.015, attackPct: 0.025 }, 9,
    { name: '噬道', mult: 2.1, rate: 0.35, heal: 0.25 },
    undefined, my('吞天噬地', 6, '吞得越多,越停不下来。',
      { name: '吞天噬地', mult: 1.5, rate: 0.3, heal: 0.35 })),
  g('gf_wuduan', '无断剑经', 'main', 3, 5, 10, '剑势不断,断了就接上。',
    { comboRate: 0.12, attackPct: 0.1 }, { comboRate: 0.025, attackPct: 0.02 }, 9,
    { name: '无断', mult: 1.4, rate: 0.45, hits: 3 },
    undefined, my('断而续之', 6, '你以为断了 —— 那只是下一剑的起手。',
      { name: '断而续之', mult: 0.75, rate: 0.4, hits: 5 })),
  g('gf_zhuixing', '坠星剑意', 'main', 3, 5, 9, '剑自天外来,落处无完卵。',
    { critRate: 0.1, critDamage: 0.35 }, { critRate: 0.02, critDamage: 0.05 }, 9,
    { name: '坠星', mult: 2.5, rate: 0.26 }, 'thunder',
    my('星坠无声', 6, '第二颗星,总在你抬头时落下。',
      { name: '星坠无声', mult: 2.8, rate: 0.22 })),
  g('gf_fanzhen', '倒悬古钟诀', 'main', 3, 5, 10, '钟不自鸣,犯者鸣之。',
    { counterRate: 0.12, counterDamage: 0.45, defensePct: 0.08 }, { counterRate: 0.025, counterDamage: 0.08 }, 9,
    { name: '钟鸣', mult: 1.5, rate: 0.36, shield: 0.3 }, 'metal',
    my('钟裂', 6, '裂的不是钟,是先动手的那个。',
      { name: '钟裂', mult: 2.6, rate: 0.24 })),

  // 秘术类功法满层只有 3,故 unlockLevel=2(练两层即得)
  g('gf_wangdu', '忘渡残卷', 'secret', 3, 5, 6, '窥生死之河,夺一分先机。', { luck: 0.1, dropRate: 0.12 }, { luck: 0.02, dropRate: 0.02 }, 3,
    undefined, undefined, my('渡厄', 2, '在生死之间走一趟 —— 回来时血已回来一半。',
      { name: '渡厄', mult: 0.9, rate: 0.25, heal: 0.28 })),
  g('gf_zhenhun', '镇魂秘要', 'secret', 3, 5, 8, '以自身为狱,镇一切慑魂。', { stunResist: 0.15, damageReduction: 0.08 }, { stunResist: 0.05, damageReduction: 0.02 }, 3,
    undefined, undefined, my('镇魂印', 2, '镇的是魂 —— 对手一时半刻动不了。',
      { name: '镇魂印', mult: 1.5, rate: 0.26, stun: 0.3 })),
  g('gf_tongyou', '通幽秘录', 'secret', 3, 5, 9, '见人所不见,得人所不得。', { luck: 0.14, accuracy: 0.1 }, { luck: 0.025, accuracy: 0.02 }, 3,
    undefined, undefined, my('幽冥引', 2, '从幽处引一线出来 —— 那线是来取你的。',
      { name: '幽冥引', mult: 2.0, rate: 0.28 })),
  g('gf_zhuini', '追逆秘典', 'secret', 3, 5, 10, '逆着天时走,一路追到源头。', { damageBonus: 0.12, breakthroughRate: 0.03 }, { damageBonus: 0.03, breakthroughRate: 0.006 }, 3,
    undefined, undefined, my('逆溯', 2, '顺着源头追回去 —— 追到的是最初那一击。',
      { name: '逆溯', mult: 2.6, rate: 0.22 })),
  g('gf_zhanlv', '斩律敕书', 'secret', 3, 5, 9, '律令既下,一线之差即生死。', { executeThreshold: 0.06, critDamage: 0.2 }, { executeThreshold: 0.012, critDamage: 0.04 }, 3,
    undefined, undefined, my('依律而斩', 2, '过了那条线,这一刀就不讲道理。',
      { name: '依律而斩', mult: 2.7, rate: 0.22 })),
  g('gf_niying', '匿影残章', 'secret', 3, 5, 10, '把身影藏进光里,把杀意藏进影里。', { dodgeRate: 0.1, accuracy: 0.08 }, { dodgeRate: 0.02, accuracy: 0.015 }, 3,
    undefined, undefined, my('影中刺', 2, '藏到最后,总要有一下。',
      { name: '影中刺', mult: 2.4, rate: 0.26 }))
]

export interface GongfaBranch {
  gongfaId: string
  id: string
  name: string
  desc: string
  mods: StatMods
}

export const GONGFA_BRANCHES: GongfaBranch[] = [
  // 入门层
  { gongfaId: 'gf_duanchao', id: 'qb_sword', name: '剑心通明', desc: '走锋锐:攻击与暴击。', mods: { attackPct: 0.1, critRate: 0.04 } },
  { gongfaId: 'gf_duanchao', id: 'qb_guard', name: '剑藏于鞘', desc: '走沉稳:防御与抗震。', mods: { defensePct: 0.1, stunResist: 0.1 } },
  { gongfaId: 'gf_shixing', id: 'sx_press', name: '石压', desc: '压住对手出手。', mods: { damageBonus: 0.08, stunRate: 0.04 } },
  { gongfaId: 'gf_shixing', id: 'sx_wall', name: '石壁', desc: '把自己变成墙。', mods: { defensePct: 0.12, hpPct: 0.08 } },
  { gongfaId: 'gf_jinliu', id: 'jl_ember', name: '余烬', desc: '伤害加深。', mods: { damageBonus: 0.12 } },
  { gongfaId: 'gf_jinliu', id: 'jl_ash', name: '劫灰滋养', desc: '以战火养道基。', mods: { cultivationSpeed: 0.08 } },
  { gongfaId: 'gf_cangshi', id: 'cs_endure', name: '久守', desc: '越守越厚。', mods: { hpPct: 0.12, regenPerRound: 0.03 } },
  { gongfaId: 'gf_cangshi', id: 'cs_counter', name: '守中带刺', desc: '挨打要还手。', mods: { counterRate: 0.08, counterDamage: 0.2 } },
  { gongfaId: 'gf_zhuiying', id: 'zy_preempt', name: '疾影', desc: '先手就是一切。', mods: { speed: 4, critRate: 0.03 } },
  { gongfaId: 'gf_zhuiying', id: 'zy_evade', name: '遁影', desc: '打不着才是本事。', mods: { dodgeRate: 0.08 } },

  // 中乘
  { gongfaId: 'gf_ranhai', id: 'lb_burst', name: '焚天之怒', desc: '伤害加深到极致。', mods: { damageBonus: 0.12 } },
  { gongfaId: 'gf_ranhai', id: 'lb_ash', name: '劫灰滋养', desc: '以战火养道基:修行提速。', mods: { cultivationSpeed: 0.08 } },
  { gongfaId: 'gf_lingchao', id: 'xb_prison', name: '绝对零度', desc: '冰封更久。', mods: { stunRate: 0.06 } },
  { gongfaId: 'gf_lingchao', id: 'xb_spring', name: '冰下春流', desc: '寒气化作生机。', mods: { regenPerRound: 0.04, hpPct: 0.06 } },
  { gongfaId: 'gf_kuangshi', id: 'ks_break', name: '碎岳', desc: '破甲更狠。', mods: { armorPen: 0.12 } },
  { gongfaId: 'gf_kuangshi', id: 'ks_steady', name: '磐石之姿', desc: '重而不倒。', mods: { hpPct: 0.1, damageReduction: 0.04 } },
  { gongfaId: 'gf_poluo', id: 'pl_edge', name: '偏锋', desc: '专攻破绽。', mods: { critRate: 0.07, critDamage: 0.2 } },
  { gongfaId: 'gf_poluo', id: 'pl_tempo', name: '乱中取利', desc: '越乱越准。', mods: { comboRate: 0.08, accuracy: 0.06 } },
  { gongfaId: 'gf_wangyou', id: 'wy_drain', name: '饮露续命', desc: '吸血更强。', mods: { lifesteal: 0.08 } },
  { gongfaId: 'gf_wangyou', id: 'wy_calm', name: '忘忧', desc: '心定则气长。', mods: { regenPerRound: 0.05, stunResist: 0.1 } },

  // 上乘
  { gongfaId: 'gf_yinting', id: 'rb_preempt', name: '雷先', desc: '天下武功,无快不破。', mods: { speed: 4, critRate: 0.03 } },
  { gongfaId: 'gf_yinting', id: 'rb_chain', name: '雷连', desc: '一雷未平一雷又起。', mods: { comboRate: 0.08 } },
  { gongfaId: 'gf_hansha', id: 'hs_erode', name: '积毁', desc: '伤害层层叠加。', mods: { damageBonus: 0.14, armorPen: 0.08 } },
  { gongfaId: 'gf_hansha', id: 'hs_slow', name: '滞敌', desc: '让对手慢下来。', mods: { stunRate: 0.07, accuracy: 0.08 } },
  { gongfaId: 'gf_xuanji', id: 'xj_seal', name: '封命', desc: '护得更死。', mods: { damageReduction: 0.08, shieldPower: 0.2 } },
  { gongfaId: 'gf_xuanji', id: 'xj_turn', name: '转枢', desc: '守中求变。', mods: { counterRate: 0.1, counterDamage: 0.25 } },
  { gongfaId: 'gf_jinmie', id: 'jm_all', name: '孤注', desc: '一切押在这一击。', mods: { critDamage: 0.5, attackPct: 0.12 } },
  { gongfaId: 'gf_jinmie', id: 'jm_after', name: '余烬疗身', desc: '一击之后自愈。', mods: { lifesteal: 0.08, regenPerRound: 0.04 } },
  { gongfaId: 'gf_fuyou', id: 'fy_watch', name: '静观', desc: '看得清,躲得开。', mods: { dodgeRate: 0.1, accuracy: 0.08 } },
  { gongfaId: 'gf_fuyou', id: 'fy_strike', name: '乘隙', desc: '观而后动,一击必中。', mods: { critRate: 0.08, critDamage: 0.25 } },

  // 大乘
  { gongfaId: 'gf_xuan', id: 'gb_heaven', name: '天道垂象', desc: '全属性精进。', mods: { attackPct: 0.06, defensePct: 0.06, hpPct: 0.06 } },
  { gongfaId: 'gf_xuan', id: 'gb_human', name: '人道咫尺', desc: '渡劫更稳。', mods: { tribulationResist: 0.08, breakthroughRate: 0.02 } },
  { gongfaId: 'gf_zhenhuang', id: 'zh_wall', name: '荒壁', desc: '不可撼动。', mods: { damageReduction: 0.1, hpPct: 0.12 } },
  { gongfaId: 'gf_zhenhuang', id: 'zh_return', name: '反镇', desc: '谁敢打你谁吃亏。', mods: { counterRate: 0.14, counterDamage: 0.35 } },
  { gongfaId: 'gf_guixu', id: 'gx_devour', name: '噬道不辍', desc: '越打越有。', mods: { lifesteal: 0.14, regenPerRound: 0.05 } },
  { gongfaId: 'gf_guixu', id: 'gx_power', name: '道归我身', desc: '吞噬转化为攻势。', mods: { attackPct: 0.16 } },
  { gongfaId: 'gf_wuduan', id: 'wd_endless', name: '无穷连', desc: '剑势永不断绝。', mods: { comboRate: 0.16 } },
  { gongfaId: 'gf_wuduan', id: 'wd_sharp', name: '无断之锋', desc: '出手即伤。', mods: { attackPct: 0.14, critRate: 0.06 } },
  { gongfaId: 'gf_zhuixing', id: 'zx_fall', name: '星坠', desc: '落下就不再回头。', mods: { critDamage: 0.4, attackPct: 0.1 } },
  { gongfaId: 'gf_zhuixing', id: 'zx_silent', name: '无声', desc: '看不见的剑,最伤人。', mods: { accuracy: 0.1, critRate: 0.06 } },
  { gongfaId: 'gf_fanzhen', id: 'fz_echo', name: '钟声回荡', desc: '还手一次比一次重。', mods: { counterDamage: 0.5, counterRate: 0.08 } },
  { gongfaId: 'gf_fanzhen', id: 'fz_still', name: '古钟不动', desc: '立得住,才谈得上还手。', mods: { damageReduction: 0.08, hpPct: 0.12 } }
]

export function gongfaDef(id: string): GongfaDef | undefined {
  return GONGFA.find((x) => x.id === id)
}

/** 第 lv 级的累计属性:base + per×(lv−1) —— lv 从 1 起 */
export function gongfaModsAt(id: string, lv: number): StatMods {
  const def = gongfaDef(id)
  if (!def || lv <= 0) return {}
  const out: Record<string, number> = {}
  const scale = lv - 1
  for (const [k, v] of Object.entries(def.baseMods)) out[k] = v
  for (const [k, v] of Object.entries(def.perLevelMods)) out[k] = (out[k] ?? 0) + v * scale
  return out as StatMods
}

export function branchesOf(gongfaId: string): GongfaBranch[] {
  return GONGFA_BRANCHES.filter((b) => b.gongfaId === gongfaId)
}

/** 按层取功法(人物页的功法库用) */
export function gongfaAtTier(tier: number): GongfaDef[] {
  return GONGFA.filter((x) => x.tier === tier)
}
