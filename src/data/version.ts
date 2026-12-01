// 三层版本号(长线运营的地基)。
//
// 与 data/ruleset.ts 的分工:
//   · ruleset.ts 管「**战斗规则**纪元」—— 道痕记的是「当年按什么规则打的」;
//   · 本文件管「**发布**版本」—— 内容能不能被本客户端加载、按版本门过滤。
//
// 三层:
//   · CLIENT_VERSION   客户端包版本(编译进包,随发版走);
//   · CONTENT_VERSION  内容版本(云侧内容包版本,可热更);
//   · 内容条目各自带 minClientVersion —— 比本客户端新的内容不过载(老客户端安全)。
//
// 版本比较复用 ruleset.ts 的点号分段比较器(19.0 < 19.5 < 20.0),不另造一套。

import { rulesetBefore } from './ruleset'

/** 客户端包版本(与 package.json 的 version 同口径;发小版本时改这里) */
export const CLIENT_VERSION = '1.0.0'

/** 内置内容包的基准版本(远程内容包在此基础上做增量) */
export const CONTENT_VERSION = '1.0.0'

/** a 的版本是否 ≥ b(同一套点号分段比较) */
export function versionGte(a: string, b: string): boolean {
  return !rulesetBefore(a, b)
}

/**
 * 内容条目能否被本客户端加载:
 *   · 未声明 minClientVersion → 可加载(内置内容默认如此);
 *   · 声明了 → CLIENT_VERSION ≥ minClientVersion 才可加载。
 */
export function contentLoadable(minClientVersion: string | undefined, client = CLIENT_VERSION): boolean {
  if (!minClientVersion) return true
  return versionGte(client, minClientVersion)
}
