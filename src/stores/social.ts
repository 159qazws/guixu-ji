import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { getCloudProvider } from '@/core/cloud'
import {
  appendMessage, CHANNEL_WORLD, cleanChatText, DM_KEEP, dmChannelId, WORLD_KEEP,
  type ChatMessage,
} from '@/core/social/chat'
import { emptyFriendBook, isFriend, type FriendBook } from '@/core/social/friends'
import type { SocialPlayer } from '@/core/cloud/types'
import { cfg } from '@/core/remoteConfig'
import { gn, gnMulN, gnValue } from '@/utils/gnum'
import { useCloud } from './cloud'
import { useResources } from './resources'

// 社交 store:世界频道 / 好友 / 私聊 / 好友赠礼的**客户端缓存与操作入口**。
//
// 三条纪律:
//  ① 单机模式下「仙友聊天」是仅有的两条白名单出网通道之一(另一条是上传云存档):
//     未登录时在任何网络调用之前早退;登录后打开弹窗才拉数据,不后台轮询、不常驻心跳;
//  ② 这里是**缓存**,不是权威:好友簿与消息的服务端那份才是准,每次打开弹窗都重拉;
//  ③ 好友簿与消息都不入档 —— 它们是服务端实体(guixu_friends / guixu_channels),
//     存档里再存一份只会造成两份数据打架,故本 store 不挂 persist。
//
// 私聊频道 id 由 core/social/chat 的 dmChannelId 算(两人 id 排序后拼),同一对只落一行。

/** 服务端错误码 → 可展示中文(与 server/api.mjs 的 error 码一一对应) */
const CODE_TEXT: Record<string, string> = {
  unauthorized: '登录已失效,请重新登录',
  player_not_found: '目标账号不存在',
  // 服务端根本没这条路由:几乎总是线上云函数版本落后于客户端,而非玩家操作有误。
  not_found: '服务端版本过旧,请稍后再试',
  not_friend: '对方不是你的好友',
  empty_message: '消息不能为空',
  invalid_channel: '频道不存在',
  forbidden: '无权访问该频道',
  invalid_amount: '赠礼数量不合法',
}

function errMsg(e: unknown): string {
  const m = e instanceof Error ? e.message : ''
  return CODE_TEXT[m] ?? (m || '网络异常')
}

export type SocialTab = 'world' | 'friends' | 'dm'

