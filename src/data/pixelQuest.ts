/**
 * 荒驿灯火 · 像素小样的纯数据。
 *
 * 这里只放地图、坐标与文案，不放逻辑；逻辑在 core/pixelQuest.ts。
 * 地图用 9×7 的字符表表达，P=驿道、.=草地、~=水、T=树、S=石、
 * C=天晶碎片、O=灯油、N=提灯人/守渡人、L=灯台。
 */
export const PIXEL_QUEST_ENABLED = true

export const PIXEL_QUEST_COLS = 9
export const PIXEL_QUEST_ROWS = 7

export type PixelQuestAct = 1 | 2 | 3 | 4 | 5

export type PixelQuestTile =
  | 'path' | 'grass' | 'water' | 'tree' | 'stone'
  | 'crystal' | 'oil' | 'ember' | 'npc' | 'lamp'

export type PixelQuestItemKind = 'crystal' | 'oil' | 'ember'

export interface PixelQuestItem {
  id: string
  x: number
  y: number
  label: string
  kind: PixelQuestItemKind
}

export interface PixelQuestText {
  intro: string
  quest: string
  questRepeat: string
  walkHint: string
  itemUnderfootHint: string
  lampHint: string
  lampShort: (left: number) => string
  pick: string
  pickAll: string
  light: string
  /** 雨夜专用:踩进积水 / 在干处烘回 / 打湿时点灯被拒的补充说明 */
  splash?: string
  dried?: string
  wetTail?: (wet: number) => string
  /** 雨夜:手里没有干油还踩进水时的第二阵,只作氛围反馈,不扣任何东西 */
  gust?: string
}

export interface PixelQuestSpot {
  x: number
  y: number
  label: string
}

export interface PixelQuestActConfig {
  act: PixelQuestAct
  map: readonly (readonly PixelQuestTile[])[]
  start: { x: number; y: number }
  npc: { x: number; y: number }
  lamp: { x: number; y: number }
  npcName: string
  lampName: string
  itemName: string
  itemUnit: string
  subtitle: string
  tagline: string
  lampTotal: number
  lampHud: string
  items: readonly PixelQuestItem[]
  text: PixelQuestText
  /** 踩上去会打湿一盏灯油的积水点;仅雨夜配置 */
  wetSpots?: readonly PixelQuestSpot[]
  /** 站上去能把打湿的灯油烘干的干处;仅雨夜配置 */
  drySpots?: readonly PixelQuestSpot[]
}

const MAP1_ROWS = [
  'TTSTTTSTT',
  'T..PPP..T',
  'T.CPNPC.T',
  'T~.PPP..T',
  'S..PPP..S',
  'T.CPPP..T',
  'TTSTLTSTT'
] as const

/** 第二夜「渡口灯」：水面更多，灯油散在林边、水畔与旧船板下。 */
const MAP2_ROWS = [
  'TTTTTTTTT',
  'T..PPP..T',
  'T.OPNPO.T',
  'T~~PPP~~T',
  'S..PPP..S',
  'T..PPPO.T',
  'TTSTLTSTT'
] as const

/** 独立短梦「雪灯夜」：雪压驿道，火炭埋在左碑与右水边。 */
const MAP3_ROWS = [
  'TTTTTTTTT',
  'T..PPP..T',
  'T..PNP..T',
  'T~~PPP~~T',
  'S.EPPPE.S',
  'T..PPP..T',
  'TTSTLTSTT'
] as const

/** 风雪加大：同一张雪夜图，灯前多一个雪窝（E 在 x3,y5）。 */
const MAP4_ROWS = [
  'TTTTTTTTT',
  'T..PPP..T',
  'T..PNP..T',
  'T~~PPP~~T',
  'S.EPPPE.S',
  'T..EPP..T',
  'TTSTLTSTT'
] as const

/** 雨夜听漏：檐水敲了一夜，灯油分放在檐下、灶边与旧舟里。 */
const MAP5_ROWS = [
  'TTTTTTTTT',
  'T..PPP..T',
  'T.OPNPO.T',
  'T~.PPP.~T',
  'S..PPP..S',
  'T.OPPP..T',
  'TTSTLTSTT'
] as const

const TILE_BY_CHAR: Record<string, PixelQuestTile> = {
  P: 'path',
  '.': 'grass',
  '~': 'water',
  T: 'tree',
  S: 'stone',
  C: 'crystal',
  O: 'oil',
  E: 'ember',
  N: 'npc',
  L: 'lamp'
}

