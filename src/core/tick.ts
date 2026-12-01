import { useGame } from '@/stores/game'
import { useAdventure } from '@/stores/adventure'
import { questsToClaim } from './quest'
import { usePlayer } from '@/stores/player'
import { useResources } from '@/stores/resources'
import { useDongfu } from '@/stores/dongfu'
import { useCultivation } from '@/stores/cultivation'
import { useLore } from '@/stores/lore'
import { useInventory } from '@/stores/inventory'
import { useCompanions } from '@/stores/companions'
import { useMarket } from '@/stores/market'
import { useActivities } from '@/stores/activities'
import { useDaily } from '@/stores/daily'
import { useSeason } from '@/stores/season'
import { useUi } from '@/stores/ui'
import { DIAMOND_PER_ACHIEVEMENT, AGE_YEARS_PER_HOUR } from '@/data/constants'
import { gn } from '@/utils/gnum'
import { veinResonancesUnlocked, veinPatternsUnlocked } from '@/data/veins'
import { settleSectPoints } from './sectService'
import { settleTribChannel } from './breakthrough'
import { stoneByTier } from './formulas'
import { gongfaDef } from '@/data/gongfa'

// 时间产出(P4):修为 / 灵气 / 寿元 / 洞府灵材 / 宗门资源点 / 历练 / 达悟 / 日常对日照账。
//
// 为什么单独抽出来:这一段原先内联在 engine.tick 里,只有客户端能跑。服务端权威化之后,
// 同一段产出必须**两边共用同一份** —— 服务端在每次动作裁定 / 定期对账时按 dt 推进,
// 客户端本地按 1s 步长「预测」推进保证数字顺滑,两边算出来的必须是同一套规则。
//
// 纪律:
//   · 这里只做「状态推进」,不做读盘/落盘/定时器/离线结算(那些留在 engine);
//   · quiet = true 用于服务端:一次性 UI 反馈(toast / 死亡弹窗)**一律不产生** ——
//     服务端那份 ui 是会话态,弹出来会与客户端本地预测重复;产出本身照常推进。
//   · 与离线结算共用同一条出口(settleSectPoints / tickExploration / settleStudy 都是既有纯函数)。

/** 称号提示基线:只在客户端有意义(服务端 quiet)。首拍前由 engine 调 resetTickBaseline 对齐。 */
let lastTitleCount = -1

/** 客户端启动时对齐称号基线:避免首拍把「早已解锁的称号」再报一遍 */
export function resetTickBaseline() {
  lastTitleCount = usePlayer().unlockedTitleList.length
}

/**
 * 成就/称号检查:派生计数对表 → 结算成就 → 发钻石 → (非静默时)提示。
 *
 * 在线由 advanceProduction 每 ~10s 调一次;离线在结算末尾调一次(ROADMAP §3.2:
 * 成就/称号不该等下次上线才补发)。两处共用本函数,口径不会分叉。
 *
 * @param quiet 静默:不弹 toast(服务端 / 离线归来走总结弹窗,不需要逐条刷屏)
 * @returns 本次新达成的成就名
 */
export function checkAchievements(quiet = false): string[] {
  const game = useGame()
  const player = usePlayer()
  const res = useResources()
  const dong = useDongfu()
  const ui = useUi()
  // 派生计数先对表:共振/脉纹/纯根是「状态」不是「动作」,没有天然的 track 时机,
  // 在成就检查前按当前状态回写(白名单见 data/achievements.DERIVED_COUNTERS)
  game.setCounter('resonances', veinResonancesUnlocked(dong.veinPoints).length)
  game.setCounter('veinPatterns', veinPatternsUnlocked(dong.veinPoints).length)
  game.setCounter('pureRoot', player.linggen.roots?.length === 1 ? 1 : 0)
  const names = game.collectAchievements((n) => res.addStone(stoneByTier(1, n)))
  // 章节任务(P1-1):与成就同一时点、同一出口。顺序推进由 core/quest 判定,
  // 这里只做「发奖 + 记账」,不自己算条件。
  settleQuests(quiet)
  // 成就同时给钻石:与灵石奖同一时点、同一批,不另开一条发放通道(§13.1)
  if (names.length) res.addCurrency('zuanshi', names.length * DIAMOND_PER_ACHIEVEMENT)
  if (!quiet) {
    for (const nm of names) ui.toast(`成就达成:「${nm}」`, 'good')
    // 称号:出现新解锁则提示(只在数量增长的那一拍,不刷屏)
    const cnt = player.unlockedTitleList.length
    if (lastTitleCount < 0) lastTitleCount = cnt
    if (cnt > lastTitleCount) {
      const newest = player.unlockedTitleList[cnt - 1]
      if (newest) ui.toast(`解锁称号「${newest.name}」,可于人物页佩戴`, 'good')
    }
    lastTitleCount = cnt
  }
  return names
}

/**
 * 把游戏时间推进 dt 秒(状态层,无 IO)。
 * @param dt    推进的秒数(≤0 时直接返回)
 * @param now   当前时刻(ms),供各类「按时刻判定」的对日照账使用
 * @param quiet 静默模式(服务端用):不产生一次性 UI 反馈
 */
