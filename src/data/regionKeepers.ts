// 地脉人物:每个主线地域一位「守人」,纯人物小传,不建 NPC、不发奖励、不参与战斗。
// 作用是给 126 条地标题记一个「在场的人」,让地域不是布景板;解锁口径仍只认 adv.cleared。

export interface RegionKeeperDef {
  regionId: string
  name: string
  role: string
  line: string
}

export const REGION_KEEPERS: readonly RegionKeeperDef[] = [
  {
    regionId: 'r_qingyun',
    name: '陆青梧',
    role: '守雾人',
    line: '他说碑上的字会跟着雾走，所以每天把碑擦一遍，好让字认得回家的路。'
  },
  {
    regionId: 'r_snakemount',
    name: '阿青',
    role: '蛇医',
    line: '她诊伤从不问姓名，只看伤口里有没有蛇鳞；有鳞的，她多送一味药。'
  },
  {
    regionId: 'r_ashfield',
    name: '老炭',
    role: '拾骸人',
    line: '他背一只破筐拾军牌，拾满一筐就埋在坡顶，说人总得有个能认的地方。'
  },
  {
    regionId: 'r_moonlake',
    name: '白姑',
    role: '借脸婆',
    line: '她替狐狸画脸，也替人还脸，收费只要一句真话。'
  },
  {
    regionId: 'r_shadowvale',
    name: '无相',
    role: '点灯僧',
    line: '他在涧口点一盏背对路的灯，说不是照人进来，是照自己别忘了出去。'
  },
  {
    regionId: 'r_bloodcity',
    name: '红笔',
    role: '街账房',
    line: '他替整条街记账，从不催债，只在账本边角写一句：还不起就下辈子还。'
  },
  {
    regionId: 'r_voidrift',
    name: '石娘',
    role: '补针匠',
    line: '她把补天针别在发间，谁家屋顶漏星屑，她就去补一针，从不问天什么时候塌。'
  },
  {
    regionId: 'r_dharma',
    name: '闻戒',
    role: '末座僧',
    line: '他每场讲经都坐最后一排，笔记只记一句：今天有没有人走。'
  },
  {
    regionId: 'r_xianmen',
    name: '关九',
    role: '留物吏',
    line: '他替过关人保管留下的东西，剑、名字、旧情，分三层柜子放，从不问何时来取。'
  },
  {
    regionId: 'r_galaxy',
    name: '阿渡',
    role: '捞愿人',
    line: '他撑一只不漏的船捞愿，捞上来先问一句：这愿还作数吗。'
  },
  {
    regionId: 'r_daochasm',
    name: '答三',
    role: '回声吏',
    line: '他替深渊答话，只答三声；第四声留给你自己，免得你把回声当成答案。'
  },
  {
    regionId: 'r_guixu',
    name: '沈岸',
    role: '守岸人',
    line: '他每天往后退一尺，在退出来的岸上插一根木桩，说总得知道海昨天到过哪。'
  },
  {
    regionId: 'r_zhuixu',
    name: '老桨',
    role: '翻船匠',
    line: '他把倒扣的船一只只翻回来，翻不动就坐在船底等水再涨一次。'
  },
  {
    regionId: 'r_chaosheng',
    name: '潮生嫂',
    role: '扫街婆',
    line: '她每天扫退水后的街，扫到城门就停，说再扫出去，等的人回来会认不得路。'
  },
  {
    regionId: 'r_weiming',
    name: '小满',
    role: '拾名童',
    line: '他捡别人掉的名字，用炭写在袖口，谁来找就还谁；没人来，他就一直穿着。'
  },
  {
    regionId: 'r_tiebei',
    name: '墨七',
    role: '拓墨人',
    line: '他拓碑从不拓全，总留一个角，说字也得有地方喘气。'
  },
  {
    regionId: 'r_xingpu',
    name: '姓婆',
    role: '护谱人',
    line: '她按住被风吹动的姓谱，按到手指发白，说风可以翻页，不能把姓翻没。'
  },
  {
    regionId: 'r_zhaoyin',
    name: '十步',
    role: '守灯人',
    line: '他每十步点一盏灯，点到水边就停，说再点下去，回来的人会以为这里还是从前。'
  },
  {
    regionId: 'r_mingjing',
    name: '井生',
    role: '捞字人',
    line: '他捞井里的单字，捞上来就念一遍，念完放回去，说字离了井就不认人。'
  },
  {
    regionId: 'r_kongbai',
    name: '纸娘',
    role: '贴名人',
    line: '她把名字写在纸上贴满巷墙，风刮掉一张，她补一张，从不问纸上的名字还在不在。'
  },
  {
    regionId: 'r_dongtou',
    name: '阿东',
    role: '提灯人',
    line: '他坐在最后一盏亮灯下，谁来问路都指东，说东头没有路了，但人总得有个方向。'
  }
]

/** 取某地域的守人;支线关与名场没有,返回 undefined。 */
export function regionKeeper(regionId: string): RegionKeeperDef | undefined {
  return REGION_KEEPERS.find((k) => k.regionId === regionId)
}

export function regionKeeperTotal(): number {
  return REGION_KEEPERS.length
}
