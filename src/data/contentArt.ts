/**
 * 内容纹样集 —— 丹药 / 灵材 / 功法 / 秘境的「水墨徽记」。
 *
 * 为什么单独一层(而不是塞进 glyphs.ts):
 *   · glyphs.ts 是**界面图形语言**(页签/货币/状态/装备槽),数量少、语义固定,
 *     且有「路径全局唯一」的回归锁;内容徽记是按条目语义归类的**插画层**,
 *     语义相同就该同形(所有回血丹共用一枚「愈」),两者纪律不同,混在一起
 *     会让 glyphs 的唯一性测试变成误报源。
 *   · 但**形制完全沿用** glyphs 的那一套:24×24 视框、只描边/只填充、
 *     颜色走 currentColor、纯装饰挂 aria-hidden —— 不另造第二套渲染。
 *
 * 为什么用矢量不用位图(承原作纪律 + 本轮实测):
 *   内置生图端点实测恒返回同一张占位图(所有 prompt / size 的 md5 都一样),
 *   拿它批量出图等于给上百条目塞同一张图 —— 是负优化。矢量纹样整集 <3KB,
 *   单文件产物几乎零增量,且风格可控、不失真。
 *
 * 配色不在这里定 —— 由调用方按品阶取 qualityByRank(rank).color,
 * 与装备/丹药名同一条色阶(灰蓝→蓝→绿→青→紫→金→橙→红→真红)。
 */

import type { GlyphDef } from './glyphs'

/** 一枚徽记 = 一个语义形状。filled/dots/width 语义与 GlyphDef 完全一致 */
export type MotifName = keyof typeof MOTIFS

/**
 * 纹样库。造型取意不写实,小尺寸下靠「实心块 + 细线」的对比立住。
 * 每条路径都落在 24×24 内(见 contentArt.spec.ts 的越界锁)。
 */
