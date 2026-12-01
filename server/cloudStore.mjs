// 云数据库存储（腾讯云开发 CloudBase **PostgreSQL** 云函数用）—— 与 store.mjs 实现**同一份异步契约**。
//
// 为什么这样分：本地是单文件 JSON（store.mjs），云端是云数据库（本文件）。
// 路由层（api.mjs）只认接口、不认实现，所以「换存储」不需要动任何业务语义。
//
// 本环境是 PG 模式（RuntimeBackends.nosql=false），故走 app.rdb() 的 PostgREST 风格 API，
// **不是** app.database() 的文档库 API（本文档库在本环境根本不存在）。
//
// 设计取舍：
//   · **注入 db（app.rdb()），不在本文件里 import SDK** —— 于是本文件可以脱离云环境用假 db
//     跑测试（见 cloudbase.test.mjs），真实 SDK 绑定只在 cloudbase.mjs 里出现一次。
//   · 一张业务表一行，**主键即业务键**：guixu_users.user_id=userId、guixu_sessions.token=token、
//     guixu_saves/scores/active.user_id=userId —— 读一次即命中，无需 where 扫描。
//   · 形状不定的业务对象（user / save / score）整体塞进 jsonb 列 data，不为每个字段建列：
//     jsonb 保真存取 JSON，读回即原对象，客户端存档结构演进不必跟着改表。
//   · PG 语义是「查不到 = 空数组，不是错误」，故这里**不再吞异常**：真错误（权限 / 表不存在 /
//     网络）一律上抛，由 api.mjs 收成 500。旧文档库实现吞异常是不得已（各版本 SDK 对缺失文档
//     处理不一致），若照搬会把「权限没开」伪装成「没存档」，客户端接着覆盖，是真丢档。
//   · 排行榜是「全表读」，用 range + order 分页兜住 PostgREST 单次返回条数上限。
//
// 注意：jsonb 单值有大小上限（约 255MB，PostgREST 请求体另受 api.mjs 的 8MB 约束）。
// 整档 bundle 远小于此；若玩家存档逼近上限，需在写入前分片（见 server/README.md）。

import { addActiveDay } from './admin.mjs'

/** 表名（可被调用方覆盖，避免与同环境其它应用撞名）。 */
export const TABLE_NAMES = {
  users: 'guixu_users',
  sessions: 'guixu_sessions',
  saves: 'guixu_saves',
  scores: 'guixu_scores',
  active: 'guixu_active',
  mails: 'guixu_mails',
  friends: 'guixu_friends',
  channels: 'guixu_channels',
  world: 'guixu_world',
  worldHits: 'guixu_world_hits',
}

/** 单次分页拉取条数（PostgREST 单次响应有条数上限，分批取全表）。 */
const PAGE_SIZE = 1000

/** postgrest 的结果是 { data, error }：有错即抛，无错取 data。 */
function unwrap(result) {
  if (result?.error) throw result.error
  return result?.data
}

