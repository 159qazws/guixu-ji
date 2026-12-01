// 聊天:频道对象与纯逻辑(文本清洗 / 归一 / 追加裁剪 / 限流判定)。
//
// 与 core/mail/mailbox.ts 同一纪律:**纯模块**,不 import 任何 store / Vue ——
// 客户端(渲染与发送)与服务端(落库前校验)共用同一份判定。
//
// 存储形状:一个频道 → 一个 { messages } 对象(整包进 jsonb,主键 channel_id)。
//   · 世界频道 channel_id 固定 'world',全服共用一个;
//   · 私聊 channel_id = dmChannelId(甲,乙) —— 两人的 id 排序后拼,同一对只落一行。
//
// 首版只做「文本 + 长度 + 控制字符 + 限流」这道最基本的闸;敏感词库与举报
// 属运营侧长期维护项(server/README 已列入上生产前必补),此处不编词库。

/** 单条文本上限(按字符数) */
export const CHAT_TEXT_MAX = 120
/** 世界频道保留条数 */
export const WORLD_KEEP = 60
/** 单个私聊频道保留条数 */
export const DM_KEEP = 80
/** 消息过期时间(3 天):聊完即散,不无限堆积 */
export const MSG_TTL_MS = 3 * 24 * 60 * 60 * 1000
/** 同一玩家两条发言的最小间隔(世界频道限流) */
export const WORLD_COOLDOWN_MS = 3000

export const CHANNEL_WORLD = 'world'

export interface ChatMessage {
  id: string
  /** 发送者 userId */
  from: string
  /** 发送者昵称(发送当时快照,不随后续改名回填) */
  name: string
  text: string
  at: number
}

function isObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v)
}

/**
 * 私聊频道 id:两 id 排序后拼接 —— 无论谁先建频道,甲乙看到的是同一行。
 * 用 '|' 分隔,并拒绝含 '|' 的 id(调用方保证 userId 不含,这里再兜一层由 sanitize 处理)。
 */
export function dmChannelId(a: string, b: string): string {
  const [x, y] = [String(a), String(b)].sort()
  return `dm:${x}|${y}`
}

/** 从私聊频道 id 里取出「对方」;不是本频道的人回 null */
export function dmPeer(channel: string, selfId: string): string | null {
  if (!channel.startsWith('dm:')) return null
  const [x, y] = channel.slice(3).split('|')
  if (!x || !y) return null
  if (x === selfId) return y
  if (y === selfId) return x
  return null
}

/** 私聊频道 id 是否合法(两段非空、且最多一对) */
export function isValidDmChannel(channel: string): boolean {
  if (typeof channel !== 'string' || !channel.startsWith('dm:')) return false
  const parts = channel.slice(3).split('|')
  return parts.length === 2 && !!parts[0] && !!parts[1] && parts[0] !== parts[1]
}

/** 文本清洗:剥控制字符 + 收掉换行 + 去首尾空白 + 截断 */
export function cleanChatText(raw: unknown): string {
  return String(raw ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, CHAT_TEXT_MAX)
}

/** 单条消息归一:缺 id / from / 文本则丢 */
export function sanitizeMessage(raw: unknown, now: number): ChatMessage | null {
  if (!isObject(raw)) return null
  const id = typeof raw.id === 'string' ? raw.id : ''
  const from = typeof raw.from === 'string' ? raw.from : ''
  const text = cleanChatText(raw.text)
  if (!id || !from || !text) return null
  return {
    id,
    from,
    name: String(raw.name ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 16),
    text,
    at: Number.isFinite(raw.at) ? Math.trunc(raw.at as number) : now,
  }
}

/** 频道快照 → ChatMessage[]:逐条归一 + 丢过期 + 去重 + 新在前 */
export function sanitizeChannel(raw: unknown, now: number): ChatMessage[] {
  const list = Array.isArray(raw) ? raw : isObject(raw) && Array.isArray(raw.messages) ? raw.messages : []
  const seen = new Set<string>()
  const out: ChatMessage[] = []
  for (const item of list) {
    const m = sanitizeMessage(item, now)
    if (!m || seen.has(m.id)) continue
    if (now - m.at > MSG_TTL_MS) continue
    seen.add(m.id)
    out.push(m)
  }
  out.sort((a, b) => b.at - a.at)
  return out.slice(0, Math.max(WORLD_KEEP, DM_KEEP))
}

/** 追加一条消息:去重 + 置顶 + 截断到频道容量(新消息永远留住) */
export function appendMessage(list: ChatMessage[], msg: ChatMessage, cap: number): ChatMessage[] {
  const rest = list.filter((m) => m.id !== msg.id)
  return [msg, ...rest].slice(0, cap)
}

/**
 * 世界频道限流:距上次发言不足冷却时间则拒。
 * 传 null 表示本频道还没人发过(或找不到上一条自己的消息)—— 放行。
 */
export function worldCooldownLeft(lastAt: number | null, now: number): number {
  if (lastAt === null || !Number.isFinite(lastAt)) return 0
  return Math.max(0, WORLD_COOLDOWN_MS - (now - lastAt))
}
