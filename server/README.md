# 服务端（server/）

《归墟纪》账号 / 云存档 / 排行榜的后端。**一份业务语义，两种运行形态**：

| 形态 | 入口 | 存储 | 用途 |
| --- | --- | --- | --- |
| 本地 Node | `index.mjs`（`npm run server`） | 单文件 JSON | 本地端到端联调 |
| 云函数 | `cloudbase.mjs`（`npm run build:server`） | 腾讯云开发云数据库 | 部署到 CloudBase，免运维 |

参数校验 / 状态码 / 错误码 / 鉴权 / 结算 / CORS 全部收敛在 `api.mjs`，两种形态只做各自的
「请求 ↔ ctx」适配，因此**不存在两套实现漂移**。

> 服务端权威离线结算必须跑游戏自己的公式，纯「数据库 + 自动 REST」类 BaaS 不满足；
> CloudBase 的云函数可直接运行本目录的 Node 逻辑，故选用。

## 目录

| 文件 | 职责 |
| --- | --- |
| `api.mjs` | 运行时可无关的路由层（唯一业务语义，含 CORS / 鉴权 / 结算） |
| `index.mjs` | Node HTTP 适配层（req/res ↔ ctx） |
| `cloudbase.mjs` | 云函数适配层（事件 ↔ ctx ↔ 集成响应）；`main` 即函数入口 |
| `store.mjs` | 本地 JSON 存储（异步契约） |
| `cloudStore.mjs` | 云数据库存储（与 `store.mjs` 同一份异步契约） |
| `settle.mjs` | 服务端权威离线结算（复用客户端 `src/core/settle/offline`） |
| `admin.mjs` | 运营后台纯逻辑：管理员账号（scrypt 口令散列 / 校验 / 前缀隔离）+ 注册/活跃/留存统计 + 玩家列表项（可单测） |
| `ops.mjs` | 运营后台「改游戏」纯逻辑：存档摘要 / 白名单改档 / 发奖校验 / 数值配置夹取（可单测） |
| `mailTemplate.mjs` | 新玩家补偿**模版**纯逻辑：默认模版 / 严格校验归一（标题非空、正文截断、附件走共用白名单）/ 坏值回落默认（可单测） |
| `taptap.mjs` / `taptapMac.mjs` | TapTap 登录：扫码（设备码 → 轮询换 token → MAC 签名取资料）与容器内一键登录（`code2Session`） |
| `build-cloud.mjs` | esbuild 打包，产出可部署的单文件 CJS |

运营后台的**独立页面**在仓库根目录 `admin/index.html`（零依赖静态页，**不进游戏包**，见下文「运营后台」）。

## 本地启动

```bash
npm run server          # node --import ./server/loader.mjs server/index.mjs，默认端口 8787
```

启动后访问 `http://localhost:8787/api/health` 应返回 `{ ok: true, mode: ..., time }`。

- `PORT`：监听端口，默认 `8787`
- `DB_PATH`：JSON 库文件路径，默认 `server/data/db.json`（目录不存在会自动创建，写入用「临时文件 + rename」保证原子性）
- `ADMIN_TOKEN`：运营后台的**兜底口令**（救援通道，可选）。不配也能用账号密码登录；
  配了则可在忘记密码时进后台重置。示例：`$env:ADMIN_TOKEN="你的口令"; npm run server`

## mock / 真实模式切换（TapTap 登录）

| 环境变量 | 说明 |
| --- | --- |
| `TAPTAP_CLIENT_ID` | TapTap 应用 client id，**扫码（设备码）登录用**。**未设置即自动进入 mock 模式**。 |
| `TAPTAP_MINI_APPID` | 小游戏后台的 **MiniApp ID**，即 `jscode2session` 的 `appid`。实测它**不等于**上面的 client id；不配时回退 client id（小游戏端点会回「未找到小游戏」）。 |
| `TAPTAP_MODE` | 设为 `mock` 可强制 mock（即使配了 client id）。 |
| `TAPTAP_MINI_SECRET` | 小游戏密钥，仅容器内一键登录（`code2Session`）需要。**不落盘**（见 `server/.env.local` 头注），走部署环境变量注入。缺它时该接口回 400，不影响扫码/游客登录。 |

