// 腾讯云开发（CloudBase）云函数入口 —— HTTP 访问服务。
//
// 与 index.mjs 的分工：index.mjs 把 Node req/res 翻成 ctx，本文件把**云函数事件**
// 翻成同一个 ctx，再共用 api.mjs 的路由。所以两套部署跑的是同一份业务语义。
//
// 云函数事件（HTTP 访问服务 / 集成响应）大致形如：
//   { path, httpMethod, headers, queryStringParameters, body, isBase64Encoded }
// 回执走「集成响应」，才能自定义状态码（401/404/413…）与 CORS 头：
//   { statusCode, headers, body, isBase64Encoded }
//
// 部署方式见 server/README.md；本文件不 import 任何云 SDK —— SDK 只在 main() 里
// 动态加载一次，因此 createCloudHandler 可以脱离云环境用假 db 直接跑测试。

import { createApi, CORS_HEADERS } from './api.mjs'
import { createCloudStore } from './cloudStore.mjs'
import { createTapService } from './taptap.mjs'

/**
 * 把 HTTP 访问服务的路径补成 /api 前缀。
 * 触发路径若配置为 /api，事件里的 path 可能已含 `/api/...`，也可能被剥成 `/...`；
 * 两种都归一到 api.mjs 的路由表口径，配置怎么填都不会打空。
 */
function normalizePath(raw) {
  let p = String(raw || '/')
  if (!p.startsWith('/')) p = '/' + p
  if (p === '/api' || p.startsWith('/api/')) return p
  return p === '/' ? '/api' : '/api' + p
}

/** 云函数事件 → api.mjs 的 ctx。 */
export function eventToContext(event) {
  const e = event ?? {}
  const method = e.httpMethod || e.requestContext?.httpMethod || e.method || 'GET'
  let query = e.queryStringParameters ?? null
  if (!query && typeof e.queryString === 'string') query = new URLSearchParams(e.queryString)
  let rawBody = e.body
  if (rawBody && e.isBase64Encoded) rawBody = Buffer.from(rawBody, 'base64').toString('utf8')
  return {
    method,
    path: normalizePath(e.path || e.rawPath),
    query,
    headers: e.headers ?? {},
    rawBody: typeof rawBody === 'string' ? rawBody : undefined,
  }
}

/** api.mjs 的结果 → 云函数集成响应。 */
export function resultToResponse({ status, body }) {
  return {
    statusCode: status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json; charset=utf-8' },
    body: status === 204 ? '' : JSON.stringify(body ?? null),
    isBase64Encoded: false,
  }
}

/**
 * 用注入的 db 造一个云函数处理器（测试用；生产由下面的 main 注入真实 SDK 实例）。
 * @param {{ db: object, env?: Record<string,string>, now?: () => number }} o
 */
export function createCloudHandler({ db, env = {}, now } = {}) {
  const store = createCloudStore(db)
  const tapService = createTapService({
    clientId: env.TAPTAP_CLIENT_ID,
    secret: env.TAPTAP_MINI_SECRET,
    minigameAppId: env.TAPTAP_MINI_APPID,
    mode: env.TAPTAP_MODE,
  })
  const api = createApi({ store, tapService, now, adminToken: env.ADMIN_TOKEN })
  return async function handle(event) {
    return resultToResponse(await api(eventToContext(event)))
  }
}

// 云函数冷启动只初始化一次（SDK + 处理器复用，避免每请求重建）。
let cachedHandler = null

/**
 * 云函数入口。handler 配置为 `index.main`。
 * SDK 用动态 import，故本模块被 import（如测试）时绝不会去加载它。
 */
export async function main(event, context) {
  if (!cachedHandler) {
    const mod = await import('@cloudbase/node-sdk')
    const tcb = mod.default ?? mod
    const env =
      process.env.TCB_ENV ||
      process.env.SCF_NAMESPACE ||
      process.env.TCB_CONTEXT_NAMESPACE ||
      tcb.SYMBOL_DEFAULT_ENV
    // **必须**注入环境级 API Key（环境变量名 `CLOUDBASE_APIKEY`），否则云数据库读写会被权限打回。
    //
    // 原因：5 张 guixu_* 表只 GRANT 给 `service_role`（anon / authenticated 已 REVOKE），
    // 而云函数里 app.rdb() 缺省拿的是「环境客户端凭证」，在网关侧映射成 anon，
    // 于是报 `permission denied for table guixu_users`。
    // node-sdk 的凭据优先级正好救场：`auth().getClientCredential()` 一旦发现 config 里有
    // accessKey 就直接原样返回它（字符串），rdb 取 `.access_token` 得 undefined，
    // 于是 BuildHeaders 落到 `else if (accessKey)` 分支 —— Bearer 带上 API Key，
    // 网关按 `service_role` 放行。`prepareCredentials()` 也会自动读该环境变量，两条路等价。
    const accessKey = process.env.CLOUDBASE_APIKEY
    const app = tcb.init(accessKey ? { env, accessKey } : { env })
    // 本环境是 PG 模式（RuntimeBackends.nosql=false），没有文档库可开：
    // app.database() 在这里取不到实例，必须走 app.rdb() 的 PostgREST 接口。
    //
    // 必须显式传 `database`：node-sdk 把 rdb 的 `database` 直接当 PostgREST 的
    // `Accept-Profile`/`Content-Profile`（即 PG schema）用，且**缺省值是这个环境的 envId**。
    // 本实例里并不存在以 envId 命名的 schema，缺省调用会被服务端打回
    // `Invalid schema: <envId>`；业务表都在 `public`，所以这里写死 public。
    cachedHandler = createCloudHandler({ db: app.rdb({ database: 'public' }), env: process.env })
  }
  return cachedHandler(event, context)
}
