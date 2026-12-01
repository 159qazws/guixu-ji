// 地图的遭遇配置(§10.2 深化):每张图「住着什么」。
//
// 放在独立文件而不是塞进 maps.ts 的理由:地图表有一堆硬断言
// (48 张 / 每阶 4 张 / 凡界 32 仙界 16 / 阶单调不减),配置与表身分开后
// 改「谁住在这」不必碰那些断言,改表结构也不必重排配置。
//
// 为什么必须有这张表:mapToRegion 原先硬编 `enemies: []`,
// 于是同一阶四张图的敌人池 100% 相同(实测 12 个 tier 各只有 1 种池)。
// 玩家换图只看到两个数字变,战斗体验零变化 —— 48 张地图 800 行数据
// 只贡献了 12 种实际战斗体验。
//
// 配的规矩(守在mapEncounters.spec):
//   ① 敌人 id 必须真实存在;首领必须 isBoss
//   ② 小怪不得是首领;首领不得缺失
//   ③ 每图 ≥2 种小怪(否则又退回换皮)
//   ④ 同一阶四图的遭遇池**不得完全相同** —— 这是本文件存在的全部意义
//   ⑤ 事件标签取自 data/events 用的那套标签词表

/** 一张图的遭遇配置 */
export interface MapEncounterDef {
  /** 本图点名的小怪(会与同阶野怪并集,见 data/enemies.encounterPoolFor) */
  enemies: string[]
  /** 本图首领 */
  boss: string
  /** 际遇标签 */
  tags: string[]
}

/**
 * 48 张图的配置。
 *
 * 取向按地图名与描述语义走,不是随机分配 —— 比如「白骨栈道」配的该是白骨类而非蛇类。
 * 同阶四图的差异刻意做成**不同的小怪侧重**,而非同一批换顺序:
 * 玩家应当在挂机时就能从「遇到谁」判断自己在哪张图。
 */
