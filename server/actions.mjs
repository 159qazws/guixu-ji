// 服务端权威动作裁定（P3）。
//
// 与结算同一条思路：**游戏规则只有一份** —— 服务端不重写任何玩法公式，而是把
// 客户端那套 store / core 服务在 Node 里就地启起来（见 settle.mjs 的 createEnv），
// 直接调同一批函数，再把改动过的分片回吐给客户端。
//
// 为什么能这么做：
//   · 动作的真实入口（突破/转世/坊市/背包/宗门/BOSS）都在 src/core/*，它们只依赖
//     `useX()` store —— createEnv 已把整套 store 实例化并灌好档；
//   · 那些函数里的「随机」全部经 utils/random，未传种子时用 Math.random 播种；
//     「时钟」用 Date.now —— 本模块在同步执行期把这两者按 (seed, now) 钉死，
//     于是**任何动作都变成可复现的纯过程**，无需改动 core 一行。
//
// 纪律：
//   · 只认白名单（REGISTRY）；不在表里的 action 一律 unknown_action，绝不反射调用；
//   · 每个动作**显式声明**它会改哪些分片，只回吐这些分片（避免把客户端尚未迁移的
//     本地改动冲掉 —— 过渡期的安全阀）；
//   · 回写集合再与 WRITABLE_SHARDS 求交（ui / settings 这类设备本地分片永不由服务端写）；
//   · 一次请求一个全新 Pinia，互不串味。
import { createEnv, serializeShards, WRITABLE_SHARDS } from './settle.mjs'
import { mulberry32 } from '@/utils/random'
import { SEASON_EXP_BY_ACTION } from '@/data/season'

/**
 * 时间产出会碰到的分片（与 src/core/tick.ts 的 advanceProduction 一一对应）。
 *
 * 每次动作裁定**先**把产出推进到当下、再跑动作，回吐时也要把这些分片一并带上 ——
 * 否则动作回吐的 resources/cultivation 是一份「停在上一拍」的档，客户端落盘时
 * 会把这段本地预测的产出一并倒扣（P4 要解决的正是这件事）。
 */
export const ADVANCE_SHARDS = [
  'game', 'player', 'resources', 'inventory', 'dongfu', 'cultivation', 'lore',
  'sect', 'companions', 'adventure', 'market', 'activities', 'daily',
]

/**
 * 动作白名单。每个条目：
 *   shards —— 该动作可能改写的分片（服务端只回吐这些）
 *   run    —— (byId, params, ctx) => result；纯同步，内部只调游戏既有函数
 *
 * 表本身就是「服务端认可玩家能做哪些事」的清单；新增动作必须在此登记。
 */
