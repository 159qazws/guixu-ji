import { defineStore } from 'pinia'
import { computed, nextTick, ref } from 'vue'
import { flushSaveWrites, persistConfig } from '@/utils/storage'
import { getCloudProvider } from '@/core/cloud'
import { isSinglePlayer } from '@/core/netPolicy'
import { sanitizeMailbox, newMail, appendMail, mergeMailboxes, type MailItem } from '@/core/mail/mailbox'
import { attachmentLabel, type MailAttachment } from '@/core/mail/attachments'
import { WELCOME_COMP_MAIL_ID, WELCOME_COMP_STONE } from '@/data/constants'
import { pillDef } from '@/data/pills'
import type { DaoistQuality } from '@/data/companions'
import { generateEquipmentAt } from '@/core/equipGen'
import { playSfx } from '@/core/sfx'
import { gn } from '@/utils/gnum'
import { createRandom } from '@/utils/random'
import { useCloud } from './cloud'
import { useCompanions } from './companions'
import { useInventory } from './inventory'
import { usePlayer } from './player'
import { useResources } from './resources'

// 邮件 store:运营发放奖励的**投递箱**。
//
// 与「改云存档发奖」的区别:那条路要求玩家有档、且要让玩家确认载入云端档;
// 邮件走服务端独立邮箱,**登录即可拉取**,奖励由玩家点「领取」入袋 ——
// 不碰玩家存档,也就不会引发存档冲突弹窗。
//
// 领取时序(为什么是这个顺序):
//   ① 先让服务端落「已领取」标记(POST /api/mail/claim,幂等)
//   ② 用**服务端回执里带回的附件**发奖 —— 即使响应在网络里丢过一次,
//      重试仍能拿到同一份附件,不会「标记了却没发奖」;
//   ③ 本地记下已领,并立刻落盘,防止同一次会话里重复发奖。
// 本地未记为已领的邮件才会发奖:重装/清档后旧信可再领,这是对玩家有利的一侧。

function errMsg(e: unknown): string {
  return e instanceof Error && e.message ? e.message : '网络异常'
}

