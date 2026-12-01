// 云存档写入策略（纯函数，便于单测）。
//
// 冲突规则：只认**客户端声明的基准版本** baseStamp（= 客户端最后一次见到的服务端 savedAt）。
// 若服务端现存档比它新（existing.savedAt > baseStamp），说明期间有人动过云档，判为冲突且不覆盖，
// 由客户端决定是拉回服务端档还是（玩家明确要求时）强推。
//
// 为什么不再拿客户端传的 savedAt 比：客户端时钟偏差会让版本排序错乱 ——
// 手机时钟偏慢时，服务端刚写下的一笔都比它「新」，于是正常上推永远被拒、退化成服务端胜覆盖，
// 玩家体感就是「莫名其妙回档」。客户端时间戳从此不参与排序，写档一律用服务端时钟。
//
// baseStamp 缺省 / 非有限值 = 不判冲突（强制覆盖）。
export function decideSavePut(existing, baseStamp) {
  if (!Number.isFinite(baseStamp)) return { conflict: false }
  if (existing && Number.isFinite(existing.savedAt) && existing.savedAt > baseStamp) {
    return { conflict: true, serverSavedAt: existing.savedAt }
  }
  return { conflict: false }
}

// 存档体积（UTF-8 字节数）。
export function bundleSize(bundle) {
  return Buffer.byteLength(JSON.stringify(bundle ?? null), 'utf8')
}

/**
 * 从云存档里读玩家**自定义道号**（存档分片 `player` 里的 `name`）。
 *
 * 为什么要从存档里读：玩家的道号只存在客户端存档，账号行里没有；
 * 而世界频道 / 好友 / 检索 / 赠礼这些**服务端展示名**此前取的是登录档案昵称
 * （TapTap 未设昵称就是「TapTap 用户」），跟游戏里看到的对不上。
 * 与 settle.mjs 的 `shardLastActiveAt` 同一手法：存档即客户端自报，读出来只用于展示。
 *
 * 返回**原始**字符串（可能含控制字符 / 超长），由调用方 cleanName 收口 ——
 * 本模块保持零依赖，不 import 社交模块。
 */
export function playerNameOf(bundle) {
  try {
    const shards = bundle && typeof bundle === 'object' ? bundle.shards : null
    if (!shards || typeof shards !== 'object') return ''
    const raw = shards.player
    if (typeof raw !== 'string' || !raw) return ''
    const p = JSON.parse(raw)
    return p && typeof p.name === 'string' ? p.name : ''
  } catch {
    return ''
  }
}