function buildRegistry(mods) {
  // ⚠️ 必须用**无原型对象**：普通字面量的 registry['constructor'] / ['__proto__']
  // 会命中原型链上的函数 —— 那等于开了一个反射调用任意函数名的口子。
  const reg = Object.create(null)
  Object.assign(reg, {
    // —— 纯时间推进（客户端定期对账用；产出本身由 runAction 统一先推进）——
    'engine.advance': {
      shards: [],
      run: () => true,
    },
    // —— 突破 / 渡劫 ——
    'player.breakthrough': {
      shards: ['resources', 'player', 'cultivation', 'game'],
      run: () => mods.breakthrough.attemptBreakthrough(),
    },
    // —— 兵解转世 ——
    'player.reincarnate': {
      shards: ['game', 'player', 'resources', 'inventory', 'cultivation', 'dongfu', 'adventure', 'market', 'companions', 'sect', 'lore', 'marrow'],
      run: (_byId, p) => mods.reincarnation.confirmReincarnation(String(p.talentId ?? '')),
    },

    // —— 坊市 ——
    'market.ensure': {
      shards: ['market'],
      run: (byId, _p, ctx) => byId.market().ensure(ctx.now),
    },
    'market.buy': {
      shards: ['market', 'resources', 'inventory', 'companions', 'game'],
      run: (byId, p) => byId.market().buy(String(p.key ?? '')),
    },
    'market.pawn': {
      shards: ['market', 'resources', 'game'],
      run: (byId, p, ctx) => byId.market().pawnDeal(Number(p.yueli ?? 0), ctx.now),
    },

    // —— 背包 ——
    'inventory.equip': {
      shards: ['inventory'],
      run: (byId, p) => byId.inventory().equip(String(p.uid ?? '')),
    },
    'inventory.unequip': {
      shards: ['inventory'],
      run: (byId, p) => byId.inventory().unequip(String(p.slot ?? '')),
    },
    'inventory.usePill': {
      shards: ['inventory', 'game', 'cultivation', 'player', 'resources'],
      run: (_byId, p) => mods.pillService.usePill(String(p.pillId ?? '')),
    },

    // —— 宗门 ——
    'sect.join': {
      shards: ['sect', 'game'],
      run: (_byId, p) => mods.sectService.joinSect(String(p.id ?? '')),
    },
    'sect.leave': {
      shards: ['sect'],
      run: () => mods.sectService.leaveSect(),
    },
    'sect.donate': {
      shards: ['sect', 'resources', 'game'],
      run: (_byId, p, ctx) => mods.sectService.donateStone(Number(p.stone ?? 0), ctx.now),
    },
    'sect.redeem': {
      shards: ['sect', 'cultivation', 'inventory', 'companions', 'game'],
      run: (_byId, p) => mods.sectService.redeemReward(String(p.rewardId ?? '')),
    },
    'sect.claimPoint': {
      shards: ['sect', 'game'],
      run: (_byId, p) => mods.sectService.claimPoint(String(p.regionId ?? '')),
    },
    'sect.abandonPoint': {
      shards: ['sect'],
      run: (_byId, p) => mods.sectService.abandonPoint(String(p.regionId ?? '')),
    },

    // —— BOSS ——
    'boss.fight': {
      shards: ['bosses', 'resources', 'inventory', 'game'],
      run: (_byId, p, ctx) => mods.bossBattle.fightBoss(String(p.id ?? ''), undefined, ctx.now),
    },
    // —— 世界 BOSS（全服合力讨伐）——
    // 单人那场战斗走 runWorldBossFight；血条 / 伤害榜 / 次数账是**全服账**，
    // 落在 guixu_world(_hits) 两张表，故本动作除玩家分片外还要读写 store（ctx.store）。
    'worldboss.challenge': {
      shards: ['game', 'resources', 'companions'],
      run: (byId, _p, ctx) => mods.worldboss.challengeWorldBoss({
        store: ctx.store,
        byId,
        userId: ctx.userId,
        name: ctx.name,
        now: ctx.now,
      }),
    },

    // —— 赛季通行证（P1 运营系统）——
    // 领取改 season 分片（记已领），奖励由服务端经**服务端邮箱**投递（不碰存档分片 mail）。
    'season.claim': {
      shards: ['season'],
      run: (byId, p, ctx) => mods.season.claimSeason({
        store: ctx.store,
        byId,
        userId: ctx.userId,
        params: p,
        now: ctx.now,
      }),
    },
    // 购高级通行证：mock 付费（凭据非空即过），改 season 分片。
    'season.buyPass': {
      shards: ['season'],
      run: (byId, p, ctx) => mods.season.buySeasonPass({ byId, params: p, now: ctx.now }),
    },
    // 领战令任务：达成即经 accrue（SEASON_EXP_BY_ACTION 唯一映射）折算经验、记已领 id，改 season 分片。
    'season.taskClaim': {
      shards: ['season'],
      run: (byId, p, ctx) => mods.season.claimSeasonTask({ byId, params: p, now: ctx.now }),
    },
  })
  return reg
}

let modsPromise = null
function loadMods() {
  if (!modsPromise) {
    modsPromise = Promise.all([
      import('@/core/tick'),
      import('@/core/breakthrough'),
      import('@/core/reincarnation'),
      import('@/core/pillService'),
      import('@/core/sectService'),
      import('@/core/bossBattle'),
      import('./worldboss.mjs'),
      import('./season.mjs'),
    ]).then(([tick, breakthrough, reincarnation, pillService, sectService, bossBattle, worldboss, season]) => ({
      tick, breakthrough, reincarnation, pillService, sectService, bossBattle, worldboss, season,
    }))
  }
  return modsPromise
}

let mods = null
let registry = null
async function getMods() {
  if (!mods) mods = await loadMods()
  return mods
}
async function getRegistry() {
  if (!registry) registry = buildRegistry(await getMods())
  return registry
}

/** 白名单动作 id（供接口层回执与文档使用） */
export async function actionIds() {
  return Object.keys(await getRegistry())
}

/**
 * 把随机与时钟钉死，让「未传种子的 createRandom」与「裸 Date.now」都变确定。
 * 只在动作**同步执行期**生效（返回的 restore 立即在 finally 里调用），不跨 await。
 */