function parseMap(rows: readonly string[]): readonly (readonly PixelQuestTile[])[] {
  return rows.map((row) => row.split('').map((ch) => TILE_BY_CHAR[ch] ?? 'grass'))
}

export const PIXEL_QUEST_MAP = parseMap(MAP1_ROWS)
export const PIXEL_QUEST_ACT2_MAP = parseMap(MAP2_ROWS)
export const PIXEL_QUEST_ACT3_MAP = parseMap(MAP3_ROWS)
export const PIXEL_QUEST_ACT4_MAP = parseMap(MAP4_ROWS)
export const PIXEL_QUEST_ACT5_MAP = parseMap(MAP5_ROWS)

export const PIXEL_QUEST_START = { x: 4, y: 1 } as const
export const PIXEL_QUEST_NPC = { x: 4, y: 2 } as const
export const PIXEL_QUEST_LAMP = { x: 4, y: 6 } as const
export const PIXEL_QUEST_ACT2_START = PIXEL_QUEST_START
export const PIXEL_QUEST_ACT2_NPC = PIXEL_QUEST_NPC
export const PIXEL_QUEST_ACT2_LAMP = PIXEL_QUEST_LAMP

export type PixelCrystalId = 'c_left' | 'c_right' | 'c_low'
export type PixelOilId = 'o_left' | 'o_right' | 'o_low'

export const PIXEL_QUEST_CRYSTALS: readonly PixelQuestItem[] = [
  { id: 'c_left', x: 2, y: 2, label: '林间', kind: 'crystal' },
  { id: 'c_right', x: 6, y: 2, label: '水畔', kind: 'crystal' },
  { id: 'c_low', x: 2, y: 5, label: '碑下', kind: 'crystal' }
]

export const PIXEL_QUEST_ACT2_ITEMS: readonly PixelQuestItem[] = [
  { id: 'o_left', x: 2, y: 2, label: '林边', kind: 'oil' },
  { id: 'o_right', x: 6, y: 2, label: '水畔', kind: 'oil' },
  { id: 'o_low', x: 6, y: 5, label: '旧船板下', kind: 'oil' }
]

export const PIXEL_QUEST_ACT3_ITEMS: readonly PixelQuestItem[] = [
  { id: 'e_left', x: 2, y: 4, label: '左碑下', kind: 'ember' },
  { id: 'e_right', x: 6, y: 4, label: '右水边', kind: 'ember' }
]

/** 风雪加大：同一张雪夜图，火炭多一块，压在灯前的雪窝里。 */
export const PIXEL_QUEST_ACT4_ITEMS: readonly PixelQuestItem[] = [
  { id: 'ep_left', x: 2, y: 4, label: '左碑下', kind: 'ember' },
  { id: 'ep_right', x: 6, y: 4, label: '右水边', kind: 'ember' },
  { id: 'ep_low', x: 3, y: 5, label: '灯前雪窝', kind: 'ember' }
]

/** 雨夜听漏：三盏干灯油分放在檐下、灶边与旧舟上。 */
export const PIXEL_QUEST_ACT5_ITEMS: readonly PixelQuestItem[] = [
  { id: 'r_eaves', x: 2, y: 2, label: '檐下', kind: 'oil' },
  { id: 'r_stove', x: 6, y: 2, label: '灶边', kind: 'oil' },
  { id: 'r_boat', x: 2, y: 5, label: '旧舟里', kind: 'oil' }
]

const ACT1_TEXT: PixelQuestText = {
  intro: '提灯人守在灯下，灯芯只剩一线。',
  quest: '提灯人说：灯油将尽，替我取回三枚天晶碎片。',
  questRepeat: '提灯人说：一枚在林，一枚在水，一枚在碑下。',
  walkHint: '去林、水、碑三处找碎片。',
  itemUnderfootHint: '天晶碎片在脚边发亮。',
  lampHint: '灯芯还等着最后一下。',
  lampShort: (left) => `还差 ${left} 枚天晶碎片`,
  pick: '拾得一枚天晶碎片。',
  pickAll: '三枚齐了，回去点灯。',
  light: '灯亮了。荒驿今夜有人。'
}

