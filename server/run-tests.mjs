// 测试入口（供 `node --test server/` 使用）。
//
// 为什么需要这个文件：
//   旧的 Node 测试运行器接受「目录」作为位置参数并递归扫描其中的测试文件；
//   但较新的 Node（实测 v25）不再扫描目录，而是把 `server/` 当作一个模块去加载。
//   本文件配合 server/package.json 的 `main` 字段，让 `node --test server/`
//   这一固定命令在任意 Node 版本下都能跑到全部测试。
//
// 注意：本文件不是测试文件（文件名不匹配 *.test.mjs），因此不会被测试运行器
// 重复收集，也不会被 vitest 收集。新增测试文件时请在此登记。
import './taptapMac.test.mjs'
import './api.test.mjs'
// 后台新增接口端到端:管理员增删/排行榜/世界BOSS重开/邮件巡查撤回/社交巡查删帖/
// 详情富化/CSV导出/审计留痕(独立临时库,只走 ADMIN_TOKEN 救援通道)。
import './adminRoutes.test.mjs'
// 邮件端到端:后台发信(全服/单人) → 玩家拉取 → 幂等领取(独立邮箱,不碰玩家存档)。
import './mail.test.mjs'
// 社交端到端:玩家检索 → 加好友(双向确认) → 私聊/世界频道(限流) → 好友赠礼(经邮箱投递)。
import './social.test.mjs'
// 运营后台纯逻辑:统计口径 / 活跃日合并 / 管理员口令比对(不启服务,直接测纯函数)。
import './admin.test.mjs'
// 运营后台「改游戏」纯逻辑:存档摘要 / 白名单改档 / 发奖 / 数值配置夹取(同样不启服务)。
import './ops.test.mjs'
// 运营后台各功能页纯逻辑:管理员列表 / 排行榜整形 / 世界BOSS视图 / 邮件 / 社交 /
// 存档富化 / CSV 导出 / 审计日志(同样不启服务,直接测纯函数)。
import './adminDesk.test.mjs'
// 纯模块无污染证明:在无 localStorage / 无 Pinia 的 Node 环境里直接复用
// 客户端同一份离线结算纯模块(经 server/loader.mjs 解析 @/ 别名)。
import './settle.test.mjs'
// 权威结算接口端到端:401/no_save/首次产出/too_soon/clamp/确定性/与本地同输入一致。
// 必须最后登记:本文件会经 createEnv 给 Node 补 window/document 桩,
// 排在 settle.test.mjs 之后可保证「无 window」断言先跑(且在 after 里已还原)。
import './settleApi.test.mjs'
// 动作裁定接口端到端(P3):401/no_save/未知动作被拒/market.ensure 生效/确定性/种子生效。
// 同样经 createEnv 补全局桩,排在 settleApi 之后即可(二者用的是同一套桩)。
import './actions.test.mjs'
// 世界 BOSS 全服讨伐端到端:一期三次 / 共享血条合力击败 / 击杀奖经邮箱 / 跨期翻新 / 在线人数缩放。
// 与 actions.test.mjs 同用 createEnv 补全局桩,登记在其后即可(cloudbase.test.mjs 仍排最后)。
import './worldboss.test.mjs'
// 赛季通行证服务端裁定端到端(P1):日历公开视图 / 赛季快照 / 领取经邮箱投递 / mock 购通行证 /
// 经验唯一来源顺带入账。与 actions.test.mjs 同用 createEnv 补全局桩,登记在 worldboss 之后。
import './season.test.mjs'
// 云函数路径(CloudBase):假事件 + 假云数据库,验证事件/响应映射与 cloudStore 契约。
// 不 import 云 SDK;登记在最后,不参与上面的全局桩顺序。
import './cloudbase.test.mjs'