export const useSocial = defineStore('social', () => {
  const cloud = useCloud()

  /** 弹窗开关(会话态,不入档) */
  const open = ref(false)
  /** 弹窗当前页签 */
  const tab = ref<SocialTab>('world')

  /** 服务端好友簿快照 */
  const book = ref<FriendBook>(emptyFriendBook())
  /** 世界频道消息(新在前) */
  const world = ref<ChatMessage[]>([])
  /** 私聊消息,键为频道 id */
  const dms = ref<Record<string, ChatMessage[]>>({})
  /** 当前打开的频道(世界或某个私聊) */
  const activeChannel = ref(CHANNEL_WORLD)
  /** 当前私聊对象昵称(仅展示用;以服务端消息快照为准的话要再查一遍,这里沿用好友簿里的名字) */
  const dmPeerName = ref('')
  /** 检索结果 */
  const searchResults = ref<SocialPlayer[]>([])
  const searching = ref(false)

  const loading = ref(false)
  const sending = ref(false)
  const lastError = ref('')

  /** 这份社交数据属于哪个账号:换号即清空,免得把上个号的好友展示给下个号 */
  const ownerId = ref('')

  /**
   * 可用闸门:有会话即可。
   *
   * 不再要求先开「云同步」—— 聊天本身就是联网动作,登录那一刻就已经具备条件;
   * 若仍挂在 enabled 上,玩家为了聊一句还得先去设置页拨一个与聊天无关的开关。
   */
  const usable = computed(() => cloud.session !== null)
  const reasonIfBlocked = computed(() => (cloud.session ? '' : '尚未登录:登录后即可与仙友聊天(需联网)'))
  const myId = computed(() => cloud.session?.userId ?? '')

  const friends = computed(() => book.value.friends)
  const incoming = computed(() => book.value.incoming)
  const outgoing = computed(() => book.value.outgoing)
  /** 红点口径:待我处理的好友请求数 */
  const badge = computed(() => book.value.incoming.length)

  /** 当前页签对应的消息列表 */
  const activeMessages = computed(() =>
    activeChannel.value === CHANNEL_WORLD ? world.value : (dms.value[activeChannel.value] ?? []))

  function reset() {
    book.value = emptyFriendBook()
    world.value = []
    dms.value = {}
    activeChannel.value = CHANNEL_WORLD
    dmPeerName.value = ''
    searchResults.value = []
    lastError.value = ''
  }

  // 换号即清缓存:好友与消息都是账号私产,绝不能跨号展示
  watch(myId, (id) => {
    reset()
    ownerId.value = id
  }, { immediate: true })

  function openDialog(t: SocialTab = 'world') {
    // 单机模式的按需联网:打开仙友才算要联网(不打开就一个请求都不发)
    cloud.ensureNetwork()
    tab.value = t
    open.value = true
  }

  function closeDialog() {
    open.value = false
  }

  /** 拉好友簿(服务端权威) */
  async function refreshFriends(): Promise<{ ok: boolean; reason: string }> {
    if (!usable.value) return { ok: false, reason: reasonIfBlocked.value }
    loading.value = true
    lastError.value = ''
    try {
      const r = await getCloudProvider().getFriends(cloud.session!.token)
      book.value = r.book
      return { ok: true, reason: '' }
    } catch (e) {
      lastError.value = errMsg(e)
      return { ok: false, reason: lastError.value }
    } finally {
      loading.value = false
    }
  }

  /** 拉一个频道的最新消息 */
  async function loadChannel(channel: string): Promise<{ ok: boolean; reason: string }> {
    if (!usable.value) return { ok: false, reason: reasonIfBlocked.value }
    try {
      const r = await getCloudProvider().getChat(cloud.session!.token, channel)
      if (channel === CHANNEL_WORLD) world.value = r.messages
      else dms.value = { ...dms.value, [channel]: r.messages }
      return { ok: true, reason: '' }
    } catch (e) {
      lastError.value = errMsg(e)
      return { ok: false, reason: lastError.value }
    }
  }

  /** 检索玩家(空串清空结果,不发请求) */
  async function search(q: string): Promise<{ ok: boolean; reason: string }> {
    const needle = q.trim()
    if (!needle) {
      searchResults.value = []
      return { ok: true, reason: '' }
    }
    if (!usable.value) return { ok: false, reason: reasonIfBlocked.value }
    searching.value = true
    lastError.value = ''
    try {
      const r = await getCloudProvider().searchPlayers(cloud.session!.token, needle)
      searchResults.value = r.entries
      return { ok: true, reason: '' }
    } catch (e) {
      lastError.value = errMsg(e)
      return { ok: false, reason: lastError.value }
    } finally {
      searching.value = false
    }
  }

  /** 好友类操作的公共骨架:同一套闸门 + 好友簿回写 + 错码转中文 */
  async function friendOp(
    run: (provider: ReturnType<typeof getCloudProvider>, token: string) => Promise<{ ok: boolean; book: FriendBook; reason?: string }>,
  ): Promise<{ ok: boolean; reason: string }> {
    if (!usable.value) return { ok: false, reason: reasonIfBlocked.value }
    loading.value = true
    lastError.value = ''
    try {
      const r = await run(getCloudProvider(), cloud.session!.token)
      book.value = r.book
      return { ok: r.ok, reason: r.ok ? '' : (r.reason ?? '操作失败') }
    } catch (e) {
      lastError.value = errMsg(e)
      return { ok: false, reason: lastError.value }
    } finally {
      loading.value = false
    }
  }

  function requestFriend(userId: string) {
    return friendOp((p, t) => p.requestFriend(t, userId))
  }

  function acceptFriend(userId: string) {
    return friendOp((p, t) => p.acceptFriend(t, userId))
  }

  function rejectFriend(userId: string) {
    return friendOp((p, t) => p.rejectFriend(t, userId))
  }

  function removeFriend(userId: string) {
    return friendOp((p, t) => p.removeFriend(t, userId))
  }

  /** 拉黑式清结果:操作成功后把该人从检索结果里去掉,免得反复点 */
  function dropSearchResult(userId: string) {
    searchResults.value = searchResults.value.filter((x) => x.userId !== userId)
  }

  /** 打开与某人的私聊:切到私聊页签并拉取该频道 */
  async function openDm(peerId: string, peerName: string): Promise<{ ok: boolean; reason: string }> {
    const channel = dmChannelId(myId.value, peerId)
    activeChannel.value = channel
    dmPeerName.value = peerName
    tab.value = 'dm'
    return loadChannel(channel)
  }

  /** 在世界/私聊频道发一条消息 */
  async function send(text: string): Promise<{ ok: boolean; reason: string }> {
    if (!usable.value) return { ok: false, reason: reasonIfBlocked.value }
    const clean = cleanChatText(text)
    if (!clean) return { ok: false, reason: '消息不能为空' }
    sending.value = true
    lastError.value = ''
    try {
      const channel = activeChannel.value
      const r = await getCloudProvider().sendChat(cloud.session!.token, channel, clean)
      if (!r.ok) return { ok: false, reason: r.reason ?? '发送失败' }
      if (r.message) {
        if (channel === CHANNEL_WORLD) world.value = appendMessage(world.value, r.message, WORLD_KEEP)
        else dms.value = { ...dms.value, [channel]: appendMessage(dms.value[channel] ?? [], r.message, DM_KEEP) }
      }
      return { ok: true, reason: '' }
    } catch (e) {
      lastError.value = errMsg(e)
      return { ok: false, reason: lastError.value }
    } finally {
      sending.value = false
    }
  }

  /**
   * 好友赠礼(灵石)。
   *
   * 扣费口径:先**请服务端投递**(投递失败一分不扣),成了再走 spendStone 扣。
   * 这样不必写「失败回滚」——回滚会踩 addStone 的两处副作用(stoneRate 倍率、
   * stonesEarned 成就计数),一分钱的赠礼不值得污染成就账本。
   * 为了做到「服务端已投递却扣不动」不发生,扣前按 spendStone 同一公式(priceRate)
   * 先判一次余额是否够 —— 与 resources 唯一出口同源,不另立第二套价。
   */
  async function gift(userId: string, amount: number): Promise<{ ok: boolean; reason: string }> {
    if (!usable.value) return { ok: false, reason: reasonIfBlocked.value }
    if (!isFriend(book.value, userId)) return { ok: false, reason: '对方不是你的好友' }
    const n = Math.floor(amount)
    if (!Number.isFinite(n) || n < 1) return { ok: false, reason: '赠礼数量不合法' }
    const res = useResources()
    const charge = gnMulN(gn(n), cfg('priceRate'))
    if (gnValue(res.currencyOf('lingshi')) < gnValue(charge)) {
      return { ok: false, reason: '灵石不足' }
    }
    loading.value = true
    lastError.value = ''
    try {
      const r = await getCloudProvider().gift(cloud.session!.token, userId, n)
      book.value = r.book
      if (!r.ok) return { ok: false, reason: r.reason ?? '赠礼失败' }
      res.spendStone(gn(n))
      return { ok: true, reason: '' }
    } catch (e) {
      lastError.value = errMsg(e)
      return { ok: false, reason: lastError.value }
    } finally {
      loading.value = false
    }
  }

  return {
    open, tab, book, world, dms, activeChannel, dmPeerName, searchResults, searching,
    loading, sending, lastError, ownerId,
    usable, reasonIfBlocked, myId, friends, incoming, outgoing, badge, activeMessages,
    openDialog, closeDialog, refreshFriends, loadChannel, search,
    requestFriend, acceptFriend, rejectFriend, removeFriend, dropSearchResult,
    openDm, send, gift, reset
  }
})
