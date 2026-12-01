import { MATERIALS, type MaterialDef } from './materials'
import { REGIONS } from './regions'

// ── 地域土贡 ────────────────────────────────────────────────────
//
// 只做「已有灵材的区域出处」,不新增物品、不改掉落、不进背包结算。
// 21 个主线地域各两味:一味常见、一味稀有,既给图鉴补一层地理,
// 也让玩家在灵材谱之外知道「这东西该去哪找」。
//
// 与 gridLandmarkLore 同一纪律:文案只负责风土,数据只指向既有 MATERIALS.id;
// 任一 id 不在灵材谱里,data 测试直接红灯。

export interface RegionTributeDef {
  /** 既有 MATERIALS.id,不新造物品 */
  materialId: string
  /** 这味土贡为何出自此地 —— 一句风土,不写数值 */
  note: string
}

export interface RegionTributeView extends RegionTributeDef {
  id: string
  name: string
  rank: number
  use: string
}

export const REGION_TRIBUTES: Record<string, readonly RegionTributeDef[]> = {
  r_qingyun: [
    { materialId: 'm_herb_common', note: '晨雾未散时采的寻常灵草，叶背还带着露。' },
    { materialId: 'm_beast_hide', note: '樵夫从狼窝边捡来的妖兽皮，毛仍软着。' }
  ],
  r_snakemount: [
    { materialId: 'm_herb_blood', note: '蛇血浸透的坡上才长，颜色比别处深一分。' },
    { materialId: 'm_beast_bone', note: '蛇蜕旁的白骨，骨腔里偶尔有细响。' }
  ],
  r_ashfield: [
    { materialId: 'm_herb_fire', note: '焦土上唯一还结果的红棘，入口如吞炭。' },
    { materialId: 'm_herb_thunder', note: '大火过后又遭雷劈，木心至今带电。' }
  ],
  r_moonlake: [
    { materialId: 'm_herb_moon', note: '月圆夜才舒展，采下须当即入药。' },
    { materialId: 'm_moon_dew', note: '纸舟船夫拿一根狐狸毛换来的月华露。' }
  ],
  r_shadowvale: [
    { materialId: 'm_herb_soul', note: '乱葬岗边生的安魂草，根上缠着旧发。' },
    { materialId: 'm_page_true', note: '心魔啃剩的真解残章，读时总有人耳语。' }
  ],
  r_bloodcity: [
    { materialId: 'm_ore_blood', note: '血月下锻出的血纹铁，纹路握久了会发烫。' },
    { materialId: 'm_beast_core', note: '街市暗摊收的兽核，火里会炸。' }
  ],
  r_voidrift: [
    { materialId: 'm_ore_star', note: '裂缝漏下的星砂，握久了掌心发烫。' },
    { materialId: 'm_ore_void', note: '从界膜破口刮下的虚空屑，几乎没有重量。' }
  ],
  r_dharma: [
    { materialId: 'm_page_old', note: '讲经堂垫桌脚的残页，字已被虫蛀去大半。' },
    { materialId: 'm_ore_thunder', note: '明王座下的雷纹石，握久了手会发麻。' }
  ],
  r_xianmen: [
    { materialId: 'm_star_iron', note: '过关者留下的星陨铁，断口还带着火痕。' },
    { materialId: 'm_page_immortal', note: '关墙缝里的仙篆残页，识得一半已属不易。' }
  ],
  r_galaxy: [
    { materialId: 'm_dragon_scale', note: '倒悬河里捞起的龙鳞，纹成而鳞活。' },
    { materialId: 'm_phoenix_feather', note: '愿火里不燃尽的凤羽，碰一下便自燃。' }
  ],
  r_daochasm: [
    { materialId: 'm_ore_void', note: '回声口刮出的虚空屑，问它一句才应一声。' },
    { materialId: 'm_ore_chaos', note: '渊底沉着的归墟石，据说是诸界沉没后的残渣。' }
  ],
  r_guixu: [
    { materialId: 'm_ore_chaos', note: '水退后露出的归墟石，盐渍还没干。' },
    { materialId: 'm_herb_dragon', note: '归墟岸边缠树的龙涎藤，藤上浊露可续命。' }
  ],
  r_zhuixu: [
    { materialId: 'm_ore_cloud', note: '倒扣船底压着的云纹钢，断口仍是云纹。' },
    { materialId: 'm_spirit_sand', note: '渡口泥里淘出的灵砂，细得像旧日的灰。' }
  ],
  r_chaosheng: [
    { materialId: 'm_moon_dew', note: '故城井里收的月华露，还按退水前的日子酿。' },
    { materialId: 'm_page_old', note: '空铺柜台上的残页，记着没人来取的账。' }
  ],
  r_weiming: [
    { materialId: 'm_herb_chaos', note: '界膜裂隙边的混沌苔，见过它的人多半没回来。' },
    { materialId: 'm_herb_immortal', note: '没有名字的墟里长出的仙灵草，香气先于名字。' }
  ],
  r_tiebei: [
    { materialId: 'm_page_old', note: '滩上墨线卷来的残页，字迹被薄墨盖住。' },
    { materialId: 'm_page_true', note: '帖背夹层里的真解残章，越擦越清。' }
  ],
  r_xingpu: [
    { materialId: 'm_page_immortal', note: '姓谱撕口处夹的仙篆残页，姓与字一同淡去。' },
    { materialId: 'm_ore_star', note: '镇口风里落下的星砂，沾在姓谱纸上。' }
  ],
  r_zhaoyin: [
    { materialId: 'm_moon_dew', note: '灯下矮桌收的月华露，碗底还有灯花。' },
    { materialId: 'm_beast_core', note: '滩上灯影里拾的兽核，光一照就发热。' }
  ],
  r_mingjing: [
    { materialId: 'm_herb_moon', note: '井边月华草，叶上浮着没拼成句的单字。' },
    { materialId: 'm_herb_soul', note: '井绳尽头缠的安魂草，专安捞名的人。' }
  ],
  r_kongbai: [
    { materialId: 'm_page_immortal', note: '空白巷墙缝里的仙篆残页，字被风吹淡。' },
    { materialId: 'm_page_true', note: '写满名字的纸背糊着的真解残章，读来满巷响。' }
  ],
  r_dongtou: [
    { materialId: 'm_ore_star', note: '灭灯之间落下的星砂，只有亮灯那盏下有。' },
    { materialId: 'm_hunyuan_crystal', note: '提灯人脚边拾的混元天晶，映出一缕道韵。' }
  ]
}

