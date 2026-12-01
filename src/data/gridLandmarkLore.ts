import type { GridLandmarkType, RegionDef } from '@/types'
import { REGIONS } from './regions'
import { GRID_LANDMARKS } from './gridLandmarks'
import { regionTributes, type RegionTributeView } from './regionTributes'
import { regionKeeper, type RegionKeeperDef } from './regionKeepers'

// 六类走格地标的「风土题记」:同一座庙、同一处驿,落在不同地域该有不同的说法。
// 只覆盖 21 个主线地域;支线关与名场小图不硬编,回退到 data/gridLandmarks 的通用面语。
// 本节是纯文案表,不参与价格/选项/结算,避免把叙事和机制绑死。

export const GRID_LANDMARK_LORE: Record<string, Partial<Record<GridLandmarkType, string>>> = {
  r_qingyun: {
    stele: '晨雾里半截旧碑，樵夫说碑上的字会跟着雾走。',
    clinic: '药庐灶上温着治跌打的汤，主人进山采药未归。',
    tear: '林间裂开一线焦黑，野狼绕道，不敢把鼻子探进去。',
    ferry: '溪上泊着一只无人渡船，缆绳系在会动的老树上。',
    shrine: '山神像披着青苔，供碗里是今年的新米，不知谁放的。',
    post: '驿站在林道尽头，马槽铺着干草，梁上挂一盏冷灯。'
  },
  r_snakemount: {
    stele: '蛇鳞蹭亮的残碑，碑文被磨得只剩半句「莫回头」。',
    clinic: '药庐门前晒着蛇蜕，坐堂人留话：伤口要先放血。',
    tear: '古径石缝冒青烟，蛇群把这里当作出壳的暖窝。',
    ferry: '渡口不渡人，只渡蛇；船底压着一层细白的鳞。',
    shrine: '山神庙供着一条石蛇，香灰里埋着换下来的旧皮。',
    post: '荒驿的马早已走失，缰绳却还系在桩上，打了个死结。'
  },
  r_ashfield: {
    stele: '碑面被火烧成琉璃色，拓字时能闻到铁锈味。',
    clinic: '药庐的炉子还在烧，药汤熬成了黑灰，没人敢喝。',
    tear: '焦土下裂口喷着热风，缝里还能看见未熄的火星。',
    ferry: '一条烧焦的渡船搁在干河床，桨叶一碰就碎。',
    shrine: '山神像的脸被熏黑了，供台上摆着半枚军牌。',
    post: '驿站烧得只剩门框，马桩上拴着一副空鞍。'
  },
  r_moonlake: {
    stele: '沉在水下的古碑，月圆时字会浮到水面。',
    clinic: '药庐专治借脸的后遗症，药方是一碗不照影子的水。',
    tear: '潭底裂开一道口，水不往里流，反倒往外吐月光。',
    ferry: '渡口泊着一叶纸舟，船夫只收一根狐狸毛。',
    shrine: '山神庙供着无面神像，香客都低着头，不敢看它的脸。',
    post: '荒驿的马槽盛着雨水，水里映出一张不属于你的脸。'
  },
  r_shadowvale: {
    stele: '碑上的字被心魔啃过，读一行，忘一行。',
    clinic: '药庐治心疾，药引是病人自己说出口的那句实话。',
    tear: '涧底裂口没有底，看久了会看见另一个自己在笑。',
    ferry: '渡口的船不靠岸，只在雾里来回，像在等不存在的客。',
    shrine: '山神庙的香是倒着插的，神像背对着门。',
    post: '荒驿的灯永远点不亮，马却会自己走回来。'
  },
  r_bloodcity: {
    stele: '碑立在街心，碑文是赊账的名单，名字还在增加。',
    clinic: '药庐卖续命，价钱按你剩下多少年算。',
    tear: '街角裂开一道血口，夜里能听见下面在数钱。',
    ferry: '渡口只渡死人，船钱由岸上活人先付。',
    shrine: '山神庙供着血泥塑像，香火越旺，街市越安静。',
    post: '荒驿的马都蒙着眼，说是怕它们认出来客。'
  },
  r_voidrift: {
    stele: '碑从天上掉下来，断口还闪着星屑。',
    clinic: '药庐治漏进来的东西，药渣里能挑出细小星砂。',
    tear: '天幕的裂口就在头顶，风往上吹，衣角却朝下坠。',
    ferry: '渡口没有水，船浮在虚空里，桨一划星子就散。',
    shrine: '山神庙供着补天的针，香客把断线也供上去。',
    post: '荒驿建在裂缝边，驿马不肯进屋，只朝外刨蹄。'
  },
  r_dharma: {
    stele: '碑上刻着戒律，最后一条被人用小刀刮掉了。',
    clinic: '药庐的方子只有一味药：听完整场讲经。',
    tear: '法场地下裂开，漏出的不是劫气，是压低的诵经声。',
    ferry: '渡口不渡活人，渡的是讲经堂里没听完的半句。',
    shrine: '山神像被换成了明王像，供桌下还藏着旧香炉。',
    post: '荒驿的马拴在钟架上，钟一响，马就掉头。'
  },
  r_xianmen: {
    stele: '碑上刻着历届过关者留下的东西，最后一个名字被雷劈黑了。',
    clinic: '药庐只治雷伤，药引是过关时留下的那件旧物。',
    tear: '关墙裂开一道雷纹，靠近的人头发会竖起来。',
    ferry: '渡口在关后，船夫问你留下什么，再决定渡不渡。',
    shrine: '山神庙的香炉里埋着断剑与旧名，香灰厚得能埋手。',
    post: '荒驿的马是雷灵所化，骑上去会听见自己在过关。'
  },
  r_galaxy: {
    stele: '碑浮在倒悬的河里，字被水冲得只剩愿与还。',
    clinic: '药庐开的方子是还愿，药汤里飘着人间的灯火。',
    tear: '河底裂口把星子吸下去，又从另一头吐出来。',
    ferry: '渡口在河湾，船夫只渡手里有愿的人。',
    shrine: '山神庙供着未兑现的愿，香火是人间寄上来的。',
    post: '荒驿的马蹄不沾水，驿道一直通到云里。'
  },
  r_daochasm: {
    stele: '碑上刻着问题，答案在背面，翻过来还是同一个问题。',
    clinic: '药庐治答得太准，药方是闭嘴一炷香。',
    tear: '渊底裂开一道回声口，你喊一声，它替你答三声。',
    ferry: '渡口不摆船，摆的是一句问话，答对了才靠岸。',
    shrine: '山神庙的神像没有嘴，香客却都在小声回答。',
    post: '荒驿的马会重复你的话，连你不想说的也重复。'
  },
  r_guixu: {
    stele: '碑立在水退后的岸上，字被盐渍得模糊，像哭过。',
    clinic: '药庐治名字被水泡烂的人，药是重新写一遍自己。',
    tear: '眼底裂口不深，却能看见所有沉下去的东西往上浮。',
    ferry: '渡口没有岸，船一直停在原处，等人把名字交出来。',
    shrine: '山神庙供着归墟的旧名，香灰是干的，像多年没人来。',
    post: '荒驿的马瘦得只剩骨架，缰绳却系得比命还紧。'
  },
  r_zhuixu: {
    stele: '碑半陷在泥里，碑文只剩渡字，桨痕从字上压过。',
    clinic: '药庐晾着湿透的药草，坐堂人说水退之后病都带盐。',
    tear: '泥下裂口冒气泡，像水底还有人在呼吸。',
    ferry: '渡口的船全倒扣着，只有一只正过来，桨朝着你。',
    shrine: '山神庙的香炉里积着河泥，神像下半身还泡在水里。',
    post: '荒驿的马桩埋在泥中，缰绳另一头拖进水里。'
  },
  r_chaosheng: {
    stele: '碑上记着退水那日，最后一个名字被水泡得看不清。',
    clinic: '药庐照旧开门，药方还是退水前那张，没人改。',
    tear: '街心裂开一道水口，退下去的水正从里面往回涨。',
    ferry: '渡口在城门口，船夫还在收退水前的旧船钱。',
    shrine: '山神庙的香火没断，供的都是等一个人回来。',
    post: '荒驿的马槽里养着鱼，驿卒说马会回来的。'
  },
  r_weiming: {
    stele: '碑上没有一个字，摸上去却像刻满了名字。',
    clinic: '药庐的招牌没有字，病人进去后也忘了来治什么。',
    tear: '墟里裂口吞名字，靠近的人会突然想不起自己姓什么。',
    ferry: '渡口不报地名，船夫只问你还记得要去哪吗。',
    shrine: '山神庙的神像没有脸，供牌上也没有名。',
    post: '荒驿的驿牌空着，马却认得路，只是不肯走。'
  },
  r_tiebei: {
    stele: '碑面覆着一层薄墨，拓下来是一张没有字的帖。',
    clinic: '药庐的药材都染了墨，煎出来的汤是黑的。',
    tear: '滩上裂口渗出墨线，一直往东，像有人先走了一遍。',
    ferry: '渡口的船底沾满墨，船夫说对岸还没有名字。',
    shrine: '山神庙的香灰是黑的，神像的嘴角也沾着墨。',
    post: '荒驿的驿马蹄印全是墨点，一路印到滩外。'
  },
  r_xingpu: {
    stele: '碑上刻着姓谱的起头，后面的姓被人一页页撕走了。',
    clinic: '药庐治姓淡了的人，药方是把姓重新念三遍。',
    tear: '镇口裂开一道缝，风从里面翻出一页页旧姓。',
    ferry: '渡口按姓放船，没有姓的人只能等下一班。',
    shrine: '山神庙供着无姓的牌位，香灰里埋着撕下来的纸角。',
    post: '荒驿的马认得每个姓，却不肯驮没有姓的人。'
  },
  r_zhaoyin: {
    stele: '碑立在灯与灯之间，碑文是招引的规矩，末条被灯油盖住。',
    clinic: '药庐的灯整夜不灭，药汤里飘着灯花的味道。',
    tear: '滩下裂口透出灯光，像水底还有一桌未散的席。',
    ferry: '渡口的船头挂着灯，船夫只渡肯吹灯的人。',
    shrine: '山神庙的供桌摆着空碗，香火却一直没断。',
    post: '荒驿的驿马被灯影牵着走，蹄下没有声音。'
  },
  r_mingjing: {
    stele: '碑立在井边，碑文是捞上来的单字，拼不成一句。',
    clinic: '药庐的井水能照见旧名，喝下去却会忘掉一个。',
    tear: '井底裂开一道口，水面浮着许多单字，一碰就散。',
    ferry: '渡口用井绳摆渡，船是一枚旧木牌。',
    shrine: '山神庙的神像低着头，像在井里找自己的名字。',
    post: '荒驿的驿马在井边饮水，喝下去的水又从眼里流出来。'
  },
  r_kongbai: {
    stele: '碑上没有字，贴满写着名字的纸，风一吹满巷响。',
    clinic: '药庐的门没有门牌，病人靠墙上的纸找进来。',
    tear: '墙缝裂开一道口，里面的风会把纸上的名字吹淡。',
    ferry: '渡口只有一条空巷，船夫说走过巷子就算渡了。',
    shrine: '山神庙的香插在墙缝里，神像是一张空白的纸。',
    post: '荒驿的马拴在无门的驿站，缰绳系在一张名字上。'
  },
  r_dongtou: {
    stele: '碑是路的尽头，碑文只刻了到此为止，后面被凿平。',
    clinic: '药庐只点一盏灯，药方是坐下，等灯灭。',
    tear: '平地裂开一道口，下面没有黑，只有一盏灭灯。',
    ferry: '渡口没有水，船搁在灭灯之间，桨朝着亮灯的人。',
    shrine: '山神庙只供一盏灯，神像在灯影里，看不清脸。',
    post: '荒驿的驿马站在最后一段路，不肯再往前。'
  }
}

