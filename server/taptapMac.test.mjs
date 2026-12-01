// TapTap MAC 签算测试 —— 命中官方向量（最重要的一条）。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildSignString, buildMacAuth, signMac } from './taptapMac.mjs'

test('MAC 签算命中官方向量', () => {
  const params = {
    timestamp: 1618221750,
    nonce: 'adssd',
    method: 'GET',
    uri: '/account/basic-info/v1?client_id=demo_client_id',
    host: 'open.tapapis.cn',
    port: 443,
  }

  // 待签串：6 段各以 \n 结尾，末尾再补一个 \n（结尾连续两个 \n）。
  assert.equal(
    buildSignString(params),
    '1618221750\nadssd\nGET\n/account/basic-info/v1?client_id=demo_client_id\nopen.tapapis.cn\n443\n\n',
  )

  const { mac, header } = buildMacAuth({ macKey: 'demo_mac_key', kid: 'demo_kid', ...params })
  assert.equal(mac, 'oYWjWxKzPBbeK2xKY7+ADJKAlmE=')
  assert.equal(header, 'MAC id="demo_kid",ts="1618221750",nonce="adssd",mac="oYWjWxKzPBbeK2xKY7+ADJKAlmE="')
})

test('signMac 是 HMAC-SHA1 的 Base64', () => {
  const mac = signMac('key', 'x')
  assert.match(mac, /^[A-Za-z0-9+/]+={0,2}$/)
})