const MATERIAL_BY_ID = new Map(MATERIALS.map((m) => [m.id, m] as const))

/** 能入炉的土贡门类。土贡先按 MATERIALS.use 分门:
 * 炼丹代一株通用灵草,炼器代一枚矿石。
 * 抄经/签名两门的土贡另有原用途,不硬塞进丹炉器炉。
 * 其中抄经门另有「代纸」入口:代一张对应阶的残页;签名门的混元天晶本身就是落签料,
 * 不再叠一层“代朱”假折扣。
 */
export const TRIBUTE_FUEL_USES = ['炼丹', '炼器'] as const
export type TributeFuelUse = (typeof TRIBUTE_FUEL_USES)[number]

/** 抄经代纸:土贡 → 可替代的残页阶(1 残页 / 2 真解残章 / 3 仙篆残页) */
export type TributeScribePageRank = 1 | 2 | 3

export const TRIBUTE_SCRIBE_PAGE_NAMES: Record<TributeScribePageRank, string> = {
  1: '残页',
  2: '真解残章',
  3: '仙篆残页'
}

const SCRIBE_PAGE_RANK: Record<string, TributeScribePageRank> = {
  m_page_old: 1,
  m_page_true: 2,
  m_page_immortal: 3
}

/** 这味土贡能代哪一阶残页;不是抄经门则返回 null */
export function tributeScribePageRank(materialId: string): TributeScribePageRank | null {
  return SCRIBE_PAGE_RANK[materialId] ?? null
}

/** 某味灵材被几处地域列为土贡 = 它最多能入炉几次(同味多产地各给一次资格) */
export function tributeUseLimit(materialId: string): number {
  return Object.values(REGION_TRIBUTES).reduce(
    (n, rows) => n + rows.filter((r) => r.materialId === materialId).length,
    0
  )
}