/** 取某地域某类地标的题记;支线/名场没有专属条目时返回 undefined,由调用方回退通用面语。 */
export function gridLandmarkLore(regionId: string, type: GridLandmarkType): string | undefined {
  return GRID_LANDMARK_LORE[regionId]?.[type]
}

// ── 图鉴「地脉」册 ────────────────────────────────────────────────
//
// 一条题记单独看只是一句风土,六条并排才像一处地方的「地脉」。
// 图鉴按主线地域聚合(21 格),解锁只认 adv.cleared —— 与风物志同一口径,
// 不新增照面写入点;走完地域才把该地的六类地标系在一起看。

export interface LandmarkLoreBookLine {
  type: GridLandmarkType
  name: string
  text: string
}

export interface LandmarkLoreBookRow {
  regionId: string
  regionName: string
  chapter: number
  /** 该地域是否已通关(未通关只给地名与六格剪影) */
  seen: boolean
  /** 已录条数(通关为 6,未通关为 0) */
  seenCount: number
  lines: LandmarkLoreBookLine[]
  /** 土贡:只指向既有灵材谱,通关后才随册展示;未通关仍留在数据里等解锁 */
  tributes: RegionTributeView[]
  tributeCount: number
  /** 地脉人物:一位守人小传,纯文案,不建 NPC;未通关不在 UI 展示 */
  keeper?: RegionKeeperDef
}

/** 固定六类顺序:与图上地标、弹窗题记、赛季计数同一套顺序 */
export const LANDMARK_BOOK_TYPES: readonly GridLandmarkType[] = [
  'stele', 'clinic', 'tear', 'ferry', 'shrine', 'post'
]

/** 图鉴行:主线 21 地域 × 六类;支线关与名场不硬编 */
export function landmarkLoreRows(cleared: readonly string[]): LandmarkLoreBookRow[] {
  const seenSet = new Set(Array.isArray(cleared) ? cleared : [])
  return REGIONS
    .filter((r: RegionDef) => !r.side && r.chapter > 0)
    .map((r) => {
      const seen = seenSet.has(r.id)
      const lines = LANDMARK_BOOK_TYPES.map((type) => ({
        type,
        name: GRID_LANDMARKS[type].name,
        text: gridLandmarkLore(r.id, type) ?? GRID_LANDMARKS[type].line
      }))
      const tributes = regionTributes(r.id)
      return {
        regionId: r.id,
        regionName: r.name,
        chapter: r.chapter,
        seen,
        seenCount: seen ? lines.length : 0,
        lines,
        tributes,
        tributeCount: seen ? tributes.length : 0,
        keeper: regionKeeper(r.id)
      }
    })
}