- **mock 模式**：不走真实网络。`POST /api/auth/tap/device` 返回假 `deviceCode`，首次 `GET /api/auth/tap/poll` 即返回 `status:'ok'` 与确定性假用户，方便前端跑通整条链路；`POST /api/auth/tap/mini` 同样按 code 派生确定性假用户。
- **真实模式（扫码）**：按 TapTap v4 官方流程 —— 取设备码 → 轮询换 token（`kid`/`mac_key`）→ 用 HMAC-SHA1 签 MAC Token → 拉取用户资料（`openid` 作为 `userId`）。
- **真实模式（一键登录）**：`POST /api/auth/tap/mini` 把客户端 `tap.login` 拿到的一次性 code 交 `auth.code2Session` 换 `openid`；`session_key` 是签名密钥，**只留服务端，不落库不外传**。

```bash
# 强制 mock
TAPTAP_MODE=mock npm run server

# 真实模式（Windows PowerShell: $env:TAPTAP_CLIENT_ID="xxx"）
TAPTAP_CLIENT_ID=your_client_id npm run server
```

## 接口清单

统一前缀 `/api`，JSON 传输，鉴权 `Authorization: Bearer <sessionToken>`；所有响应带 CORS 头并处理 `OPTIONS` 预检。错误统一 `{ error: 'code', message? }`。

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/health` | 健康检查，返回 `{ ok, mode, time }` |
| POST | `/api/auth/guest` | body `{ deviceId }` → `{ sessionToken, userId, kind:'guest', profile }`（userId 由 deviceId 确定性派生） |
| POST | `/api/auth/tap/device` | 取设备码 → `{ deviceCode, qrcodeUrl, interval, expiresIn }` |
| GET | `/api/auth/tap/poll?deviceCode=` | → `{ status: pending\|slow_down\|expired\|ok, sessionToken?, userId?, profile? }` |
| POST | `/api/auth/tap/mini` | body `{ code }`（客户端 `tap.login` 的一次性凭证）→ `{ sessionToken, userId, kind:'tap', profile }`；code 无效/过期回 400 `{ error:'invalid_code' }` |
| GET | `/api/me` | 当前用户 `{ userId, kind, profile }` |
| PUT | `/api/save` | body `{ bundle, savedAt }` → 正常 `{ savedAt, size }`；服务端有更晚存档时 `{ conflict:true, serverSavedAt }` 且不覆盖。落档时顺带从存档分片 `player` 取玩家**自定义道号**记进账号（仅变化时写），供服务端展示名使用 |
| GET | `/api/save` | → `{ bundle, savedAt }`；无存档返回 404 `{ error:'not_found' }` |
| POST | `/api/leaderboard` | body `{ towerFloor, power, realmIdx, name }` → `{ ok:true, rank }`（rank 为爬塔榜名次） |
| GET | `/api/leaderboard?metric=tower\|power\|realm&limit=50` | → `{ entries:[{ rank, userId, name, value }] }`（value 降序，rank 从 1 起） |
| GET | `/api/mail` | **玩家**：拉取自己的邮箱 → `{ mails:[{ id, title, body, attachments, createdAt, expiresAt, claimed, claimedAt }] }`；只回**未过期**的信（已领取的照常回，客户端展示「已领取」） |
| POST | `/api/mail/claim` | **玩家**：body `{ id }` → `{ ok, already, mail }`（`mail.attachments` 供客户端发奖）。**幂等**：重复领取 `already:true` 且不改动；找不到/已过期 404 `mail_not_found` |
| GET | `/api/config` | **公开**（无需 token）：→ `{ config: { <key>: <value> } }`，只回**被运营覆盖过**的可调数值；未覆盖 = 空表，客户端全走 `constants` 默认值 |
| POST | `/api/admin/login` | **管理员登录**：body `{ username, password }` → `{ adminToken, username, mustChangePassword }`；账号/密码错回 401 `bad_credentials` |
| POST | `/api/admin/password` | **改密**：body `{ newPassword, oldPassword?, username? }` → `{ ok, username, mustChangePassword:false }` |
| GET | `/api/admin/stats` | **管理员**：注册 / guest-tap 拆分 / 今日与近 7 日新增 / DAU-WAU-MAU / 有存档人数 / 次日与 7 日留存 / 14 日趋势 |
| GET | `/api/admin/users?limit=50` | **管理员**：`{ total, entries:[{ userId, kind, name, createdAt, activeAt, activeDays }] }`，按注册时间倒序 |
| GET | `/api/admin/players?q=&limit=` | **管理员**：玩家检索，`q` 命中 userId / 昵称（空 q = 最近注册），回 `{ total, q, entries:[{ userId, kind, name, createdAt, activeAt, activeDays, banned, bannedReason }] }` |
| GET | `/api/admin/player/:userId` | **管理员**：玩家详情 `{ player, save }`（`save` 为存档摘要，无档为 `null`）；非玩家 id 回 404 `player_not_found` |
| POST | `/api/admin/player/:userId/ops` | **管理员改档 / 单人发奖**：body `{ stone?, addStone?, major?, sub?, give? }` → `{ ok, applied, savedAt, save }`；无档 400 `no_save`、非法 op 400 `invalid_ops` |
| POST | `/api/admin/player/:userId/ban` | **管理员封禁 / 解封**：body `{ banned, reason? }` → `{ ok, banned, player }`；封禁即让旧会话失效并挡下三个登录口 |
| POST | `/api/admin/grant-all` | **管理员全服发奖**：body `{ ops }` → `{ ok, granted, skipped }`（`skipped` 含无档 / 坏档账号，管理员与配置保留行不计） |
| POST | `/api/admin/mail` | **管理员发邮件**：body `{ all?:true, userId?, title, body?, attachments?, expiresAt? }` → `{ ok, sent }`；`all:true` 逐人投递，否则发给 `userId`；附件非法 / 空标题 400 `invalid_mail`，单人且找不到目标 404 `player_not_found` |
| GET | `/api/admin/config` | **管理员**：数值配置整表 `{ entries:[{ key, label, desc, def, min, max, step, value, overridden }] }` |
| POST | `/api/admin/config` | **管理员**：body `{ config }` 覆盖白名单数值 → `{ ok, entries }`；未识别 key 回 400 `invalid_config`（不静默吞） |
| GET | `/api/admin/mail-template` | **管理员**：取新玩家补偿模版 → `{ template: { title, body, attachments }, isDefault }`；`isDefault:true` 表示尚未自定义（当前生效的是服务端默认模版） |
| POST | `/api/admin/mail-template` | **管理员**：body `{ template }` 覆盖补偿模版 → `{ ok, template, isDefault:false }`；标题空 / 附件非法 400 `invalid_mail_template`（附 `message` 中文原因）。**此后新注册玩家按新内容收信** |

排行榜规则：同一 `userId` 在三条榜（爬塔 / 战力 / 境界）**各自只保留最好成绩**（取最大），三条榜分开存储。

展示名口径：世界频道 / 好友请求 / 玩家检索 / 赠礼 / 后台玩家列表一律**优先取玩家自定义道号**
（来源即 `PUT /api/save` 落档时记入账号的 `playerName`），取不到才回落到登录档案昵称
（TapTap 未设昵称时是「TapTap 用户」），仍取不到用中性占位。世界频道消息里的昵称是
**发送时快照**，不随玩家后续改名回填。

### 管理员鉴权

管理员与玩家是**两套身份**，`/api/admin/*` 认两条路，玩家会话一律进不去（管理员会话也一律不能当玩家 token 用）：

1. **账号密码（日常走这条）**：`POST /api/admin/login` 换一个管理员会话 token，之后 `Authorization: Bearer <adminToken>`。
   - 预置账号 `admin` / `123456`，服务端标记**首次必须改密**：`mustChangePassword` 为真时，除 `/api/admin/password` 外
     的后台接口一律 403 `password_change_required`。**这道闸在服务端**，不是页面弹窗。
   - 账号存储在 `guixu_users` 里，用 `userId` 前缀 `admin:` 与玩家划开 —— **不动表结构**，
     统计与注册列表都会先滤掉管理员（`playerUsers`），不会把自己算进注册数。
   - 密码用 `scrypt` + 每账号随机盐派生，库里只有 `{ salt, hash }`，**绝无明文**；比对走 `timingSafeEqual`。
2. **`ADMIN_TOKEN`（救援通道）**：环境变量口令，不进账号体系、永不要求改密。
   忘记密码时用它进后台 → `POST /api/admin/password` 指定 `username`（缺省 `admin`）直接重置，**免旧密码**。
   未配置则此路不通。

错误码：`bad_credentials`(401) / `password_change_required`(403) / `bad_old_password`(401) /
`weak_password`(400，附 `message`) / `admin_not_found`(404) / `unauthorized`(401)。
口径刻意收窄：**「账号不存在」与「密码错」回同一个 401**，不给账号枚举留缝隙。

> ⚠️ 预置默认密码意味着**默认是可登录的**。本地随你，但**上生产后请立刻登录改密**，
> 并建议用 `ADMIN_TOKEN` 兜底确认能重置。

## 运营后台

页面：仓库根目录 `admin/index.html`。**零依赖静态页**，不参与 Vite 构建（Vite 只以根 `index.html` 为入口）、
也不被 vitest 收集，因此**不会进入游戏包**。用浏览器直接打开，填服务端地址 → 账号密码登录（或用 `ADMIN_TOKEN` 兜底登录）。

统计口径（全部以**北京日**为准，复用 `src/core/daily` 的 `dayNumberOf`，与游戏内签到同一套「日」）：

| 指标 | 口径 |
| --- | --- |
| 注册数 | `guixu_users` 里的**玩家**账号（滤掉 `admin:` 前缀）；按 `kind` 拆 游客 / TapTap；今日与近 7 日新增按 `createdAt` 落日 |
| DAU / WAU / MAU | 账号**逐日活跃记录** `activeDays` 中，今天 / 近 7 日 / 近 30 日内至少活跃过一天的人数 |
| 真在玩 | `guixu_saves` 行数（有云存档 = 真进过游戏、跑过落盘） |
| 次日 / 7 日留存 | 注册日为 D 的人里，第 D+1 / D+7 天**当天**活跃过的比例；观察期未满者不进分母，分母为 0 时率回 `null` |

> 为什么活跃与留存都基于 `activeDays`（逐日记录）而不是 `guixu_active.active_at`（最后活跃时刻）：
> 后者只能回答「最后回来过是什么时候」，答不了「某天来了没有」——拿它算留存会把「注册三个月后回来
> 玩一天」的人算成次日留存，数字虚高且不随时间衰减。逐日记录由**登录**（`auth.mjs`）与**离线结算**
> （`api.mjs`）各记一笔，落进账号对象的 `activeDays`（每人最多保留 `ACTIVE_DAYS_KEEP = 120` 天）。
>
> `activeDays` 挂在 `guixu_users.data`（jsonb）里，**无需改表**；老账号在该功能上线前没有记录，
> 会在下次登录时自动补上当天，历史活跃无法追溯（属预期）。
>
> 注意 `markActiveDay` 与 `setActive` 分工：`setActive` 动的是离线结算的计息起点（`active_at`），
> 绝不能因为一次登录就被推到当下；`markActiveDay` 只往 `activeDays` 落一天，不碰 `active_at`。

### 改游戏（改档 / 封禁 / 发奖 / 数值配置）

后台运营权限（改档 / 封禁 / 发奖 / 发邮件 / 数值配置），全部落在 `ops.mjs` 的纯函数 + `api.mjs` 的路由里，
页面在 `admin/index.html` 的「玩家」「全服发奖」「发邮件」「数值配置」四个面板：

1. **改档 / 单人发奖**（`POST /api/admin/player/:id/ops`）
   - **只认白名单**：灵石（绝对值 `stone` / 增量 `addStone`）、境界（`major` / `sub`）、
     背包（`give.currencies` / `pills` / `materials` / `gems`），不接受「任意分片任意字段」的全量编辑。
   - 每个 id 都必须真实存在（货币 / 丹药 / 灵材查表，宝石走 `parseGemId`），数值有上下限，非法一律 400。
   - **生效方式 = 改云存档 + 玩家确认载入**：`applyOps` 只改 `shards` 并把 `savedAt` 推到当下，
     玩家下次同步会看到「云端更新，是否载入」，**由玩家自己确认**才写入本地档 ——
     服务端**绝不自动覆盖玩家档**（守 `src/core/cloud/sync.ts` 的冲突铁律）。
   - ⚠️ **固有边界**：只对**已上传云存档**的账号生效；没上传过档的玩家无从投递，改档接口回 400 `no_save`。
2. **封禁 / 解封**（`POST /api/admin/player/:id/ban`）
   - 落库为账号对象的 `banned` / `bannedReason`（**不改表结构**）。
   - **双向封死**：`authUser` 每请求都查账号 → 被封账号手上的旧会话立即失效；
     三个登录口（`guest` / `tap poll` / `tap mini`）统一拦截 → 新登录回 403 `banned`。
   - 被封账号仍留在 `guixu_users` 里，统计与列表照常可见（带封禁标记），只是进不了游戏。
3. **全服发奖**（`POST /api/admin/grant-all`）
   - 遍历 `guixu_saves`（`store.allSaves()`）对每个有档账号跑同一套 `applyOps`；
     回 `{ granted, skipped }`，无档 / 坏档账号进 `skipped`，管理员账号与数值配置保留行不计入。
4. **数值配置**（`GET` / `POST /api/admin/config`）
   - 白名单是 `src/data/configKeys.ts` 的 `CONFIG_SPECS`（9 个**倍率 / 次数**旋钮，每个在业务代码里
     **只有一个接入点**，注释逐条列明）。值一律夹到该 key 的 `[min, max]`，未知 key 回 400。
   - 覆盖表存在 `guixu_users` 的保留行 `ADMIN_CONFIG_ID = 'admin: __runtime_config__'`（**不动表结构**）：
     该 id 含空格，是 `normalizeAdminUsername` 明确拒绝的字符，**任何合法管理员用户名都构造不出它**；
     `admin:` 前缀又让 `playerUsers()` 自动把它滤掉，不污染注册统计。
   - 客户端启动时（云功能开启）拉一次公开口 `GET /api/config`，落到内存层 `src/core/remoteConfig.ts`，
     **下次启动生效**；未覆盖的 key 回 `constants` 默认值，关闭云功能即整表打回默认 ——
     **单机玩家零请求、行为与从前逐位一致**。

错误码：`player_not_found`(404) / `no_save`(400) / `invalid_ops`(400) / `invalid_config`(400) /
`banned`(403，附 `message` 为封禁理由)。

### 发邮件（发奖励）

第四条投递路径（`GET /api/mail`、`POST /api/mail/claim`、`POST /api/admin/mail`），
解决「改云存档发奖」的两条硬约束：**只对有档账号生效** + **必须让玩家确认载入**。

- **独立邮箱，不碰存档**：邮件落在**自己的表** `guixu_mails`（主键 `user_id`，业务对象整体存 `jsonb` 列 `data`，
  形状 `{ mails: [...] }`），与 `guixu_saves` 分表。投递只写这张表，**不动玩家存档行**，
  因此天然绕开 `src/core/cloud/sync.ts` 的「服务端绝不自动覆盖玩家档」铁律 —— 玩家侧不会弹「云端更新，是否载入」。
- **登录即可拉取**：进游戏（云功能开启）后客户端自动 `GET /api/mail`，顶部信封按钮挂未读红点。
- **附件手动领取**：`POST /api/mail/claim` 只做**幂等标记**，奖励由**客户端**在收到回执后按附件发进各 store。
  顺序刻意是「先服务端标记 → 用回执带回的附件发奖 → 本地记已领并立刻落盘」：
  即使响应在网络里丢过一次，重试仍拿同一份附件，不会「标记了却没发奖」。
  本地未记为已领的信才会发奖 —— 重装/清档后旧信可再领，属对玩家有利的一侧。
- **附件白名单与服务端同一份**：`src/core/mail/attachments.ts` 是**纯模块**，客户端与服务端共用；
  类别 `currency` / `pill` / `material` / `gem`，id 完全复用游戏内既有白名单（货币 / 丹药 / 灵材含灵田药草种子 / 宝石走 `parseGemId`），
  单封最多 12 种，普通数量夹到 9999、灵石/名声走 `1e18`。
  后台发文走**严格校验**（任一附件非法即整封 400 `invalid_mail`）；玩家侧读取走**宽松归一**（坏附件静默丢弃，不让整封信读不出）。
- ⚠️ **全服发信是逐人写库**（每人邮箱一份独立副本，同一封广播信共用同一 `id`）。
  玩家规模再上一档时应改为「广播表 + 客户端领取」，见本节末的规模提示。

### 新玩家补偿模版（注册自动投递）

在上述「后台发信」之外，**每位新注册玩家**注册成功那一刻，服务端按一份**补偿模版**自动投递一封到其邮箱（每人独立一封，各自 `newMailId`）。

- **落点与触发**：`auth.mjs` 的 `loginGuest` / `loginTapUser` 在新账号分支返回 `isNew:true`，路由层 `api.mjs` 在三个登录口（`guest` / `tap poll` / `tap mini`）调 `deliverWelcomeMail()` 投递 —— 鉴权模块保持纯逻辑，不掺邮件依赖。**老账号重登不重复发**。
- **模版存储（不动表结构）**：与数值配置同法，存 `guixu_users` 的保留行 `ADMIN_MAIL_TEMPLATE_ID = 'admin: __mail_template__'`（id 含空格，是 `normalizeAdminUsername` 明确拒绝的字符，任何合法管理员名都构造不出；`admin:` 前缀让 `playerUsers()` 自动滤掉，不污染注册统计）。**未自定义时**回落 `DEFAULT_WELCOME_TEMPLATE`（标题「开服补偿」+ 灵石 ×`WELCOME_COMP_STONE`），保证任何情况下新注册都有信可投。
- **校验归一的唯一裁决点**是 `mailTemplate.mjs`（后台保存走 `normalizeMailTemplate` 严格校验，标题空 / 附件非法即整份拒绝并给中文原因）。
- **离线兜底**：客户端本地那封「开服补偿」（`useMail().sendWelcomeCompensation()`）**仅作离线兜底** —— 云功能关闭（`useCloud().enabled` 假 / 无会话）时才投，云功能可用时一律走服务端模版邮件，**不重复给**。

错误码：`invalid_mail`(400，附 `message` 为中文原因) / `invalid_mail_id`(400) / `mail_not_found`(404) / `player_not_found`(404) / `invalid_mail_template`(400)。

> 规模提示：`POST /api/admin/mail` 的 `all:true` 会遍历全部玩家逐个 `getMailbox` + `setMailbox`。
> 几千人以内无碍；再大应改「一张广播表 + 玩家拉取时按 `lastReadAt` 合并」，把写放大降到 1 次。

## 测试

```bash
npm run test:server     # node --import ./server/loader.mjs --test server/
```

覆盖：TapTap MAC 签算命中官方向量、存档冲突、排行榜去重与排序/limit、401 鉴权、游客确定性 userId、
TapTap 一键登录（mock 同 code 同账号 / 缺 code 400）、
服务端权威结算（未鉴权 401 / 无档 400 no_save / 最小间隔 too_soon / clientNow 夹取 / 两次逐位一致 /
服务端结果 == 本地同输入结果）、
运营后台（账号登录 / 强制改密 / 改密 / 管理员不计入统计 / 管理员会话与玩家 token 不互通、
`ADMIN_TOKEN` 兜底免改密并可重置密码、口令散列随机盐与错密码不通过、统计口径逐数字钉死、
趋势末点与 DAU 自洽、老账号无 `activeDays` 不计活跃、401 鉴权、最近注册倒序与 limit、
重复登录不重复记活跃日）、
**运营后台「改游戏」**（`ops.test.mjs` 直接钉纯函数：存档摘要 / GNum 归一与上限 / 白名单改档 /
境界夹取 / 未知 id 拒绝 / 数量上限 / 发奖 / 数值夹取与整表替换；`api.test.mjs` 走端到端：
玩家检索与详情 / 无档改档 400 `no_save` / 改档写回并推新 `savedAt` / 非法 op 400 / 封禁解封与三登录口拦截 /
全服发奖 `granted`-`skipped` 口径 / 数值配置读写与公开口只回覆盖项）、
**邮件端到端**（`mail.test.mjs`：玩家/后台双向鉴权、单人发信只到目标且附件原样、
领取幂等 / 不存在 404 / 缺 id 400、全服发信逐人独立副本且互不影响、空标题与坏附件与超量附件一律 400 `invalid_mail`、
目标不存在 404、过期信拉到即不投、无附件公告信可读），以及
**云函数路径**（事件映射、集成响应、云数据库存储语义、管理员接口在假 PostgREST 上的行为）——
后者用假 db + 假事件，**不 import 云 SDK**，故无需安装 `@cloudbase/node-sdk`。

> `server/package.json` + `server/run-tests.mjs` 只是为了让 `node --test server/` 这条固定命令在
> 新旧 Node 上都能跑：旧版会把「目录」递归扫描，较新版（实测 v25）不再扫目录、直接把 `server/`
> 当模块加载，故用 `main` 指向一个登记各测试文件的入口。新增测试文件时请在 `run-tests.mjs` 里登记。

## 部署到腾讯云开发（CloudBase）

免运维形态：账号 / 云存档 / 排行榜跑在 CloudBase 云函数 + 云数据库上。

### 1. 前置

```bash
npm i -g @cloudbase/cli      # 安装 / 升级 CloudBase CLI
tcb login                    # 浏览器扫码登录
```

在[云开发控制台](https://tcb.cloud.tencent.com/dev)建好环境，记下**环境 ID**。

### 2. 构建产物

```bash
npm run build:server         # → cloudfunctions/guixu-api/index.js（单文件 CJS）+ package.json
```

云函数运行时**不接受自定义 Node 启动参数**，`server/loader.mjs` 的 `@/` 别名钩子无从生效，
因此在构建期用 esbuild 完成：`@/` 别名解析（→ `src/`）、TS 编译、pinia/vue 内联，输出单文件 CJS；
`@cloudbase/node-sdk` 标为 external，由云端安装。

### 3. 部署

根目录 `cloudbaserc.json` 已配好函数（名 `guixu-api`、入口 `index.main`、运行时 `Nodejs18.15`、
代码目录 `cloudfunctions/guixu-api`）。把其中的 `envId` 占位换成你的环境 ID（或保留动态变量
`{{env.ENV_ID}}`，部署时设同名环境变量），然后：

```bash
npm run deploy:server        # = build:server + tcb fn deploy guixu-api --yes
```

`installDependency: true`：云端会按 `cloudfunctions/guixu-api/package.json` 自动安装 `@cloudbase/node-sdk`。

### 4. 绑定 HTTP 访问路径

在控制台 **云函数 → guixu-api 详情页 → 自定义域名 → 添加域名**，触发路径填 **`/api`**。
（事件里的 path 无论带不带 `/api` 前缀，`cloudbase.mjs` 都会归一到路由口径。）
部署完成后，用控制台给的默认域名访问 `/api/health`，应返回 `{ ok: true, ... }`。

### 5. 建表

本环境是 **CloudBase PG 模式**（`RuntimeBackends.nosql=false`，没有文档库），
`cloudStore.mjs` 走 `app.rdb()` 的 PostgREST 接口，建表必须走 migration（DDL 不能从客户端发）：

```bash
# cloudbase/migrations/ 下三份，按版本号顺序应用
#   20261006000000_create_guixu_tables.sql   建 5 张表
#   20261006000001_harden_guixu_tables.sql   REVOKE 掉 anon / authenticated
#   20261007000000_create_guixu_mails.sql    建邮件表（建表当场已 REVOKE）
```

6 张表**主键即业务键**，业务对象整体存 `jsonb` 列 `data`：

| 表 | 主键 | 存什么 |
| --- | --- | --- |
| `guixu_users` | user_id | 账号（kind / profile / deviceId / activeDays 逐日活跃记录） |
| `guixu_sessions` | token | token → user_id |
| `guixu_saves` | user_id | `{ bundle, savedAt }` |
| `guixu_scores` | user_id | 三条榜的最好成绩 |
| `guixu_active` | user_id | `active_at` 服务端活跃时刻（bigint） |
| `guixu_mails` | user_id | 邮箱 `{ mails: [...] }`（服务端独立投递，不碰玩家存档） |

⚠️ **每新建一张业务表，都要追加 `REVOKE ALL ... FROM anon, authenticated`**：
本环境 `public` schema 的默认权限（`pg_default_acl`）会把新表自动放开给这两个角色
（anon 可读、authenticated 可增删改），而这几张表只允许云函数以 `service_role` 访问。

### 6. 客户端接入

前端读 `VITE_CLOUD_BASE_URL`（见 `src/core/cloud/index.ts` 的 `cloudBaseUrl()`），指向第 4 步的域名即可；
不配置时云功能默认关闭、零网络请求。**只填域名，不要带 `/api`** —— `httpProvider.ts` 内部会拼
`${base}/api${path}`。

本仓库实际配置了两份（同一行域名，按构建模式分别加载）：

| 文件 | 加载时机 | 用途 |
| --- | --- | --- |
| 根目录 `.env.h5` | `vite build --mode h5` | H5 单文件包（TapTap 上架包） |
| 根目录 `.env.production` | `vite build`（mode=production） | 常规多文件产物（静态托管网页版） |

```bash
VITE_CLOUD_BASE_URL=https://<envId>-<appid>.ap-shanghai.app.tcloudbase.com
```

⚠️ 两份都要配。只配 `.env.h5` 时常规产物拿不到 baseUrl，`cloudBaseUrl()` 返回空串 →
`getCloudProvider()` 回落到本地 mock（假云、零请求），网页版既登录不到真服务端、
也收不到服务端投递的邮件；且 `dist/` 里不会有该域名，从产物本身看不出问题，容易漏。

（`.env` 被 `.gitignore` 当「本地密钥」忽略，而本域名是公开的、本就烘进前端产物，
故按 `.env.h5` 的先例落 `.env.production`，保证换机重建仍能连云。）

### 环境变量

| 变量 | 说明 |
| --- | --- |
| `TAPTAP_CLIENT_ID` | 配了即走真实 TapTap 登录；未配自动 mock。 |
| `TAPTAP_MODE=mock` | 强制 mock（即使配了 client id）。 |
| `TAPTAP_MINI_APPID` | 小游戏 MiniApp ID（`jscode2session` 的 `appid`），容器内一键登录必配；缺时回退 client id，会查不到小游戏。 |
| `TAPTAP_MINI_SECRET` | 小游戏密钥，容器内一键登录（`code2Session`）必配；缺它时该接口回 400。 |
| `CLOUDBASE_APIKEY` | **必配**。环境级 API Key（控制台「应用 → API Key」创建，`keyType=api_key`，其 JWT 的 `role` 就是 `service_role`）。云函数里 `app.rdb()` 缺省的「环境客户端凭证」在网关侧映射成 `anon`，会被 5 张表的权限打回 `permission denied`；注入本变量后 node-sdk 改用 API Key 作 Bearer，即按 `service_role` 放行。**只放云函数环境变量，禁止进前端。** |
| `ADMIN_TOKEN` | 运营后台的**兜底口令**（可选）。后台日常走账号密码（预置 `admin`/`123456`，首次登录强制改密）；配了本变量可在忘记密码时进后台重置。请用足够长的随机串；只放服务端环境变量，**禁止进前端或入库**。 |

## 上生产前必须补的项

- **HTTPS**：CloudBase 默认域名已是 HTTPS；绑定自定义域名需先备案并配证书（控制台可一键申请）。
- **token 过期与刷新**：`sessionToken` 目前永不过期，需加 TTL / 刷新机制，并在登出时吊销。
- **限流与防刷**：登录、轮询、排行榜提交都无频率限制，需按 IP / userId 限流（网关或函数内）；
  `deviceCode` 轮询需遵守 `slow_down`。
- **存档体量**：PG 的 `jsonb` 列上限远高于单档 bundle；但整档一次读写仍会放大往返，
  存档继续膨胀前需考虑分片或增量写入。
- **数据库权限**：5 张 `guixu_*` 表已 `REVOKE` 掉 `anon` / `authenticated`，只留 `service_role`，
  避免客户端 SDK 绕过云函数直连 PostgREST；今后新建业务表同样要追加 REVOKE。
- **密钥管理**：`TAPTAP_CLIENT_ID` / `TAPTAP_MINI_SECRET` / `CLOUDBASE_APIKEY` / `ADMIN_TOKEN` 走云函数环境变量或密钥管理，禁止硬编码或入库；
  MAC `mac_key` 与 `code2Session` 的 `session_key` 不得落日志。
- **运营后台**：部署后**第一件事是登录改掉默认密码**（`admin`/`123456`）；再配一个 `ADMIN_TOKEN` 作救援通道并定期轮换。
  `admin/index.html` 建议只在内网 / 受控入口提供，不要与游戏站同域公开（账号密码与口令都已按定长比较，但减少暴露面总是好的）。
  ⚠️ 注意预置账号是**可登录**的（不再像早期那样「不配口令即关闭」），**别把带默认密码的实例直接开到公网**。
- **会话有效期**：管理员与玩家的 session token 均**不过期**（同表存储，token → userId）。上生产前应补 TTL / 定期清理。
- **输入校验与审计**：bundle 内容、昵称等需进一步校验，防 XSS 与脏数据；建议开启云函数日志与告警监控。
- **本地 JSON 形态**：`store.mjs`（单文件）仅适合本地联调，无并发写入能力，勿用于生产。