const ACT2_TEXT: PixelQuestText = {
  intro: '守渡人坐在渡口，脚边一盏熄了的灯。',
  quest: '守渡人说：渡口灯还差三盏灯油，替我取回来。',
  questRepeat: '守渡人说：一盏在林边，一盏在水畔，一盏在旧船板下。',
  walkHint: '沿渡口找三盏灯油。',
  itemUnderfootHint: '灯油在脚边反着一点光。',
  lampHint: '渡口灯的灯芯还干着。',
  lampShort: (left) => `还差 ${left} 盏灯油`,
  pick: '拾得一盏灯油。',
  pickAll: '三盏灯油齐了，去点渡口灯。',
  light: '渡口灯也亮了。两盏灯隔着夜，彼此应了一声。'
}

const ACT4_TEXT: PixelQuestText = {
  intro: '风把雪压成斜线，扫雪人把雪灯护在怀里。',
  quest: '扫雪人说：风雪大了，替我拾三块火炭——灯不能灭。',
  questRepeat: '扫雪人说：两块在老地方，一块压在灯前雪窝里。',
  walkHint: '顶风走，把三块火炭拾回来。',
  itemUnderfootHint: '风掀开雪，底下是一块暗红的火炭。',
  lampHint: '雪灯的灯膛还空着，风从灯口灌进去。',
  lampShort: (left) => `还差 ${left} 块火炭`,
  pick: '拾得一块火炭，掌心烫了一下。',
  pickAll: '三块火炭齐了，去把风雪灯点亮。',
  light: '风雪灯亮了。风还在刮，灯下那圈地已经干了。'
}

const ACT3_TEXT: PixelQuestText = {
  intro: '雪压住驿道，雪灯里只剩一撮冷灰。',
  quest: '扫雪人说：替我拾两块去年存下的火炭，把雪灯点亮。',
  questRepeat: '扫雪人说：一块在左碑下，一块在右水边。',
  walkHint: '沿雪道找两块火炭。',
  itemUnderfootHint: '雪下露出一点暗红的火炭。',
  lampHint: '雪灯的灯膛还空着。',
  lampShort: (left) => `还差 ${left} 块火炭`,
  pick: '拾得一块火炭。',
  pickAll: '两块火炭齐了，去点雪灯。',
  light: '雪灯亮了。雪落在灯上，化成一小片水。'
}

export const PIXEL_QUEST_ACT1: PixelQuestActConfig = {
  act: 1,
  map: PIXEL_QUEST_MAP,
  start: PIXEL_QUEST_START,
  npc: PIXEL_QUEST_NPC,
  lamp: PIXEL_QUEST_LAMP,
  npcName: '提灯人',
  lampName: '荒驿灯',
  itemName: '天晶碎片',
  itemUnit: '枚',
  subtitle: '荒驿 · 像素小样',
  tagline: '双灯',
  lampTotal: 2,
  lampHud: '双灯',
  items: PIXEL_QUEST_CRYSTALS,
  text: ACT1_TEXT
}

export const PIXEL_QUEST_ACT2: PixelQuestActConfig = {
  act: 2,
  map: PIXEL_QUEST_ACT2_MAP,
  start: PIXEL_QUEST_ACT2_START,
  npc: PIXEL_QUEST_ACT2_NPC,
  lamp: PIXEL_QUEST_ACT2_LAMP,
  npcName: '守渡人',
  lampName: '渡口灯',
  itemName: '灯油',
  itemUnit: '盏',
  subtitle: '第二夜 · 渡口灯',
  tagline: '双灯',
  lampTotal: 2,
  lampHud: '双灯',
  items: PIXEL_QUEST_ACT2_ITEMS,
  text: ACT2_TEXT
}

export const PIXEL_QUEST_ACT3: PixelQuestActConfig = {
  act: 3,
  map: PIXEL_QUEST_ACT3_MAP,
  start: PIXEL_QUEST_START,
  npc: { x: 4, y: 2 },
  lamp: PIXEL_QUEST_LAMP,
  npcName: '扫雪人',
  lampName: '雪灯',
  itemName: '火炭',
  itemUnit: '块',
  subtitle: '雪灯夜',
  tagline: '独立短梦',
  lampTotal: 1,
  lampHud: '雪灯',
  items: PIXEL_QUEST_ACT3_ITEMS,
  text: ACT3_TEXT
}

export const PIXEL_QUEST_ACT4: PixelQuestActConfig = {
  act: 4,
  map: PIXEL_QUEST_ACT4_MAP,
  start: PIXEL_QUEST_START,
  npc: { x: 4, y: 2 },
  lamp: PIXEL_QUEST_LAMP,
  npcName: '扫雪人',
  lampName: '风雪灯',
  itemName: '火炭',
  itemUnit: '块',
  subtitle: '雪灯夜 · 风起',
  tagline: '风雪加大',
  lampTotal: 1,
  lampHud: '雪灯',
  items: PIXEL_QUEST_ACT4_ITEMS,
  text: ACT4_TEXT
}

