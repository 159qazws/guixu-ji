// 存档校验和:对「分片键 + 原始分片文本」做确定性摘要。
//
// 为什么要自己算而不是直接 JSON.stringify 整个包:
//   · 分片值是已经序列化好的 JSON 字符串,原样保留才能保证「导出的档 = 本机字节」;
//   · 对象键顺序在不同引擎/手改档里可能不同,先按 key 排序,避免同内容不同校验和;
//   · 只做完整性校验,不做签名 —— 单机游戏没有可信密钥,校验和防的是「传坏了/改坏了」,
//     不是防作弊;这点写清楚,避免后来人把它当安全机制。
//
// 算法选 FNV-1a 32 位:纯 JS、无依赖、几十毫秒内算完几 MB,碰撞概率对「坏档检测」足够。

export const CHECKSUM_PREFIX = 'fnv1a-'

/** 规范化分片文本(键升序、以 NUL 分隔),供摘要与调试复用 */
export function canonicalShards(shards: Record<string, string>): string {
  return Object.keys(shards)
    .sort()
    .map((k) => `${k}\u0000${shards[k] ?? ''}`)
    .join('\u0000')
}

export function checksumShards(shards: Record<string, string>): string {
  const text = canonicalShards(shards)
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    // Math.imul 保证 32 位乘法不丢精度(普通 * 会先转 double)
    h = Math.imul(h, 0x01000193)
  }
  return CHECKSUM_PREFIX + (h >>> 0).toString(16).padStart(8, '0')
}

/** 只接受「每个值都是字符串」的分片表;其余一律视为不可校验 */
export function isChecksummableShards(v: unknown): v is Record<string, string> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false
  return Object.values(v).every((x) => typeof x === 'string')
}
