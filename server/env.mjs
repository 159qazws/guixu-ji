// 本地开发用环境变量加载：读取 server/.env.local（该文件已被根 .gitignore 忽略）。
//
// 纪律：
//   · 已存在于 process.env 的变量不覆盖，运行时显式传入的优先级最高。
//   · 只支持 KEY=VALUE 与 # 注释，拒绝空 key。
//   · 零依赖，仅用 node:fs。
import { readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const envFile = join(here, '.env.local')

if (existsSync(envFile)) {
  for (const raw of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const eq = line.indexOf('=')
    if (eq <= 0) continue
    const key = line.slice(0, eq).trim()
    let value = line.slice(eq + 1).trim()
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }
    if (!(key in process.env)) process.env[key] = value
  }
}