export const MAP_ENCOUNTERS: Record<string, MapEncounterDef> = {
  // ── 阶 1 炼气 ──
  daodaozong:   { enemies: ['e_wildwolf', 'e_bandit'], boss: 'e_wolfking', tags: ['mountain', 'lore_daodaozong'] },
  qingshizhen:  { enemies: ['e_bandit'],                boss: 'e_wolfking', tags: ['town'] },
  luoxiaslope:  { enemies: ['e_boar'],                   boss: 'e_wolfking', tags: ['wild'] },
  duanqiaoyi:   { enemies: ['e_wildwolf'],               boss: 'e_wolfking', tags: ['town', 'mountain'] },

  // ── 阶 2 筑基 ──
  maiguzhidi:   { enemies: ['e_snake', 'e_ape'],              boss: 'e_snakelord', tags: ['wild'] },
  luanzanggang: { enemies: ['e_ape', 'e_boar'],               boss: 'e_snakelord', tags: ['ghost', 'lore_luanzanggang'] },
  baiguzhandao: { enemies: ['e_snake', 'e_boulder'],          boss: 'e_snakelord', tags: ['mountain'] },
  yinfenggu:    { enemies: ['e_boulder', 'e_viper'],          boss: 'e_snakelord', tags: ['ghost', 'water'] },

  // ── 阶 3 金丹 ──
  liudaolunhuidian: { enemies: ['e_ashogre', 'e_wraith'],    boss: 'e_ghoulking', tags: ['ghost'] },
  huangqianlukou:   { enemies: ['e_wraith', 'e_ape'],        boss: 'e_ghoulking', tags: ['water', 'ghost'] },
  naiheqiao:        { enemies: ['e_ashogre', 'e_vulture'],   boss: 'e_ghoulking', tags: ['water', 'lore_naiheqiao'] },
  wangchuandu:      { enemies: ['e_thundersparrow', 'e_ape'],boss: 'e_ghoulking', tags: ['water', 'void'] },

  // ── 阶 4 元婴 ──
  gumo:          { enemies: ['e_stonetroll', 'e_ape'],       boss: 'e_foxmother', tags: ['battle'] },
  moyuanliexi:   { enemies: ['e_stonetroll', 'e_panther'],   boss: 'e_foxmother', tags: ['void', 'battle'] },
  xuemojiantan:  { enemies: ['e_ashogre', 'e_viper'],       boss: 'e_foxmother', tags: ['battle', 'karma'] },
  wanmoku:       { enemies: ['e_ape', 'e_stoneguard'],      boss: 'e_foxmother', tags: ['mountain', 'battle', 'lore_wanmoku'] },

  // ── 阶 5 化神 ──
  jiuku:         { enemies: ['e_wraith', 'e_scorpion'],     boss: 'e_wraithlord', tags: ['ghost'] },
  yusuidongtian: { enemies: ['e_stoneguard', 'e_boulder'],  boss: 'e_wraithlord', tags: ['mountain'] },
  qianjishiku:   { enemies: ['e_mirror', 'e_scorpion'],     boss: 'e_wraithlord', tags: ['void'] },
  youquandigong: { enemies: ['e_mirror', 'e_panther'],      boss: 'e_wraithlord', tags: ['water', 'ghost'] },

  // ── 阶 6 炼虚 ──
  haixin:        { enemies: ['e_crocodile', 'e_fox'],       boss: 'e_rakshak',   tags: ['water'] },
  jiaorenleijiao:{ enemies: ['e_crocodile', 'e_viper'],     boss: 'e_rakshak',   tags: ['water', 'ghost'] },
  guichaohaiyuan:{ enemies: ['e_scorpion', 'e_bookwraith'], boss: 'e_rakshak',   tags: ['water', 'void', 'lore_chenchuanmuchang'] },
  chenchuanmuchang:{ enemies: ['e_bookwraith', 'e_boulder'],boss: 'e_rakshak',   tags: ['water', 'ghost', 'lore_chenchuanmuchang'] },

  // ── 阶 7 合体 ──
  diyu:          { enemies: ['e_rakshasa', 'e_bookwraith'], boss: 'e_voiddevour', tags: ['ghost', 'battle', 'lore_diyu'] },
  daoshanhuohai: { enemies: ['e_rakshasa', 'e_vulture'],    boss: 'e_voiddevour', tags: ['battle', 'karma'] },
  youguoyu:      { enemies: ['e_asura', 'e_scorpion'],      boss: 'e_voiddevour', tags: ['ghost'] },
  wujiandao:     { enemies: ['e_asura', 'e_mirror'],        boss: 'e_voiddevour', tags: ['ghost', 'void'] },

  // ── 阶 8 大乘 / 渡劫 ──
  yaowanggu:     { enemies: ['e_lantern', 'e_jadehare'],    boss: 'e_dharmaK',   tags: ['town'] },
  wanyaopu:      { enemies: ['e_karmascale', 'e_jadehare'], boss: 'e_dharmaK',   tags: ['town', 'karma'] },
  danxiamijing:  { enemies: ['e_lantern', 'e_sutraguard'],  boss: 'e_dharmaK',   tags: ['void', 'karma'] },
  dujietai:      { enemies: ['e_sutraguard', 'e_bell'],     boss: 'e_dharmaK',   tags: ['battle', 'karma', 'lore_dujietai'] },

  // ── 阶 9 真仙 ──
  nantianmen:    { enemies: ['e_tribthunder', 'e_tribguard'], boss: 'e_gatekeeper', tags: ['battle'] },
  baiyujing:     { enemies: ['e_stelawan', 'e_tribguard'],   boss: 'e_gatekeeper', tags: ['karma', 'town'] },
  yaochipan:     { enemies: ['e_jadehare', 'e_auroracarp'],  boss: 'e_gatekeeper', tags: ['water'] },
  pantookyuan:    { enemies: ['e_jadehare', 'e_tribthunder'], boss: 'e_gatekeeper', tags: ['karma', 'fortune'] },

  // ── 阶 10 金仙 ──
  beitianmen:    { enemies: ['e_immortalservant', 'e_riverguard'], boss: 'e_riverlord', tags: ['battle'] },
  xuanminghanyuan:{ enemies: ['e_cloudwhale', 'e_riverguard'],    boss: 'e_riverlord', tags: ['water'] },
  tiangangxingzhen:{ enemies: ['e_starweaver', 'e_immortalservant'], boss: 'e_riverlord', tags: ['void', 'karma'] },
  beimingxu:     { enemies: ['e_cloudwhale', 'e_starweaver'],     boss: 'e_riverlord', tags: ['water', 'void'] },

  // ── 阶 11 大罗 ──
  lingxiaobaodian:{ enemies: ['e_daoecho', 'e_ruleclerk'],  boss: 'e_luolord', tags: ['karma'] },
  ziweigong:      { enemies: ['e_daoecho', 'e_bookfairy'],   boss: 'e_luolord', tags: ['void', 'karma'] },
  taiweiyn:       { enemies: ['e_heaven', 'e_jadehare'],    boss: 'e_luolord', tags: ['karma', 'void'] },
  douniutianque:  { enemies: ['e_heaven', 'e_zhuyin'],      boss: 'e_luolord', tags: ['battle', 'karma'] },

  // ── 阶 12 绝巅 ──
  xuntianjing:    { enemies: ['e_lawless', 'e_stillwater'],  boss: 'e_weimingzhe',  tags: ['karma', 'fortune'] },
  jiemoliexi:     { enemies: ['e_lawless', 'e_namelessshade'], boss: 'e_weimingzhe', tags: ['void', 'lore_zhutianzhiyan'] },
  hundunzhibin:   { enemies: ['e_zhuyin', 'e_stillwater'],   boss: 'e_chaoshenghou', tags: ['void', 'water'] },
  zhutianzhiyan:   { enemies: ['e_namelessshade', 'e_ruleclerk'], boss: 'e_jieboduzhu', tags: ['void', 'fortune', 'lore_zhutianzhiyan'] }
}

/**
 * 际遇标签 → 玩家看得懂的中文名。
 *
 * 为什么要这张表:挂机页「地图信息」原本直接把内部 id 拼给玩家看
 * (`mountain · lore_daodaozong`),其中 `lore_*` 是代码里的约定前缀,
 * 不该出现在界面上。这里只覆盖地图真正会用到的普通标签;
 * `lore_*` 单独由界面按「本土际遇 N 条」归拢(见 IdleMapView)。
 */
export const EVENT_TAG_LABELS: Record<string, string> = {
  mountain: '山野',
  town: '城镇',
  wild: '荒野',
  ghost: '幽冥',
  water: '水泽',
  void: '虚无',
  battle: '杀伐',
  karma: '因果',
  fortune: '机缘'
}

export function mapEncounterOf(mapId: string): MapEncounterDef | undefined {
  return MAP_ENCOUNTERS[mapId]
}