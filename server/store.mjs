// 单文件 JSON 持久化层（本地开发 / 测试用；生产走 cloudStore.mjs 的云数据库）。
//
// 设计要点：
//   - 全部数据放在一个 JSON 文件里（users/sessions/saves/scores），够本地联调用。
//   - 落盘采用「写临时文件 + rename」保证原子性：rename 在同一分区上是原子操作，
//     进程被打断也不会留下半截 JSON。
//   - 目录不存在时自动创建。
//   - **接口一律 async**：云数据库（cloudStore.mjs）是异步的，两者实现同一份契约
//     （getUser/upsertUser/createSession/userIdByToken/getSave/setSave/getScore/setScore/
//     allScores/getActive/setActive/allUsers/allActive/countSaves/markActiveDay），
//     路由层只 `await` 接口，不关心背后是文件还是云库。
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { addActiveDay } from './admin.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))

// 默认库文件位置：server/data/db.json
export const DEFAULT_DB_PATH = join(HERE, 'data', 'db.json')

function emptyDb() {
  // active：userId -> 服务端自己记录的「上次活跃时刻」（服务端时钟）。
  // 离线结算的 lastActiveAt 只认它，绝不采信客户端自报的时长。
  // mails：userId -> 邮箱对象 { mails: [...] }，与 saves 同构（整对象进 data）。
  // friends：userId -> 好友簿对象 { friends, incoming, outgoing, giftDay, giftCount }。
  // channels：channelId -> 频道消息 { messages: [...] }（world / dm:甲|乙）。
  // world：全服共享行（世界 BOSS 本期锚定/击败状态），key='current' 单行。
  // worldHits：`${cycleId}:${userId}` -> 世界 BOSS 个人伤害行。
  return {
    users: {}, sessions: {}, saves: {}, scores: {}, active: {},
    mails: {}, friends: {}, channels: {}, world: {}, worldHits: {},
  }
}

export function createStore(dbPath = DEFAULT_DB_PATH) {
  mkdirSync(dirname(dbPath), { recursive: true })

  // 读不到 / 解析失败都当空库处理，避免坏档把服务打挂。
  let db = (() => {
    try {
      const parsed = JSON.parse(readFileSync(dbPath, 'utf8'))
      return { ...emptyDb(), ...parsed }
    } catch {
      return emptyDb()
    }
  })()

  function persist() {
    const tmp = `${dbPath}.tmp`
    writeFileSync(tmp, JSON.stringify(db), 'utf8')
    renameSync(tmp, dbPath)
  }

  return {
    dbPath,
    async getUser(userId) {
      return db.users[userId] ?? null
    },
    async upsertUser(user) {
      db.users[user.userId] = user
      persist()
    },
    /** 删除账号行（后台删除管理员用）；不存在则无事发生。 */
    async deleteUser(userId) {
      if (!(userId in db.users)) return
      delete db.users[userId]
      persist()
    },
    async createSession(token, userId) {
      db.sessions[token] = userId
      persist()
    },
    async userIdByToken(token) {
      return db.sessions[token] ?? null
    },
    async getSave(userId) {
      return db.saves[userId] ?? null
    },
    async setSave(userId, save) {
      db.saves[userId] = save
      persist()
    },
    async getScore(userId) {
      return db.scores[userId] ?? null
    },
    async setScore(userId, score) {
      db.scores[userId] = score
      persist()
    },
    /** 玩家邮箱对象 { mails: [...] }；无记录返回 null */
    async getMailbox(userId) {
      return db.mails[userId] ?? null
    },
    async setMailbox(userId, box) {
      db.mails[userId] = box
      persist()
    },
    /** 玩家好友簿对象 { friends, incoming, outgoing, giftDay, giftCount }；无记录返回 null */
    async getFriendBook(userId) {
      return db.friends[userId] ?? null
    },
    async setFriendBook(userId, book) {
      db.friends[userId] = book
      persist()
    },
    /** 频道消息对象 { messages: [...] }（world / dm:甲|乙）；无记录返回 null */
    async getChannel(channelId) {
      return db.channels[channelId] ?? null
    },
    async setChannel(channelId, data) {
      db.channels[channelId] = data
      persist()
    },
    /**
     * 世界 BOSS 全服共享行（单行，key='current'）。
     * 形状 { cycleId, bossId, anchorTier, onlineCount, startedAt, defeatedAt }；无记录返回 null。
     */
    async getWorldRow(key = 'current') {
      return db.world[key] ?? null
    },
    async setWorldRow(key, data) {
      db.world[key] = data
      persist()
    },
    /** 世界 BOSS 单人伤害行（key = `${cycleId}:${userId}`）；无记录返回 null */
    async getWorldHit(hitKey) {
      return db.worldHits[hitKey] ?? null
    },
    async setWorldHit(hitKey, data) {
      db.worldHits[hitKey] = data
      persist()
    },
    /** 本期全服伤害行（伤害榜 / 总伤害用）：按主键前缀只取本期。 */
    async listWorldHits(cycleId) {
      const prefix = `${cycleId}:`
      return Object.entries(db.worldHits)
        .filter(([k]) => k.startsWith(prefix))
        .map(([, v]) => v)
    },
    async allScores() {
      return db.scores
    },
    /** 服务端记录的上次活跃时刻（服务端时钟）；无记录返回 null */
    async getActive(userId) {
      const t = db.active[userId]
      return Number.isFinite(t) ? t : null
    },
    async setActive(userId, ts) {
      db.active[userId] = ts
      persist()
    },
    /** 全量账号快照（运营统计用）：userId → 账号对象 */
    async allUsers() {
      return { ...db.users }
    },
    /** 全量活跃时刻快照（运营统计用）：userId → 最后活跃时刻 */
    async allActive() {
      return { ...db.active }
    },
    /** 有云存档的账号数（= 真进过游戏跑过落盘的人数） */
    async countSaves() {
      return Object.keys(db.saves).length
    },
    /**
     * 全量云存档快照（运营后台「全服发奖」用）：userId → { bundle, savedAt }。
     *
     * 与 countSaves 的分工：数个数只取键，发奖必须拿到整档才能改。
     * 本地 JSON 库本来就是整库读进内存，这里只是浅拷贝一层。
     */
    async allSaves() {
      return { ...db.saves }
    },
    /**
     * 记一笔「今天活跃过」。
     *
     * 与 setActive 分工明确：setActive 动的是「最后活跃时刻」，它是离线结算的计息起点，
     * 绝不能因为一次登录就被推到当下（否则结算窗口被清零，玩家白挂机）。
     * 本方法只往账号的 activeDays 里落一天，不碰 active_at。
     */
    async markActiveDay(userId, day) {
      const user = db.users[userId]
      if (!user) return
      const prev = Array.isArray(user.activeDays) ? user.activeDays : []
      if (prev.includes(day)) return // 今天已记过，不必再落盘
      user.activeDays = addActiveDay(prev, day)
      persist()
    },
  }
}
