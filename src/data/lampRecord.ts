/**
 * 灯录:四段荒驿短梦的只读灯盏记录。
 *
 * 纪律(见任务书 §16):
 * - 只记「梦到过」,不记次数/时间/奖励,不接任何玩法数值;
 * - 记录落 guixu.settings 的 lampSeen(界面偏好分片),不进玩法存档分片;
 * - 外部传入一律经 normalizeLampSeen 收口,坏档/旧档不会把灯录带崩。
 */
export type LampRecordId = 'double' | 'snow' | 'snow-plus' | 'rain'

export interface LampRecordEntry {
  id: LampRecordId
  /** 灯具名(一盏或一对) */
  name: string
  /** 一两个字的短称,入口提示里点名用,免得整串名字挤满一行 */
  night: string
  /** 来源短梦 */
  scene: string
  /** 未点亮时的一句念想 */
  hint: string
  /** 点亮后灯下的一句话 */
  lore: string
  /** 灯下旧事:点亮后可展开的两行短记,纯文字、不接奖励 */
  story: readonly string[]
}

export const LAMP_RECORD_ENTRIES: readonly LampRecordEntry[] = [
  {
    id: 'double',
    name: '荒驿灯 · 渡口灯',
    night: '渡口灯',
    scene: '荒驿灯火 · 双灯',
    hint: '驿道尽头还有一盏渡口灯，谁在守？',
    lore: '两盏灯隔着夜，彼此应了一声。',
    story: [
      '守渡人把旧船板翻过来，底下压着半盏油。',
      '他说这灯几十年没灭过，今夜算破例。'
    ]
  },
  {
    id: 'snow',
    name: '雪灯',
    night: '雪灯',
    scene: '雪灯夜',
    hint: '雪压住驿道，灯膛里只剩一撮冷灰。',
    lore: '雪落在灯上，化成一小片水。',
    story: [
      '扫雪人扫到碑前，扫帚停在半空。',
      '去年也有人在这儿扫雪，雪里埋着一块火炭。'
    ]
  },
  {
    id: 'snow-plus',
    name: '风雪灯',
    night: '风雪灯',
    scene: '雪灯夜 · 风起',
    hint: '风把雪压成斜线，灯护在扫雪人怀里。',
    lore: '风还没停，灯下那圈地已经干了。',
    story: [
      '风把雪吹进灯口，扫雪人用背挡了一下。',
      '他说风大不要紧，灯芯只要有一口气就亮。'
    ]
  },
  {
    id: 'rain',
    name: '雨灯',
    night: '雨灯',
    scene: '雨夜听漏',
    hint: '檐水敲了一夜，灯芯还湿着半截。',
    lore: '雨还在下，灯罩下没有溅到一滴。',
    story: [
      '守灯人把湿灯芯在袖口上按干。',
      '檐水一滴一滴，他数到第三十下，雨就小了。'
    ]
  }
]

export const LAMP_RECORD_TOTAL = LAMP_RECORD_ENTRIES.length

export const LAMP_RECORD_TEXT = {
  title: '灯录',
  sub: '只记梦，不取物',
  lit: '已点亮',
  unlit: '未入梦',
  entry: '灯录',
  entrySub: '只记梦，不取物',
  close: '合上',
  footer: '只记梦，不取物 · 不发奖励 · 不进战斗',
  storyToggle: '灯下旧事',
  storyClose: '收起旧事',
  /** 四盏全亮后副标题里的「已翻 n/4」,只是进度,不算存档。 */
  readProgress: '已翻'
} as const

/** 全部灯盏亮后的合灯题记:只在灯录底部出现,不发奖励、不加按钮。 */
export const LAMP_RECORD_INSCRIPTION = {
  title: '合灯',
  lines: [
    '驿道的灯、渡口的灯、雪里的灯、雨里的灯，今夜都点过了。',
    '风停不停都不打紧，灯下总留着一圈干地。'
  ],
  foot: '梦到这里，灯都替你留着。',
  /** 四段灯下旧事都翻过之后,题记末尾多这一句;只是收束,不接奖励。 */
  afterword: '旧事也都翻过了，睡罢。'
} as const

/** 四盏全亮时,灯录顶部的一行封页字。 */
export const LAMP_RECORD_COVER = '荒驿灯录 · 四夜' as const

const KNOWN_IDS: readonly LampRecordId[] = LAMP_RECORD_ENTRIES.map((e) => e.id)

function isLampRecordId(v: unknown): v is LampRecordId {
  return typeof v === 'string' && (KNOWN_IDS as readonly string[]).includes(v)
}

/** 只留已知 id、去重、按条目顺序稳定;任何非数组/脏值一律回落空记录。 */
export function normalizeLampSeen(raw: unknown): LampRecordId[] {
  if (!Array.isArray(raw)) return []
  const seen = raw.filter(isLampRecordId)
  return KNOWN_IDS.filter((id) => seen.includes(id))
}

/** 记一盏灯;已有则不重复、不改顺序。 */
export function addLampSeen(raw: unknown, id: LampRecordId): LampRecordId[] {
  const list = normalizeLampSeen(raw)
  if (list.includes(id)) return list
  return normalizeLampSeen([...list, id])
}

/** 灯录展示态:每条灯具是否已点亮。 */
export function lampRecordRows(raw: unknown): Array<LampRecordEntry & { lit: boolean }> {
  const seen = normalizeLampSeen(raw)
  return LAMP_RECORD_ENTRIES.map((e) => ({ ...e, lit: seen.includes(e.id) }))
}

/** 入口那句话:进梦之前先说清还差哪几夜,免得进去才发现少一盏。 */
export function lampEntryHint(raw: unknown): string {
  const seen = normalizeLampSeen(raw)
  const missing = LAMP_RECORD_ENTRIES.filter((e) => !seen.includes(e.id)).map((e) => e.night)
  if (missing.length === 0) return '四夜的灯都点过了；灯录里还留着几段旧事。'
  if (missing.length === LAMP_RECORD_TOTAL) return '四夜一盏未点；灯下的第一场梦还在等。'
  const count = `${seen.length}/${LAMP_RECORD_TOTAL}`
  if (missing.length === 1) return `已亮 ${count}；只差「${missing[0]}」那一夜。`
  return `已亮 ${count}；还差${missing.map((n) => `「${n}」`).join('')}。`
}
