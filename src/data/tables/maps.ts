// 地图表 —— 规格书 §10.2 已知名场地图 + §19.1「04_map.json」schema。
// 12 → 48:按「境界段(阶 1~12)× 区域名」组织,每阶 4 张(凡界 8 阶 = 32 / 仙界 4 阶 = 16)。
// 解锁按阶开放(useWorld.unlockMapsUpToTier:破某阶首领 → 该阶及以下四图一并开放)。
// 离线结算按「离线时所在地图的层数」逐场结算(§10.3),故层数与每场收益是核心字段。

import { STONE_TIER_GROWTH } from '@/data/constants'

export interface MapDef {
  id: string
  name: string
  realm: '凡界' | '仙界'
  /** 地图阶 1~12(一阶对一大境界):决定离线掉落品阶与强度折算,由 region→afterWin 消费 */
  tier: number
  /** 等级区间 [lo, hi] */
  levelRange: [number, number]
  /** 层数上限(离线结算按已推到的层数计,§10.3) */
  floors: number
  /** 每场胜利经验 */
  expPerBattle: number
  /** 每场胜利金币 */
  coinPerBattle: number
  /** 掉落池(§19.1:装备/药草/门派触发物) */
  dropPool: string[]
  /** 是否计入每日 3000 打怪上限(§10.4:天机副本禁地 BOSS 不计入) */
  countsTowardDailyCap: boolean
  /** 是否作为离线结算地图(§10.3) */
  offlineSettle: boolean
  /**
   * 不可挂机的**一句话原因**(与本地志呼应,不写套话)。
   *
   * 只有 `offlineSettle: false` 的图需要它:这 5 张图仍列在挂机页(让玩家知道已解锁),
   * 但按钮置灰。原先五张灰图共用一句「此地动荡,不宜挂机」—— 五个完全不同的地方
   * 写得像同一处,玩家读完仍不知道为什么不能挂。现在每张图各说各的理由。
   * 缺省时 UI 回落通用文案(兼容旧档与后续新增图)。
   */
  idleBlockReason?: string
  /**
   * 地志:一句话写「这里发生过什么」。
   *
   * 为什么必填:48 张图原本只有名字、经验、灵石三个数字 —— 玩家选挂机地时
   * 除了收益高低没有别的理由(P0-5 的诊断)。地志不给数值,只给「这地方值得记一笔」
   * 的在场感:挂机页与离线归来各露一次,不占屏、不打断。
   *
   * 写法纪律(与主线同一条):40 字内、短句、落到具体物件、不点题、不抒情。
   */
  lore: string
}

/**
 * 地图每场产出的基准(阶 1,对齐首图大道宗)。经验与金币共用「灵石曲线」的同一条底数
 * (STONE_TIER_GROWTH),不另立第二套价格曲线 —— 与 stoneByTier 同源,只是口径是「一场」。
 */
const MAP_EXP_BASE = 120
const MAP_COIN_BASE = 800

/**
 * 按地图阶派生每场经验/金币。
 * expBias / coinBias 表达「取向」(经验图 / 灵石图),不是新曲线:底数仍是同一条阶曲线,
 * 只调系数 —— 同一阶的四张图由此有各自的重心,而不是复制粘贴改名。
 */
export function mapYields(tier: number, expBias = 1, coinBias = 1): { expPerBattle: number; coinPerBattle: number } {
  const base = STONE_TIER_GROWTH ** (Math.max(1, Math.min(12, tier)) - 1)
  return {
    expPerBattle: Math.round(MAP_EXP_BASE * base * expBias),
    coinPerBattle: Math.round(MAP_COIN_BASE * base * coinBias)
  }
}

/**
 * 仙界段(阶 9~12)的收益基线:阶首图(南天门 / 北天门 / 凌霄宝殿 / 巡天境)的每场产出。
 *
 * 为什么单独列一条基线:仙界四阶的后三张图原先走 mapYields(按 STONE_TIER_GROWTH 复利),
 * 而阶首图是 12 图时代留下的硬编值 —— 两者在仙界段差了 2~3 倍(实测阶 12:巡天境 48 万经验,
 * 混沌之滨 13.9 万)。于是「先解锁的阶首图」在经验与金币两项同时压过后面三张,
 * **越往里解越亏**,后三张成了永远不该选的死图(12 张)。
 * 现在把阶首图的数值提为显式基线,后三张按「基线 × 取向」派生:
 * 取向只在经验与灵石之间交换,不再出现全面压制。
 */
