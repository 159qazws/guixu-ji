import { computed, type ComputedRef } from 'vue'
import { getActivePinia, type Pinia } from 'pinia'
import { useNowTick } from './useNowTick'
import {
  computeHomeSubDots, computeTabDots,
  type HomeSubDots, type TabDotInput, type TabDotKey
} from '@/core/tabDots'
import { dayNumberOf } from '@/core/daily'
import { canFreeDraw } from '@/core/divine'
import { sectTaskProgress } from '@/core/sectService'
import { useDaily } from '@/stores/daily'
import { useActivities } from '@/stores/activities'
import { useDivine } from '@/stores/divine'
import { useDongfu } from '@/stores/dongfu'
import { useGame } from '@/stores/game'
import { useSect } from '@/stores/sect'
import { useMeta } from '@/stores/meta'
import { useGubao } from '@/stores/gubao'
import { useShentai } from '@/stores/shentai'
import { useShizhuang } from '@/stores/shizhuang'
import { useXuYuan } from '@/stores/xuYuan'
import { useDongtian } from '@/stores/dongtian'
import { usePlayer } from '@/stores/player'

/**
 * 红点装配层(唯一出口:core/tabDots 只吃摊平后的原始值,这里负责从各 store 取值)。
 *
 * 时间类红点(免费卜卦、药田成熟)靠一个 15s 的轻拍子重算 —— 只关心「到没到点」,
 * 不必逐帧。其余信号都是 store 里的状态,天然响应式。
 *
 * 注意:免费卜卦与签到**不读 store 的现成 computed**(它们内部取了 Date.now(),
 * 不会因拍子变化而重算),而是拿原始字段 + 当前时刻自己判 —— 跨日那一刻才会灭/亮。
 *
 * 两根出口:
 *  · `tabs` —— 底部七页签,App.vue 用;
 *  · `home` —— 主页二级页签(日常 / 节庆),HomeView 用。
 * 两者同源(主页那颗一级点就是 home 两者的或),所以不存在第二份判定。
 *
 * 未入局(未创建角色)时一律熄灭 —— 红点是「局内的待办」,登录页/创角页不该有。
 */
const CLOCK_MS = 15000

export interface TabDots {
  tabs: ComputedRef<Record<TabDotKey, boolean>>
  home: ComputedRef<HomeSubDots>
}

const NO_DOTS: Record<TabDotKey, boolean> = {
  home: false, companion: false, battle: false, sect: false, market: false, dongfu: false, bag: false
}
const NO_HOME: HomeSubDots = { daily: false, festival: false }

/** 每个 pinia 一套(弱引用:pinia 销毁即释放,测试间互不污染) */
const shared = new WeakMap<Pinia, TabDots>()

export function useTabDots(): TabDots {
  const pinia = getActivePinia()
  const hit = pinia ? shared.get(pinia) : undefined
  if (hit) return hit
  const built = buildTabDots()
  if (pinia) shared.set(pinia, built)
  return built
}

/**
 * 同一份 pinia 下只建一套。
 *
 * App.vue 与 HomeView.vue 各调一次:早先各建一套 → 同一批 store 变更要跑两遍
 * `inputs`(7 个字段、含 `cropsReady` 的 some 与 `acceptedTasks` 的 filter)、
 * 两套 computed 各刷一遍。两者判定本来就同源(主页那颗点就是 home 两者的或),
 * 没有理由算两次。按 pinia 弱引用缓存 —— 测试里每例新建 pinia 互不污染,
 * 单例应用内天然共用一套。
 */
function buildTabDots(): TabDots {
  const daily = useDaily()
  const act = useActivities()
  const divine = useDivine()
  const dongfu = useDongfu()
  const sect = useSect()
  const game = useGame()
  const player = usePlayer()
  // P3 长线成长:实例化 meta 分片,使其 registerMetaModsProvider 生效(provider 默认空 —— 
  // 不实例化则长线加成一分不给)。放在这条靴挂链上,App 挂载即完成注入。
  useMeta()
  // 古宝分片同理:实例化才能让 registerGubaoModsProvider 生效(不实例化则古宝加成一分不给)
  useGubao()
  // 神台分片同理
  useShentai()
  // 时装分片同理:实例化才能让 registerShizhuangModsProvider 生效
  useShizhuang()
  // 心愿分片同理:实例化才能让 registerXuYuanModsProvider 生效
  useXuYuan()
  // 洞天分片同理:实例化才能让 registerDongtianModsProvider 生效
  useDongtian()

  const tick = useNowTick(CLOCK_MS)

  const inputs = computed<TabDotInput>(() => {
    const now = tick.value
    const expedition = player.petExpedition
    return {
      today: dayNumberOf(now),
      lastSigninDay: daily.lastClaimDay,
      questClaimable: daily.questClaimable,
      festivalGiftCanClaim: act.festivalGiftCanClaim,
      freeDivineDraw: canFreeDraw(divine.lastFreeDay, now),
      cropsReady: dongfu.plots.some((p) => !!p.seedId && now >= p.readyAt),
      // 已达成未领的门派任务:只数「本期已接取」的那几条(没接的任务进度按 0 算,天然不计)
      sectTaskClaimable: sect.acceptedTasks.filter((id) => sectTaskProgress(id).done).length,
      // 远征奖励要玩家亲手领:到点即亮,领完队空了自然灭
      expeditionReady: !!expedition && now >= expedition.endsAt
    }
  })

  return {
    tabs: computed(() => (game.started ? computeTabDots(inputs.value) : NO_DOTS)),
    home: computed(() => (game.started ? computeHomeSubDots(inputs.value) : NO_HOME))
  }
}
