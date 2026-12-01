// TapTap 扫码登录服务（v4 官方流程）。
//
// 两种模式：
//   - mock：未配置 TAPTAP_CLIENT_ID（或显式 TAPTAP_MODE=mock）时启用。不走网络，
//     /device 返回假 deviceCode，/poll 首次即 ok 且返回确定性假用户，便于本地端到端联调。
//   - tap：真实调用 accounts.tapapis.cn 取设备码 → 轮询换 token → 签 MAC 取用户资料。
//
// 该模块只负责「拿到用户」，落库/签发会话由 auth.mjs + 调用方处理。
import { createHash } from 'node:crypto'
import { buildMacAuth, makeNonce } from './taptapMac.mjs'

const DEVICE_CODE_URL = 'https://accounts.tapapis.cn/oauth2/v1/device/code'
const TOKEN_URL = 'https://accounts.tapapis.cn/oauth2/v1/token'
const PROFILE_HOST = 'open.tapapis.cn'
const PROFILE_PORT = 443
// 小游戏一键登录：客户端 tap.login 拿到的一次性 code 在此换成 openid。
// 官方小游戏文档「服务端 → 登录 → jscode2session」；国际站同路径，域名换 .com。
const CODE2SESSION_URL = 'https://cloud-miniapp.tapapis.cn/auth/v1/jscode2session'

// mock 与 tap 的判定：没有 clientId（或强制 mock）就走 mock。
export function resolveMode(clientId, mode) {
  return clientId && mode !== 'mock' ? 'tap' : 'mock'
}

// mock 模式下由 deviceCode 确定性派生假用户。
function mockUser(deviceCode) {
  const h = createHash('sha256').update(`guixuji:tap:${deviceCode}`).digest('hex')
  return {
    userId: `tap_${h.slice(0, 16)}`,
    profile: {
      name: `道友·${h.slice(0, 4)}`,
      avatar: `https://mock.tapapis.cn/avatar/${h.slice(0, 8)}.png`,
    },
  }
}

// 容器内一键登录的 mock：同一 code 必得同一账号，与 mockUser 同一手法。
function mockMiniUser(code) {
  const h = createHash('sha256').update(`guixuji:tapmini:${code}`).digest('hex')
  return {
    userId: `tapmini_${h.slice(0, 16)}`,
    profile: {
      name: `道友·${h.slice(0, 4)}`,
      avatar: `https://mock.tapapis.cn/avatar/${h.slice(0, 8)}.png`,
    },
  }
}

function formPost(fetchImpl, url, params) {
  return fetchImpl(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params).toString(),
  })
}

async function readJson(res) {
  try {
    return await res.json()
  } catch {
    return null
  }
}