export function createCloudStore(db, { names = TABLE_NAMES } = {}) {
  const table = (name) => db.from(names[name])

  /** 按主键取单行；不存在（空数组）回 null。 */
  async function getRow(name, key, id) {
    const rows = unwrap(await table(name).select('*').eq(key, id).limit(1))
    return (Array.isArray(rows) ? rows[0] : rows) ?? null
  }

  /** 按主键 upsert 一行（存在则整体覆盖）。 */
  async function setRow(name, key, row) {
    unwrap(await table(name).upsert(row, { onConflict: key }))
  }

  /** 按主键删一行（PostgREST `.delete().eq(...)`；不存在即 no-op）。 */
  async function deleteRow(name, key, id) {
    unwrap(await table(name).delete().eq(key, id))
  }

  /**
   * 分页读全表（必须带 order，否则 range 分页顺序不稳定）。columns 可只取某几列。
   * prefix 非空时按主键前缀过滤（PostgREST `.like`，`%` 为通配）——
   * 世界 BOSS 伤害行主键是 `${cycleId}:${userId}`，只拉本期、不扫历史期。
   */
  async function readAll(name, key, columns = '*', prefix = null) {
    const rows = []
    for (let from = 0; ; from += PAGE_SIZE) {
      const base = table(name).select(columns)
      const scoped = prefix == null ? base : base.like(key, `${prefix}%`)
      const page = unwrap(
        await scoped.order(key).range(from, from + PAGE_SIZE - 1)
      )
      const list = Array.isArray(page) ? page : []
      rows.push(...list)
      if (list.length < PAGE_SIZE) break
    }
    return rows
  }

  return {
    async getUser(userId) {
      const r = await getRow('users', 'user_id', userId)
      return r?.data ?? null
    },
    async upsertUser(user) {
      await setRow('users', 'user_id', { user_id: user.userId, data: user })
    },
    /** 删除账号行（后台删除管理员用）；不存在则无事发生。 */
    async deleteUser(userId) {
      await deleteRow('users', 'user_id', userId)
    },
    async createSession(token, userId) {
      await setRow('sessions', 'token', { token, user_id: userId })
    },
    async userIdByToken(token) {
      const r = await getRow('sessions', 'token', token)
      return r?.user_id ?? null
    },
    async getSave(userId) {
      const r = await getRow('saves', 'user_id', userId)
      return r?.data ?? null
    },
    async setSave(userId, save) {
      await setRow('saves', 'user_id', { user_id: userId, data: save })
    },
    async getScore(userId) {
      const r = await getRow('scores', 'user_id', userId)
      return r?.data ?? null
    },
    async setScore(userId, score) {
      await setRow('scores', 'user_id', { user_id: userId, data: score })
    },
    /** 玩家邮箱对象 { mails: [...] }；无记录返回 null（与 getSave 同形）。 */
    async getMailbox(userId) {
      const r = await getRow('mails', 'user_id', userId)
      return r?.data ?? null
    },
    async setMailbox(userId, box) {
      await setRow('mails', 'user_id', { user_id: userId, data: box })
    },
    /** 玩家好友簿对象；无记录返回 null（与 getMailbox 同形）。 */
    async getFriendBook(userId) {
      const r = await getRow('friends', 'user_id', userId)
      return r?.data ?? null
    },
    async setFriendBook(userId, book) {
      await setRow('friends', 'user_id', { user_id: userId, data: book })
    },
    /** 频道消息对象 { messages: [...] }，主键 channel_id（world / dm:甲|乙）。 */
    async getChannel(channelId) {
      const r = await getRow('channels', 'channel_id', channelId)
      return r?.data ?? null
    },
    async setChannel(channelId, data) {
      await setRow('channels', 'channel_id', { channel_id: channelId, data })
    },
    /**
     * 世界 BOSS 全服共享行（单行，key='current'）：本期锚定境界 / 击败时刻 / 在线数。
     * 形状 { cycleId, bossId, anchorTier, onlineCount, startedAt, defeatedAt }；无记录返回 null。
     */
    async getWorldRow(key = 'current') {
      const r = await getRow('world', 'key', key)
      return r?.data ?? null
    },
    async setWorldRow(key, data) {
      await setRow('world', 'key', { key, data })
    },
    /**
     * 世界 BOSS 单人伤害行（key = `${cycleId}:${userId}`）。
     * 形状 { userId, name, damage, attempts, lastAt }；无记录返回 null。
     * 每人每期独立一行，玩家各写各的行，天然避开共享行的读改写竞争。
     */
    async getWorldHit(hitKey) {
      const r = await getRow('worldHits', 'key', hitKey)
      return r?.data ?? null
    },
    async setWorldHit(hitKey, data) {
      await setRow('worldHits', 'key', { key: hitKey, data })
    },
    /** 本期全服伤害行（伤害榜 / 总伤害用）：按主键前缀只拉本期。 */
    async listWorldHits(cycleId) {
      const rows = await readAll('worldHits', 'key', '*', `${cycleId}:`)
      return rows.map((r) => r?.data).filter(Boolean)
    },
    /** 全表成绩 → { userId: { name, towerFloor, power, realmIdx } }（键取 user_id 列）。 */
    async allScores() {
      const map = {}
      for (const row of await readAll('scores', 'user_id')) {
        if (row?.user_id == null) continue
        map[row.user_id] = row.data
      }
      return map
    },
    async getActive(userId) {
      const r = await getRow('active', 'user_id', userId)
      // active_at 是 bigint：PostgREST 可能回 number 也可能回字符串，统一转数值再判有效。
      // 注意不能写 Number.isFinite(r?.active_at) —— null 会被转成 0 冒充「刚刚活跃」。
      if (r?.active_at == null) return null
      const t = Number(r.active_at)
      return Number.isFinite(t) ? t : null
    },
    async setActive(userId, ts) {
      await setRow('active', 'user_id', { user_id: userId, active_at: ts })
    },
    /** 全量账号快照（运营统计用）：userId → 账号对象（账号对象在 data jsonb 里） */
    async allUsers() {
      const map = {}
      for (const row of await readAll('users', 'user_id')) {
        if (row?.user_id == null || row.data == null) continue
        map[row.user_id] = row.data
      }
      return map
    },
    /** 全量活跃时刻快照（运营统计用）。active_at 是 bigint，可能回字符串，统一转数值。 */
    async allActive() {
      const map = {}
      for (const row of await readAll('active', 'user_id')) {
        if (row?.user_id == null || row.active_at == null) continue
        const t = Number(row.active_at)
        if (Number.isFinite(t)) map[row.user_id] = t
      }
      return map
    },
    /**
     * 有云存档的账号数。**只取主键列** —— saves.data 是整档 bundle（可达 MB 级），
     * 为了数个数把全表存档拉下来会把云函数内存和流量打爆。
     */
    async countSaves() {
      return (await readAll('saves', 'user_id', 'user_id')).length
    },
    /**
     * 全量云存档快照（运营后台「全服发奖」用）：userId → { bundle, savedAt }。
     *
     * ⚠️ 与 countSaves 相反，这里**必须把整档拉下来**（改档要拿到内容）——
     * 是全表最大的一次读，只在后台点「全服发奖」时发生，不进任何玩家路径。
     * 玩家规模再上一档时应改为「发奖投递表 + 客户端领取」，而不是继续全表扫。
     */
    async allSaves() {
      const map = {}
      for (const row of await readAll('saves', 'user_id')) {
        if (row?.user_id == null || row.data == null) continue
        map[row.user_id] = row.data
      }
      return map
    },
    /**
     * 记一笔「今天活跃过」。
     *
     * 与 setActive 分工明确：setActive 动的是「最后活跃时刻」，它是离线结算的计息起点，
     * 绝不能因为一次登录就被推到当下（否则结算窗口被清零，玩家白挂机）。
     * 本方法只往账号的 activeDays 里落一天，不碰 active_at。
     */
    async markActiveDay(userId, day) {
      const user = await this.getUser(userId)
      if (!user) return
      const prev = Array.isArray(user.activeDays) ? user.activeDays : []
      if (prev.includes(day)) return // 今天已记过，不必再写一次
      // 整行覆盖（data 是完整账号对象）：云端 upsert 是「给哪列写哪列」，
      // 只传 data 会让同行的其它列保持原值，故这里把整个账号对象带上。
      await setRow('users', 'user_id', { user_id: userId, data: { ...user, activeDays: addActiveDay(prev, day) } })
    },
  }
}