/** 这味土贡能进哪座炉;不是炼丹/炼器门则返回 null */
export function tributeFurnaceUse(materialId: string): TributeFuelUse | null {
  const def = MATERIAL_BY_ID.get(materialId)
  if (!def) return null
  return (TRIBUTE_FUEL_USES as readonly string[]).includes(def.use)
    ? (def.use as TributeFuelUse)
    : null
}

/** 纯校验:给库存与已用次数,不读 store;炼丹/炼器两条入口共用同一句理由。 */
export function tributeFuelGateWithCounts(
  materialId: string,
  use: TributeFuelUse,
  owned: number,
  used: number
): { ok: boolean; reason: string } {
  const def = MATERIAL_BY_ID.get(materialId)
  if (!def) return { ok: false, reason: '无此土贡' }
  if (tributeFurnaceUse(materialId) !== use) {
    return { ok: false, reason: `「${def.name}」不入${use === '炼丹' ? '丹炉' : '器炉'}` }
  }
  const limit = tributeUseLimit(materialId)
  if (limit <= 0) return { ok: false, reason: `「${def.name}」非土贡` }
  if (owned <= 0) return { ok: false, reason: `「${def.name}」不在囊中` }
  if (used >= limit) return { ok: false, reason: `「${def.name}」已入过炉` }
  return { ok: true, reason: '' }
}

/** 纯校验:抄经代纸。只认抄经门、且土贡阶必须与要抄的残页阶对得上。 */
export function tributeScribeGateWithCounts(
  materialId: string,
  pageRank: TributeScribePageRank,
  owned: number,
  used: number
): { ok: boolean; reason: string } {
  const def = MATERIAL_BY_ID.get(materialId)
  if (!def) return { ok: false, reason: '无此土贡' }
  const ownRank = tributeScribePageRank(materialId)
  if (!ownRank) return { ok: false, reason: `「${def.name}」不入抄经纸` }
  if (ownRank !== pageRank) {
    return { ok: false, reason: `「${def.name}」只代${TRIBUTE_SCRIBE_PAGE_NAMES[ownRank]}，不代${TRIBUTE_SCRIBE_PAGE_NAMES[pageRank]}` }
  }
  const limit = tributeUseLimit(materialId)
  if (limit <= 0) return { ok: false, reason: `「${def.name}」非土贡` }
  if (owned <= 0) return { ok: false, reason: `「${def.name}」不在囊中` }
  if (used >= limit) return { ok: false, reason: `「${def.name}」已抄过纸` }
  return { ok: true, reason: '' }
}

/** 这味土贡是否还有可代料的去处(丹炉、器炉或抄经纸) */
export function tributeHasAnyUse(materialId: string): boolean {
  return !!tributeFurnaceUse(materialId) || !!tributeScribePageRank(materialId)
}

/** 某地域的两味土贡;没有登记或材料 id 失效时返回空表,由 UI 隐去整块。 */
export function regionTributes(regionId: string): RegionTributeView[] {
  const rows = REGION_TRIBUTES[regionId] ?? []
  const out: RegionTributeView[] = []
  for (const row of rows) {
    const def: MaterialDef | undefined = MATERIAL_BY_ID.get(row.materialId)
    if (!def) continue
    out.push({ ...row, id: def.id, name: def.name, rank: def.rank, use: def.use })
  }
  return out
}

/** 地脉册「土贡」总数:只数能在灵材谱里对上的条目 */
export function regionTributeTotal(): number {
  return Object.keys(REGION_TRIBUTES).reduce((n, id) => n + regionTributes(id).length, 0)
}

const REGION_NAME = new Map(REGIONS.map((r) => [r.id, r.name] as const))

/** 反向索引:某味灵材在哪几处地域被列为土贡;没有登记返回空表 */
export function materialRegionSources(materialId: string): string[] {
  return Object.entries(REGION_TRIBUTES)
    .filter(([, rows]) => rows.some((r) => r.materialId === materialId))
    .map(([regionId]) => REGION_NAME.get(regionId))
    .filter((name): name is string => Boolean(name))
}
