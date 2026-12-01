// 《归墟纪》参考服务端 —— **Node HTTP 适配层**（本地联调 / 测试）。
//
// 本文件只做两件事：把 Node 的 req/res 翻译成 api.mjs 的 ctx、再把结果写回去。
// 参数校验、状态码、CORS、鉴权、结算全部在 api.mjs 里 —— 那份语义与云端云函数
// （cloudbase.mjs）共用，两边不会各写一套。
//
// 零 npm 依赖，只用 Node 内置模块。业务逻辑拆在纯函数模块里
// （auth/save/leaderboard/taptapMac），存储走 store.mjs（单文件 JSON）。
//
// 最先加载本地密钥（server/.env.local，已被根 .gitignore 忽略），
// 必须早于任何读取 process.env 的代码。
import './env.mjs'
import http from 'node:http'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { createStore, DEFAULT_DB_PATH } from './store.mjs'
import { createApi, CORS_HEADERS, MAX_BODY_BYTES } from './api.mjs'
import { createTapService, resolveMode } from './taptap.mjs'

function sendJson(res, status, body) {
  const payload = JSON.stringify(body ?? null)
  res.writeHead(status, {
    ...CORS_HEADERS,
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
  })
  res.end(payload)
}

/**
 * 读取请求体原始字符串。超过上限即停止累积 —— 让 api.mjs 的字节检查判 413，
 * 而不是在这里把内存撑爆（传输层护栏留在此处，业务判定仍在路由层）。
 */
function readRawBody(req) {
  return new Promise((resolvePromise) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      if (size > MAX_BODY_BYTES) return
      size += chunk.length
      chunks.push(chunk)
    })
    req.on('end', () => resolvePromise(Buffer.concat(chunks).toString('utf8')))
    req.on('error', () => resolvePromise(''))
  })
}

export function createApp({ dbPath = DEFAULT_DB_PATH, env = process.env, tap } = {}) {
  const store = createStore(dbPath)
  const tapService = tap ?? createTapService({
    clientId: env.TAPTAP_CLIENT_ID,
    secret: env.TAPTAP_MINI_SECRET,
    minigameAppId: env.TAPTAP_MINI_APPID,
    mode: env.TAPTAP_MODE,
  })
  const api = createApi({ store, tapService, adminToken: env.ADMIN_TOKEN })

  return async function handler(req, res) {
    const url = new URL(req.url, 'http://localhost')
    const method = req.method ?? 'GET'
    const ctx = {
      method,
      path: url.pathname,
      query: url.searchParams,
      headers: req.headers,
      rawBody: method === 'GET' || method === 'OPTIONS' ? undefined : await readRawBody(req),
    }

    const { status, body } = await api(ctx)
    if (status === 204) {
      res.writeHead(204, CORS_HEADERS)
      res.end()
      return
    }
    sendJson(res, status, body)
  }
}

export function createServer(opts) {
  return http.createServer(createApp(opts))
}

// 直接 `node server/index.mjs` 时启动服务；被 import 时不启动。
const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  const port = Number(process.env.PORT || 8787)
  const dbPath = process.env.DB_PATH || DEFAULT_DB_PATH
  const server = createServer({ dbPath })
  server.listen(port, () => {
    const mode = resolveMode(process.env.TAPTAP_CLIENT_ID, process.env.TAPTAP_MODE)
    console.log(`[归墟纪] 参考服务端已启动: http://localhost:${port}  mode=${mode}`)
    console.log(`[归墟纪] 数据库文件: ${dbPath}`)
  })
}