const MOTIFS = {
  // ---------- 丹药 / 内用 ----------
  dan: {
    // 丹丸:一丸居中,外圈灵光
    paths: ['M12 4.6a7.4 7.4 0 1 1 0 14.8 7.4 7.4 0 0 1 0-14.8', 'M12 8.6a3.4 3.4 0 1 1 0 6.8 3.4 3.4 0 0 1 0-6.8'],
    label: '丹丸',
  },
  heal: {
    // 愈:药壶 + 一缕热气
    paths: ['M9 6.4h6', 'M9.6 6.4c-2.4 2-3.4 4.4-3.4 7.4 0 3 1.8 5 5.8 5s5.8-2 5.8-5c0-3-1-5.4-3.4-7.4', 'M12 12.4v4.4', 'M9.8 14.6h4.4'],
    label: '疗愈',
  },
  qi: {
    // 气:三缕云气盘旋
    paths: ['M5 15.4c2.4 0 2.4-2.4 4.8-2.4s2.4 2.4 4.8 2.4 2.4-2.4 4.4-2.4', 'M5 10.6c2.4 0 2.4-2.4 4.8-2.4s2.4 2.4 4.8 2.4 2.4-2.4 4.4-2.4'],
    width: 1.8,
    label: '灵气',
  },
  shield: {
    // 护:山形壁 + 底定线
    paths: ['M12 3.8 20 6.6v6.2c0 4.4-3.4 7.2-8 8.4-4.6-1.2-8-4-8-8.4V6.6z', 'M8.4 12.4 11 15l4.8-5.2'],
    label: '护体',
  },
  eye: {
    // 明:一目,神光内蕴(定神 / 洞明)
    paths: ['M3.4 12c3-4.4 6-6.4 8.6-6.4S17.6 7.6 20.6 12c-3 4.4-6 6.4-8.6 6.4S6.4 16.4 3.4 12z'],
    dots: [{ cx: 12, cy: 12, r: 2.4 }],
    label: '清明',
  },
  // ---------- 天象 / 五行 ----------
  star: {
    // 星:六角芒(月华 / 福缘 / 大道)
    paths: ['M12 3.4 13.6 9.6 20 12l-6.4 2.4L12 20.6 10.4 14.4 4 12l6.4-2.4z'],
    filled: [0],
    width: 1.4,
    label: '星芒',
  },
  bolt: {
    // 雷:折电
    paths: ['M13.4 3.4 7 13h4.2l-1.6 7.6L18 10.6h-4.2z'],
    filled: [0],
    width: 1.3,
    label: '雷',
  },
  flame: {
    // 火:一簇焰
    paths: ['M12 3.6c2.6 3 4.6 5 4.6 8.4 0 3.4-2 5.6-4.6 5.6s-4.6-2.2-4.6-5.6c0-1.6.8-2.8 1.8-4 .4 1 1.1 1.6 1.9 1.8-.3-2.2.2-4.2.9-6.2z'],
    label: '火',
  },
  drop: {
    // 露 / 血:一滴
    paths: ['M12 3.8c3.2 4.4 5 6.8 5 9.6a5 5 0 1 1-10 0c0-2.8 1.8-5.2 5-9.6z'],
    dots: [{ cx: 12, cy: 14.6, r: 1.6 }],
    label: '一滴',
  },
  snow: {
    // 冰:六角晶
    paths: ['M12 3.6v16.8', 'M4.7 7.8l14.6 8.4', 'M19.3 7.8 4.7 16.2', 'M12 7.2l2.4 1.4M12 7.2 9.6 8.6M12 16.8l2.4-1.4M12 16.8l-2.4-1.4'],
    width: 1.5,
    label: '冰',
  },
  // ---------- 草木 / 兽材 ----------
  leaf: {
    // 草木:一叶带脉
    paths: ['M6 18c0-6.6 4-11.4 12-12-.6 8-5.4 12-12 12z', 'M7.6 16.4C10 13 13 10.8 16.4 9.4'],
    label: '草木',
  },
  bone: {
    // 骨:一节两端膨大
    paths: ['M8.6 8.6 15.4 15.4', 'M6.6 9.6a2.4 2.4 0 1 1 3.4-3.4 2.4 2.4 0 1 1-3.4 3.4', 'M17.4 20.8a2.4 2.4 0 1 1-3.4-3.4 2.4 2.4 0 1 1 3.4 3.4'],
    label: '骨骼',
  },
  scale: {
    // 鳞 / 皮:三叠弧
    paths: ['M6 10.6a3.4 3.4 0 0 1 6 0 3.4 3.4 0 0 1 6 0', 'M6 14.6a3.4 3.4 0 0 1 6 0 3.4 3.4 0 0 1 6 0', 'M9 18.6a3.4 3.4 0 0 1 6 0'],
    label: '鳞甲',
  },
  feather: {
    // 羽:一翎分枝
    paths: ['M18.4 4.6 7.6 17.4', 'M16 6.4c-3.4.6-6.4 3.6-7.6 8.4', 'M18 8.4c-2.8 1.2-5 4-5.8 7.6'],
    label: '翎羽',
  },
  egg: {
    // 卵:一枚带裂纹(灵兽之卵,与 t4 孵化系统同源)
    paths: ['M12 3.6c3.6 0 6 4.6 6 9.2 0 4-2.6 7-6 7s-6-3-6-7c0-4.6 2.4-9.2 6-9.2z', 'M9.4 11.6l1.8 1.8-1.4 2.2'],
    label: '兽卵',
  },
  // ---------- 金石 / 器物 ----------
  ore: {
    // 矿石:多面棱角
    paths: ['M12 3.8 19 8l-2.4 11.4H7.4L5 8z', 'M12 3.8v15.6', 'M5 8h14'],
    label: '矿石',
  },
  sand: {
    // 砂:散点聚拢
    paths: [],
    dots: [
      { cx: 8, cy: 9, r: 1.3 }, { cx: 15.4, cy: 7.6, r: 1.1 }, { cx: 12, cy: 12.4, r: 1.5 },
      { cx: 17, cy: 13.6, r: 1.1 }, { cx: 7.2, cy: 15, r: 1.2 }, { cx: 12.6, cy: 18.4, r: 1.3 },
    ],
    label: '灵砂',
  },
  scroll: {
    // 卷:简册两轴
    paths: ['M7 4.6h10v14.8H7z', 'M9.6 8.4h4.8M9.6 11.6h4.8M9.6 14.8h3.2'],
    label: '典籍',
  },
  seal: {
    // 印:方钮 + 内文
    paths: ['M5.6 8.4h12.8v11H5.6z', 'M9 8.4V5.6h6v2.8', 'M9.4 12.4h5.2v3.4H9.4z'],
    label: '法印',
  },
  jade: {
    // 玉:璧环
    paths: ['M12 4a8 8 0 1 1 0 16 8 8 0 0 1 0-16z', 'M12 9.4a2.6 2.6 0 1 1 0 5.2 2.6 2.6 0 0 1 0-5.2'],
    label: '灵玉',
  },
  crystal: {
    // 晶:六棱柱(混元天晶)
    paths: ['M8.4 8 12 4.4 15.6 8l1.2 8-4.8 3.6-4.8-3.6z', 'M8.4 8l3.6 3 3.6-3', 'M12 11v8.6'],
    label: '天晶',
  },
  // ---------- 武学取向(功法) ----------
  sword: {
    // 剑:锋 + 格
    paths: ['M18.6 4.6 8.8 14.4', 'M6.4 12l4 4', 'M8.8 14.4 5.4 18l-1 2.6', 'M17 6.2l1.6-1.6'],
    label: '剑',
  },
  blade: {
    // 刀 / 战场:一横斩(古战场)
    paths: ['M4.6 15.4c4-8 10-9.4 15-9.4-1.4 5.4-6.4 9.4-12 10.4', 'M6.6 18.4h9'],
    label: '斩',
  },
  fist: {
    // 拳:握掌
    paths: ['M6.4 11.6V9.4a1.6 1.6 0 0 1 3.2 0v1.4', 'M9.6 10.6V8.6a1.6 1.6 0 0 1 3.2 0v2', 'M12.8 10.6V9a1.6 1.6 0 0 1 3.2 0v3', 'M16 12.6c0 4-2 6.8-5.4 6.8C7.2 19.4 6.4 16.6 6.4 12.6'],
    label: '拳',
  },
  step: {
    // 步 / 身法:两枚足迹 + 风线
    paths: ['M4.6 8.4h6', 'M4.6 12h4', 'M13.4 16.6a2 2.6 0 1 1 0 .1z', 'M7.4 18.4a2 2.6 0 1 1 0 .1z'],
    label: '身法',
  },
  bell: {
    // 钟:倒悬古钟
    paths: ['M6.4 16.6c0-5.4 1.8-9 5.6-9s5.6 3.6 5.6 9z', 'M4.6 16.6h14.8', 'M12 7.6V5.4', 'M10.6 19.4a1.4 1.4 0 1 1 2.8 0'],
    label: '钟',
  },
  gate: {
    // 关 / 阙:双柱一门(渡劫关口)
    paths: ['M4.4 20.4V7.6l7.6-4 7.6 4v12.8', 'M9.4 20.4v-7.4a2.6 2.6 0 0 1 5.2 0v7.4', 'M4.4 11.6h15.2'],
    label: '关阙',
  },
  array: {
    // 阵:星斗连线(周天星斗阵)
    paths: ['M6 7.6l5 3.2-3.4 5.6', 'M18 8.4l-4.6 4 5.2 4.4', 'M6 7.6 18 8.4'],
    dots: [{ cx: 6, cy: 7.6, r: 1.4 }, { cx: 18, cy: 8.4, r: 1.4 }, { cx: 11, cy: 10.8, r: 1.2 }, { cx: 7.6, cy: 16.4, r: 1.2 }, { cx: 18.6, cy: 16.8, r: 1.4 }],
    label: '阵法',
  },
  soul: {
    // 魂:一缕游丝 + 一点灵光
    paths: ['M12 4.4c-3 2.6-4.4 5-4.4 8 0 2.6 2 4.6 4.4 4.6s4.4-2 4.4-4.6c0-3-1.4-5.4-4.4-8z', 'M9.6 17.4c1.6 1.2 3.2 1.2 4.8 0'],
    dots: [{ cx: 12, cy: 10.6, r: 1.6 }],
    label: '魂魄',
  },
  void: {
    // 墟 / 混沌:漩涡裂隙
    paths: ['M12 4.2a7.8 7.8 0 1 1-3.6 14.8', 'M8.4 19a5.4 5.4 0 1 1 5-7.6', 'M13.4 11.4a2.8 2.8 0 1 1-2.8 2.8'],
    label: '归墟',
  },
  // ---------- 秘境地貌 ----------
  cave: {
    // 洞天:洞门 + 壁刻
    paths: ['M4 20.4V13a8 8 0 0 1 16 0v7.4', 'M9 20.4v-5.6a3 3 0 0 1 6 0v5.6', 'M12 8.4v2'],
    label: '洞天',
  },
  river: {
    // 河渡:水波 + 一舟(忘川归渡)
    paths: ['M4 14.6c2.4 0 2.4-1.8 4.8-1.8s2.4 1.8 4.8 1.8 2.4-1.8 4.8-1.8', 'M4 18.4c2.4 0 2.4-1.8 4.8-1.8s2.4 1.8 4.8 1.8 2.4-1.8 4.8-1.8', 'M8 10.4h8l-2-3h-4z'],
    label: '河渡',
  },
  puppet: {
    // 傀儡:偶人身 + 提线(沉渊傀城)
    paths: ['M12 3.6v3.2', 'M9 6.8h6l1 6-4 2-4-2z', 'M9.6 12.8 8 18.6', 'M14.4 12.8 16 18.6', 'M12 14.8v5'],
    label: '傀儡',
  },
  immortal: {
    // 仙阙:飞檐 + 残柱(堕仙旧阙)
    paths: ['M4 9.6c2.6-2.4 5.4-3.6 8-3.6s5.4 1.2 8 3.6', 'M6.6 9.6v10.8', 'M17.4 9.6v10.8', 'M4.6 20.4h14.8', 'M10.4 20.4v-6a1.6 1.6 0 0 1 3.2 0v6'],
    label: '仙阙',
  },
} satisfies Record<string, GlyphDef>

