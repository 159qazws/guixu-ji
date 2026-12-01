// TapTap MAC Token 签算（纯函数，无副作用，便于单测）。
//
// 官方 v4 扫码登录流程里，拿到 mac_key 后要自己按 HMAC-SHA1 签一个串去请求
// 用户信息接口。待签名字符串的格式很容易记错，这里单独抽成纯函数并配官方向量测试。
//
// 待签名串：6 段各以 \n 结尾，末尾再补一个 \n（即结尾连续两个 \n）：
//   {timestamp}\n{nonce}\n{method}\n{uri}\n{host}\n{port}\n\n
import { createHmac, randomBytes } from 'node:crypto'

// 组装待签名字符串。port 需与 host 一起参与签名，默认 443。
export function buildSignString({ timestamp, nonce, method, uri, host, port = 443 }) {
  return `${timestamp}\n${nonce}\n${method}\n${uri}\n${host}\n${port}\n\n`
}

// mac = Base64(HMAC-SHA1(mac_key, 待签名字符串))
export function signMac(macKey, signString) {
  return createHmac('sha1', macKey).update(signString).digest('base64')
}

// 生成随机 nonce（签名头用）。
export function makeNonce() {
  return randomBytes(8).toString('hex')
}

// 一步生成待签串、mac 和完整的 Authorization 头。
export function buildMacAuth({ macKey, kid, timestamp, nonce, method = 'GET', uri, host, port = 443 }) {
  const signString = buildSignString({ timestamp, nonce, method, uri, host, port })
  const mac = signMac(macKey, signString)
  const header = `MAC id="${kid}",ts="${timestamp}",nonce="${nonce}",mac="${mac}"`
  return { signString, mac, header }
}