export const useMail = defineStore('mail', () => {
  const mails = ref<MailItem[]>([])
  /**
   * 本地信:不经服务端的运营信(开服补偿等),与云端信同屏展示、领取也走本地。
   * 与 mails 分开放 —— refresh/mergeFromServer 会整包覆盖 mails,本地信必须独立存活。
   */
  const localMails = ref<MailItem[]>([])
  /** 一次性补偿是否已投递(幂等键,落盘;旧档缺字段 → 投一次) */
  const compSent = ref(false)
  /** 这份邮箱属于哪个账号:换号登录时先清空,避免把上个号的信展示给下个号 */
  const ownerId = ref('')
  const loading = ref(false)
  const lastError = ref('')
  const lastFetchedAt = ref(0)
  /** 正在领取中的邮件 id(防连点重复发奖) */
  const claiming = ref<string[]>([])

  /** 邮箱合并视图:本地信 + 云端信(按 id 去重、新在前)—— 界面与红点都以它为准 */
  const box = computed(() => mergeMailboxes(localMails.value, mails.value))

  /** 未领取的邮件数(邮件按钮红点) */
  const unread = computed(() => box.value.filter((m) => !m.claimed).length)

  /**
   * 把附件发进各 store。
   *
   * 项目没有统一的 grantRewards,只能按类型分别调各自 store 的出口:
   * 货币走 addCurrency(灵石/名声内部转 GNum 字段),丹药/灵材/宝石走背包。
   * **修为是例外**:真正的修为账在 player.exp,addCurrency('xiuwei') 只会写进 wallet
   * 那个无人读的死账本,故这里单拎出来走 gainExp。
   */
  function grantAttachments(list: MailAttachment[]): string[] {
    const res = useResources()
    const inv = useInventory()
    const player = usePlayer()
    const comp = useCompanions()
    const granted: string[] = []
    for (const a of list) {
      if (a.type === 'currency') {
        if (a.id === 'xiuwei') player.gainExp(gn(a.n))
        else res.addCurrency(a.id, a.n)
      } else if (a.type === 'pill') {
        if (!pillDef(a.id)) continue
        inv.addPill(a.id, a.n)
      } else if (a.type === 'material') {
        inv.addMaterial(a.id, a.n)
      } else if (a.type === 'gem') {
        inv.addGem(a.id, a.n)
      } else if (a.type === 'card') {
        comp.addCards(a.id as DaoistQuality, a.n)
      } else if (a.type === 'soul') {
        comp.addSoul(a.id, a.n)
      } else if (a.type === 'equip') {
        // 装备附件:按玩家当前阶现生成该品质的现造装备(品质由附件 id 强制),逐件入包
        const tier = Math.min(12, Math.max(1, player.major + 1))
        const rank = Number(a.id)
        for (let i = 0; i < a.n; i++) inv.acquire(generateEquipmentAt(tier, createRandom(), Date.now(), rank))
      }
      granted.push(attachmentLabel(a))
    }
    return granted
  }

  /** 投递一封本地信(运营信):并入本地列表,按容量裁剪。同 id 去重 */
  function pushLocalMail(m: MailItem) {
    localMails.value = appendMail(localMails.value, m)
  }

  /**
   * 投递一次性灵石补偿到邮箱(新老玩家同一条路径)。
   * 幂等:compSent 落盘,二次调用直接返回 false。**未领取前不入账** ——
   * 玩家在邮箱点「领取附件」才到手(与云端信同一条领取纪律)。
   *
   * 离线兜底:云功能可用(开云且已登录)时,注册补偿由**服务端按补偿模版自动投递**
   * (见 server/mailTemplate.mjs),本地这封只留给云功能未开的单机玩家 —— 两边都给会重复。
   */
  function sendWelcomeCompensation(): boolean {
    if (compSent.value) return false
    const cloud = useCloud()
    // 云端邮箱可用时补偿由服务端按模版自动投递,本地不再重复投;
    // 单机模式云端邮件整条链路停用,补偿回归本地信,否则单机玩家永远收不到。
    if (!isSinglePlayer() && cloud.enabled && cloud.session) return false
    const r = newMail({
      title: '开服补偿',
      body: `感念道友同行,奉上灵石 ×${WELCOME_COMP_STONE},聊表寸心。请点「领取附件」入袋。`,
      attachments: [{ type: 'currency', id: 'lingshi', n: WELCOME_COMP_STONE }],
    }, { now: Date.now(), id: WELCOME_COMP_MAIL_ID })
    if (!r.ok) return false
    compSent.value = true
    pushLocalMail(r.mail)
    return true
  }

  /** 领本地信:发奖 + 记已领 + 落盘(不发网络请求)。幂等由 claimed 标记保证 */
  async function claimLocal(m: MailItem): Promise<{ ok: boolean; reason: string; granted: string[] }> {
    if (m.claimed) return { ok: false, reason: '这封邮件已领取', granted: [] }
    const granted = grantAttachments(m.attachments)
    localMails.value = localMails.value.map((x) =>
      x.id === m.id ? { ...x, claimed: true, claimedAt: Date.now() } : x)
    // 与云端领取同一条纪律:发奖与「已领取」标记在同一份持久化状态里落盘,防刷新重复发奖
    await nextTick()
    flushSaveWrites()
    playSfx('marketDeal')
    return { ok: true, reason: '', granted }
  }

  /** 服务端回执 → 本地列表:以服务端为准,但本地已领记录一并保留(避免重复发奖) */
  function mergeFromServer(userId: string, serverMails: MailItem[]) {
    if (ownerId.value !== userId) {
      mails.value = []
      ownerId.value = userId
    }
    const localClaimed = new Set(mails.value.filter((m) => m.claimed).map((m) => m.id))
    mails.value = sanitizeMailbox(serverMails, Date.now()).map((m) => ({
      ...m,
      claimed: m.claimed || localClaimed.has(m.id),
    }))
  }

  /** 拉取邮箱。单机模式 / 云功能未开 / 未登录时不动网络,只回报原因。 */
  async function refresh(): Promise<{ ok: boolean; reason: string }> {
    const cloud = useCloud()
    // 单机模式不联网收信(白名单只有上传云存档与仙友聊天,云端邮件不在其中)
    if (isSinglePlayer()) return { ok: false, reason: '单机模式不收取云端邮件' }
    if (!cloud.enabled) return { ok: false, reason: '云功能未开启' }
    const session = cloud.session
    if (!session) return { ok: false, reason: '尚未登录' }
    loading.value = true
    lastError.value = ''
    try {
      const r = await getCloudProvider().getMailbox(session.token)
      mergeFromServer(session.userId, r.mails)
      lastFetchedAt.value = Date.now()
      return { ok: true, reason: '' }
    } catch (e) {
      lastError.value = errMsg(e)
      return { ok: false, reason: lastError.value }
    } finally {
      loading.value = false
    }
  }

  /** 领取附件。成功回 { ok, granted }(已发放的附件文案,供 toast 展示)。 */
  async function claim(id: string): Promise<{ ok: boolean; reason: string; granted: string[] }> {
    // 本地信(运营补偿等):走本地发奖,无需登录/云功能
    const local = localMails.value.find((m) => m.id === id)
    if (local) return claimLocal(local)
    const mail = mails.value.find((m) => m.id === id)
    if (!mail) return { ok: false, reason: '邮件不存在', granted: [] }
    if (isSinglePlayer()) return { ok: false, reason: '单机模式不支持云端邮件', granted: [] }
    if (mail.claimed) return { ok: false, reason: '这封邮件已领取', granted: [] }
    if (claiming.value.includes(id)) return { ok: false, reason: '正在领取', granted: [] }
    const cloud = useCloud()
    const session = cloud.session
    if (!cloud.enabled || !session) return { ok: false, reason: '未登录,无法领取', granted: [] }

    claiming.value = [...claiming.value, id]
    lastError.value = ''
    try {
      const r = await getCloudProvider().claimMail(session.token, id)
      const granted = grantAttachments(r.mail.attachments)
      mails.value = mails.value.map((m) =>
        m.id === id ? { ...m, claimed: true, claimedAt: Date.now() } : m)
      // 立刻落盘:发奖与「已领取」标记必须在同一份持久化状态里,免得刷新后重复发奖
      await nextTick()
      flushSaveWrites()
      playSfx('marketDeal')
      return { ok: true, reason: '', granted }
    } catch (e) {
      lastError.value = errMsg(e)
      return { ok: false, reason: lastError.value, granted: [] }
    } finally {
      claiming.value = claiming.value.filter((x) => x !== id)
    }
  }

  /** 坏档自愈:逐封归一、丢过期、去重、裁剪(云端信与本地信各洗一遍) */
  function sanitize() {
    const now = Date.now()
    mails.value = sanitizeMailbox(mails.value, now)
    localMails.value = sanitizeMailbox(localMails.value, now)
    // 补偿标记:旧档无此字段(undefined)或坏值 → 按「未投递」,启动时投一次
    if (typeof compSent.value !== 'boolean') compSent.value = false
  }

  return {
    mails, localMails, box, ownerId, loading, lastError, lastFetchedAt, claiming, unread, compSent,
    refresh, claim, pushLocalMail, sendWelcomeCompensation, sanitize
  }
}, {
  persist: persistConfig('mail')
})