/** 取用表 */
export const CONTENT_MOTIFS: Record<MotifName, GlyphDef> = MOTIFS

export function motifDef(name: MotifName): GlyphDef {
  return CONTENT_MOTIFS[name]
}

// ============================================================
// 条目 → 纹样 + 品阶
//
// 纪律:同语义必同形(所有回血丹都是「愈」),不同语义必异形。
// 这里**不追求每条目独一无二** —— 那会退化成随机噪声,玩家记不住;
// 要的是「一眼认出这一类东西是干什么的」。品阶色由调用方叠。
// ============================================================

/** 丹药 id → 纹样(全 30 只,漏一只 contentArt.spec 就红) */
export const PILL_MOTIF: Record<string, MotifName> = {
  p_juqi: 'dan', p_peiyuan: 'dan', p_ningyuan: 'dan', p_zixia: 'dan', p_zaohua: 'dan',
  p_xisui: 'bone', p_dazhuan: 'qi', p_zhenqi: 'qi', p_huoli: 'qi', p_taixi: 'qi',
  p_huxin: 'heal', p_xiaohuan: 'heal', p_jingxue: 'heal', p_huanyang: 'heal', p_yang: 'heal', p_guben: 'heal',
  p_ding: 'eye', p_wudao: 'eye', p_qingxin: 'eye',
  p_shan: 'shield', p_xuanling: 'shield', p_jinye: 'shield',
  p_fu: 'star', p_dadao: 'star', p_zhenpo: 'seal',
  p_baihua: 'leaf', p_shouwu: 'bone',
  p_guixu: 'void', p_buTian: 'gate', p_dujie: 'gate',
}

