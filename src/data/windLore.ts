// 风物志:通关一处地域后,再回头看这片地方留下的「人、物、山、水、俗」。
//
// 与 regionLore 的区别:
//   · regionLore 是**走进地图时撞见的事**,有选项、有得失,一条只讲一瞬;
//   · 风物志是**走完之后记住的东西**,无选项、无奖励,补的是地域的余味。
//
// 这里不新造系统:解锁只认 `adv.cleared`,展示并进人物页的图鉴。
// 每处主线地域两条,一条偏「物」,一条偏「俗/人/山/水」,读完全部需真的走完主线。

import { REGIONS } from './regions'
import type { RegionDef } from '@/types'

export type WindLoreKind = '山' | '水' | '人' | '俗' | '物'

export interface WindLoreDef {
  id: string
  regionId: string
  kind: WindLoreKind
  title: string
  /** 50~70 字,只写物件与动作,不替玩家抒情 */
  text: string
}

export interface WindLoreRow extends WindLoreDef {
  regionName: string
  seen: boolean
}

export const WIND_LORE: WindLoreDef[] = [
  // ── 第一章 ──────────────────────────────────────────────────────
  { id: 'wl_qingyun_1', regionId: 'r_qingyun', kind: '山', title: '雾松',
    text: '林子里有一棵松,树皮像被雾泡过,摸上去是湿的。樵夫说,这树记得每一个进山的人。' },
  { id: 'wl_qingyun_2', regionId: 'r_qingyun', kind: '俗', title: '问路调',
    text: '樵夫唱寻仙调,总少唱最后一句。当地人管那一句叫「问路」,唱全了,雾就会让路。' },

  { id: 'wl_snakemount_1', regionId: 'r_snakemount', kind: '物', title: '听碑的蛇',
    text: '残碑立在断径中央,碑面被蛇身磨得发亮。老人说蛇不是守碑,是在听碑文里没说完的话。' },
  { id: 'wl_snakemount_2', regionId: 'r_snakemount', kind: '山', title: '无字残碑',
    text: '碑上字迹早没了,只剩一道道刻痕。把手放上去,能摸出「回头」两个字的轮廓。' },

  // ── 第二章 ──────────────────────────────────────────────────────
  { id: 'wl_ashfield_1', regionId: 'r_ashfield', kind: '物', title: '半枚军牌',
    text: '焦土里翻出半枚军牌,边缘熔过,名字只剩一个「赵」字。牌背还刻着「活着回去」。' },
  { id: 'wl_ashfield_2', regionId: 'r_ashfield', kind: '俗', title: '不熄的炭',
    text: '古战场上的炭火看着灭了,风一吹又红。当地人从不踩灭,只往上面撒一把土,算送行。' },
  { id: 'wl_moonlake_1', regionId: 'r_moonlake', kind: '人', title: '借脸的狐',
    text: '夜里有人敲门借灯,声音像个姑娘。开门却只见一只白狐,脸上蒙着你的旧帕子。' },
  { id: 'wl_moonlake_2', regionId: 'r_moonlake', kind: '俗', title: '夜渔不点灯',
    text: '寒潭的渔人夜里不点灯,说灯一亮,水底的月亮就会上岸,把照灯的人拖下去。' },
  { id: 'wl_shadowvale_1', regionId: 'r_shadowvale', kind: '物', title: '啃字的魇',
    text: '涧口警示牌上的字被啃去半边,断口是牙印。守涧人说,心魔最爱吃「勿」字。' },
  { id: 'wl_shadowvale_2', regionId: 'r_shadowvale', kind: '山', title: '日光蚀处',
    text: '日头照进涧里,光会一寸寸变薄,像被什么东西喝掉。走到涧底的人,影子总比身体先出来。' },

  // ── 第三章 ──────────────────────────────────────────────────────
  { id: 'wl_bloodcity_1', regionId: 'r_bloodcity', kind: '俗', title: '天亮前的铺子',
    text: '血街的铺子天不亮就开张,卖白日忌讳:棺材钉、断头香、没写名字的纸钱。' },
  { id: 'wl_bloodcity_2', regionId: 'r_bloodcity', kind: '物', title: '白日忌讳',
    text: '街口挂着一本忌讳簿,谁买了什么都要记一笔。簿子最后一行写着:「别回头。」' },
  { id: 'wl_voidrift_1', regionId: 'r_voidrift', kind: '物', title: '补天针',
    text: '裂缝下的村子供着一根铁针,针身缠满红线。老人说,天破了就用它缝,缝一次少一村人。' },
  { id: 'wl_voidrift_2', regionId: 'r_voidrift', kind: '山', title: '星屑井',
    text: '井里落满星屑,舀起来会烫手。井台边摆着许多空碗,像有人排队等过什么。' },
  { id: 'wl_dharma_1', regionId: 'r_dharma', kind: '人', title: '记笔记的听众',
    text: '明王在台上说末日,台下修士埋头记笔记。散场后,笔记上的字会自己少一行。' },
  { id: 'wl_dharma_2', regionId: 'r_dharma', kind: '物', title: '末日经',
    text: '法场石壁上刻着末日经,读完最后一句的人,会听见自己的名字被念一遍。' },
  { id: 'wl_xianmen_1', regionId: 'r_xianmen', kind: '物', title: '留名石',
    text: '关卡前有一块留名石,过关的人要把名字刻上去,再刮掉。石上层层叠叠,全是刮痕。' },
  { id: 'wl_xianmen_2', regionId: 'r_xianmen', kind: '山', title: '雷阶',
    text: '九十九级石阶,每级都焦黑。守阶的雷灵不拦人,只在最后一级问:「你带走了什么?」' },

  // ── 第四章 ──────────────────────────────────────────────────────
  { id: 'wl_galaxy_1', regionId: 'r_galaxy', kind: '水', title: '愿河',
    text: '倒悬的河里漂着人间的愿,有的亮,有的已经泡烂。伸手捞一个,就得替许愿的人做完。' },
  { id: 'wl_galaxy_2', regionId: 'r_galaxy', kind: '人', title: '捞愿人',
    text: '河边有个老婆婆,专捞没人认领的愿。她说:「没人要的,也得有人记得。」' },
  { id: 'wl_daochasm_1', regionId: 'r_daochasm', kind: '山', title: '回声律',
    text: '渊里问一句,回声会答一句,答得比你想的更准。答完三句,就得站一炷香才许走。' },
  { id: 'wl_daochasm_2', regionId: 'r_daochasm', kind: '俗', title: '罚站香',
    text: '当地修士进渊前先点一炷香,香没烧完就出来,算坏了规矩,要替后面的人再点一炷。' },
  { id: 'wl_guixu_1', regionId: 'r_guixu', kind: '水', title: '退岸',
    text: '归墟的浪不动,岸却一直在退。退到后来,连脚印都留在原来的水上,像路还浮着。' },
  { id: 'wl_guixu_2', regionId: 'r_guixu', kind: '山', title: '无名浪',
    text: '眼底有一道浪没有名字,也不肯靠岸。有人说那是诸界沉下去时,最后一声没喊出来的名字。' },

  // ── 第五章 ──────────────────────────────────────────────────────
  { id: 'wl_zhuixu_1', regionId: 'r_zhuixu', kind: '物', title: '倒扣的船',
    text: '古渡的船全倒扣在泥里,船底朝上,像一排坟。船缝里长出细草,草叶朝着河。' },
  { id: 'wl_zhuixu_2', regionId: 'r_zhuixu', kind: '物', title: '等人的桨',
    text: '一支桨插在泥里,桨叶朝上游。船家说,这是给还没回来的人留的,动了就找不着路。' },
  { id: 'wl_chaosheng_1', regionId: 'r_chaosheng', kind: '人', title: '照旧开店的人',
    text: '水退后,故城的人照旧开店扫街。你问他们等谁,他们只说:「等水再涨一次。」' },
  { id: 'wl_chaosheng_2', regionId: 'r_chaosheng', kind: '俗', title: '扫街的潮',
    text: '每天涨潮前,街上会自己扫一遍,水痕退得比人扫得还干净。没人见过扫街的人。' },
  { id: 'wl_weiming_1', regionId: 'r_weiming', kind: '物', title: '叫不出名的石头',
    text: '墟里捡起一块石头,明明认得,却怎么也叫不出名。放回原处,名字才回来一半。' },
  { id: 'wl_weiming_2', regionId: 'r_weiming', kind: '物', title: '无名碑',
    text: '墟中有碑无字,摸上去像摸到一段很长的沉默。守墟人说,名字要等最后一个记得的人走。' },

  // ── 第六章 ──────────────────────────────────────────────────────
  { id: 'wl_tiebei_1', regionId: 'r_tiebei', kind: '物', title: '染黑的脚印',
    text: '滩上的墨只染脚印,不脏鞋。一排黑脚印往东去,走到水边就断了,像人走进了墨里。' },
  { id: 'wl_tiebei_2', regionId: 'r_tiebei', kind: '山', title: '往东的墨线',
    text: '滩上有一条墨线,一直画到东边。潮水冲不掉,雨也洗不淡,像有人提前标好了路。' },
  { id: 'wl_xingpu_1', regionId: 'r_xingpu', kind: '物', title: '翻页的姓谱',
    text: '镇口的姓谱自己翻页,翻到哪一姓,哪一姓就有人家熄灯。按住书页,灯才会重新亮。' },
  { id: 'wl_xingpu_2', regionId: 'r_xingpu', kind: '人', title: '按姓的手',
    text: '姓谱旁有一只手,按着不让风翻。手的主人不在了,手还按着,指甲缝里全是墨。' },
  { id: 'wl_zhaoyin_1', regionId: 'r_zhaoyin', kind: '俗', title: '十步一灯',
    text: '滩上每十步一盏灯,一直亮到水里。灯下摆矮桌空碗,像有人刚离席,碗里还温着。' },
  { id: 'wl_zhaoyin_2', regionId: 'r_zhaoyin', kind: '物', title: '空碗席',
    text: '空碗里盛着半碗清水,水面浮一盏小灯。端起碗,灯就灭;放下,灯又自己亮。' },

  // ── 第七章 ──────────────────────────────────────────────────────
  { id: 'wl_mingjing_1', regionId: 'r_mingjing', kind: '物', title: '井绳',
    text: '名井的井绳垂着,绳头是湿的。没人来打水,绳却每天短一截,像井底有人在收。' },
  { id: 'wl_mingjing_2', regionId: 'r_mingjing', kind: '水', title: '浮字井水',
    text: '井水面上浮着许多单字,捞起来就散。认出一个字,井里就少一个名字。' },
  { id: 'wl_kongbai_1', regionId: 'r_kongbai', kind: '山', title: '无门墙',
    text: '巷子两边没有门,只有墙。墙缝里塞着写名字的纸,风一吹,满巷都在念。' },
  { id: 'wl_kongbai_2', regionId: 'r_kongbai', kind: '物', title: '名字纸',
    text: '墙上的纸写满名字,有的被雨泡烂,有的被人撕去。你撕下一张,纸上只剩自己的名字。' },
  { id: 'wl_dongtou_1', regionId: 'r_dongtou', kind: '物', title: '灭灯',
    text: '路的尽头摆着许多灭灯,灯芯都是新的。只有一盏亮着,灯下坐着提灯的人。' },
  { id: 'wl_dongtou_2', regionId: 'r_dongtou', kind: '人', title: '提灯人',
    text: '提灯人不说话,只把灯往你前头照。你走一步,他退一步;你停下,他也停。' }
]

/** 图鉴行:通关该地域才得见;未通关只给地名,不给条目名 */
export function windLoreRows(cleared: readonly string[]): WindLoreRow[] {
  const seenSet = new Set(cleared)
  const byId = new Map<string, RegionDef>(REGIONS.map((r) => [r.id, r]))
  return WIND_LORE.map((e) => ({
    ...e,
    regionName: byId.get(e.regionId)?.name ?? e.regionId,
    seen: seenSet.has(e.regionId)
  }))
}