export function advanceProduction(dt: number, now: number, quiet = false): void {
  if (!(dt > 0)) return
  const game = useGame()
  if (!game.started) return
  const ui = useUi()
  const player = usePlayer()
  const res = useResources()
  const dong = useDongfu()
  const cult = useCultivation()

  // 坊市换货:时间戳派生,离线归来第一拍即对账(货架按 elapsed 自然推进)
  if (useMarket().ensure(now) && !quiet) ui.toast('坊市换了新货', 'info')
  // §17 活动对日照账:跨日即重置福猪/神秘商店的日记账,并推进节庆档期判定
  useActivities().ensure(now)
  // 战令任务的日 / 周账:必须排在 daily.ensure **之前** —— daily 跨日会 track 一次
  // dailyLogin(「每日归位」那条任务的计数),基线若落在其后就把本次登录吞掉,进度恒 0。
  useSeason().ensureTasks(now)
  // 日常对日照账:跨日重开当日卷、重开十八日常(清领取、拨计数基线)。
  useDaily().ensure(now)

  if (!player.dead) {
    player.gainExp({ m: player.cultPerSec * dt, e: 0 })
    res.setQi(Math.min(player.qiCapValue, res.qi + player.qiRegenPerSec * dt))
    res.qiRatio = player.qiCapValue > 0 ? res.qi / player.qiCapValue : 0
    // 闭关参悟:到期升一层。结算函数与离线共用(settleOffline 也调它)
    const studyDone = cult.settleStudy(now)
    if (studyDone.completed && !quiet) {
      const def = gongfaDef(studyDone.completed)
      ui.toast(`参悟有成:「${def?.name ?? '功法'}」练至 ${studyDone.leveled} 层`, 'good')
    }
    // 蛋中孵化:到期即孵出(§2.3 egg 来路)。与参悟同一「按绝对时刻结算」口径 ——
    // 离线归来后第一拍补上;服务端 quiet 不弹窗。
    const hatched = player.settleEggHatch(now)
    if (hatched && !quiet) ui.toast(`兽卵破壳:「${hatched}」向你低下头`, 'good')
    // 引劫读条:入定眉数满即自动渡劫。**仅客户端**(quiet=false)结算 —— 服务端不碰,
    // 避「客户端与服务端各发一次奖励」;离线期间按绝对时间自然推进,归来首拍补结算。
    if (!quiet) settleTribChannel(now)
    // 藏经阁被动钻研:认知第一二层靠照面与钻研推进(在线与离线同一函数)
    if (dong.lv('library') > 0) {
      const fracRef = { value: dong.frac.wudao ?? 0 }
      const r = useLore().studyTick(fracRef, dt, dong.lv('library'))
      dong.frac.wudao = fracRef.value
      if (r.completed > 0 && !quiet) ui.toast('藏经阁:又通了一门', 'good')
    }
    dong.tickPostings(dt) // 驻守越久越熟
    const produced = dong.produce(dt)
    res.addHerb(produced.herb); res.addOre(produced.ore); res.addWudao(produced.wudao)
    // §9.1 灵泉台:仙元力走既有十一货币出口(与在线/离线同一条 produce 出口)
    res.addCurrency('xianyuanli', produced.yuan)
    // 灵田出的具体灵材入背包材料账 —— 与离线共用同一条 produce 出口
    for (const [id, n] of Object.entries(produced.materials)) useInventory().addMaterial(id, n)
    cult.pruneBuffs(now)
    // 随行维持:非道侣要耗灵石,付不出就散伙(见 companions.settleUpkeep)。
    // 放在这里而不是凑进 produce —— 它是「少了一笔」而非「多一笔产出」。
    settleSectPoints(dt)
    const upkeep = useCompanions().settleUpkeep(dt, (n) => res.spendStone(gn(n)))
    if (upkeep.parted && !quiet) ui.toast(`${upkeep.name ?? '同行者'}盘缠耗尽,就此别过`, 'info')
    player.addAge((dt / 3600) * AGE_YEARS_PER_HOUR)
    if (player.dead && !quiet) ui.deathDialog = true
    game.totalPlaySec += dt

    // 成就检查每 ~10s 一次(与原作 PERIODIC_CHECK 同一节奏)
    if (game.totalPlaySec % 10 < dt) checkAchievements(quiet)
  }

  game.stampActive(now)
}

/**
 * 章节任务结算:取当前状态 → 顺序判定该发哪几条 → 逐条发奖并记账。
 *
 * 与成就分两个函数而不是合并:成就是「累计到什么程度」,任务是「走到哪一步」,
 * 判据来源不同(任务还要读 adv 的通关/剧情名单),合在一起会把两套口径搅浑。
 *
 * @returns 本次新完成的任务名(按章序)
 */
export function settleQuests(quiet = false): string[] {
  const game = useGame()
  const adv = useAdventure()
  const res = useResources()
  const ui = useUi()
  const claimed = questsToClaim(
    {
      cleared: adv.cleared,
      seenStories: adv.seenStories,
      regionWins: adv.regionWins,
      counters: game.counters
    },
    game.questsDone
  )
  for (const q of claimed) {
    game.markQuestDone(q.id)
    res.addStone(stoneByTier(q.stoneTier, q.stoneN))
    if (!quiet) ui.toast(`任务完成:「${q.name}」`, 'good')
  }
  return claimed.map((q) => q.name)
}