/** 灵材 id → 纹样(全 42 只) */
export const MATERIAL_MOTIF: Record<string, MotifName> = {
  m_herb_common: 'leaf', m_herb_blood: 'drop', m_herb_moon: 'star', m_herb_dragon: 'scale',
  m_herb_chaos: 'void', m_herb_thunder: 'bolt', m_herb_ice: 'snow', m_herb_fire: 'flame',
  m_herb_soul: 'soul', m_herb_immortal: 'leaf', m_moon_dew: 'drop',
  m_ore_iron: 'ore', m_ore_cloud: 'ore', m_ore_star: 'sand', m_ore_dark: 'ore', m_ore_chaos: 'void',
  m_ore_blood: 'ore', m_ore_thunder: 'bolt', m_ore_void: 'void', m_ore_god: 'ore', m_star_iron: 'ore',
  m_spirit_sand: 'sand', m_taiyi_stone: 'ore', m_xuanzhen_stone: 'ore', m_hunyuan_crystal: 'crystal',
  m_tianji_stone: 'seal', m_miwen_stone: 'scroll',
  m_page_old: 'scroll', m_page_true: 'scroll', m_page_immortal: 'scroll',
  m_beast_hide: 'scale', m_beast_bone: 'bone', m_beast_core: 'dan', m_beast_egg: 'egg',
  m_dragon_scale: 'scale', m_phoenix_feather: 'feather',
  m_xisui_dan: 'dan', m_fabao_fujian: 'seal', m_treasure_soul: 'soul',
  m_shahua: 'flame', m_zhichi: 'step', m_guiyuan_jade: 'jade', m_jiejing: 'crystal',
}

