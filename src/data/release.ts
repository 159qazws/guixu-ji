// 客户端版本闸:服务端下发「最低可用版本 / 最新版本」,客户端启动时比对。
//
// 两份版本号存在运营后台的保留行里(release 字段),改完即时生效,不用重新发版。
// 判定口径只有两条,不掺其它条件:
//   · 本机 < 最低版本 => force,必须更新,游戏不点火;
//   · 最低版本 ≤ 本机 < 最新版本 => hint,只提示一次(按 latest 记已读)。
// 服务端与客户端共用本模块,避免两边各写一套比较规则。

import { versionGte } from './version'

export interface ReleaseConfig {
  /** 最低可用客户端版本:低于它强制更新 */
  minClientVersion: string
  /** 最新客户端版本:低于它提示一次(不低于最低版本时) */
  latestClientVersion: string
  /** 更新说明(可选,后台填) */
  note: string
  /** 下载/商店地址(可选;H5 留空则只提供「重新进入」) */
  url: string
}

/** 服务端 GET /api/version 的回执:配置 + 针对本次请求版本的判定 */
export interface ReleaseInfo extends ReleaseConfig {
  /** 客户端自报版本(未带或非法时为空串) */
  client: string
  /** 低于最低版本:必须更新 */
  force: boolean
  /** 低于最新版本:提示一次 */
  hint: boolean
}

export const DEFAULT_RELEASE: ReleaseConfig = {
  minClientVersion: '1.0.0',
  latestClientVersion: '1.0.0',
  note: '',
  url: ''
}

/** 本客户端的版本号(发版时随包更新;服务端按它比对上下限) */
export const CLIENT_VERSION = '1.0.0'

const VERSION_RE = /^\d+(\.\d+){0,3}$/
const NOTE_MAX = 200
const URL_MAX = 300

/** 点号分段版本号(1 / 1.0 / 1.0.0 / 1.0.0.1);不合法返回 false */
export function isVersionString(v: unknown): v is string {
  return typeof v === 'string' && VERSION_RE.test(v.trim())
}

/** 存进库 / 对外公开前的清洗:非法版本号回落默认值,文本裁长 */
export function normalizeRelease(raw: unknown): ReleaseConfig {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  return {
    minClientVersion: isVersionString(src.minClientVersion) ? src.minClientVersion.trim() : DEFAULT_RELEASE.minClientVersion,
    latestClientVersion: isVersionString(src.latestClientVersion)
      ? src.latestClientVersion.trim()
      : DEFAULT_RELEASE.latestClientVersion,
    note: typeof src.note === 'string' ? src.note.slice(0, NOTE_MAX) : '',
    url: typeof src.url === 'string' ? src.url.trim().slice(0, URL_MAX) : ''
  }
}

/**
 * 后台提交时的严格校验:非法版本号 / 非法 URL 一律报错,不静默回落。
 * 回 { release } 或 { error } —— 后者直接变成 400 文案。
 */
export function validateRelease(raw: unknown): { release: ReleaseConfig; error?: string } {
  if (!raw || typeof raw !== 'object') return { release: DEFAULT_RELEASE, error: '缺少版本配置' }
  const src = raw as Record<string, unknown>
  if (!isVersionString(src.minClientVersion)) return { release: DEFAULT_RELEASE, error: '最低可用版本格式应为 1.0.0' }
  if (!isVersionString(src.latestClientVersion)) return { release: DEFAULT_RELEASE, error: '最新版本格式应为 1.0.0' }
  const release = normalizeRelease(src)
  if (!versionGte(release.latestClientVersion, release.minClientVersion)) {
    return { release: DEFAULT_RELEASE, error: '最新版本不能低于最低可用版本' }
  }
  if (release.url && !/^https?:\/\//i.test(release.url)) {
    return { release: DEFAULT_RELEASE, error: '下载地址只支持 http(s) 链接' }
  }
  return { release }
}

/** 按客户端自报版本给出两条判定(非法版本号不判,一律放行) */
export function releaseCheck(clientVersion: string, release: ReleaseConfig): { force: boolean; hint: boolean } {
  if (!isVersionString(clientVersion)) return { force: false, hint: false }
  const client = clientVersion.trim()
  return {
    force: !versionGte(client, release.minClientVersion),
    hint: !versionGte(client, release.latestClientVersion)
  }
}
