import { ref } from 'vue'

// 联网策略 —— 全站唯一的「能不能出网」裁定。
//
// 本作默认跑在**单机模式**:进度只认本机那份,除下列几条通道外一律不出网 ——
//   · save-upload —— 玩家手动点「上传云存档」;
//   · chat        —— 仙友(世界频道 / 好友 / 私聊 / 赠礼);
//   · leaderboard-read —— 主动打开榜单时，实时读取公开榜（只读，不上报）。
// 心跳、后台自动上传、退出推云、服务端动作裁定 / 离线结算、远程数值配置、版本闸、
// 排行榜上报、赛季快照、世界 BOSS、云端邮件,在单机模式下全部本地化或停用。
//
// 想恢复全量在线链路(服务端联调 / 旧的「服务端唯一真源」玩法):构建时设
// `VITE_GAME_MODE=online`。运行时可 setGameMode 覆盖(单元测试用)。
//
// 为什么单独一层而不是散在各处的 if:
//   出网口有十来个,散着写必然漏掉一处 —— 而漏掉的代价是单机玩家在后台被静默
//   拉档 / 推档,甚至被服务端那份档覆盖本机进度。把「哪些通道允许」集中成一张表,
//   新增功能时只需在这里补一行,不必再逐个回忆。

export type GameMode = 'single' | 'online'

/** 需要联网的具体通道。新增出网口时先在这里登记。 */
export type NetChannel =
  | 'save-upload' // 手动上传云存档
  | 'chat' // 仙友:世界频道 / 好友 / 私聊 / 赠礼
  | 'authority' // 服务端动作裁定 / 云端离线结算
  | 'leaderboard-read' // 榜单读取(公开只读)
  | 'leaderboard' // 排行榜上报
  | 'mail' // 云端邮件拉取 / 领取
  | 'config' // 远程数值配置 / 功能开关
  | 'version' // 版本闸
  | 'season' // 赛季快照
  | 'worldboss' // 世界 BOSS
  | 'presence' // 心跳 / 后台自动上云 / 退出推云

/** 单机模式下开着的只有这几条：备份、聊天、榜单只读 */
export const SINGLE_PLAYER_CHANNELS: readonly NetChannel[] = ['save-upload', 'chat', 'leaderboard-read']

/** 构建期默认模式:显式给 online 才走全量在线,其余一律单机 */
function envMode(): GameMode {
  const env = (import.meta as unknown as { env?: Record<string, unknown> }).env
  return env?.VITE_GAME_MODE === 'online' ? 'online' : 'single'
}

/** 模式用 ref 承载:cloud store 的 computed 能跟着重算(测试里也会切换) */
const mode = ref<GameMode>(envMode())

export function gameMode(): GameMode {
  return mode.value
}

export function isSinglePlayer(): boolean {
  return mode.value === 'single'
}

/** 运行时切换模式(测试 / 联调);生产由构建期配置决定 */
export function setGameMode(next: GameMode): void {
  mode.value = next
}

/**
 * 这条通道此刻允不允许出网。
 * online 模式:全放行(保留旧在线链路的完整语义)。
 * single 模式:只放行白名单三条,其余一律不出网。
 */
export function netChannelAllowed(channel: NetChannel): boolean {
  return mode.value === 'online' || SINGLE_PLAYER_CHANNELS.includes(channel)
}