/** 功法 id → 纹样(全 40 只:主修 21 + 辅修 13 + 秘典 6)。取向取自它的战法/属性:剑走「剑」,横练走「盾」,身法走「步」…… */
export const GONGFA_MOTIF: Record<string, MotifName> = {
  gf_duanchao: 'sword', gf_shixing: 'fist', gf_jinliu: 'flame', gf_cangshi: 'shield', gf_zhuiying: 'step',
  gf_naxi: 'qi', gf_shibi: 'shield', gf_xijin: 'bone', gf_shixu: 'star',
  gf_ranhai: 'flame', gf_lingchao: 'river', gf_kuangshi: 'ore', gf_poluo: 'sword', gf_wangyou: 'drop',
  gf_wanshi: 'shield', gf_kurong: 'leaf', gf_taxi: 'step', gf_jinqi: 'sword', gf_lianhuan: 'array',
  gf_yinting: 'bolt', gf_hansha: 'snow', gf_xuanji: 'seal', gf_jinmie: 'flame', gf_fuyou: 'eye',
  gf_kouguan: 'gate', gf_nishui: 'river', gf_shicha: 'eye', gf_zhenmai: 'shield',
  gf_xuan: 'void', gf_zhenhuang: 'gate', gf_guixu: 'void', gf_wuduan: 'sword', gf_zhuixing: 'star', gf_fanzhen: 'bell',
  gf_wangdu: 'river', gf_zhenhun: 'soul', gf_tongyou: 'void', gf_zhuini: 'step', gf_zhanlv: 'blade', gf_niying: 'soul',
}

/** 秘境 id → 地貌纹样(全 13 座) */
export const SECRET_MOTIF: Record<string, MotifName> = {
  sr_biyou: 'cave', sr_luoxia: 'blade', sr_zhoutian: 'array', sr_shenwei: 'puppet',
  sr_xuangong: 'immortal', sr_wangchuan: 'river', sr_taichu: 'void',
  // P1-4 新增 5 座:纹样取各自最扎眼的那样东西 —— 枯草/断剑/白骨/旧簿/虚无
  sr_baiyao: 'leaf', sr_duanjian: 'blade', sr_shihai: 'bone', sr_yinsi: 'soul', sr_wanxiang: 'void',
  // 双人秘境:两扇石门只对并肩的人开 —— 取「门」
  sr_tongxin: 'gate',
}

/**
 * 法宝 id → 纹样(全 18 件)。
 * 取「主动效果」的战法:伤害走锋刃、回春走「愈」、结盾走「护」、
 * 震慑走「钟」、汲血走「一滴」、削攻走「冰」。器物本身的意象(镜 / 钟 / 珠 / 印)
 * 只在能把语义说得更准时压过战法 —— 如铜镜照影走「明」、坠墟钟走「钟」。
 */
export const ARTIFACT_MOTIF: Record<string, MotifName> = {
  af_tongjing: 'eye', af_muling: 'heal', af_shiling: 'shield', af_huoyu: 'flame',
  af_hanshui: 'snow', af_duanhun: 'soul', af_qiying: 'step', af_zhuixu: 'bell',
  af_posui: 'blade', af_xuanzhen: 'scroll', af_guiyuan: 'drop', af_zhenhai: 'jade',
  af_tianheng: 'seal', af_wuxiang: 'star', af_liaoyuan: 'flame', af_suolan: 'river',
  af_xirang: 'leaf', af_wuhui: 'sword',
}

/** 宝石 id → 纹样(全 6 种,按它主的那一路属性:攻走剑、防走盾、血走「愈」、身法走「步」、暴击走「明」、命中走「星」) */
export const GEM_MOTIF: Record<string, MotifName> = {
  gem_atk: 'sword', gem_def: 'shield', gem_hp: 'heal',
  gem_spd: 'step', gem_crit: 'eye', gem_acc: 'star',
}

/** 器魂类型 id → 纹样(全 6 类,与 SOUL_TYPES 的「方向」一一对应:锋→剑、盾→护、棘→鳞甲、连→身法、泽→水、背→绝境) */
export const SOUL_MOTIF: Record<string, MotifName> = {
  fengmang: 'sword', gangdun: 'shield', fanzhen: 'scale',
  lianji: 'step', muze: 'drop', beishui: 'void',
}

export type ContentDomain = 'pill' | 'material' | 'gongfa' | 'secret' | 'artifact' | 'gem' | 'soul'

const TABLES: Record<ContentDomain, Record<string, MotifName>> = {
  pill: PILL_MOTIF, material: MATERIAL_MOTIF, gongfa: GONGFA_MOTIF, secret: SECRET_MOTIF,
  artifact: ARTIFACT_MOTIF, gem: GEM_MOTIF, soul: SOUL_MOTIF,
}

/** 取某条目在某领域的纹样;未登记返回 null,调用方回退到名字首字(与 art.ts 同一降级纪律) */
export function contentMotif(domain: ContentDomain, id: string): MotifName | null {
  return TABLES[domain][id] ?? null
}