export function createTapService({ clientId, secret, minigameAppId, mode, fetchImpl = globalThis.fetch, now = Date.now } = {}) {
  const effectiveMode = resolveMode(clientId, mode)

  if (effectiveMode === 'mock') {
    // mock 下自增计数器，生成可预测的 deviceCode，同时记住已下发的码。
    let seq = 0
    const issued = new Set()

    return {
      mode: 'mock',
      async requestDevice() {
        seq += 1
        const deviceCode = `mock-device-${String(seq).padStart(4, '0')}`
        issued.add(deviceCode)
        return {
          deviceCode,
          qrcodeUrl: `https://mock.tapapis.cn/qr/${deviceCode}`,
          interval: 2,
          expiresIn: 300,
        }
      },
      async pollDevice(deviceCode) {
        // 已下发的码首次 poll 即 ok；未知码视为过期。
        if (!issued.has(deviceCode)) return { status: 'expired' }
        return { status: 'ok', user: mockUser(deviceCode) }
      },
      // 容器内一键登录：本地联调时同一 code 必得同一账号，不触发任何网络。
      async tapMiniLogin(code) {
        if (typeof code !== 'string' || !code) return null
        return mockMiniUser(code)
      },
    }
  }

  return {
    mode: 'tap',
    async requestDevice() {
      const res = await formPost(fetchImpl, DEVICE_CODE_URL, {
        client_id: clientId,
        response_type: 'device_code',
        scope: 'public_profile',
      })
      // 响应体形如 { data: {...}, now, success }
      const payload = await readJson(res)
      const data = payload?.data ?? {}
      if (!data.device_code) throw new Error('tap_device_code_failed')
      return {
        deviceCode: data.device_code,
        qrcodeUrl: data.qrcode_url,
        interval: data.interval ?? 2,
        expiresIn: data.expires_in ?? 300,
      }
    },
    async pollDevice(deviceCode) {
      const res = await formPost(fetchImpl, TOKEN_URL, {
        grant_type: 'device_token',
        client_id: clientId,
        secret_type: 'hmac-sha-1',
        code: deviceCode,
      })
      const payload = await readJson(res)
      const data = payload?.data ?? {}

      // 未授权时 HTTP 400，但 body.data.error 给出继续/降频/过期信号。
      if (res.status >= 400 || data.error) {
        const err = data.error
        if (err === 'slow_down') return { status: 'slow_down' }
        if (err === 'expired_token' || err === 'expired') return { status: 'expired' }
        // authorization_pending / authorization_waiting 及其他未知错误都继续轮询。
        return { status: 'pending' }
      }

      const kid = data.kid
      const macKey = data.mac_key
      if (!kid || !macKey) return { status: 'pending' }

      // 签 MAC Token 请求用户资料。
      const timestamp = Math.floor(now() / 1000)
      const nonce = makeNonce()
      const uri = `/account/profile/v1?client_id=${clientId}`
      const { header } = buildMacAuth({
        macKey,
        kid,
        timestamp,
        nonce,
        method: 'GET',
        uri,
        host: PROFILE_HOST,
        port: PROFILE_PORT,
      })
      const profileRes = await fetchImpl(`https://${PROFILE_HOST}${uri}`, {
        headers: { Authorization: header },
      })
      const profilePayload = await readJson(profileRes)
      const p = profilePayload?.data ?? {}
      const userId = p.openid ?? p.unionid
      if (!userId) return { status: 'pending' }
      return {
        status: 'ok',
        user: {
          userId,
          profile: { name: p.name ?? 'TapTap 用户', avatar: p.avatar ?? '' },
        },
      }
    },
    /**
     * 容器内一键登录：客户端 tap.login 拿到的一次性 code → openid。
     *
     * 契约（官方小游戏文档：服务端 → 登录 → jscode2session）：
     *   GET {CODE2SESSION_URL}?appid&secret&js_code&grant_type=authorization_code
     *   成功 → { openid, session_key, unionid? }；失败 → { errcode, errmsg }（如 1040029 无效 code）。
     *   注意：失败也回 HTTP 200，必须判 errcode，不能只看状态码。
     * 纪律：
     *   · code 只能用一次、有效期 5 分钟 —— 失败一律回 null，不抛错（交路由层判 400）；
     *   · session_key 是加密签名密钥，官方要求**只留服务端** —— 这里既不落库也不外传；
     *   · 未配 secret（如本地只配了 clientId）视为不可用，回 null。
     */
    async tapMiniLogin(code) {
      if (typeof code !== 'string' || !code || !secret) return null
      const qs = new URLSearchParams({
        // appid 是小游戏后台的 MiniApp ID，实测**不等于** OAuth 的 client_id，
        // 故单独开一个口子；没配时退回 client_id（旧档/本地联调不炸）。
        appid: minigameAppId || clientId,
        secret,
        js_code: code,
        grant_type: 'authorization_code',
      })
      let payload = null
      try {
        payload = await readJson(await fetchImpl(`${CODE2SESSION_URL}?${qs.toString()}`))
      } catch (err) {
        // 网络/DNS 层失败必须留痕：和「code 无效」回同一个 null 会掩盖配置错误 ——
        // 之前写死死域名时外部只看得到 400 invalid_code，根因被吞掉了。
        console.error('[tap] jscode2session 请求失败:', err)
        return null
      }
      if (payload?.errcode) {
        // errmsg 会写明原因（如「未找到小游戏 xxx」= appid/secret 配错、1040029 = code 无效）。
        console.error('[tap] jscode2session 拒绝:', payload.errcode, payload.errmsg)
        return null
      }
      const userId = payload?.openid ?? payload?.unionid
      if (!userId) return null
      return { userId, profile: { name: 'TapTap 用户', avatar: '' } }
    },
  }
}