const CELESTIAL_ANCHOR: Record<number, { expPerBattle: number; coinPerBattle: number }> = {
  9: { expPerBattle: 42000, coinPerBattle: 180000 },
  10: { expPerBattle: 96000, coinPerBattle: 420000 },
  11: { expPerBattle: 220000, coinPerBattle: 980000 },
  12: { expPerBattle: 480000, coinPerBattle: 2100000 }
}

/** 仙界图的每场产出 = 本阶基线 × 取向(阶首图传 1 / 1 即基线本身) */
function celestialYields(tier: number, expBias = 1, coinBias = 1): { expPerBattle: number; coinPerBattle: number } {
  const a = CELESTIAL_ANCHOR[tier] ?? CELESTIAL_ANCHOR[12]
  return {
    expPerBattle: Math.round(a.expPerBattle * expBias),
    coinPerBattle: Math.round(a.coinPerBattle * coinBias)
  }
}

export const MAPS: MapDef[] = [
  // ============ 凡界 8 阶 ============
  // ---- 阶 1 · 炼气 ----
  { id: 'daodaozong', name: '大道宗', realm: '凡界', tier: 1, levelRange: [8, 15], floors: 30, expPerBattle: 120, coinPerBattle: 800, dropPool: ['equipment_blue', 'herb_wood_1', 'sect_trigger_daodaozong'], countsTowardDailyCap: true, offlineSettle: true, lore: '山门前的石阶被磨出凹痕,是一代代人跪着上来的。' },
  { id: 'qingshizhen', name: '青石镇外', realm: '凡界', tier: 1, levelRange: [1, 10], floors: 20, dropPool: ['m_spirit_sand', 'equipment_blue'], countsTowardDailyCap: true, offlineSettle: true, ...mapYields(1, 0.7, 1.4), lore: '镇口那口井封了三回,每回都有人在井底听见自己说话。' },
  { id: 'luoxiaslope', name: '落霞坡', realm: '凡界', tier: 1, levelRange: [3, 12], floors: 26, dropPool: ['m_herb_common', 'equipment_blue'], countsTowardDailyCap: true, offlineSettle: true, ...mapYields(1, 1.3, 0.8), lore: '坡上有一片焦土,年年长草,草色总比旁处深一分。' },
  { id: 'duanqiaoyi', name: '断桥驿', realm: '凡界', tier: 1, levelRange: [5, 14], floors: 34, dropPool: ['m_ore_iron', 'equipment_blue'], countsTowardDailyCap: true, offlineSettle: true, ...mapYields(1, 1.0, 1.0), lore: '桥断在第七孔。驿卒的名册还挂在墙上,最后一页是空的。' },

  // ---- 阶 2 · 筑基 ----
  { id: 'maiguzhidi', name: '埋骨之地', realm: '凡界', tier: 2, levelRange: [10, 25], floors: 40, expPerBattle: 180, coinPerBattle: 1100, dropPool: ['equipment_blue', 'm_beast_bone', 'equipment_lianqi'], countsTowardDailyCap: true, offlineSettle: true, lore: '农人翻地翻出一层骨,翻到第三层就不翻了,改种豆子。' },
  { id: 'luanzanggang', name: '乱葬岗', realm: '凡界', tier: 2, levelRange: [12, 24], floors: 44, dropPool: ['m_herb_blood', 'm_beast_bone'], countsTowardDailyCap: true, offlineSettle: true, ...mapYields(2, 0.8, 1.3), lore: '无碑的坟头朝同一方向,像在等谁点名。' },
  { id: 'baiguzhandao', name: '白骨栈道', realm: '凡界', tier: 2, levelRange: [14, 26], floors: 38, dropPool: ['m_ore_blood'], countsTowardDailyCap: true, offlineSettle: true, ...mapYields(2, 1.35, 0.75), lore: '栈道是拿战死者的骨头垫的。走上去有回声,回声比脚步慢半拍。' },
  { id: 'yinfenggu', name: '阴风谷', realm: '凡界', tier: 2, levelRange: [16, 28], floors: 52, dropPool: ['m_herb_soul'], countsTowardDailyCap: true, offlineSettle: true, ...mapYields(2, 1.0, 1.0), lore: '谷里风不停,风向却总从里往外吹,像有人在里头喘气。' },

  // ---- 阶 3 · 金丹 ----
  { id: 'liudaolunhuidian', name: '六道轮回殿', realm: '凡界', tier: 3, levelRange: [20, 40], floors: 50, expPerBattle: 380, coinPerBattle: 2200, dropPool: ['equipment_green', 'herb_fire_2', 'sect_trigger_liudaozong'], countsTowardDailyCap: true, offlineSettle: true, lore: '殿中六扇门,只有一道开过。门槛被人用刀刻满名字,划掉了大半。' },
  { id: 'huangqianlukou', name: '黄泉路口', realm: '凡界', tier: 3, levelRange: [20, 36], floors: 48, dropPool: ['m_page_old'], countsTowardDailyCap: true, offlineSettle: true, ...mapYields(3, 1.0, 1.0), lore: '路边茶摊从不收钱,只问你从哪来。答错的会被请去后院。' },
  { id: 'naiheqiao', name: '奈何桥', realm: '凡界', tier: 3, levelRange: [24, 40], floors: 58, dropPool: ['m_herb_moon'], countsTowardDailyCap: true, offlineSettle: true, ...mapYields(3, 0.85, 1.25), lore: '桥上不许回头,仍有半数人回。回头的人影留在桥面,越积越厚。' },
  { id: 'wangchuandu', name: '忘川渡', realm: '凡界', tier: 3, levelRange: [26, 42], floors: 42, dropPool: ['m_page_old', 'm_ore_cloud'], countsTowardDailyCap: true, offlineSettle: false, idleBlockReason: '摆渡人只渡债不渡活人,往来无常 —— 故不列为挂机地。', ...mapYields(3, 1.4, 0.7), lore: '摆渡人不看脸,只数钱。他说渡的是债,不是人。' },

  // ---- 阶 4 · 元婴 ----
  { id: 'gumo', name: '古魔宫', realm: '凡界', tier: 4, levelRange: [30, 50], floors: 60, expPerBattle: 620, coinPerBattle: 3400, dropPool: ['equipment_green', 'herb_dark_3', 'sect_trigger_gumo'], countsTowardDailyCap: true, offlineSettle: true, lore: '宫门前跪着一排石像,脸全朝里,没人见过正脸。' },
  { id: 'moyuanliexi', name: '魔渊裂隙', realm: '凡界', tier: 4, levelRange: [32, 50], floors: 64, dropPool: ['m_ore_dark'], countsTowardDailyCap: true, offlineSettle: true, ...mapYields(4, 1.2, 0.9), lore: '裂隙里传出过钟声,声源在很深的地方,取不上来。' },
  { id: 'xuemojiantan', name: '血魔祭坛', realm: '凡界', tier: 4, levelRange: [34, 52], floors: 56, dropPool: ['m_herb_blood', 'm_ore_blood'], countsTowardDailyCap: true, offlineSettle: true, ...mapYields(4, 0.9, 1.2), lore: '坛上血槽九道,一道干了,剩下八道还是湿的。' },
  { id: 'wanmoku', name: '万魔窟', realm: '凡界', tier: 4, levelRange: [36, 54], floors: 72, dropPool: ['m_ore_star'], countsTowardDailyCap: true, offlineSettle: true, ...mapYields(4, 1.0, 1.0), lore: '窟口堆着一人高的空药瓶,都是从里面扔出来的。' },

  // ---- 阶 5 · 化神 ----
  { id: 'jiuku', name: '九窟', realm: '凡界', tier: 5, levelRange: [45, 70], floors: 70, expPerBattle: 1100, coinPerBattle: 6000, dropPool: ['equipment_orange', 'herb_stone_4', 'sect_trigger_jiukumen'], countsTowardDailyCap: true, offlineSettle: true, lore: '九窟各有主,第九窟无主。门上贴着前任留的字:进来别应声。' },
  { id: 'yusuidongtian', name: '玉髓洞天', realm: '凡界', tier: 5, levelRange: [48, 68], floors: 66, dropPool: ['m_ore_star'], countsTowardDailyCap: true, offlineSettle: true, ...mapYields(5, 1.3, 0.8), lore: '洞中钟乳被人凿平了一面,凿痕很新。凿的人没回来。' },
  { id: 'qianjishiku', name: '千机石窟', realm: '凡界', tier: 5, levelRange: [52, 72], floors: 78, dropPool: ['m_page_true'], countsTowardDailyCap: true, offlineSettle: true, ...mapYields(5, 1.0, 1.0), lore: '石壁上刻着机关图,最末一幅被人磨去,磨得很仔细。' },
  { id: 'youquandigong', name: '幽泉地宫', realm: '凡界', tier: 5, levelRange: [55, 75], floors: 84, dropPool: ['m_herb_ice', 'm_ore_thunder'], countsTowardDailyCap: true, offlineSettle: true, ...mapYields(5, 0.8, 1.3), lore: '泉水夜里涨、白天落,地上留一圈水痕,像有人来回走。' },

  // ---- 阶 6 · 炼虚 ----
  { id: 'haixin', name: '海心', realm: '凡界', tier: 6, levelRange: [75, 94], floors: 90, expPerBattle: 2600, coinPerBattle: 14000, dropPool: ['equipment_orange', 'herb_water_5', 'sect_trigger_shushan'], countsTowardDailyCap: true, offlineSettle: true, lore: '海中央一块平石,石上有棋局。白子全在,黑子少了七枚。' },
  { id: 'jiaorenleijiao', name: '鲛人泪礁', realm: '凡界', tier: 6, levelRange: [72, 90], floors: 82, dropPool: ['m_moon_dew', 'm_dragon_scale'], countsTowardDailyCap: true, offlineSettle: true, ...mapYields(6, 0.85, 1.25), lore: '礁石上的泪痕不是水,擦不掉。采珠人说那是鲛人哭过的账。' },
  { id: 'guichaohaiyuan', name: '归潮海渊', realm: '凡界', tier: 6, levelRange: [78, 96], floors: 96, dropPool: ['m_ore_void', 'm_ore_cloud'], countsTowardDailyCap: true, offlineSettle: true, ...mapYields(6, 1.25, 0.85), lore: '每月初一潮水倒流。渔民那天不出海,说海底有人在收网。' },
  { id: 'chenchuanmuchang', name: '沉船墓场', realm: '凡界', tier: 6, levelRange: [80, 98], floors: 100, dropPool: ['m_ore_cloud', 'm_star_iron'], countsTowardDailyCap: true, offlineSettle: false, idleBlockReason: '四十艘船头朝一处,潮位说变就变 —— 故不列为挂机地。', ...mapYields(6, 1.0, 1.0), lore: '四十艘船头朝同一处,船名都被人刮了,只剩载重数。' },

  // ---- 阶 7 · 合体 ----
  { id: 'diyu', name: '地狱', realm: '凡界', tier: 7, levelRange: [105, 135], floors: 120, expPerBattle: 6800, coinPerBattle: 36000, dropPool: ['equipment_red', 'herb_fire_6', 'sect_trigger_longgong'], countsTowardDailyCap: true, offlineSettle: true, lore: '入口石碑刻着回头是岸,字被凿掉一半,剩下回头是。' },
  { id: 'daoshanhuohai', name: '刀山火海', realm: '凡界', tier: 7, levelRange: [100, 126], floors: 110, dropPool: ['m_herb_fire'], countsTowardDailyCap: true, offlineSettle: true, ...mapYields(7, 1.15, 0.9), lore: '刀山的刀刃朝下,是给掉下去的人准备的。' },
  { id: 'youguoyu', name: '油锅狱', realm: '凡界', tier: 7, levelRange: [108, 132], floors: 125, dropPool: ['m_ore_blood', 'm_beast_core'], countsTowardDailyCap: true, offlineSettle: true, ...mapYields(7, 0.9, 1.15), lore: '锅底压着一枚铜钱,谁也不敢捞。捞过的人都留在了锅里。' },
  { id: 'wujiandao', name: '无间道', realm: '凡界', tier: 7, levelRange: [112, 138], floors: 140, dropPool: ['m_herb_soul', 'm_ore_dark'], countsTowardDailyCap: true, offlineSettle: true, ...mapYields(7, 1.0, 1.0), lore: '路没有尽头。走过的人都说走了三天,出来只过了一夜。' },

  // ---- 阶 8 · 大乘 / 渡劫 ----
  // 药王谷是大乘段的「药材田」:层浅(30)、收益压低、不参与离线结算 —— 这是有意的取向。
  // 但它的等级区间原先写 [30, 155](早年的遗留值),与本段其余三张的 138~155 脱了档,
  // 卡片上会显示「等级 30~155」,让玩家以为 30 级就能进大乘段的图。已归位到本段起点。
  // 收益同理:原先写死 500/2600(12 图时代的同级遗留值),比前一张无间道(4705/37637)
  // 还低 90%,解到下一阶反而掉一个数量级。现按本阶曲线的「低收益档」派生(0.7 / 0.55),
  // 仍是本阶四张图里最低的一档,但不再断崖。
  { id: 'yaowanggu', name: '药王谷', realm: '凡界', tier: 8, levelRange: [138, 155], floors: 30, ...mapYields(8, 0.7, 0.55), dropPool: ['seed_zhuqueyu', 'herb_wood_3'], countsTowardDailyCap: true, offlineSettle: false, idleBlockReason: '药田无人耕作,霜降日自有主来收 —— 故不列为挂机地。', lore: '谷中药田齐整,无人耕作。每年霜降,田里自己少一味药。' },
  { id: 'wanyaopu', name: '万药圃', realm: '凡界', tier: 8, levelRange: [138, 155], floors: 36, dropPool: ['m_herb_immortal', 'm_herb_chaos', 'seed_zhuqueyu', 'herb_wood_3'], countsTowardDailyCap: true, offlineSettle: true, ...mapYields(8, 0.8, 0.6), lore: '圃中立着三千块木牌,牌上是药名。最后一块写着无名。' },
  { id: 'danxiamijing', name: '丹霞秘境', realm: '凡界', tier: 8, levelRange: [140, 155], floors: 60, dropPool: ['m_herb_dragon', 'm_ore_god'], countsTowardDailyCap: true, offlineSettle: true, ...mapYields(8, 1.2, 1.1), lore: '一炉丹烧了百年没人敢开,炉盖气孔还在冒青烟。' },
  { id: 'dujietai', name: '渡劫台', realm: '凡界', tier: 8, levelRange: [145, 155], floors: 88, dropPool: ['m_ore_god', 'm_page_true'], countsTowardDailyCap: true, offlineSettle: true, ...mapYields(8, 1.6, 0.9), lore: '台上石面被雷劈出九道沟,第十道只有半截。那人在半截处没撑住。' },

  // ============ 仙界 4 阶(渡劫飞升后) ============
  // ---- 阶 9 · 真仙 ----
  { id: 'nantianmen', name: '南天门', realm: '仙界', tier: 9, levelRange: [156, 200], floors: 40, ...celestialYields(9), dropPool: ['m_page_immortal', 'equipment_red'], countsTowardDailyCap: true, offlineSettle: true, lore: '门柱上的漆剥了三层,露出最早那层朱红,红得发暗。' },
  { id: 'baiyujing', name: '白玉京', realm: '仙界', tier: 9, levelRange: [156, 196], floors: 46, dropPool: ['m_ore_god'], countsTowardDailyCap: true, offlineSettle: true, ...celestialYields(9, 1.15, 0.9), lore: '城里没有影子。凡人进去三日,出来时忘了自己姓什么。' },
  { id: 'yaochipan', name: '瑶池畔', realm: '仙界', tier: 9, levelRange: [160, 200], floors: 52, dropPool: ['m_phoenix_feather'], countsTowardDailyCap: true, offlineSettle: true, ...celestialYields(9, 1.0, 1.1), lore: '池边种着桃树,一棵也不结果。树皮上有指甲印,很深。' },
  { id: 'pantookyuan', name: '蟠桃园', realm: '仙界', tier: 9, levelRange: [162, 205], floors: 38, dropPool: ['m_herb_immortal'], countsTowardDailyCap: true, offlineSettle: true, ...celestialYields(9, 0.85, 1.25), lore: '园里桃数固定三千六。少一枚要报,多一枚要杀。' },

  // ---- 阶 10 · 金仙 ----
  { id: 'beitianmen', name: '北天门', realm: '仙界', tier: 10, levelRange: [180, 240], floors: 50, ...celestialYields(10), dropPool: ['m_page_immortal', 'equipment_red'], countsTowardDailyCap: true, offlineSettle: true, lore: '门外风大。门内的雪三百年没化,也没人扫。' },
  { id: 'xuanminghanyuan', name: '玄冥寒渊', realm: '仙界', tier: 10, levelRange: [182, 236], floors: 58, dropPool: ['m_ore_void'], countsTowardDailyCap: true, offlineSettle: true, ...celestialYields(10, 1.25, 0.85), lore: '渊底结着不化的冰,冰里封着一支还在走的队伍。' },
  { id: 'tiangangxingzhen', name: '天罡星阵', realm: '仙界', tier: 10, levelRange: [186, 242], floors: 66, dropPool: ['m_star_iron', 'm_ore_star'], countsTowardDailyCap: true, offlineSettle: true, ...celestialYields(10, 1.0, 1.0), lore: '阵眼空着。谁补上去,谁就再没下来过。' },
  { id: 'beimingxu', name: '北冥墟', realm: '仙界', tier: 10, levelRange: [190, 246], floors: 74, dropPool: ['m_ore_chaos'], countsTowardDailyCap: true, offlineSettle: false, idleBlockReason: '墟中无光无声,数不清时辰 —— 故不列为挂机地。', ...celestialYields(10, 0.85, 1.2), lore: '墟中无光无声。进去的人靠数心跳辨方向。' },

  // ---- 阶 11 · 大罗 ----
  { id: 'lingxiaobaodian', name: '凌霄宝殿', realm: '仙界', tier: 11, levelRange: [220, 300], floors: 60, ...celestialYields(11), dropPool: ['m_dragon_scale', 'equipment_true_red'], countsTowardDailyCap: true, offlineSettle: true, lore: '殿上座位一百零八。坐满的时候只有过一次。' },
  { id: 'ziweigong', name: '紫微宫', realm: '仙界', tier: 11, levelRange: [222, 296], floors: 70, dropPool: ['m_ore_god', 'm_dragon_scale'], countsTowardDailyCap: true, offlineSettle: true, ...celestialYields(11, 1.15, 0.9), lore: '宫墙刻满星图,图上少一颗星。位置在正中央。' },
  { id: 'taiweiyn', name: '太微垣', realm: '仙界', tier: 11, levelRange: [228, 302], floors: 76, dropPool: ['m_page_immortal'], countsTowardDailyCap: true, offlineSettle: true, ...celestialYields(11, 1.0, 1.0), lore: '垣内文书堆到梁上。管文书的仙官早已不在,笔还在动。' },
  { id: 'douniutianque', name: '斗牛天阙', realm: '仙界', tier: 11, levelRange: [232, 308], floors: 84, dropPool: ['m_ore_chaos'], countsTowardDailyCap: true, offlineSettle: true, ...celestialYields(11, 0.9, 1.15), lore: '阙前拴过一头牛。牛没了,铁链还绷着。' },

  // ---- 阶 12 · 仙界绝巅 ----
  { id: 'xuntianjing', name: '巡天境', realm: '仙界', tier: 12, levelRange: [260, 360], floors: 80, ...celestialYields(12), dropPool: ['m_ore_chaos', 'equipment_true_red'], countsTowardDailyCap: true, offlineSettle: true, lore: '境中刻着一圈脚印,绕行一周,起点和终点正好接上。' },
  { id: 'jiemoliexi', name: '界膜裂隙', realm: '仙界', tier: 12, levelRange: [262, 356], floors: 92, dropPool: ['m_ore_chaos', 'm_herb_chaos'], countsTowardDailyCap: true, offlineSettle: true, ...celestialYields(12, 1.2, 0.9), lore: '裂隙外没有天地。有东西贴着膜看,看了很久。' },
  { id: 'hundunzhibin', name: '混沌之滨', realm: '仙界', tier: 12, levelRange: [268, 362], floors: 100, dropPool: ['m_herb_chaos', 'm_page_immortal'], countsTowardDailyCap: true, offlineSettle: true, ...celestialYields(12, 1.0, 1.0), lore: '滨上散着未成形的物事。看一眼,就会忘掉一个词。' },
  { id: 'zhutianzhiyan', name: '诸天之眼', realm: '仙界', tier: 12, levelRange: [276, 368], floors: 120, dropPool: ['m_ore_chaos'], countsTowardDailyCap: true, offlineSettle: false, idleBlockReason: '眼闭着,久留会忘了自己是谁 —— 故不列为挂机地。', ...celestialYields(12, 0.9, 1.25), lore: '眼是闭着的。眼皮上有细密刻痕,像经文,也像账目。' }
]

export function mapById(id: string): MapDef | undefined {
  return MAPS.find((m) => m.id === id)
}

/**
 * 按阶开放:破某阶首领 → 该阶及以下的地图一并开放(世界分片 §10.3 的唯一解锁口径)。
 *
 * 为什么不是「一图一首领」:区域只有 33 个、地图 48 张 —— 逐张解锁最多只开得到第 34 张,
 * 仙界后段 14 张图永久不可达(第四轮为同阶四图做的「取向差异」也就成了死内容)。
 * 按阶开放后主线走完恰好 4×12 = 48 张,且解锁顺序仍与数组的阶升序一致。
 */
export function mapsUpToTier(tier: number): MapDef[] {
  const t = Number.isFinite(tier) ? Math.max(1, Math.floor(tier)) : 1
  return MAPS.filter((m) => m.tier <= t)
}