const ACT5_TEXT: PixelQuestText = {
  intro: '雨打在檐上，守灯人手里的灯芯湿了半截。',
  quest: '守灯人说：檐漏把灯油打湿了，替我取三盏干的回来。',
  questRepeat: '守灯人说：一盏檐下，一盏灶边，一盏在旧舟里；檐下那两处积水别踩。',
  walkHint: '绕开积水，把三盏干灯油取回来。',
  itemUnderfootHint: '灯油搁在干处，油面还稳着。',
  lampHint: '雨灯的灯芯已经擦干，只等着油。',
  lampShort: (left) => `还差 ${left} 盏干灯油`,
  pick: '拾起一盏灯油，油面没晃。',
  pickAll: '三盏齐了，去把雨灯点亮。',
  light: '雨灯亮了。雨还在下，灯罩下没有溅到一滴。',
  splash: '一脚踩进积水，怀里的灯油被打湿了一盏。',
  dried: '在干处烘了烘，灯油又稳住了。',
  wetTail: (wet) => `（有 ${wet} 盏被雨打湿，去檐下或灶边烘一烘）`,
  gust: '雨又紧了一阵，檐下那圈干地缩了缩。'
}

export const PIXEL_QUEST_ACT5: PixelQuestActConfig = {
  act: 5,
  map: PIXEL_QUEST_ACT5_MAP,
  start: PIXEL_QUEST_START,
  npc: { x: 4, y: 2 },
  lamp: PIXEL_QUEST_LAMP,
  npcName: '守灯人',
  lampName: '雨灯',
  itemName: '灯油',
  itemUnit: '盏',
  subtitle: '雨夜 · 檐下灯',
  tagline: '第四梦',
  lampTotal: 1,
  lampHud: '雨灯',
  items: PIXEL_QUEST_ACT5_ITEMS,
  text: ACT5_TEXT,
  wetSpots: [
    { x: 3, y: 4, label: '檐下积水' },
    { x: 5, y: 4, label: '檐下积水' }
  ],
  drySpots: [
    { x: 2, y: 2, label: '檐下' },
    { x: 6, y: 2, label: '灶边' }
  ]
}

export const PIXEL_QUEST_ACTS: Record<PixelQuestAct, PixelQuestActConfig> = {
  1: PIXEL_QUEST_ACT1,
  2: PIXEL_QUEST_ACT2,
  3: PIXEL_QUEST_ACT3,
  4: PIXEL_QUEST_ACT4,
  5: PIXEL_QUEST_ACT5
}

/** 主入口文案 + 双灯/雪灯完成卡文案；各幕文案在对应 act.text。 */
export const PIXEL_QUEST_TEXT = {
  title: '荒驿灯火',
  subtitle: PIXEL_QUEST_ACT1.subtitle,
  leave: '离开',
  replay: '再入梦',
  continue: '续第二盏',
  firstDone: '第一盏灯亮了',
  firstDoneSub: '驿道尽头还有一盏渡口灯。守渡人也许知道旧路。',
  done: '双灯已亮',
  doneSub: '荒驿与渡口都有人守灯。梦到这里，刚好。',
  snowDone: '雪灯已亮',
  snowDoneSub: '雪还在下，灯下已经站得住人。',
  snowPlus: '风雪加大',
  snowPlusDone: '风雪灯已亮',
  snowPlusDoneSub: '风还没停，灯下那圈地已经干了。',
  snowEntry: '雪灯夜',
  snowEntryMeta: '约 3 分钟 · 独立短梦',
  snowEntrySub: '雪压荒驿，扫雪人守着一盏冷灯。',
  rainDone: '雨灯已亮',
  rainDoneSub: '雨还在下，檐下这一小块是干的。',
  rainEntry: '雨夜听漏',
  rainEntryMeta: '约 3 分钟 · 独立短梦',
  rainEntrySub: '檐水敲了一夜，守灯人守着一盏湿芯。',
  /** 雨夜是后加的一夜:没点亮前在入口卡上挂一枚「新」,点亮后自动撤掉。 */
  rainEntryNew: '新',
  ...ACT1_TEXT
} as const
