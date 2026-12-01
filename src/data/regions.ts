import type { RegionDef } from '@/types'
import { namedExploreRegionDef } from './namedMaps'

// 区域链:九区在人间界(一一对应九大境),三区在仙界,另有归墟水退后露出的三区余域。
// requireCleared 串行解锁 = 首领关是唯一的门票,原作「通关解锁下一区」的纪律保留。
//
// 2026-10 起这批区域同时是**主线章节关卡**:chapter/index 给出编号(如 1-1),
// 章节名与剧情见 data/chapters、data/story。本节只登记归属,不改任何数值。
// 关数不等长(2/3/4/3/3)——日后加章往后排,加关在本章内补 index 即可。

export const REGIONS: RegionDef[] = [
  // ── 第一章 · 出山(2 关) ──
  { id: 'r_qingyun', chapter: 1, index: 1, name: '苍梧林海', desc: '仙途的第一步,野狼与散修出没。晨雾里有樵夫唱歌,唱的却是寻仙的调子。', tier: 1, minMajor: 0, danger: 1, enemies: ['e_wildwolf', 'e_bandit'], boss: 'e_wolfking', eventTags: ['mountain'] },
  { id: 'r_snakemount', chapter: 1, index: 2, name: '盘蛇古径', desc: '雾锁残碑,青鳞在断径间游走。碑下老乞丐说,蛇是听碑文听成精的。', tier: 2, minMajor: 1, danger: 1, enemies: ['e_snake', 'e_boulder'], boss: 'e_snakelord', eventTags: ['mountain'], requireCleared: 'r_qingyun' },
  // ── 第二章 · 入世(3 关) ──
  { id: 'r_ashfield', chapter: 2, index: 1, name: '焚天焦土', desc: '古战场的火从未真正熄灭。灰烬里偶尔翻出半枚军牌,还带着体温。', tier: 3, minMajor: 2, danger: 2, enemies: ['e_ashogre', 'e_thundersparrow'], boss: 'e_ghoulking', eventTags: ['wild'], requireCleared: 'r_snakemount' },
  { id: 'r_moonlake', chapter: 2, index: 2, name: '沉璧寒潭', desc: '狐影在沉璧般的水月间来回。渔人夜里不点灯,说灯一亮,狐狸就来借脸。', tier: 4, minMajor: 3, danger: 2, enemies: ['e_fox', 'e_stonetroll'], boss: 'e_foxmother', eventTags: ['water', 'fortune'], requireCleared: 'r_ashfield' },
  { id: 'r_shadowvale', chapter: 2, index: 3, name: '蚀魂幽涧', desc: '此处日光入涧即蚀,心魔丛生。涧口的警示牌还在,字被心魔啃去了半边。', tier: 5, minMajor: 4, danger: 3, enemies: ['e_shadow', 'e_wraith'], boss: 'e_wraithlord', eventTags: ['ghost'], requireCleared: 'r_moonlake' },
  // ── 第三章 · 问道(4 关) ──
  { id: 'r_bloodcity', chapter: 3, index: 1, name: '浮屠血街', desc: '血月悬城,修罗为奴。街市的铺子天不亮就开张,卖的都是白日的忌讳。', tier: 6, minMajor: 5, danger: 3, enemies: ['e_rakshasa', 'e_asura'], boss: 'e_rakshak', eventTags: ['ghost', 'battle'], requireCleared: 'r_shadowvale' },
  { id: 'r_voidrift', chapter: 3, index: 2, name: '裂天之痕', desc: '天幕破了,星屑与巨口一同漏进来。裂缝下的村落供着补天的针,香火很旺。', tier: 7, minMajor: 6, danger: 4, enemies: ['e_star', 'e_void'], boss: 'e_voiddevour', eventTags: ['void'], requireCleared: 'r_bloodcity' },
  { id: 'r_dharma', chapter: 3, index: 3, name: '无量法场', desc: '明王登座,说的都是末日。台下听讲的修士个个记笔记,没有一个走。', tier: 8, minMajor: 7, danger: 4, enemies: ['e_law', 'e_dharma'], boss: 'e_dharmaK', eventTags: ['battle', 'karma'], requireCleared: 'r_voidrift' },
  { id: 'r_xianmen', chapter: 3, index: 4, name: '问道雄关', desc: '人间最后一道关:雷灵守阶。过关的人要留下一样东西,有人留剑,有人留名字。', tier: 9, minMajor: 8, danger: 5, enemies: ['e_tribthunder', 'e_tribguard'], boss: 'e_gatekeeper', eventTags: ['karma', 'fortune'], requireCleared: 'r_dharma' },
  // ── 第四章 · 登仙(3 关) ──
  { id: 'r_galaxy', chapter: 4, index: 1, name: '倒悬天河', desc: '仙凡之隔,不过一条倒悬的河。河里漂着人间许过的愿,捞上来就得兑现。', tier: 10, minMajor: 9, danger: 4, enemies: ['e_immortalservant', 'e_riverguard'], boss: 'e_riverlord', eventTags: ['water', 'void'], requireCleared: 'r_xianmen' },
  { id: 'r_daochasm', chapter: 4, index: 2, name: '衔烛之渊', desc: '渊中有回声:你问律,律答你。答得太准的,要罚站一炷香才许走。', tier: 11, minMajor: 10, danger: 4, enemies: ['e_daoecho', 'e_heaven'], boss: 'e_echo', eventTags: ['void', 'karma'], requireCleared: 'r_galaxy' },
  { id: 'r_guixu', chapter: 4, index: 3, name: '归墟之眼', desc: '诸界之水皆归之,诸道之名亦归之。眼底的浪不动,可岸一直在退。', tier: 12, minMajor: 11, danger: 4, enemies: ['e_daoecho', 'e_heaven'], boss: 'e_luolord', eventTags: ['void', 'karma', 'fortune'], requireCleared: 'r_daochasm' },
  // ── 第五章 · 余响(3 关) —— 归墟余域(2026-10 扩充):水退之后露出来的地方。
  // tier12/minMajor11/danger4,敌人沿用 tier11 档(与归墟之眼同一配方:区阶 12 管掉落与事件池,
  // 敌人强度不超 powerScale 上限)。 ──
  { id: 'r_zhuixu', chapter: 5, index: 1, name: '坠虚古渡', desc: '归墟水退,露出一条旧渡口。船都倒扣在泥里,桨还朝着等人的方向。', tier: 12, minMajor: 11, danger: 4, enemies: ['e_lanternferry', 'e_wreckguard'], boss: 'e_jieboduzhu', eventTags: ['void', 'water'], requireCleared: 'r_guixu' },
  { id: 'r_chaosheng', chapter: 5, index: 2, name: '潮生故城', desc: '水退城出。城里的人还按退水前的日子过:开店、扫街、等一个不会回的人。', tier: 12, minMajor: 11, danger: 4, enemies: ['e_townsfolk', 'e_candlewatch', 'e_stillwater'], boss: 'e_chaoshenghou', eventTags: ['ghost', 'karma'], requireCleared: 'r_zhuixu' },
  { id: 'r_weiming', chapter: 5, index: 3, name: '未名之墟', desc: '再往外,连名字都漂不动了。墟中拾到的每样东西,都想不起该怎么称呼。', tier: 12, minMajor: 11, danger: 4, enemies: ['e_namelessshade', 'e_stillwater', 'e_lawless'], boss: 'e_weimingzhe', eventTags: ['void', 'fortune'], requireCleared: 'r_chaosheng' },
  // ── 第六章 · 余波(3 关) —— 终章既平之后才开:帖背的字往外走,路也跟着走。
  // 仍是 tier12 区 / tier11 敌,与归墟余域同一配方;章内 danger 4/4/5,
  // 末关「招引滩」抬一档,让引潮人这一战站得比前两关更硬。
  // 2026-11:本章小怪点名叫上「墨痕 / 抄谱吏 / 扑灯蛾」——此前三关与归墟余域同一套杂兵
  // (残灯渡客在这 9 张区里出场 4 次),换区不换人;现在每关各有章内母题,池子仍由
  // encounterPoolFor 追加同阶野怪,不会因此变窄。 ──
  { id: 'r_tiebei', chapter: 6, index: 1, name: '帖背滩', desc: '滩上铺着一层薄墨,踩上去不脏鞋,只把脚印染黑。墨线一直往东,像有人先走过一遍。', tier: 12, minMajor: 11, danger: 4, enemies: ['e_inktrace', 'e_wreckguard'], boss: 'e_boatkeeper', eventTags: ['void', 'water'], requireCleared: 'r_weiming' },
  { id: 'r_xingpu', chapter: 6, index: 2, name: '姓谱镇', desc: '镇口挂着一本翻开的姓谱。风翻一页,就有一个姓淡下去;有人按住,它才浮回来。', tier: 12, minMajor: 11, danger: 4, enemies: ['e_scribecopy', 'e_townsfolk'], boss: 'e_shouxinzhe', eventTags: ['ghost', 'karma'], requireCleared: 'r_tiebei' },
  { id: 'r_zhaoyin', chapter: 6, index: 3, name: '招引滩', desc: '滩上每隔十步立一盏灯,一直亮到水里。灯下摆着矮桌与空碗,像有人刚离席。', tier: 12, minMajor: 11, danger: 5, enemies: ['e_lampmoth', 'e_lanternferry'], boss: 'e_tidelord', eventTags: ['water', 'ghost'], requireCleared: 'r_xingpu' },
  // ── 第七章 · 未名(3 关) —— 名字还回来之后:认不认得,是另一回事。 ──
  // 与第六章同一条纪律:谱归谱、空归空、灯归灯,三关不再共用一张杂兵表。 ──
  { id: 'r_mingjing', chapter: 7, index: 1, name: '名井', desc: '一口青石井,井绳垂着,绳头是湿的。井水面上浮着许多单字,捞起来就散。', tier: 12, minMajor: 11, danger: 5, enemies: ['e_scribecopy', 'e_namelessshade'], boss: 'e_nameborrower', eventTags: ['void', 'karma'], requireCleared: 'r_zhaoyin' },
  { id: 'r_kongbai', chapter: 7, index: 2, name: '空白巷', desc: '巷子两边没有门,只有墙。墙上贴满写着名字的纸,风一吹,满巷都在响。', tier: 12, minMajor: 11, danger: 5, enemies: ['e_blankface', 'e_namelessshade'], boss: 'e_blankwall', eventTags: ['void', 'ghost'], requireCleared: 'r_mingjing' },
  { id: 'r_dongtou', chapter: 7, index: 3, name: '东头', desc: '路的尽头是一片平地,摆着许多盏灭灯。只有一盏亮着,灯下坐着提灯的人。', tier: 12, minMajor: 11, danger: 5, enemies: ['e_lampmoth', 'e_candlewatch'], boss: 'e_lampbearer', eventTags: ['void', 'fortune'], requireCleared: 'r_kongbai' },

  // ── 支线关(P1-5):每阶一张,chapter/index 恒为 0 —— 不进主线链、不计章末收束。
  // 门票用 requireCleared 指向同阶主线关:走到哪儿,支线就开到哪儿。
  // 敌人沿用同阶主线小怪,首领是专属的(e_side_*),数值取同阶主线的 0.95 倍。
  { id: 'r_side_frost', chapter: 0, index: 0, side: true, name: '霜背荒坡', desc: '坡上的草全白了,踩上去咯吱响。霜不是从天上落下来的,是从一具野彘的背上爬开的。', tier: 1, minMajor: 0, danger: 2, enemies: ['e_wildwolf', 'e_bandit'], boss: 'e_side_frostboar', eventTags: ['wild'], requireCleared: 'r_qingyun' },
  { id: 'r_side_bell', chapter: 0, index: 0, side: true, name: '悬铃废村', desc: '村里每户门口都挂着一口铃,风一过全响。村里没人,铃却是新的。', tier: 2, minMajor: 1, danger: 2, enemies: ['e_snake', 'e_boulder'], boss: 'e_side_bellwidow', eventTags: ['ghost'], requireCleared: 'r_snakemount' },
  { id: 'r_side_moth', chapter: 0, index: 0, side: true, name: '焚灰丘', desc: '火烧过的地方长不出草,只长蛾。蛾翅上的灰蹭到手上,洗三天也洗不掉。', tier: 3, minMajor: 2, danger: 2, enemies: ['e_ashogre', 'e_thundersparrow'], boss: 'e_side_ashmoth', eventTags: ['wild'], requireCleared: 'r_ashfield' },
  { id: 'r_side_mirror', chapter: 0, index: 0, side: true, name: '镜潭', desc: '潭水清得能照见头发丝。有人在这儿照了很久,后来不肯走了,说水里那个比他活得明白。', tier: 4, minMajor: 3, danger: 3, enemies: ['e_fox', 'e_stonetroll'], boss: 'e_side_lakemirror', eventTags: ['water'], requireCleared: 'r_moonlake' },
  { id: 'r_side_monk', chapter: 0, index: 0, side: true, name: '哑口石窟', desc: '窟里的石像都张着嘴,却没有一个出得了声。据说在这里说出口的话,会先被山听见。', tier: 5, minMajor: 4, danger: 3, enemies: ['e_shadow', 'e_wraith'], boss: 'e_side_hollowmonk', eventTags: ['karma'], requireCleared: 'r_shadowvale' },
  { id: 'r_side_ledger', chapter: 0, index: 0, side: true, name: '血账巷', desc: '巷口的账房还开着,柜台后没有人,只有一支笔自己在账本上记。记的是这条巷子里死过多少人。', tier: 6, minMajor: 5, danger: 3, enemies: ['e_rakshasa', 'e_asura'], boss: 'e_side_bloodledger', eventTags: ['ghost', 'battle'], requireCleared: 'r_bloodcity' },
  { id: 'r_side_star', chapter: 0, index: 0, side: true, name: '星隙', desc: '天上一道细缝,漏下来的不是光,是冷的。缝底下站久了,会忘了自己本来要去哪。', tier: 7, minMajor: 6, danger: 4, enemies: ['e_star', 'e_void'], boss: 'e_side_starbeast', eventTags: ['void'], requireCleared: 'r_voidrift' },
  { id: 'r_side_belltemple', chapter: 0, index: 0, side: true, name: '撞钟台', desc: '台上那口钟没人敲,自己会响。响到第一百零八下时,台下的骸骨会站起来数数。', tier: 8, minMajor: 7, danger: 4, enemies: ['e_law', 'e_dharma'], boss: 'e_side_dharmabell', eventTags: ['battle', 'karma'], requireCleared: 'r_dharma' },
  { id: 'r_side_gate', chapter: 0, index: 0, side: true, name: '关前旧垒', desc: '一道早该拆掉的旧营垒,还在按旧例点卯。名册上最后一个名字被划了很多道。', tier: 9, minMajor: 8, danger: 4, enemies: ['e_tribguard', 'e_tribthunder'], boss: 'e_side_gateghost', eventTags: ['karma'], requireCleared: 'r_xianmen' },
  { id: 'r_side_river', chapter: 0, index: 0, side: true, name: '河骨滩', desc: '水退之后滩上露出一片白,分不清是石头还是别的。当地人不捡,说捡了夜里会有船来接。', tier: 10, minMajor: 9, danger: 4, enemies: ['e_immortalservant', 'e_riverguard'], boss: 'e_side_riverbone', eventTags: ['water', 'ghost'], requireCleared: 'r_galaxy' },
  { id: 'r_side_echo', chapter: 0, index: 0, side: true, name: '答声廊', desc: '一条回廊,你走一步它答一声。答得越来越准,最后开始替你说下一句。', tier: 11, minMajor: 10, danger: 5, enemies: ['e_daoecho', 'e_heaven'], boss: 'e_side_echotwin', eventTags: ['void', 'karma'], requireCleared: 'r_daochasm' },
  { id: 'r_side_nameless', chapter: 0, index: 0, side: true, name: '无名冢', desc: '一排排的低冢,碑上都空着。守冢的说,名字要等埋的人自己回来刻。', tier: 12, minMajor: 11, danger: 5, enemies: ['e_blankface', 'e_lawless'], boss: 'e_side_namelessking', eventTags: ['void'], requireCleared: 'r_guixu' }
]

export function regionDef(id: string): RegionDef | undefined {
  // 名场可探索小图以 `nm:<mapId>` 的伪区域接入同一套格子引擎:
  // 不进 REGIONS(不改解锁链、不进章节收束),仅按需合成一张 RegionDef。
  return REGIONS.find((r) => r.id === id) ?? namedExploreRegionDef(id)
}

export const START_REGION = 'r_qingyun'

/** 地脉册只收主线地域:支线与名场不记。称号「地脉全录」共用这一口径。 */
export const MAINLINE_REGIONS = REGIONS.filter((r) => !r.side && r.chapter > 0)