function pinDeterminism(now, seed) {
  const origRandom = Math.random
  const origNow = Date.now
  const rnd = mulberry32((seed >>> 0) || 1)
  Math.random = rnd
  Date.now = () => now
  return () => {
    Math.random = origRandom
    Date.now = origNow
  }
}

/** 结果里可能夹带 undefined / 类实例，统一过一遍 JSON 保证可回吐 */
function jsonSafe(v) {
  try {
    return JSON.parse(JSON.stringify(v ?? null))
  } catch {
    return null
  }
}

/** 从服务端这一趟跑出来的 ui store 里抄出「一次性反馈」，交给客户端原样呈现 */
function captureFeedback(byId) {
  if (typeof byId.ui !== 'function') return null
  const ui = byId.ui()
  const tones = ['info', 'good', 'bad']
  return {
    toasts: Array.isArray(ui.toasts)
      ? ui.toasts.map((t) => ({ text: String(t?.text ?? ''), tone: tones.includes(t?.tone) ? t.tone : 'info' }))
      : [],
    breakthrough: jsonSafe(ui.breakthrough),
    battleReplay: jsonSafe(ui.battleReplay),
    reincarnation: jsonSafe(ui.reincarnation),
    deathDialog: !!ui.deathDialog,
    settlement: jsonSafe(ui.settlement),
  }
}

/**
 * 服务端裁定一个动作。
 * @param {object} o
 * @param {Record<string,string>} o.shards  权威存档分片
 * @param {string} o.action                 动作 id（必须在白名单内）
 * @param {object} [o.params]               动作参数（字符串/数字，按各动作约定）
 * @param {number} o.now                    服务端时钟（ms）
 * @param {number} o.seed                   可复现随机种子（同输入必得同结果）
 * @param {number} [o.dt]                   距上次活跃的秒数（产出推进量；≤0 不推进）
 * @param {object} [o.store]                服务端存储句柄（少数动作要读写**全服表**，如世界 BOSS）
 * @param {string} [o.userId]               账号 id（服务端可信，不取客户端参数）
 * @param {string} [o.name]                 账号展示名（同上）
 * @returns {Promise<{ ok:boolean, reason?:string, result?:unknown, shards?:Record<string,string>, feedback?:object }>}
 */
export async function runAction({ shards, action, params, now, seed, dt = 0, store = null, userId = '', name = '' }) {
  const reg = await getRegistry()
  const spec = reg[action]
  // 不在白名单：明确拒绝，绝不反射调用任意函数名
  if (!spec) return { ok: false, reason: 'unknown_action' }

  const { defs } = await createEnv(shards)
  const byId = Object.fromEntries(defs)

  let result
  const advanced = dt > 0
  /** 动作本身声明之外、因顺带结算而改动到的分片（如赛季经验入账的 season） */
  const extraShards = []
  const restore = pinDeterminism(now, seed)
  try {
    // ① 时间产出推进到当下（quiet：一次性 UI 反馈一律不产生，交客户端本地预测去报）
    if (advanced) (await getMods()).tick.advanceProduction(dt, now, true)
    // ② 动作本身（多数动作是同步纯过程；世界 BOSS 那类要读写全服表，是异步的 ——
    //    统一 await，顺带让 pinDeterminism 的钉死覆盖到整段异步过程）
    result = await spec.run(byId, params ?? {}, { now, seed, dt, store, userId, name })
    // ③ 赛季经验：凡登记过经验映射的动作，裁定时顺带计入赛季进度（同一份分片回吐）。
    //    经验映射表是**唯一来源**（data/season 的 SEASON_EXP_BY_ACTION），服务端不另立动作名。
    if (typeof byId.season === 'function' && SEASON_EXP_BY_ACTION[action]) {
      if (byId.season().accrue(action, now) > 0) extraShards.push('season')
    }
  } catch (e) {
    return { ok: false, reason: e instanceof Error && e.message ? e.message : 'action_failed' }
  } finally {
    restore()
  }

  const ids = [...new Set([...ADVANCE_SHARDS, ...spec.shards, ...extraShards])].filter((s) => WRITABLE_SHARDS.includes(s))
  const all = serializeShards(shards, defs, ids)
  const changed = {}
  for (const id of ids) if (all[id] !== undefined) changed[id] = all[id]

  return { ok: true, result: jsonSafe(result), shards: changed, feedback: captureFeedback(byId), advanced }
}
