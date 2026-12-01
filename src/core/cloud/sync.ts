import type { SaveBundle } from '@/utils/save'
import { validateImportPayload } from '@/utils/save'
import type { CloudProvider, ServerSave, Session } from './types'

// 云存档同步:push / pull + 冲突判定。
//
// 两套冲突规则并存:
//   · planSync(单机 / 未开云)—— 按 savedAt 取新,但**绝不自动覆盖玩家存档**:
//     云端更新只把 bundle 交回调用方,由 UI 弹「是否载入」;
//   · planAuthority(强制在线,见下)—— 反转为**服务端胜**:云端更新直接采纳,
//     玩家没有否决权。两套规则的分界就是这个项目在线化的分界线。
// 下载/导入一律先过 validateImportPayload,坏档给明确原因、不写盘。

export type SyncAction = 'push' | 'pull' | 'in-sync' | 'first-push'

export interface SyncPlan {
  action: SyncAction
  serverSavedAt: number | null
}

/**
 * 纯判定:本地 savedAt vs 云端 savedAt。
 * 云端无档(null)→ first-push;云端新 → pull;本地新 → push;相等 → in-sync。
 */
export function planSync(localSavedAt: number, serverSavedAt: number | null): SyncPlan {
  if (serverSavedAt === null || !Number.isFinite(serverSavedAt)) {
    return { action: 'first-push', serverSavedAt: null }
  }
  if (serverSavedAt > localSavedAt) return { action: 'pull', serverSavedAt }
  if (localSavedAt > serverSavedAt) return { action: 'push', serverSavedAt }
  return { action: 'in-sync', serverSavedAt }
}

export type PushResult =
  | { status: 'ok'; savedAt: number; size: number }
  | { status: 'conflict'; serverSavedAt: number }

/**
 * 权威模式的同步决策(P2):服务端存档是唯一真源。
 *
 * ⚠️ 判定的基准**不是**「本地 savedAt」:buildExportPayload 每次都把 savedAt 写成 Date.now(),
 * 拿它跟服务端比等于「本地永远更新」,那样永远轮不到服务端胜(这正是旧的 syncNow 一直
 * 静默推掉运营改档的原因)。权威判定要的是「服务端这份档,我见过没有」,所以比的是
 * 本机记下的**服务端版本号** knownServerSavedAt(cloud 分片的 serverStamp)。
 *
 * @param serverSavedAt      服务端当前存档的 savedAt(null = 服务端无档)
 * @param knownServerSavedAt 本机最后一次见到的服务端 savedAt(0 = 本机还没记过)
 */
export type AuthorityAction = 'adopt' | 'push' | 'first-push'

export function planAuthority(serverSavedAt: number | null, knownServerSavedAt: number): AuthorityAction {
  if (serverSavedAt === null || !Number.isFinite(serverSavedAt)) return 'first-push'
  // 本机还没记过服务端版本(首次跑权威链路):以本地为准上推。
  // 迁移期宁可丢掉一次运营改档(运营能补发),也不能让玩家这一局的进度凭空消失;
  // 记下版本号之后,下面的判定才开始生效。
  if (!Number.isFinite(knownServerSavedAt) || knownServerSavedAt <= 0) return 'push'
  // 服务端这份比「我上次见到的」更新 —— 期间有人动过它(运营改档 / 换设备 / 服务端产出),
  // 我手里的是旧的:**服务端胜**。本机若有进度,由 store 落 pendingAdopt 让玩家确认后才覆盖。
  if (serverSavedAt > knownServerSavedAt) return 'adopt'
  // 服务端没动过:我这边的新进度照常上推(过渡期客户端仍是产出源头)。
  return 'push'
}

export async function pushSave(
  provider: CloudProvider,
  session: Session,
  bundle: SaveBundle,
  baseStamp?: number
): Promise<PushResult> {
  // savedAt 仅作本地时刻随档带上;版本冲突由 baseStamp(本机见过的服务端版本)裁定。
  // 不传 baseStamp = 强制覆盖(玩家明确选择保留本机档时使用)。
  const res = await provider.putSave(session.token, { bundle, savedAt: bundle.savedAt, baseStamp })
  if (res.conflict) {
    return { status: 'conflict', serverSavedAt: Number.isFinite(res.serverSavedAt) ? (res.serverSavedAt as number) : 0 }
  }
  return {
    status: 'ok',
    savedAt: Number.isFinite(res.savedAt) ? (res.savedAt as number) : bundle.savedAt,
    size: typeof res.size === 'number' ? res.size : JSON.stringify(bundle).length
  }
}

export type PullResult =
  | { status: 'ok'; bundle: SaveBundle; savedAt: number }
  | { status: 'empty' }
  | { status: 'invalid'; reason: string }

/** 拉取云端存档。空 → empty;坏档 → invalid(reason),绝不交给写入层。 */
export async function pullSave(provider: CloudProvider, session: Session): Promise<PullResult> {
  const server: ServerSave | null = await provider.getSave(session.token)
  if (!server || !server.bundle) return { status: 'empty' }
  const validated = validateImportPayload(server.bundle)
  if (typeof validated === 'string') return { status: 'invalid', reason: validated }
  return {
    status: 'ok',
    bundle: validated,
    savedAt: Number.isFinite(server.savedAt) ? server.savedAt : validated.savedAt
  }
}
